// Quasi-static contact for the segmented model, in the pelvis rest frame.
// Fit a tapered volume to the posed waist. The ball is allowed inside its
// own socket, the shaft has progressively less clearance as it exits.
import {Matrix4, Vector3} from 'three';

const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const vec=()=>new Vector3();
const clamp=t=>Math.min(1,Math.max(t,0));

export function createHipContact(mesh,bones,model,bind) {
  const {position}=mesh.geometry.attributes;
  const toBind=bind.clone().invert();
  const pelvis=bones.pelvis.matrixWorld.clone(), frame=new Matrix4(), toPelvis=new Matrix4();
  const p=vec(),v=vec(),a=vec(),b=vec(),n=vec(),centre=vec();
  const levels=[.92,.975,1.05,1.12,1.165].map(y=>({y,ids:[],c:vec(),axis:vec()}));
  const [start,end]=model.segments.pelvis;
  for(let i=start;i<end;i++){
    const y=p.fromBufferAttribute(position,i).applyMatrix4(bind).y;
    for(const l of levels)if(Math.abs(l.y-y)<.0001)l.ids.push(i);
  }
  if(levels.some(l=>l.ids.length!==120))throw Error('Missing Next 04 pelvic section');
  function prepare(){
    frame.copy(pelvis).multiply(toPelvis.copy(bones.pelvis.matrixWorld).invert()).multiply(mesh.matrixWorld);
    for(const l of levels){
      const read=(i,t)=>mesh.getVertexPosition(l.ids[i],t).applyMatrix4(frame);
      read(0,a);read(60,b);
      l.c.addVectors(a,b).multiplyScalar(.5);
      l.depth=a.distanceTo(b)*.5+.003;
      read(30,a);read(90,b);
      l.width=a.distanceTo(b)*.5+.004;
    }
    for(let i=0;i<levels.length-1;i++){
      const l=levels[i];
      l.axis.subVectors(levels[i+1].c,l.c);
      l.inv=1/Math.max(1e-8,l.axis.lengthSq());
    }
  }
  // Distance to the trunk centreline, with lateral and sagittal radii
  // interpolated at the nearest point. All distances are in metres.
  function trunk(p) {
    let best=Infinity,w=0,d=0;
    for(let i=0;i<levels.length-1;i++){
      const l=levels[i],r=levels[i+1];
      const t=clamp(a.subVectors(p,l.c).dot(l.axis)*l.inv);
      a.addScaledVector(l.axis,-t);
      const dist=a.lengthSq();
      if(dist>=best)continue;
      best=dist; n.copy(a);
      w=l.width+(r.width-l.width)*t;
      d=l.depth+(r.depth-l.depth)*t;
    }
    const scale=d/w,mag=Math.hypot(n.x*scale,n.y,n.z);
    n.x*=scale*scale;
    n.normalize();
    return d-mag;
  }
  const inverse=new Matrix4(),outward=vec(),axis=vec(),otherAxis=vec(),offset=vec();
  const {stride,count}=model.thighRings;
  const row=Array.from({length:stride},vec);
  function solve(leg,other) {
    const {ids,bone,hip,sign}=leg;
    const stats={pressed:0,peakMm:0};
    axis.copy(leg.axis).applyQuaternion(bone.quaternion);
    otherAxis.copy(other.axis).applyQuaternion(other.bone.quaternion);
    const cross=smooth((-axis.x*sign-.02)/.21);
    const converge=smooth((sign*(otherAxis.x-axis.x)-.01)/.18);
    const raise=smooth((axis.y+.10)/.32);
    if(!cross&&!converge&&!raise)return stats;
    // An adducted thigh also approaches the belly diagonally before
    // reaching horizontal. Only apply pressure inside the fitted body.
    const belly=Math.max(raise,.35*cross);
    const toLocal=inverse.makeRotationFromQuaternion(bone.quaternion).setPosition(hip).invert();
    for(let j=0;j<count;j++){
      const i=j*stride,s=-leg.rest[i].y;
      let load=belly*smooth((s-.07)/.074)*smooth((.327-s)/.092);
      const medial=cross*smooth((s+.018)/.064)*smooth((.237-s)/.098);
      const paired=converge*smooth((s-.024)/.086)*smooth((.32-s)/.098);
      if(!load&&!medial&&!paired)continue;
      centre.copy(hip).addScaledVector(axis,s);
      // A *single* tangent plane per section avoids inverting a fold
      // when a deeply flexed leg passes the centre of a collider.
      const distance=load?-trunk(centre):0;
      if(load){
        n.addScaledVector(axis,-n.dot(axis));
        load*=smooth(n.length()/.15);
        n.normalize();
      }
      offset.subVectors(centre,other.hip);
      const t=Math.max(0,Math.min(.34,offset.dot(otherAxis)));
      offset.addScaledVector(otherAxis,-t);
      const gap=offset.length()-(.076-.026*smooth((t-.13)/.21)-.02*smooth((.045-t)/.045));
      offset.addScaledVector(axis,-offset.dot(axis));
      const aligned=paired*smooth(offset.length()/.11);
      offset.normalize();
      outward.setScalar(0);
      let displaced=0;
      for(let k=0;k<stride;k++){
        const point=row[k];
        point.fromBufferAttribute(position,ids[i+k]).applyMatrix4(bind).sub(hip)
          .applyQuaternion(bone.quaternion).add(hip);
        p.copy(point);
        if(load){
          const depth=-distance-v.subVectors(point,centre).dot(n);
          if(depth>0)point.addScaledVector(n,load*.039*Math.tanh(depth/.047));
        }
        if(aligned){
          const depth=-gap-v.subVectors(point,centre).dot(offset);
          if(depth>0)point.addScaledVector(offset,aligned*.019*Math.tanh(depth/.044));
        }
        // Separate the inner surfaces at the pelvis only. Both legs
        // remain free to cross further along their length.
        const x=point.x*sign;
        if(medial && x<.008){
          const dx=.008-x;
          point.x+=sign*medial*.92*(dx-.012*Math.tanh(dx/.012));
        }
        const delta=a.subVectors(point,p);
        const mm=delta.length()*1000;
        if(mm>.001){
          stats.pressed++;
          stats.peakMm=Math.max(stats.peakMm,mm);
          outward.add(delta);
          displaced+=mm*.001;
        }
      }
      if(!displaced)continue;
      // Return some of the compressed width to the free flanks.
      outward.cross(axis).normalize();
      const spread=Math.min(.05,displaced/(stride*.10));
      for(let k=0;k<stride;k++){
        const point=row[k];
        const lateral=v.subVectors(point,centre).dot(outward);
        point.addScaledVector(outward,spread*lateral);
        point.applyMatrix4(toLocal).add(hip).applyMatrix4(toBind);
        position.setXYZ(ids[i+k],point.x,point.y,point.z);
      }
      leg.dirty=true;
      position.needsUpdate=true;
    }
    return stats;
  }
  return {prepare,solve};
}
