// Next 03 slides the skin around the femur after skinning. The lighting and
// outline normals still inherit the original roll. Measure the final surface
// locally and undo the normal transform that the vertex shader will apply.
import { Matrix3, Matrix4, Vector3 } from 'three';

const vec=()=>new Vector3();
const smooth=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t));

export function createRollNormals({bones,skinned}) {
  const mesh=skinned.filter(m=>!m.userData.wardrobe&&!m.userData.__outline)[1];
  const {geometry:g,skeleton:sk}=mesh;
  const {position,skinIndex,skinWeight,normal,toonN}=g.attributes;
  const attrs=toonN&&toonN!==normal ? [normal,toonN] : [normal];
  const bind=bones.pelvis.matrixWorld.clone().multiply(sk.boneInverses[sk.bones.indexOf(bones.pelvis)])
    .multiply(mesh.bindMatrix);
  const p=vec(),a=vec(),b=vec(),nodes=[],ix=g.index.array;
  const side=sk.bones.map(bone=>/^(left|right)(Thigh|HipBlend\d+)$/.test(bone.name)
    ? +bone.name.startsWith('right') : -1);
  // Use the actual influences across the shared saddle. Keep one ring of
  // read-only neighbours so the fade at either end has a full normal fan.
  for(let id=0;id<position.count;id++) {
    const y=p.fromBufferAttribute(position,id).applyMatrix4(bind).y;
    const fade=smooth((y-.585)/.070)*smooth((.97-y)/.105);
    const trunk=smooth((y-.705)/.065)*smooth((1.44-y)/.055)*smooth((.22-Math.abs(p.x))/.035);
    if(!fade && !trunk)continue;
    const w=[0,0,trunk];
    for(let k=0;k<4;k++){
      const s=side[skinIndex.getComponent(id,k)];
      if(s>=0)w[s]+=skinWeight.getComponent(id,k)*fade;
    }
    const mask=(w[0]>0?1:0)|(w[1]>0?2:0)|(trunk?4:0);
    if(mask)nodes[id]={id,mask,w,p:vec(),n:vec(),saved:attrs.map(vec)};
  }
  // Stencils 1–3 cover the left, right or both thighs. Stencil 4 also
  // includes the spine. Visit each shared triangle just once.
  const patches=[null,[],[],[],[]];
  for(let i=0;i<ix.length;i+=3) {
    const mask=nodes[ix[i]]?.mask|nodes[ix[i+1]]?.mask|nodes[ix[i+2]]?.mask;
    if(!mask)continue;
    for(let k=i;k<i+3;k++) {
      const id=ix[k];
      const node=nodes[id]??={id,mask:0,p:vec(),n:vec()};
      for(let j=1;j<=3;j++)if(j&mask)patches[j].push(node);
      patches[4].push(node);
    }
  }
  const regions=patches.map(faces=>faces&&({faces,patch:[...new Set(faces)]}));
  // During playback only the exposed skin contributes to the frame. Preserve
  // each visible vertex's full triangle fan, including covered neighbours.
  let maskIndex, maskVersion, exposed;
  const visibleRegions=[];
  function playbackRegion(region) {
    if(g.index.array===ix)return regions[region];
    if(maskIndex!==g.index || maskVersion!==g.index.version) {
      maskIndex=g.index; maskVersion=g.index.version;
      exposed=new Uint8Array(position.count);
      const start=g.drawRange.start,end=Math.min(maskIndex.count,start+g.drawRange.count);
      for(let k=start;k<end;k++)exposed[maskIndex.array[k]]=1;
      visibleRegions.length=0;
    }
    if(visibleRegions[region])return visibleRegions[region];
    const all=regions[region].faces, faces=[];
    for(let i=0;i<all.length;i+=3) {
      const a=all[i], b=all[i+1], c=all[i+2];
      if(exposed[a.id] || exposed[b.id] || exposed[c.id])faces.push(a,b,c);
    }
    return visibleRegions[region]={faces,patch:[...new Set(faces)]};
  }

  const matrix=new Matrix4(),linear=sk.bones.map(()=>new Matrix3()),inv=new Matrix3();
  const moved=[];
  function restore() {
    if(!moved.length)return;
    for(const {id,saved} of moved)for(let j=0;j<attrs.length;j++){
      const v=saved[j];
      attrs[j].setXYZ(id,v.x,v.y,v.z);
    }
    for(const attr of attrs)attr.needsUpdate=true;
    moved.length=0;
  }
  function update(turns,bend=0,playback=false) {
    restore();
    const mask=(turns[0]>0?1:0)|(turns[1]>0?2:0)|(bend?4:0);
    if(!mask)return;
    const region=bend?4:mask;
    const {faces,patch}=playback?playbackRegion(region):regions[region];
    if(!patch.length)return;
    for(const node of patch) {
      mesh.getVertexPosition(node.id,node.p);
      node.n.setScalar(0);
    }
    for(let i=0;i<faces.length;i+=3){
      const u=faces[i],v=faces[i+1],w=faces[i+2];
      a.subVectors(v.p,u.p).cross(b.subVectors(w.p,u.p));
      u.n.add(a);v.n.add(a);w.n.add(a);
    }
    for(let i=0;i<linear.length;i++){
      matrix.multiplyMatrices(mesh.bindMatrixInverse,sk.bones[i].matrixWorld)
        .multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix);
      linear[i].setFromMatrix4(matrix);
    }
    for(const node of patch) {
      if(!(node.mask&mask)||node.n.lengthSq()<1e-22)continue;
      const {id,n,w,saved}=node;
      const active=Math.max(w[2]*bend,Math.min(1,w[0]*turns[0]+w[1]*turns[1]));
      // Three's skinnormal_vertex transforms vectors directly. Reversing
      // its weighted linear map leaves the small DQS blend to the shader.
      const m=inv.elements;
      m.fill(0);
      for(let k=0;k<4;k++){
        const weight=skinWeight.getComponent(id,k);
        if(!weight)continue;
        const e=linear[skinIndex.getComponent(id,k)].elements;
        for(let j=0;j<9;j++)m[j]+=weight*e[j];
      }
      if(Math.abs(inv.determinant())<.01)continue;
      n.applyMatrix3(inv.invert()).normalize();
      for(let j=0;j<attrs.length;j++){
        saved[j].fromBufferAttribute(attrs[j],id);
        p.lerpVectors(saved[j],n,active);
        if(p.lengthSq()<1e-12)p.copy(n);
        else p.normalize();
        attrs[j].setXYZ(id,p.x,p.y,p.z);
      }
      moved.push(node);
    }
    if(moved.length)for(const attr of attrs)attr.needsUpdate=true;
  }
  return {restore,update};
}
