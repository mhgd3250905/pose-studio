import { readGlb, meshData, rig, restPos, acc } from './glb.mjs';
const g = await readGlb(process.argv[2]); const J=g.json;
console.log('nodes', J.nodes.length, 'meshes', J.meshes.length, 'skins', J.skins.length, 'ext', J.extensionsUsed);
const R=rig(g); console.log(R.names.join(','));
console.log('rest', JSON.stringify(Object.fromEntries(R.names.slice(0,21).map((n,i)=>[n,R.rest[i].map(x=>+x.toFixed(4))]))));
console.log('ibm0', Array.from(R.ibm.slice(0,16)).map(x=>+x.toFixed(4)));
J.meshes.forEach((m,mi)=>m.primitives.forEach((p,pi)=>{const a=J.accessors[p.attributes.POSITION];console.log(mi,pi,J.materials[p.material]?.name,Object.keys(p.attributes).join('|'),a.count,a.componentType,a.normalized,a.min,a.max, 'idx',J.accessors[p.indices].count)}));
console.log(JSON.stringify(J.nodes.filter(n=>n.mesh!=null||n.skin!=null)));
console.log(JSON.stringify(J.extras||{}).slice(0,600));
