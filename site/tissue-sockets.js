// The leg rotates on a ball, independently of the pelvis. Carry the roll
// around each closed meridian instead of accumulating torsion at its rim.
// Sample periodic cubic sections in the bind frame. No previous pose or
// Euler angle is needed, including at the +pi / -pi boundary.
import {Matrix4, Quaternion, Vector3} from 'three';
import {createSocketNormals} from './tissue-socket-normals.js';
import {createHipContact} from './tissue-contact4.js';

const smooth=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x));
const vec=()=>new Vector3();
const sides=['left','right'];
const tau=2*Math.PI;
function curve(out,src,i,a,b,c,d,w) {
  const v=src[i+a],x=src[i+b],y=src[i+c],z=src[i+d];
  return out.set(0,0,0).addScaledVector(v,w[0]).addScaledVector(x,w[1])
    .addScaledVector(y,w[2]).addScaledVector(z,w[3]);
}

export function createSockets({bones,skinned,model}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh,{position,normal}=g.attributes;
  const {count,stride}=model.thighRings;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const unbind=bind.clone().invert();
  const contact=createHipContact(mesh,bones,model,bind);
  const legs=sides.map((side,index)=>{
    const [start,end]=model.segments[side], pole=end-1;
    const axis=bones[side+'Shin'].position.clone().normalize();
    const hip=bones[side+'Thigh'].getWorldPosition(vec());
    const ids=Array.from({length:count*stride},(_,k)=>start+k).concat(pole);
    const raw=ids.map(i=>vec().fromBufferAttribute(position,i));
    const normals=ids.map(i=>vec().fromBufferAttribute(normal,i));
    const rest=raw.map(v=>v.clone().applyMatrix4(bind).sub(hip));
    const blend=Array.from({length:count},(_,k)=>smooth((rest[k*stride].y+hip.y-.58)/.115));
    if(start+count*stride>pole||blend[0]!==1||blend.at(-1)!==0)throw Error('Invalid Next 04 thigh rings');
    return {side,sign:index?-1:1,axis,hip,ids,rest,raw,normals,blend,bone:bones[side+'Thigh'],dirty:false};
  });
  const p=vec(),n=vec(),tmp=vec(),q=new Quaternion(),undo=new Quaternion();
  const seam=createSocketNormals(mesh,model,bind,legs);
  let report={};
  function restore(leg) {
    if(!leg.dirty)return;
    const {ids,raw,normals}=leg;
    for(let k=0;k<ids.length;k++){
      const v=raw[k],u=normals[k];
      position.setXYZ(ids[k],v.x,v.y,v.z);
      normal.setXYZ(ids[k],u.x,u.y,u.z);
    }
    position.needsUpdate=normal.needsUpdate=true;
    leg.dirty=false;
  }
  function pose(leg){
    const {axis,hip,sign,ids,rest,normals,blend}=leg;
    q.copy(leg.bone.quaternion).normalize();
    const d=q.x*axis.x+q.y*axis.y+q.z*axis.z;
    const angle=2*Math.atan2(d,q.w);
    const phase=-sign*angle*stride/tau;
    const offset=Math.floor(phase),t=phase-offset,u=1-t;
    const w=[-.5*t*u*u,1-2.5*t*t+1.5*t*t*t,.5*t+2*t*t-1.5*t*t*t,-.5*t*t*u];
    undo.setFromAxisAngle(axis,-angle);
    // Facing exactly opposite the bind direction, a unique swing frame
    // does not exist. Round the elliptical section as this limit approaches.
    const polar=1-smooth(Math.hypot(d,q.w)/.21);
    if(Math.abs(d)<1e-8 && !polar){restore(leg);return 0;}
    let max=0;
    for(let j=0;j<count;j++){
      const i=j*stride, weight=blend[j];
      if(!weight)continue;
      const r=polar ? (rest[i+30].x-rest[i+70].x)*sign*.25+(rest[i+10].z-rest[i+50].z)*.25 : 0;
      for(let k=0;k<stride;k++){
        const b=(k+offset+stride*2)%stride,a=(b+stride-1)%stride,c=(b+1)%stride,f=(b+2)%stride;
        const k0=i+k,id=ids[k0];
        curve(p,rest,i,a,b,c,f,w).applyQuaternion(undo);
        curve(n,normals,i,a,b,c,f,w).applyQuaternion(undo);
        if(polar){
          const theta=tau*(k-10)/stride;
          p.lerp(tmp.set(sign*r*Math.sin(theta),rest[k0].y,r*Math.cos(theta)),polar);
          n.lerp(normals[k0],polar);
        }
        p.lerp(rest[k0],1-weight);
        max=Math.max(max,p.distanceToSquared(rest[k0]));
        p.add(hip).applyMatrix4(unbind);
        n.lerp(normals[k0],1-weight).normalize();
        position.setXYZ(id,p.x,p.y,p.z);
        normal.setXYZ(id,n.x,n.y,n.z);
      }
    }
    const pole=ids.length-1;
    p.copy(rest[pole]).applyQuaternion(undo).lerp(rest[pole],polar).add(hip).applyMatrix4(unbind);
    position.setXYZ(ids[pole],p.x,p.y,p.z);
    leg.dirty=true;
    position.needsUpdate=normal.needsUpdate=true;
    return Math.sqrt(max)*1000;
  }
  function update(){
    seam.restore();
    contact.prepare();
    for(const [i,leg] of legs.entries()){
      const maxMm=pose(leg);
      report[leg.side]={maxMm,...contact.solve(leg,legs[1-i])};
    }
    seam.update();
  }
  function setEnabled(){
    seam.restore();
    for(const leg of legs)restore(leg);
    report={};
  }
  return {update,setEnabled,get report(){return report;}};
}
