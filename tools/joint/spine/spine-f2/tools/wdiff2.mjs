// 脊柱姿势下的「有效权重」比较：P(pelvis+腿+髋辅助) L U T(torso+肩胛+肩辅助+上臂...) N(neck/head)
import { loadModel } from '../lib/rig.mjs';
const A = await loadModel('site/model/coach-v6j.glb'), B = await loadModel(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
const grp = n => n==='spineLower'?'L':n==='spineUpper'?'U':(n==='neck'||n==='head')?'N':/pelvis|Thigh|Hip|Shin|Foot|Patella/.test(n)?'P':'T';
const eff = (M,p,i) => { const e={P:0,L:0,U:0,T:0,N:0}; for(let c=0;c<4;c++){const w=p.W.arr[4*i+c]; if(w) e[grp(M.R.names[p.J.arr[4*i+c]])]+=w;} return e; };
for (const pi of [0,1,2]) { const pa=A.P[pi], pb=B.P[pi]; const bins={};
  for(let i=0;i<pa.pos.n;i++){ const y=pa.X[3*i+1]; if(y<0.85||y>1.45||Math.abs(pa.X[3*i])>0.2) continue; const a=eff(A,pa,i), b=eff(B,pb,i); let d=0; for(const k in a) d+=Math.abs(a[k]-b[k]);
    const yb=(Math.floor(y*20)/20).toFixed(2); const s=bins[yb]||(bins[yb]={n:0,nd:0,dm:0,da:{P:0,L:0,U:0,T:0,N:0},fr:[0,0]}); s.n++; if(d>0.02){s.nd++; for(const k in a) s.da[k]+=a[k]-b[k]; if(pa.X[3*i+2]>0) s.fr[0]++; else s.fr[1]++;} s.dm=Math.max(s.dm,d); }
  console.log('prim',pi); for(const [y,s] of Object.entries(bins).sort()) console.log(' ',y,'n',s.n,'diff',s.nd,'max',s.dm.toFixed(2),'front/back',s.fr.join('/'),'meanΔ', Object.entries(s.da).map(([k,v])=>k+(s.nd?(v/s.nd).toFixed(3):0)).join(' ')); }
