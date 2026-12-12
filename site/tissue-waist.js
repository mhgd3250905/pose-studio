// A folded lower-spine surface can turn inside out before the volume
// pass. Diffuse the displacement, not the surface, over compressed rings.
import { Matrix3, Matrix4, Vector3, Quaternion } from 'three';
const ramp=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t));
const clear=()=>({folded:0,maxMm:0});

export function createWaistTissue({bones,skinned,segments,hipPlane}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh, pos=g.attributes.position;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,
    sk.boneInverses[sk.bones.indexOf(bones.pelvis)]).multiply(mesh.bindMatrix);
  const temp=new Vector3(), nodes=[], lookup=new Map(), moved=[];
  const {skinIndex,skinWeight}=g.attributes;
  const hipSide=hipPlane&&sk.bones.map(b=>/^(left|right)(HipBlend[0-9]+|Thigh)$/.test(b.name)
    ? +b.name.startsWith('right') : -1);
  const [begin,end] = segments?.pelvis ?? [0,pos.count];
  for(let id=begin;id<end;id++) {
    const {y,z}=temp.fromBufferAttribute(pos,id).applyMatrix4(bind);
    if(y<.815||y>1.18) continue;
    const i=nodes.length;
    lookup.set(id,i);
    const leg=[0,0];
    if(hipSide)for(let j=0;j<4;j++){
      const index=hipSide[skinIndex.getComponent(id,j)];
      if(index>=0)leg[index]+=skinWeight.getComponent(id,j);
    }
    nodes.push({id,i,leg,p:new Vector3(),rest:temp.clone(),adj:new Set(),saved:new Vector3(),
      mobility:ramp((y-.815)/.066)*ramp((1.18-y)/.075)*
        (1-ramp((z+.015)/.065)*ramp((.977-y)/.074))});
  }
  const ix=g.index.array, faces=[];
  const a=new Vector3(),b=new Vector3(),c=new Vector3();
  for(let f=0;f<ix.length;f+=3){
    const i=lookup.get(ix[f]),j=lookup.get(ix[f+1]),k=lookup.get(ix[f+2]);
    if(i==null||j==null||k==null) continue;
    const A=nodes[i], B=nodes[j], C=nodes[k];
    A.adj.add(j).add(k);B.adj.add(k).add(i);C.adj.add(i).add(j);
    const normal=a.subVectors(B.rest,A.rest).cross(b.subVectors(C.rest,A.rest)).clone();
    faces.push({A,B,C,normal:normal.divideScalar(Math.max(1e-16,normal.lengthSq()))});
  }
  const n=nodes.length, adj=[],first=new Uint32Array(n+1);
  for(const node of nodes) {
    first[node.i]=adj.length;
    for(const j of node.adj)adj.push(j);
  }
  first[n]=adj.length;
  const offsets=new Uint32Array(adj), centre=new Vector3(),q=new Quaternion(),invQ=new Quaternion();
  const origin=new Vector3(), inv=new Matrix3();
  const init=new Float64Array(4*n), buffer1=init.slice(),buffer2=init.slice();
  let report=clear();
  function restore() {
    if(!moved.length) return;
    for(const {id,saved} of moved)pos.setXYZ(id,saved.x,saved.y,saved.z);
    pos.needsUpdate=true;
    moved.length=0;
  }
  function update() {
    report=clear();
    if(['leftThigh','rightThigh','spineLower','spineUpper'].every(k=>Math.abs(bones[k].quaternion.w)>.98)) return;
    bones.pelvis.getWorldPosition(centre);bones.pelvis.getWorldQuaternion(q);
    invQ.copy(q).invert();
    // The waist uses a pelvis-space reference normal. On the moving
    // flank this would mistake a normal rotating with the leg for a fold.
    // Hand that part of the skin to the thigh's moving contact frame.
    const left=bones.leftThigh.outward||0,right=bones.rightThigh.outward||0;
    for(const node of nodes) {
      const {p,id,i,rest,leg}=node;
      node.waist=Math.max(0,1-left*leg[0]-right*leg[1]);
      mesh.getVertexPosition(id,p).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(invQ);
      temp.subVectors(p,rest).toArray(init,4*i);
      init[4*i+3]=0;
    }
    for(const {A,B,C,normal} of faces) {
      const jac=a.subVectors(B.p,A.p).cross(b.subVectors(C.p,A.p)).dot(normal);
      if(jac>.24 || !(A.mobility || B.mobility || C.mobility)) continue;
      report.folded++;
      const load=ramp((.24-jac)/.3);
      for(const {i,waist} of [A,B,C]) init[4*i+3]=Math.max(init[4*i+3],load*waist);
    }
    if(!report.folded) return;
    let src=buffer1,dst=buffer2;
    src.set(init);
    for(let iter=0;iter<66;iter++){
      for(let i=0;i<n;i++) {
        const base=4*i, start=first[i], end=first[i+1];
        let x=0,y=0,z=0,pressure=0;
        for(let j=start;j<end;j++) {
          const t=4*offsets[j];
          x+=src[t];y+=src[t+1];z+=src[t+2];pressure+=src[t+3];
        }
        const s=.86/(end-start);
        dst[base]=.14*src[base]+s*x;
        dst[base+1]=.14*src[base+1]+s*y;
        dst[base+2]=.14*src[base+2]+s*z;
        dst[base+3]=(1-.86)*src[base+3]+s*pressure;
      }
      const swap=dst;dst=src;src=swap;
    }
    for(const node of nodes) {
      const {i,id,mobility,saved}=node,h=i*4;
      const t=mobility*node.waist*ramp(src[h+3]*21);
      if(!t) continue;
      temp.set(src[h]-init[h],src[h+1]-init[h+1],src[h+2]-init[h+2]).multiplyScalar(t).applyQuaternion(q);
      if(temp.lengthSq()<1e-12) continue;
      report.maxMm=Math.max(report.maxMm,temp.length()*1000);
      saved.fromBufferAttribute(pos,id);
      mesh.applyBoneTransform(id,origin.set(0,0,0)).applyMatrix4(mesh.matrixWorld);
      a.set(1,0,0);b.set(0,1,0);c.set(0,0,1);
      for(const axis of [a,b,c]) mesh.applyBoneTransform(id,axis).applyMatrix4(mesh.matrixWorld).sub(origin);
      inv.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z);
      if(Math.abs(inv.determinant())<1e-8) continue;
      temp.applyMatrix3(inv.invert()).add(saved);
      pos.setXYZ(id,temp.x,temp.y,temp.z);
      moved.push(node);
    }
    if(moved.length) pos.needsUpdate=true;
  }
  function setEnabled(){restore();report=clear();}
  return {restore,update,setEnabled,get report(){return report;}};
}
