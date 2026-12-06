import fs from 'node:fs';
const b=fs.readFileSync(process.argv[2]);const jl=b.readUInt32LE(12);const J=JSON.parse(b.subarray(20,20+jl).toString());
const pr=J.meshes[0].primitives[1];
for(const [k,ai] of Object.entries(pr.attributes)){const a=J.accessors[ai];const bv=J.bufferViews[a.bufferView];console.log(k,'acc',ai,'ct',a.componentType,a.type,'norm',a.normalized,'bv',a.bufferView,'bo',a.byteOffset||0,'stride',bv.byteStride,'meshopt',JSON.stringify({...bv.extensions?.EXT_meshopt_compression,byteOffset:undefined,byteLength:undefined}));}
const users={};J.accessors.forEach((a,i)=>{(users[a.bufferView]=users[a.bufferView]||[]).push(i)});
console.log('pos view users',users[J.accessors[pr.attributes.POSITION].bufferView], 'nrm view users',users[J.accessors[pr.attributes.NORMAL].bufferView]);
const t0=pr.targets[0].POSITION;console.log('target0',JSON.stringify(J.accessors[t0]).slice(0,300));
const sk=J.skins[0];const ibm=J.accessors[sk.inverseBindMatrices];console.log('ibm',JSON.stringify(ibm).slice(0,200));
