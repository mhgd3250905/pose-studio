import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
import { ctSetup, ctApply, CT_DEFAULT } from './jointcontact.mjs';
const M = await loadModel('../../model-joint-r1-2026-12-03/model/coach-v6j.glb'); const CTP=[0,1,2];
const CT = ctSetup({ meshes: CTP.map(pi => ({ rest: M.P[pi].X, skinIndex: M.P[pi].J.arr, skinWeight: M.P[pi].W.arr, n: M.P[pi].pos.n, layerId: pi })), bones: M.R.names, bonePos: n => M.restW[n].toArray() });
const P = JSON.parse(fs.readFileSync('../qa/sweep-poses.json','utf8')).find(p=>p.id==='H1-f90-a0');
const L={}; for(const[k,v] of Object.entries(P.q)) L[k]=new T.Quaternion(...v);
const {out,W}=skinAll(M,L,[0,0.9633,0.0082],{mask:M.dqsMask,prims:CTP});
const m12 = nm => { const e = W[nm].clone().multiply(new T.Matrix4().makeTranslation(M.restW[nm].clone().negate())).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]]; }; const fr = CT.J.map(j => ({ c: m12(j.child), p: m12(j.parent) }));
const D = CTP.map(pi => new Float64Array(out[pi].length)); ctApply(CT, fr, CTP.map(pi => out[pi]), D); CTP.forEach((pi, k) => { for (let i = 0; i < D[k].length; i++) out[pi][i] += D[k][i]; });
const j=CT.J[0]; const m=fr[0]; const Rm=v=>[m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];
const H=Rm(j.H); H[0]+=m[9];H[1]+=m[10];H[2]+=m[11]; const a=Rm(j.a),e1=Rm(j.e1),e2=Rm(j.e2);
// rebuild table at corrected positions? table built from pre-correction (own verts unchanged mostly)
const loc=(X,i)=>{const q=[X[3*i]-H[0],X[3*i+1]-H[1],X[3*i+2]-H[2]]; const x=q[0]*a[0]+q[1]*a[1]+q[2]*a[2]; const u=q[0]*e1[0]+q[1]*e1[1]+q[2]*e1[2], v=q[0]*e2[0]+q[1]*e2[1]+q[2]*e2[2]; return [x,Math.hypot(u,v),Math.atan2(v,u)];};
const look=(x,th)=>{const P=j.P,nx=P.nx,nt=P.nt;let fx=(x-P.x[0])/(P.x[1]-P.x[0])*nx-0.5;fx=Math.min(nx-1,Math.max(0,fx));const ft=((th/(2*Math.PI)+1)%1)*nt-0.5;const x0=Math.floor(fx),x1=Math.min(nx-1,x0+1),tx=fx-x0,t0=Math.floor(ft),tt=ft-t0,A=(t0%nt+nt)%nt,B=(A+1)%nt,R=j.T;return (R[x0*nt+A]*(1-tt)+R[x0*nt+B]*tt)*(1-tx)+(R[x1*nt+A]*(1-tt)+R[x1*nt+B]*tt)*tx;};
const p2=M.P[2]; const X=out[2]; const Wd=weld(p2.X,p2.pos.n);
const c=new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(); const r=countIsect([{X,ix:p2.idx.arr,Wd}],c,0.34);
const w2=CT.work[2]; const wk=new Map(); for(let k=0;k<w2.idx.length;k++) if(w2.jt[k]===0) wk.set(w2.idx[k],k);
let shown=0; for(const [A,B] of r.hitPairs){ const tri=t=>[0,1,2].map(e=>p2.idx.arr[t.t+e]); const va=tri(A), vb=tri(B);
  const inf=v=>{const [x,rr,th]=loc(X,v); const k=wk.get(v); return `x${(x*100).toFixed(1)} r${(rr*100).toFixed(1)} R${(look(x,th)*100).toFixed(1)} ${k!=null?'cw'+w2.cw[k].toFixed(2)+' pen0'+(w2.pen0[k]*100).toFixed(1):'own'}`;};
  if(!va.some(v=>wk.has(v))&&!vb.some(v=>wk.has(v))) continue; console.log('A',va.map(inf).join(' | ')); console.log('B',vb.map(inf).join(' | ')); console.log(); if(++shown>4) break; }
