// Next 03. The skin on the pelvic bridge cannot rotate with the entire
// thigh. Retain the swing at the hip, and let axial rotation accumulate
// along the shaft. This changes skin positions only, never the skeleton.
import { Vector3, Quaternion, Matrix3, Matrix4 } from 'three';

const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const vec=()=>new Vector3();
const stats=()=>({left:0,right:0,maxMm:0,vertices:0});

export function createThighTwist({bones,skinned,frames}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,{position:pos,skinIndex,skinWeight}=g.attributes;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const links=[],nodes=[],moved=[];
  const legs=['left','right'].map((side,index)=>{
    const thigh=bones[side+'Thigh'],shin=bones[side+'Shin'];
    const leg={side,thigh,shin,axis:shin.position.clone().normalize(),pivot:thigh.getWorldPosition(vec()),
      frame:frames && frames[index],swing:new Quaternion(),angle:0,load:0};
    for(let i=1;i<=6;i++){
      const bone=i===6?thigh:bones[side+'HipBlend'+i];
      links[sk.bones.indexOf(bone)]={bone,leg,frac:i/6,swing:new Quaternion()};
    }
    return leg;
  });
  const tmp=vec(),a=vec(),b=vec(),delta=vec(),inv=new Matrix3();
  // Position corrections are vectors. Cache the rotational derivative per
  // bone, then blend it using the same DQS weight as jointfix.js. The
  // translation (including the dual part) cancels when applying a vector.
  const basis=sk.bones.map(()=>({linear:new Matrix3(),rot:new Quaternion(),scale:1}));
  const transform=new Matrix4(),blend=new Quaternion(),rotation=new Matrix3();
  const post=new Matrix3(),pre=new Matrix3().setFromMatrix4(mesh.bindMatrix).invert();
  function prepareSkin(){
    post.setFromMatrix4(transform.multiplyMatrices(mesh.matrixWorld,mesh.bindMatrixInverse)).invert();
    for(const [i,m] of basis.entries()){
      transform.multiplyMatrices(sk.bones[i].matrixWorld,sk.boneInverses[i]);
      m.linear.setFromMatrix4(transform);
      m.scale=tmp.setFromMatrixColumn(transform,0).length();
      m.rot.setFromRotationMatrix(transform.extractRotation(transform)).normalize();
    }
  }
  function invertSkin(n){
    const u=inv.elements, first=basis[skinIndex.getX(n.id)],dq=n.dq;
    u.fill(0);
    blend.set(0,0,0,0);
    for(let k=0;k<4;k++){
      const w=skinWeight.getComponent(n.id,k);
      if(!w)continue;
      const {linear,rot}=basis[skinIndex.getComponent(n.id,k)];
      for(let j=0;j<9;j++)u[j]+=linear.elements[j]*w;
      if(dq){
        const s=first.rot.dot(rot)<0?-w:w;
        blend.x+=s*rot.x;blend.y+=s*rot.y;blend.z+=s*rot.z;blend.w+=s*rot.w;
      }
    }
    if(dq) {
      rotation.setFromMatrix4(transform.makeRotationFromQuaternion(blend.normalize()));
      for(let j=0;j<9;j++)u[j]=u[j]*(1-dq)+dq*first.scale*rotation.elements[j];
    }
    const det=Math.abs(inv.determinant())/first.scale**3;
    if(!(det>.001))return false;
    delta.applyQuaternion(root).applyMatrix3(post).applyMatrix3(inv.invert()).applyMatrix3(pre)
      .multiplyScalar(smooth((det-.001)/.01));
    return true;
  }
  const root=new Quaternion(),twist=new Quaternion(),q=new Quaternion();
  for(let id=0;id<pos.count;id++) {
    const {y}=tmp.fromBufferAttribute(pos,id).applyMatrix4(bind);
    if(y<.588||y>1.045) continue;
    const influences=[];
    for(let k=0;k<4;k++){
      const joint=links[skinIndex.getComponent(id,k)],w=skinWeight.getComponent(id,k);
      if(w&&joint) influences.push({joint,w,r:tmp.clone().sub(joint.leg.pivot)});
    }
    if(influences.length)nodes.push({id,y,influences,dq:g.attributes.dqsW?.getX(id)||0,saved:vec()});
  }
  let report=stats();
  function restore(){
    if(!moved.length)return;
    for(const {id,saved} of moved)pos.setXYZ(id,saved.x,saved.y,saved.z);
    pos.needsUpdate=true;
    moved.length=0;
  }
  function update(){
    report=stats();
    // In a wide split the inner thighs share a stretched midline.
    // Fade both the constraints and their skin to the old stretch profile.
    const spread=frames ? smooth((a.copy(legs[0].axis).applyQuaternion(legs[0].thigh.quaternion).x-
      b.copy(legs[1].axis).applyQuaternion(legs[1].thigh.quaternion).x-1.08)/.26) : 0;
    for(const leg of legs){
      const {thigh,axis}=leg;
      q.copy(thigh.quaternion).normalize();
      if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w);
      const d=q.x*axis.x+q.y*axis.y+q.z*axis.z;
      leg.angle=2*Math.atan2(d,q.w);
      twist.setFromAxisAngle(axis,-leg.angle);
      leg.swing.multiplyQuaternions(q,twist).normalize();
      // Never interpolate across the antipodal branch. Near the 180°
      // ambiguity or a folded hip, return continuously to the existing rig.
      leg.load=smooth(Math.abs(leg.angle)/.12)*smooth((leg.swing.w-.20)/.28)*smooth((q.w-.125)/.30);
      if(leg.frame){
        // In an overhead straddle the two thighs load the shared bridge
        // from opposite sides. Keep the original straddle constraints.
        const raised=tmp.copy(axis).applyQuaternion(thigh.quaternion);
        const straddle=smooth((raised.y-.055)/.28)*smooth((Math.abs(raised.x)-.52)/.30);
        leg.frame.quaternion.copy(thigh.quaternion).slerp(leg.swing,leg.load*(1-straddle)*(1-spread));
        leg.frame.turn=smooth(Math.abs(leg.angle)*leg.load/.50);
      }
      const shin=leg.shin.quaternion;
      leg.contact=smooth((shin.x*shin.x+shin.z*shin.z-.52)/.26);
      report[leg.side]=leg.angle*180/Math.PI;
    }
    if(!legs.some(leg=>leg.load))return;
    bones.pelvis.getWorldQuaternion(root);
    prepareSkin();
    for(const joint of links)if(joint)joint.swing.identity().slerp(joint.leg.swing,joint.frac);
    for(const n of nodes){
      delta.set(0,0,0);
      for(const {joint,w,r} of n.influences) {
        const {leg,bone,frac,swing}=joint;
        if(!leg.load)continue;
        // Deep knee flexion reserves the distal band for calf contact.
        const stretched=smooth((.816-n.y)/(.228-.113*leg.contact));
        const follow=frames && spread<1 ?
          (1-spread)*smooth((.775-n.y)/(.187-.079*leg.contact))+spread*stretched : stretched;
        twist.setFromAxisAngle(leg.axis,leg.angle*frac*follow);
        a.copy(r).applyQuaternion(twist).applyQuaternion(swing);
        b.copy(r).applyQuaternion(bone.quaternion);
        delta.addScaledVector(a.sub(b),w*leg.load);
      }
      const length=delta.length();
      if(length<1e-7)continue;
      if(!invertSkin(n))continue;
      n.saved.fromBufferAttribute(pos,n.id);
      delta.add(n.saved);
      pos.setXYZ(n.id,delta.x,delta.y,delta.z);
      moved.push(n);
      report.maxMm=Math.max(report.maxMm,length*1000);
    }
    report.vertices=moved.length;
    if(moved.length)pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=stats();}
  return {restore,update,setEnabled,get report(){return report;}};
}
