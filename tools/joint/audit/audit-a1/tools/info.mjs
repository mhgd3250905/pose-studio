import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]);
console.log(M.R.names.join(' '));
console.log(M.P.map((p,i)=>i+':'+p.pos.n+'v/'+(p.idx.arr.length/3)+'t'+' '+(M.g.json.meshes[0].primitives[i].material)).join(' | '));
console.log(Object.keys(M.jf||{}));
for (const n of ['pelvis','neck','head','leftUpperArm','leftForearm','leftHand','leftThigh','leftShin','leftFoot','spineLower','spineUpper','torso']) console.log(n, M.restW[n]?.toArray().map(v=>v.toFixed(3)));
