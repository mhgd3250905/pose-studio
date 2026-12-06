import { loadModel } from '../../spine-twist/lib/rig.mjs';
const M = await loadModel(process.argv[2]);
const mats = M.g.json.meshes[0].primitives.map(p=>M.g.json.materials?.[p.material]?.name);
for (const p of M.P) { const X=p.X,n=p.pos.n; const mn=[9,9,9],mx=[-9,-9,-9]; for(let i=0;i<n;i++)for(let c=0;c<3;c++){mn[c]=Math.min(mn[c],X[3*i+c]);mx[c]=Math.max(mx[c],X[3*i+c]);}
 const ws={}; for(let i=0;i<n;i++)for(let c=0;c<4;c++){const w=p.W.arr[4*i+c]; if(w) ws[M.R.names[p.J.arr[4*i+c]]]=(ws[M.R.names[p.J.arr[4*i+c]]]||0)+w;}
 const top=Object.entries(ws).sort((a,b)=>b[1]-a[1]).slice(0,40).map(([k,v])=>k.replace(/^left/,'L').replace(/^right/,'R')+':'+v.toFixed(0)).join(' ');
 console.log(p.pi, mats[p.pi], n, 'bbox', mn.map(v=>v.toFixed(2)), mx.map(v=>v.toFixed(2)), '\n   ', top); }
