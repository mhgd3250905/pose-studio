import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
import { weld } from '../lib/isect.mjs';
const g = await readGlb(process.argv[2]); const R = rig(g); const P = meshData(g);
for (const pi of [1,2]) { const p=P[pi]; const X=restPos(R,p); const n=p.pos.n; const Wd=weld(X,n); const nu=Math.max(...Wd)+1; const I=p.idx.arr;
 const E=new Map(); for(let t=0;t<I.length;t+=3)for(let e=0;e<3;e++){const a=Wd[I[t+e]],b=Wd[I[t+(e+1)%3]];const k=a<b?a*1e7+b:b*1e7+a;E.set(k,(E.get(k)||0)+1);}
 let bnd=0,nm=0; const bv=new Set(); for(const [k,c] of E){if(c===1){bnd++;bv.add(Math.floor(k/1e7));bv.add(k%1e7)} if(c>2)nm++;}
 // boundary vertices y histogram
 const rep=new Map(); for(let i=0;i<n;i++) rep.set(Wd[i],i); const ys=[...bv].map(w=>{const i=rep.get(w);return [X[3*i],X[3*i+1],X[3*i+2]]});
 const H={}; for(const [x,y,z] of ys){const k=(Math.round(y*50)/50).toFixed(2);H[k]=(H[k]||0)+1}
 console.log('prim',pi,'n',n,'welded',nu,'tris',I.length/3,'bndEdges',bnd,'nonmanifold',nm,'bnd y hist',JSON.stringify(H));
 // reg attr values
 if(p.reg){const C={};for(let i=0;i<n;i++){const v=p.reg.arr[i*p.reg.k];C[v]=(C[v]||0)+1}console.log(' reg',JSON.stringify(C).slice(0,300), 'k',p.reg.k);}
}
