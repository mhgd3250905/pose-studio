import { readFileSync } from 'node:fs';
import { HAIR_STYLE_IDS } from '../site/hair-catalog.js';

// The shipped v5 bundle has one independent, non-skinned mesh per haircut.
// Keep the original typed attribute bytes (including outline/groom data).
export function hairModel(style) {
  if (style==='none' || !HAIR_STYLE_IDS.includes(style)) return null;
  const source=readFileSync(new URL('../site/model/hair-v5.glb',import.meta.url));
  const end=20+source.readUInt32LE(12);
  const doc=JSON.parse(source.toString('utf8',20,end));
  const node=doc.nodes.find(n=>n.name==='hair_'+style);
  if (!node) return null;
  const mesh=doc.meshes[node.mesh];
  const chunks=[], accessors=[], bufferViews=[], mapped=new Map();
  let length=0;
  function include(index) {
    if (mapped.has(index)) return mapped.get(index);
    const a=doc.accessors[index], v=doc.bufferViews[a.bufferView];
    const offset=end+8+(v.byteOffset??0);
    chunks.push(source.subarray(offset,offset+v.byteLength));
    const bufferView=bufferViews.push({...v,byteOffset:length})-1;
    const padding=(4-v.byteLength%4)%4;
    length+=v.byteLength+padding;
    if (padding) chunks.push(Buffer.alloc(padding));
    mapped.set(index,accessors.push({...a,bufferView})-1);
    return mapped.get(index);
  }
  for (const p of mesh.primitives) {
    for (const k in p.attributes) p.attributes[k]=include(p.attributes[k]);
    if (p.indices!==undefined) p.indices=include(p.indices);
  }
  const info=JSON.stringify({...doc,scene:0,scenes:[{nodes:[0]}],nodes:[{...node,mesh:0}],
    meshes:[mesh],accessors,bufferViews,buffers:[{byteLength:length}]});
  const json=Buffer.from(info+' '.repeat((4-Buffer.byteLength(info)%4)%4));
  const header=Buffer.alloc(20), bin=Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+json.length+length,8);
  header.writeUInt32LE(json.length,12);
  header.write('JSON',16);
  bin.writeUInt32LE(length);
  bin.write('BIN',4);
  return Buffer.concat([header,json,bin,...chunks]);
}
