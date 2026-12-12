// The old neck-to-head transition occupies only 25 mm. Spread rotation
// through the cervical surface, keeping the 108 shared collar vertices
// and rigid face untouched. The application and CPU probes share weights.
import { Matrix4, Vector3 } from 'three';

const smooth = t => (t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));

// Interpolate the narrow collar strip into its fixed, irregular boundary.
// The 96-to-108 transition has short edges near the clavicles. Matching the
// weight gradient there avoids driving the strip up through the neck.
function collarProfile(mesh, rest) {
  const {geometry:g,skeleton:sk}=mesh;
  const {position,skinIndex,skinWeight}=g.attributes;
  const bind=rest.clone().multiply(sk.boneInverses[sk.bones.findIndex(b=>b.name==='pelvis')])
    .multiply(mesh.bindMatrix);
  const p=new Vector3(), points=new Map(), ix=g.index.array;
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    if(p.y<1.432 || Math.abs(p.x)>.11) continue;
    const ids=[0,1,2,3].map(k=>skinIndex.getComponent(i,k));
    const weights=[0,1,2,3].map(k=>skinWeight.getComponent(i,k));
    points.set(i,{i,p:p.clone(),ids,weights,edges:new Set(),faces:0});
  }
  for(let i=0;i<ix.length;i+=3) for(let j=0;j<3;j++) {
    const n=points.get(ix[i+j]);
    if(n) {
      n.edges.add(ix[i+(j+1)%3]).add(ix[i+(j+2)%3]);
      n.faces++;
    }
  }
  const rim=[...points.values()].filter(n=>n.edges.size>n.faces);
  const work=[];
  for(const n of points.values()) {
    if(n.edges.size>n.faces) continue;
    let nearest=Infinity, total=0;
    const boundary=new Float64Array(sk.bones.length);
    for(const q of rim) {
      const d=n.p.distanceToSquared(q.p);
      if(d>.024**2) continue;
      nearest=Math.min(nearest,d);
      const w=Math.exp(-d/.006**2);
      total+=w;
      for(let k=0;k<4;k++) boundary[q.ids[k]]+=w*q.weights[k];
    }
    if(!total) continue;
    const t=smooth(1-Math.sqrt(nearest)/.022);
    if(!t) continue;
    const field=boundary.map(x=>t*x/total);
    for(let k=0;k<4;k++) field[n.ids[k]]+=(1-t)*n.weights[k];
    const ids=Array.from(field.keys()).sort((a,b)=>field[b]-field[a]).slice(0,4);
    const sum=ids.reduce((acc,i)=>acc+field[i],0);
    work.push({n,ids,weights:ids.map(i=>field[i]/sum)});
  }
  return enabled=>{
    for(const {n,ids,weights} of work) {
      skinIndex.setXYZW(n.i,...(enabled?ids:n.ids));
      skinWeight.setXYZW(n.i,...(enabled?weights:n.weights));
    }
    skinIndex.needsUpdate=skinWeight.needsUpdate=true;
  };
}

export function createNeckTissue({bones,skinned}) {
  const [mesh,body]=skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline);
  const collar=collarProfile(body,bones.pelvis.matrixWorld);
  const {geometry:g,skeleton:sk}=mesh;
  const {position,skinIndex,skinWeight,dqsW}=g.attributes;
  const bind=new Matrix4().multiplyMatrices(bones.pelvis.matrixWorld,
    sk.boneInverses[sk.bones.indexOf(bones.pelvis)]).multiply(mesh.bindMatrix);
  const p=new Vector3(), ids=sk.bones.map(b=>b.name), head=ids.indexOf('head'), neck=ids.indexOf('neck');
  const nodes=[];
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(bind);
    if(p.y<1.473 || p.y>1.537) continue;
    const front=Math.max(0,p.z-.060);
    const fraction=smooth((p.y-1.473+front)/.064);
    const indices=[skinIndex.getX(i),skinIndex.getY(i),skinIndex.getZ(i),skinIndex.getW(i)];
    const weights=[skinWeight.getX(i),skinWeight.getY(i),skinWeight.getZ(i),skinWeight.getW(i)];
    if(indices.some((id,k)=>weights[k]>0 && id!==head && id!==neck)) continue;
    nodes.push({i,indices,weights,fraction,dq:dqsW.getX(i)});
  }
  let applied=false;
  function setEnabled(value) {
    if(value===applied) return;
    collar(value);
    for(const {i,indices,weights,fraction,dq} of nodes) {
      if(value) {
        skinIndex.setXYZW(i,neck,head,0,0);
        skinWeight.setXYZW(i,1-fraction,fraction,0,0);
        dqsW.setX(i,.9);
      } else {
        skinIndex.setXYZW(i,...indices);
        skinWeight.setXYZW(i,...weights);
        dqsW.setX(i,dq);
      }
    }
    skinIndex.needsUpdate=skinWeight.needsUpdate=dqsW.needsUpdate=true;
    applied=value;
  }
  function update(){setEnabled(true);}
  return {setEnabled,update,get report(){return {vertices:applied?nodes.length:0};}};
}
