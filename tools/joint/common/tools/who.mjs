// 相交对归类：node who.mjs <model> <poseId> <mode none|ct> [paramsJSON]
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
import { ctSetup, ctApply, CT_DEFAULT } from './jointcontact.mjs';
const [mf, id, mode, pj] = process.argv.slice(2); const M = await loadModel(mf); const CTP=[0,1,2];
const cp = structuredClone(CT_DEFAULT); if (pj) { const o = JSON.parse(pj); for (const k in o) Object.assign(cp[k], o[k]); }
const CT = ctSetup({ meshes: CTP.map(pi => ({ rest: M.P[pi].X, skinIndex: M.P[pi].J.arr, skinWeight: M.P[pi].W.arr, n: M.P[pi].pos.n, layerId: pi })), bones: M.R.names, bonePos: n => M.restW[n].toArray(), params: cp });
const P = JSON.parse(fs.readFileSync('../qa/sweep-poses.json','utf8')).find(p=>p.id===id) || JSON.parse(fs.readFileSync(id,'utf8'));
const L={}; for(const[k,v] of Object.entries(P.q)) L[k]=new T.Quaternion(...v);
const {out,W}=skinAll(M,L,P.p||[0,0.9633,0.0082],{mask:M.dqsMask,prims:CTP});
const pushed = new Float64Array(M.P[2].pos.n);
if (mode==='ct') { const m12 = nm => { const e = W[nm].clone().multiply(new T.Matrix4().makeTranslation(M.restW[nm].clone().negate())).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]]; }; const fr = CT.J.map(j => ({ c: m12(j.child), p: m12(j.parent) }));
  const D = CTP.map(pi => new Float64Array(out[pi].length)); ctApply(CT, fr, CTP.map(pi => out[pi]), D); CTP.forEach((pi, k) => { for (let i = 0; i < D[k].length; i++) out[pi][i] += D[k][i]; }); for (let i=0;i<pushed.length;i++) pushed[i]=Math.hypot(D[2][3*i],D[2][3*i+1],D[2][3*i+2]); }
const p2=M.P[2]; const Wd=weld(p2.X,p2.pos.n); const names=M.R.names;
const sh=(i,side)=>{let s=0,t=0; for(let c=0;c<4;c++){const w=p2.W.arr[4*i+c]; if(!w) continue; const nm=names[p2.J.arr[4*i+c]]; t+=w; if(nm.startsWith(side+'Thigh')||nm.startsWith(side+'Shin')) s+=w; else if(nm.startsWith(side+'HipBlend')) s+=w*(+nm.slice(-1))/4;} return s/t;};
const lab=t=>{const v=p2.idx.arr[t.t]; const X=p2.X; const sl=sh(v,'left'), sr=sh(v,'right'); const side=sl>0.65?'Lthigh':sr>0.65?'Rthigh':sl>0.25?'Lband':sr>0.25?'Rband':'pelvis';
 const z=X[3*v+2], y=X[3*v+1]; return side+(y>0.95?'-hi':y>0.85?'-mid':'-lo')+(z>0.03?'-F':z<-0.03?'-B':'-S')+(pushed[v]>0.002?'*':'');};
const c=new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(); const r=countIsect([{X:out[2],ix:p2.idx.arr,Wd}],c,0.34);
const H={}; for(const [A,B] of r.hitPairs){const k=[lab(A),lab(B)].sort().join(' x '); H[k]=(H[k]||0)+1;}
console.log(id,mode,'pairs',r.pairs); console.log(Object.entries(H).sort((a,b)=>b[1]-a[1]).slice(0,14).map(e=>'  '+e[1]+'  '+e[0]).join('\n'));
