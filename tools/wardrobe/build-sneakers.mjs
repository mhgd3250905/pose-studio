// node tools/wardrobe/build-sneakers.mjs [canonical.glb] [output.glb]
// Keep the canonical footwear binding and add a rounded gum outsole around its original contact patch.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const [input='site/model/coach-v6j.glb', output='site/model/wardrobe/low-sneakers.glb'] = process.argv.slice(2);
assert.notEqual(path.resolve(input), path.resolve(output));
const lib = s => new URL('../../site/vendor/' + s, import.meta.url).href;
registerHooks({resolve(s,c,next){return s==='three' ? {url:lib('three.module.min.js'),shortCircuit:true} : next(s,c)}});
const [T,{GLTFLoader},{MeshoptDecoder}] = await Promise.all([import(lib('three.module.min.js')),import(lib('addons/GLTFLoader.js')),import(lib('addons/meshopt_decoder.module.js'))]);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const {scene,parser} = await loader.parseAsync(new Uint8Array(fs.readFileSync(input)).buffer,'');
scene.updateMatrixWorld(true);
const source=parser.json, cfg=source.extras.jointFix.corrToe;
const parts=cfg.prims.map((pi,i)=>({pi,name:['sneaker-trim','sneaker-upper','sneaker-sole'][i],color:['#58677b','#f4f0e7','#b88a60'][i]}));
assert.deepEqual(cfg.prims,[5,6,7]); assert.equal(cfg.targets.length,2);
const meshes=new Map();scene.traverse(o=>{if(o.isSkinnedMesh) meshes.set(parser.associations.get(o).primitives,o)});
const rig=structuredClone(source.skins), bins=[], views=[], acc=[];let bytes=0;
function accessor(data,count,type,componentType,extra={},target) {
  const bufferView=views.push({buffer:0,byteOffset:bytes,byteLength:data.byteLength,...(target?{target}:{})})-1;
  const b=Buffer.from(data.buffer,data.byteOffset,data.byteLength), pad=Buffer.alloc((-b.length)&3);
  bins.push(b,pad);bytes+=b.length+pad.length;
  return acc.push({bufferView,componentType,count,type,...extra})-1;
}
const bind=await parser.getDependency('accessor',rig[0].inverseBindMatrices);
rig[0].inverseBindMatrices=accessor(bind.array,bind.count,'MAT4',5126);
const materials=parts.map(({name,color})=>({name,doubleSided:name==='sneaker-upper',
  pbrMetallicRoughness:{baseColorFactor:[...new T.Color(color).toArray(),1],metallicFactor:0,roughnessFactor:.86}}));
