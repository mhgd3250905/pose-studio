// Next 03. Replace the swing contribution of the short, offset skin bands
// by connected arcs centred on the actual lumbar and thoracic pivots.
// All distances are measured in metres. The authored rig stays untouched.
import { glideAngle, glideValue } from './scapula03.js';
import { Vector3, Quaternion } from 'three';
import { createSkinDifferential } from './tissue-skin.js';

const vec=()=>new Vector3();
const transverse=d=>d.x*d.x+d.z*d.z;
const smooth=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t));

export function createSpineTissue({bones,skinned}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {skeleton:sk,geometry:g}=mesh,{position:pos,skinIndex,skinWeight}=g.attributes;
  const bind=bones.pelvis.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const up=vec().set(0,1,0),tmp=vec(),p=vec(),q=new Quaternion();
  const joints=['spineLower','spineUpper','torso'].map((id,k)=>{
    const bone=bones[id],pivot=bone.getWorldPosition(vec());
    const above=sk.bones.map(b=>{
      for(;b;b=b.parent)if(b===bone)return true;
      return false;
    });
    return {bone,pivot,above,d:[.145,.138,.125][k],parent:new Quaternion(),dir:vec(),swing:new Quaternion()};
  });
  const nodes=[],moved=[];
  for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).applyMatrix4(bind);
    if(p.y<.70 || p.y>1.44 || Math.abs(p.x)>.215)continue;
    const influences=[];
    for(const joint of joints){
      const {pivot,d,above}=joint;
      let w=0;
      for(let k=0;k<4;k++)if(above[skinIndex.getComponent(i,k)])w+=skinWeight.getComponent(i,k);
      const r=p.clone().sub(pivot);
      if((r.y< -d && !w && joint!==joints[0]) || (r.y>d && w>.99999))continue;
      const s=Math.min(1,Math.max(0,(r.y+d)/(2*d)));
      influences.push({joint,r,w,t:s,h:d*s*s+Math.max(0,r.y-d)});
    }
    // Spread the gluteal displacement over the proximal thigh. This keeps
    // the lower edge of the seat from pulling a short ring of skin taut.
    const seat=smooth((p.y-.700)/.140)*smooth((1.218-p.y)/.132);
    const rear=smooth((.092-p.z)/.176);
    const slide=seat*(.030+.052*rear)*Math.exp(-(((p.y-.973)/.140)**2));
    const drop=seat*(.027-.014*rear)*Math.exp(-(((p.y-.955)/.133)**2));
    const edge=smooth((.215-Math.abs(p.x))/.062)*smooth((1.44-p.y)/.055);
    // The centre of the ribs bows off the waist-to-neck chord. Move
    // both surfaces together and fade out before the shoulder sockets.
    const rib=Math.sin(Math.PI*Math.max(0,(p.y-1.00)/.44))**2*smooth((.185-Math.abs(p.x))/.08);
    // Anchor the two blade pads in the dorsal skin. Their centre follows
    // protraction laterally, while the broad upper-back volume stays centred.
    const pad=smooth((-p.z-.005)/.045)*smooth((.178-Math.abs(p.x))/.050)*
      smooth((p.y-1.120)/.085)*smooth((1.440-p.y)/.066);
    const dome=pad*Math.exp(-(((p.y-1.300)/.129)**2+(p.x/.142)**2));
    const blade=pad*Math.exp(-(((p.y-1.308)/.088)**2));
    if(influences.length)nodes.push({id:i,rib,dome,blade,x:Math.abs(p.x),
      influences,slide,drop,saved:vec(),edge});
  }
  const {prepareSkin,invertSkin}=createSkinDifferential(mesh);
  const delta=vec(),bow=vec(),back=vec();
  // The arm solver has already resolved contact on the ribs. When the
  // elbow or forearm braces the torso, keep that span pinned. The proximal
  // shoulder is always close to the chest so start halfway along the arm.
  const arms=['left','right'].map(side=>['UpperArm','Forearm','Hand'].map(name=>
    ({bone:bones[side+name],p:vec()})));
  const ab=vec(),ap=vec(),center=vec(),hip=vec();
  function clearance(point){
    let distance=.215;
    for(const arm of arms)for(let i=0;i<2;i++){
      const a=arm[i].p;
      ab.subVectors(arm[i+1].p,a);
      ap.subVectors(point,a);
      const t=Math.min(1,Math.max(i?0:.5,ap.dot(ab)/Math.max(ab.lengthSq(),1e-12)));
      distance=Math.min(distance,ap.addScaledVector(ab,-t).length());
    }
    return smooth((distance-.172)/.043);
  }
  let report={load:0};
  function restore(){
    if(moved.length)pos.needsUpdate=true;
    for(const n of moved)pos.setXYZ(n.id,n.saved.x,n.saved.y,n.saved.z);
    moved.length=0;
  }
  function update(){
    report={load:0,maxMm:0};
    // When the upper legs fold at the hip the thigh contact solver already
    // accounts for this mass. Avoid displacing it a second time.
    // Once both thighs press the abdomen, let the seat roll back again.
    // The load grows with the common elevation past horizontal.
    let free=1,tuck=1,deep=1;
    for(const thigh of [bones.leftThigh,bones.rightThigh]){
      const lift=up.angleTo(tmp.copy(up).applyQuaternion(thigh.quaternion));
      const forward=smooth((-tmp.z-.45)/.45);
      tuck=Math.min(tuck,forward);
      deep=Math.min(deep,forward*smooth((.025-tmp.y)/.275));
      free=Math.min(free,smooth((.94-lift)/.64));
    }
    for(const arm of arms)for(const {bone,p} of arm)p.setFromMatrixPosition(bone.matrixWorld);
    hip.setFromMatrixPosition(bones.pelvis.matrixWorld);
    for(const joint of joints)joint.dir.copy(up).applyQuaternion(joint.bone.quaternion);
    // A distributed chest bend can be substantial while each pivot still
    // lies below its own threshold. Only count shared sagittal curvature.
    const a=joints[1].dir,b=joints[2].dir;
    // Use alignment, not the total angle, so even a short drag travels
    // along the same arc. Fade out for side bends and opposing swings.
    const shared=2*a.z*b.z;
    const upper=Math.max(.0004,transverse(a),transverse(b));
    const curve=smooth(shared/upper);
    for(const joint of joints){
      const {bone,dir,swing}=joint;
      const angle=up.angleTo(dir);
      // Leave small bends to the existing skin weights. Imported motion
      // can also exceed the interactive range and approach a reversal.
      const local=smooth((angle-.175)/.235);
      const coordinated=joint===joints[0]?smooth(shared/Math.max(upper,transverse(dir))):curve;
      joint.load=(local+(1-local)*coordinated)*smooth((1.65-angle)/.52);
      if(!joint.load)continue;
      center.setFromMatrixPosition(bone.matrixWorld);
      joint.load*=Math.min(clearance(center),joint===joints[0]?clearance(hip):1);
      report.load=Math.max(report.load,joint.load);
      if(!joint.load)continue;
      bone.parent.getWorldQuaternion(joint.parent);
      swing.setFromUnitVectors(up,dir);
    }
    // The shoulder control can remain active when the opposite chest
    // control straightens the spine. It has its own load and local frame.
    const u=glideValue(bones.torso.userData.scapula03);
    const glide=Math.sin(glideAngle(u)*Math.PI/180);
    const spread=Math.max(0,glide)/Math.sin(glideAngle(1)*Math.PI/180);
    const squeeze=Math.max(0,-glide)/Math.sin(-glideAngle(-1)*Math.PI/180);
    const bladeX=.081+glide*.070;
    if(u){
      back.set(0,0,-1).applyQuaternion(bones.torso.parent.getWorldQuaternion(q));
      report.load=Math.max(report.load,Math.abs(u));
    }
    if(!report.load)return;
    prepareSkin();
    const lumbar=joints[0];
    // Small-angle sagitta of the rib arc. The open chest has less travel.
    const bend=(a.z+b.z)*Math.min(joints[1].load,joints[2].load)*curve;
    bow.set(0,0,-Math.max(-.016,Math.min(.024,.032*bend))).applyQuaternion(joints[1].parent);
    const flex=(free+.16*tuck+.84*deep)*lumbar.dir.z*smooth(lumbar.dir.z/.48)*lumbar.load/.725;
    for(const n of nodes){
      delta.copy(bow).multiplyScalar(n.rib);
      for(const {joint,r,w,t,h} of n.influences){
        const {load,dir,swing,parent}=joint;
        if(!load)continue;
        // Integrated linear blend of the two tangents. At each outer
        // endpoint both the position and the centreline tangent agree.
        q.identity().slerp(swing,t);
        p.set(r.x,0,r.z).applyQuaternion(q).addScaledVector(dir,h);
        p.y+=r.y-h;
        p.sub(r);
        tmp.copy(r).applyQuaternion(swing).sub(r);
        p.addScaledVector(tmp,-w);
        delta.addScaledVector(p.applyQuaternion(parent),load*n.edge);
      }
      if(u && n.blade){
        const ridge=squeeze ? n.blade*Math.exp(-(((n.x-bladeX)/.044)**2)) : 0;
        delta.addScaledVector(back,n.dome*(.025*spread-.004*squeeze)+.012*squeeze*ridge);
      }
      if(flex && n.slide) {
        tmp.set(0,-n.drop,-n.slide).applyQuaternion(lumbar.swing).applyQuaternion(lumbar.parent);
        delta.addScaledVector(tmp,flex);
      }
      if(delta.lengthSq()<1e-14)continue;
      const length=delta.length();
      n.dq=g.attributes.dqsW?.getX(n.id)||0;
      if(!invertSkin(n,delta))continue;
      report.maxMm=Math.max(report.maxMm,1000*length);
      n.saved.fromBufferAttribute(pos,n.id);
      delta.add(n.saved);
      pos.setXYZ(n.id,delta.x,delta.y,delta.z);
      moved.push(n);
    }
    if(moved.length)pos.needsUpdate=true;
  }
  function setEnabled(){restore();report={load:0};}
  return {update,restore,setEnabled,get report(){return report;}};
}
