import { loadModel } from '../../elbow-e1/lib/rig.mjs';
const M = await loadModel(process.argv[2]);
console.log(M.R.names.length, M.R.names.join(' '));
console.log(JSON.stringify(M.jf.helpers.map(h=>[h.name,h.parent,h.src,h.f,h.x,h.ad])));
console.log(Object.keys(M.jf));
for (const n of ['leftScapula','leftUpperArm','leftForearm','leftHand','rightUpperArm','rightForearm']) console.log(n, M.restW[n].toArray().map(x=>x.toFixed(4)));
const NM = Object.fromEntries(M.R.names.map((n,b)=>[n,b]));
for (const p of M.P) { // per prim: count verts with upperArm weight, slots used
  const ua = [NM.leftUpperArm, NM.rightUpperArm]; let nu=0, full=0, hist=[0,0,0,0,0]; const infl = {};
  for (let i=0;i<p.pos.n;i++){ let has=false, used=0; for(let c=0;c<4;c++){const w=p.W.arr[4*i+c]; if(w>0){used++; if(ua.includes(p.J.arr[4*i+c])) has=true;}} if(has){nu++; hist[used]++; for(let c=0;c<4;c++){const w=p.W.arr[4*i+c]; if(w>0){const nm=M.R.names[p.J.arr[4*i+c]]; infl[nm]=(infl[nm]||0)+1;}}}}
  console.log('prim',p.pi,p.mat,p.pos.n,'UA verts',nu,'slots',hist.join('/'), JSON.stringify(infl));
}
console.log(JSON.stringify(M.g.json.meshes.length), M.g.json.skins.length, M.g.json.meshes[0].primitives.length, JSON.stringify(M.g.json.nodes.filter(n=>n.mesh!=null||n.skin!=null).map(n=>[n.name,n.mesh,n.skin])));