const primitives=[], tmp=new T.Vector3();
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
// Only the padded tongue rises above the laces in front of the ankle.
// Keep both faces of its rolled top together; the heel and sole stay foot-driven.
function tongue(p) {
  const center=1-ease((Math.abs(Math.abs(p.x)-.084)-.024)/.017);
  return center*ease((p.z+.002)/.019)*ease((p.y-.087)/.024);
}
for(const [part,{pi}] of parts.entries()) {
  const m=meshes.get(pi);assert.equal(m.material.name,'shoe');
  const g=m.geometry, a=g.attributes, count=a.position.count;
  const M=m.skeleton.bones[0].matrixWorld.clone().multiply(m.skeleton.boneInverses[0]).multiply(m.bindMatrix);
  const inv=M.clone().invert(), v=(attr,i)=>new T.Vector3().fromBufferAttribute(attr,i);
  const world=Array.from({length:count},(_,i)=>v(a.position,i).applyMatrix4(M));
  const vertices=[], normals=[], sourceIDs=[], idx=[...g.index.array];
  // Two millimetres of extra forefoot allowance also keep the new bare-foot mesh clear of the upper.
  function shell(i) {
    const p=world[i].clone(), cx=Math.sign(p.x)*.083;
    p.x=cx+(p.x-cx)*1.04;p.z=.055+(p.z-.055)*1.013;
    if (pi===6) {
      const t=tongue(world[i]);
      p.z+=.018*t;
      p.y+=.003*t;
    }
    // At grazing angles the scanned 3.2 mm grooves cast a separate ink line
    // for every row. Keep shallow relief without moving the contact plane.
    if (pi===7) p.y=.002+(p.y-.006)*.10;
    return p;
  }
  function vert(i,p,n){sourceIDs.push(i);vertices.push(...p.clone().applyMatrix4(inv).toArray());normals.push(...n.toArray());return sourceIDs.length-1}
  for(let i=0;i<count;i++)vert(i,shell(i),v(a.normal,i));
  if(pi===7) {
    const keys=world.map(p=>p.toArray().map(v=>Math.round(v*1e5)).join(',')), edges=new Map();
    for(let t=0;t<g.index.count;t+=3)for(let j=0;j<3;j++){
      const i=idx[t+j],h=idx[t+(j+1)%3],k=[keys[i],keys[h]].sort().join(':');
      const edge=edges.get(k)??{i,h,count:0};edge.count++;edges.set(k,edge);
    }
    const perimeter=[...edges.values()].filter(e=>e.count===1);
    assert.equal(perimeter.length,344,'Unexpected sole perimeter');
    // Finish the open sole with a sidewall and inward top lip. Every added vertex inherits its
    // perimeter skin weights and both high-flex correctives, including the transition at the toe.
    const average=new Map();
    for (const {i,h} of perimeter) {
      const p=shell(i),q=shell(h), n=new T.Vector3(q.z-p.z,0,p.x-q.x).normalize();
      if (n.dot(new T.Vector3((p.x+q.x)/2-Math.sign(p.x)*.083,0,(p.z+q.z)/2-.06))<0) n.negate();
      for (const key of [keys[i],keys[h]]) { if(!average.has(key))average.set(key,new T.Vector3()); average.get(key).add(n); }
    }
    for (const n of average.values()) n.normalize();
    for(const {i,h} of perimeter){
      const p=shell(i),q=shell(h), radial=new T.Vector3((p.x+q.x)/2-Math.sign(p.x)*.083,0,(p.z+q.z)/2-.06);
      const out=new T.Vector3(q.z-p.z,0,p.x-q.x).normalize();
      if(out.dot(radial)<0)out.negate();
      // The rolled white midsole extends about 4 mm past the contact patch.
      // Give the gum wall a clean overlap instead of letting the two faces cross.
      const profile=[[0,0],[.0052,.0045],[.0052,.012],[.0048,.013],[-.006,.0135]];
      for(let k=1;k<profile.length;k++){
        const [d0,y0]=profile[k-1],[d1,y1]=profile[k];
        const n=out.clone().multiplyScalar(y1-y0);n.y=d0-d1;n.normalize();
        const make=(j,pt,d,y)=>{const pos=pt.clone().addScaledVector(average.get(keys[j]),d);pos.y+=y;return vert(j,pos,n)};
        const s=make(i,p,d0,y0),e=make(h,q,d0,y0),u=make(h,q,d1,y1),t=make(i,p,d1,y1);
        const z=q.clone().sub(p).cross(out.clone().multiplyScalar(d1-d0).add(new T.Vector3(0,y1-y0,0)));
        if(z.dot(n)>0)idx.push(s,e,u,s,u,t);else idx.push(s,u,e,s,t,u);
      }
    }
  }
  const N=sourceIDs.length, min=[Infinity,Infinity,Infinity],max=min.map(()=>-Infinity);
  vertices.forEach((x,i)=>{min[i%3]=Math.min(min[i%3],x);max[i%3]=Math.max(max[i%3],x)});
  const A=(x,type='VEC3',extra={})=>accessor(Float32Array.from(x),N,type,5126,extra,34962);
  const packed=(attr,scale=1)=>Uint8Array.from(sourceIDs.flatMap(i=>[0,1,2,3].map(k=>Math.round(attr.getComponent(i,k)*scale))));
  const weights=packed(a.skinWeight,255),joints=packed(a.skinIndex);
  if(pi===6) {
    const boneIndex=name=>m.skeleton.bones.findIndex(b=>b.name===name);
    for(let i=0;i<N;i++) {
      const p=world[sourceIDs[i]], shin=Math.round(255*.59*tongue(p));
      if(!shin)continue;
      const side=p.x>0?'left':'right';
      assert.equal(joints[i*4],boneIndex(side+'Foot'));
      assert.equal(weights[i*4],255);
      joints[i*4+1]=boneIndex(side+'Shin');
      weights[i*4]=255-shin;weights[i*4+1]=shin;
    }
  }
  const toeCounts=[0,0];const toes=['leftToe','rightToe'].map(name=>m.skeleton.bones.findIndex(b=>b.name===name));
  for(let i=0;i<N;i++) {assert.equal(weights.subarray(i*4,i*4+4).reduce((n,w)=>n+w,0),255);
    for(let k=0;k<4;k++)if(weights[4*i+k]){const t=toes.indexOf(joints[4*i+k]);if(t>=0)toeCounts[t]++;}}
  assert.ok(toeCounts.every(n=>n>0));
  const attributes={POSITION:A(vertices,'VEC3',{min,max}),NORMAL:A(normals),
    JOINTS_0:accessor(joints,N,'VEC4',5121,{},34962),WEIGHTS_0:accessor(weights,N,'VEC4',5121,{normalized:true},34962),
    _REGION:A(new Float32Array(N).fill(3),'SCALAR'),_DQS:A(sourceIDs.map(i=>a._dqs.getX(i)),'SCALAR')};
  const targets=cfg.targets.map((_,k)=>{
    const attr=g.morphAttributes.position[cfg.offset+k],lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity);
    const delta=sourceIDs.flatMap(i=>{tmp.fromBufferAttribute(attr,i); const p=tmp.toArray();for(let c=0;c<3;c++){lo[c]=Math.min(lo[c],p[c]);hi[c]=Math.max(hi[c],p[c])}return p});
    return {POSITION:A(delta,'VEC3',{min:lo,max:hi})};
  });
  assert.ok(N<65536);primitives.push({attributes,indices:accessor(Uint16Array.from(idx),idx.length,'SCALAR',5123,{},34963),material:part,targets});
  console.log(parts[part].name,N+' vertices',idx.length/3+' triangles','weighted toe vertices',toeCounts.join('/'));
}
const doc={asset:{version:'2.0',generator:'Pose Studio low-top sneaker authoring'},scene:source.scene,scenes:source.scenes,nodes:source.nodes,skins:rig,
  materials,meshes:[{name:'LowTopSneakers',primitives,weights:[0,0],extras:{targetNames:cfg.targets.map(x=>x.name)}}],
  extras:{wardrobe:{id:'low-sneakers',slot:'footwear',correctives:{corrToe:{...cfg,offset:0,prims:[0,1,2]}}}},
  accessors:acc,bufferViews:views,buffers:[{byteLength:bytes}]};
const js=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((-js.length)&3,32),header=Buffer.alloc(20),bin=Buffer.alloc(8);
header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+js.length+pad.length+bytes,8);header.writeUInt32LE(js.length+pad.length,12);header.write('JSON',16);
bin.writeUInt32LE(bytes);bin.write('BIN\0',4);const data=Buffer.concat([header,js,pad,bin,...bins]);
const check=await loader.parseAsync(new Uint8Array(data).buffer,'');let checked=0;
check.scene.traverse(o=>{if(!o.isSkinnedMesh)return;assert.equal(o.morphTargetInfluences.length,2);
  assert.deepEqual(o.skeleton.boneInverses.map(b=>b.elements),meshes.get(5).skeleton.boneInverses.map(b=>b.elements));checked++});
assert.equal(checked,3);fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,data);console.log(output,bytes+' buffer bytes');
