// The two thighs share a saddle of skin. Treat its edges as unilateral
// stretch constraints: broad extension is free, concentrated stretch is
// shared with the next rings. All computations use the posed surface in m.
import { Vector3, Matrix3, Matrix4 } from 'three';

const ramp = x => (x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
const stats = () => ({strained:0, before:1, after:1, maxMm:0, reoriented:0});

export function createHipTissue({bones,skinned}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh, pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const tmp=new Vector3(), nodes=[], byID=new Map();
  for(let i=0;i<pos.count;i++) {
    tmp.fromBufferAttribute(pos,i).applyMatrix4(bind);
    const {x,y,z}=tmp;
    if(y<.698 || y>1.032 || Math.abs(x)>.120) continue;
    const edge=ramp((.12-Math.abs(x))/.038)*ramp((1.032-y)/.032);
    const rear=edge*ramp((.033-z)/.046)*ramp((y-.735)/.04);
    const saddle=edge*ramp((y-.698)/.055)*ramp((.997-y)/.058);
    const arch=ramp((.055-Math.abs(x))/.037)*ramp((y-.722)/.051)*ramp((.925-y)/.051);
    const front=arch*ramp((z+.020)/.061);
    const node={id:i,mobility:0,rear,saddle,arch,front,den:0,near:[],rest:tmp.clone(),source:new Vector3(),
      base:new Vector3(),p:new Vector3(),delta:new Vector3(),active:false};
    byID.set(i,node);
    nodes.push(node);
  }
  const edges=[], seen=new Set(), index=g.index.array, inner=[];
  for(let f=0;f<index.length;f+=3) for(let k=0;k<3;k++) {
    const a=byID.get(index[f+k]),b=byID.get(index[f+(k+1)%3]);
    if(!a || !b) continue;
    const key=Math.min(a.id,b.id)*pos.count+Math.max(a.id,b.id);
    if(seen.has(key)) continue;
    seen.add(key);
    const length=a.rest.distanceTo(b.rest);
    if(length>.0005) {
      edges.push({a,b,length});
      if(a.rear || b.rear) a.inRear=b.inRear=true;
      const w=1/Math.sqrt(length);
      if(a.arch) { a.near.push({other:b,w}); a.den+=w; }
      if(b.arch) { b.near.push({other:a,w}); b.den+=w; }
    }
  }
  const x=new Vector3(),y=new Vector3(),z=new Vector3(),inv=new Matrix3();
  // The paired medial walls of the thighs approach the shared arch from
  // opposite sides. Only constrain faces which initially face inward.
  for(let f=0;f<index.length;f+=3) {
    const a=byID.get(index[f]),b=byID.get(index[f+1]),c=byID.get(index[f+2]);
    if(!a || !b || !c) continue;
    tmp.copy(a.rest).add(b.rest).add(c.rest).multiplyScalar(1/3);
    if(Math.abs(tmp.x)>.038 || tmp.y>.850 || tmp.z<0) continue;
    x.subVectors(b.rest,a.rest).cross(y.subVectors(c.rest,a.rest));
    if(x.x*tmp.x>=0 || Math.abs(x.x)<.42*x.length()) continue;
    inner.push({a,b,c,sign:Math.sign(x.x),target:Math.abs(x.x)*.12});
  }
  const axis=new Vector3(),nrm=new Vector3(),origin=new Vector3();
  const medial=nodes.filter(n=>n.den);
  let report=stats(),dirty=false;
  function restore() {
    if(!dirty) return;
    for(const n of nodes) if(n.active) {
      pos.setXYZ(n.id,n.source.x,n.source.y,n.source.z);
      n.active=false;
    }
    pos.needsUpdate=true;
    dirty=false;
  }
  function update() {
    report=stats();
    if(Math.abs(bones.leftThigh.quaternion.w)>.99 && Math.abs(bones.rightThigh.quaternion.w)>.99) return;
    bones.pelvis.updateWorldMatrix(true,true);
    // Measure relative forward swing in the pelvis frame. Symmetric
    // squats keep their existing rear-hip response. Diverging thighs
    // share strain over the front as well as the rear of the saddle.
    x.set(0,-1,0).applyQuaternion(bones.leftThigh.quaternion);
    y.set(0,-1,0).applyQuaternion(bones.rightThigh.quaternion);
    const swing=ramp((Math.abs(x.z-y.z)-.15)/.72);
    const twist=Math.max(Math.abs(z.set(1,0,0).applyQuaternion(bones.leftThigh.quaternion).z),
      Math.abs(z.set(1,0,0).applyQuaternion(bones.rightThigh.quaternion).z));
    // The pelvis X axis also rotates into Z during an oblique lift. A
    // large Z component alone cannot distinguish this from an axial roll.
    const lateral=Math.max(bones.leftThigh.outward||0,bones.rightThigh.outward||0);
    const spread=ramp((Math.max(x.x,-y.x)-.40)/.42)*Math.max(lateral,1-ramp((twist-.44)/.32))*
      ramp((Math.abs(x.y-y.y)+Math.abs(x.z-y.z)-.25)/.50);
    const heightDiff=x.y-y.y;
    // When both thighs point forward but one rolls higher than the other,
    // shear travels around the back of the arch too. Equal-height squats
    // are unloaded. The over-relaxation coefficient stays below two.
    const turn=ramp((x.z+y.z-.82)/.35)*ramp((Math.abs(heightDiff)-.09)/.22);
    const compression=ramp((x.z+y.z-1.2)/.45);
    const split=Math.max(swing,spread,turn);
    const capacity=.006+.021*split+.018*Math.max(spread,turn)+.015*turn*compression;
    axis.setFromMatrixColumn(bones.pelvis.matrixWorld,0).normalize();
    for(const n of nodes) {
      n.mobility=n.rear+(n.saddle-n.rear)*split;
      if(!split && !n.inRear) continue;
      n.source.fromBufferAttribute(pos,n.id);
      mesh.getVertexPosition(n.id,n.base).applyMatrix4(mesh.matrixWorld);
      n.p.copy(n.base);
    }
    // Symmetric Jacobi updates remove edge-order bias at the centreline.
    const passes=split ? 20 : 12;
    for(let pass=0;pass<passes;pass++) {
      for(const n of nodes) n.delta.set(0,0,0);
      for(const {a,b,length} of edges) {
        if(!(a.mobility || b.mobility)) continue;
        tmp.subVectors(a.p,b.p);
        const d=tmp.length(), ratio=d/length;
        if(!pass) report.before=Math.max(report.before,ratio);
        if(ratio<=1.46) continue;
        if(!pass) report.strained++;
        const gain=pass<12 ? .32 : .24*split;
        const shift=gain*(1-1.46/ratio)/(a.mobility+b.mobility+.18);
        a.delta.addScaledVector(tmp,-a.mobility*shift);
        b.delta.addScaledVector(tmp,b.mobility*shift);
      }
      if(!report.strained) return;
      // When one thigh opens laterally the medial surface turns with it
      // and is no longer a graph over the pelvis sagittal plane. Spread
      // the tensile load along the arch itself, weighting the shorter
      // edges more heavily. Alternate sweep order to keep the sides equal.
      if(!pass && (spread || turn)) {
        const shear=(.58+.78*compression)*turn;
        for(let iter=0;iter<36;iter++) for(let j=0;j<medial.length;j++) {
          const n=medial[iter%2?j:medial.length-1-j];
          tmp.set(0,0,0);
          for(const {other,w} of n.near) tmp.addScaledVector(other.p,w);
          n.p.lerp(tmp.multiplyScalar(1/n.den),1.11*Math.max(spread*n.front,shear*n.arch));
        }
        continue;
      }
      for(const n of nodes) {
        if(n.mobility) n.p.add(n.delta).sub(n.base).clampLength(0,capacity*n.mobility).add(n.base);
      }
      // Length alone does not distinguish a stretched sheet from a fold
      // turned inside out. Project the signed area on the sagittal plane;
      // the three area gradients share the smallest corrective movement.
      if(split && spread<1) for(const {a,b,c,sign,target} of inner) {
        const active=split*(1-spread)*(1-turn)*ramp(-sign*heightDiff/.25);
        if(!active) continue;
        nrm.copy(axis).multiplyScalar(sign);
        const area=x.subVectors(b.p,a.p).cross(y.subVectors(c.p,a.p)).dot(nrm);
        if(area>=target) continue;
        if(!pass) report.reoriented++;
        x.subVectors(b.p,c.p).cross(nrm);
        y.subVectors(c.p,a.p).cross(nrm);
        z.subVectors(a.p,b.p).cross(nrm);
        const denom=a.mobility*x.lengthSq()+b.mobility*y.lengthSq()+c.mobility*z.lengthSq();
        const shift=active*(target-area)/(denom+1e-9);
        a.p.addScaledVector(x,shift*a.mobility);
        b.p.addScaledVector(y,shift*b.mobility);
        c.p.addScaledVector(z,shift*c.mobility);
      }
    }
    for(const {a,b,length} of edges) if(a.mobility || b.mobility) {
      report.after=Math.max(report.after,a.p.distanceTo(b.p)/length);
    }
    // The vertex transform for a fixed pose is affine, including the DQS
    // blend. Only invert it at the vertices which actually moved.
    for(const n of nodes) {
      if(!n.mobility) continue;
      const d=n.p.distanceTo(n.base);
      if(d<1e-7) continue;
      report.maxMm=Math.max(report.maxMm,d*1000);
      // Subtract the transformed origin, not a morphed vertex position.
      mesh.applyBoneTransform(n.id,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
      x.set(1,0,0); y.set(0,1,0); z.set(0,0,1);
      for(const v of [x,y,z]) {
        mesh.applyBoneTransform(n.id,v).applyMatrix4(mesh.matrixWorld).sub(origin);
      }
      inv.set(x.x,y.x,z.x,x.y,y.y,z.y,x.z,y.z,z.z);
      if(Math.abs(inv.determinant())<1e-7) continue;
      tmp.subVectors(n.p,n.base).applyMatrix3(inv.invert()).add(n.source);
      pos.setXYZ(n.id,tmp.x,tmp.y,tmp.z);
      n.active=dirty=true;
    }
    if(dirty) pos.needsUpdate=true;
  }
  function setEnabled() { restore(); report=stats(); }
  return {restore,update,setEnabled,get report(){return report;}};
}
