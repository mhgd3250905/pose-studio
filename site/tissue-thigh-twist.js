// Next 03. The skin on the pelvic bridge cannot rotate with the entire
// thigh. Retain the swing at the hip, and let axial rotation accumulate
// along the shaft. This changes skin positions only, never the skeleton.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { createSkinDifferential } from './tissue-skin.js';

const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const vec=()=>new Vector3();
const stats=()=>({left:0,right:0,maxMm:0,vertices:0});

export function createThighTwist({bones,skinned,frames,hipPlane}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,{position:pos,skinIndex,skinWeight,dqsW}=g.attributes;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const links=[],nodes=[],moved=[],bridge=[],adjusted=[];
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
  const tmp=vec(),a=vec(),b=vec(),delta=vec();
  const {prepareSkin,invertSkin}=createSkinDifferential(mesh);
  const root=new Quaternion(),twist=new Quaternion(),q=new Quaternion();
  for(let id=0;id<pos.count;id++) {
    const {y}=tmp.fromBufferAttribute(pos,id).applyMatrix4(bind);
    if(y<.588||y>1.045) continue;
    const influences=[];
    for(let k=0;k<4;k++){
      const joint=links[skinIndex.getComponent(id,k)],w=skinWeight.getComponent(id,k);
      if(w&&joint) influences.push({joint,w,r:tmp.clone().sub(joint.leg.pivot)});
    }
    if(!influences.length)continue;
    const dq=dqsW?.getX(id)||0;
    const node={id,y,influences,dq,saved:vec()};
    nodes.push(node);
    if(frames && hipPlane && dq){
      // jointfix uses the first weight as the sign reference on CPU and GPU.
      const ref=links[skinIndex.getX(id)];
      if(!ref)continue;
      const other=influences.filter(x=>x.joint.leg!==ref.leg).map(x=>x.joint.bone.quaternion);
      if(other.length)bridge.push({node,base:dq,reference:ref.bone.quaternion,other});
    }
  }
  // A vertex shared by both thighs can see opposite rotations. At 180°
  // shortest-arc DQS flips one helper's sign. Fade its contribution to
  // linear skinning as the two helpers lose their common hemisphere.
  // Set the actual attribute before sampling, including the CPU inverse.
  // One helper interval (pi/6) before the half turn. Quaternions
  // encode half angles, so the dot at the start of this band is sin(pi/12).
  const margin=Math.sin(Math.PI/12);
  function blendBridge(){
    for(const item of bridge){
      const {node,base,reference,other}=item;
      let agreement=1;
      for(const v of other){
        const dot=reference.dot(v);
        agreement=Math.min(agreement,reference.w*v.w<0?-dot:dot);
      }
      if(agreement>=margin)continue;
      dqsW.setX(node.id,base*smooth(agreement/margin));
      node.dq=dqsW.getX(node.id);
      adjusted.push(item);
    }
    if(adjusted.length)dqsW.needsUpdate=true;
  }
  let report=stats();
  function restore(){
    for(const {node,base} of adjusted){
      dqsW.setX(node.id,base);
      node.dq=base;
    }
    if(adjusted.length)dqsW.needsUpdate=true;
    adjusted.length=0;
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
        // Separate lateral elevation from rotation around the femur.
        // Both the saddle and the two contact banks use this one frame.
        // At a vertical femur the plane of elevation is undefined.
        // Blend from forward support over the first 30 degrees of azimuth.
        // The outer flank stays loaded as the leg crosses the coronal plane.
        const reach=Math.hypot(raised.x,raised.z);
        const outward=(leg===legs[0]?raised.x:-raised.x)/Math.max(.001,reach);
        leg.frame.outward=hipPlane ? smooth(outward/.5)*smooth((raised.y+.87)/.75)*
          smooth((reach-.22)/.40) : 0;
        const straddle=smooth((raised.y-.055)/.28)*smooth((Math.abs(raised.x)-.52)/.30)*
          (1-leg.frame.outward*(1-spread));
        leg.frame.quaternion.copy(thigh.quaternion).slerp(leg.swing,leg.load*(1-straddle)*(1-spread));
        leg.frame.turn=smooth(Math.abs(leg.angle)*leg.load/.50);
      }
      const shin=leg.shin.quaternion;
      leg.contact=smooth((shin.x*shin.x+shin.z*shin.z-.52)/.26);
      report[leg.side]=leg.angle*180/Math.PI;
    }
    blendBridge();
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
      if(!invertSkin(n,delta,root))continue;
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
  return {restore,update,blendBridge,setEnabled,get report(){return report;}};
}
