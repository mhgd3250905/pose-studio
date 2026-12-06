import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
import { jcAttr, JOINTS } from './jcattr.mjs';
import { jointFrames, applyContact, JC_DEFAULT } from './contact.mjs';
const M = await loadModel(process.argv[2]); const id=process.argv[3]; const useC=process.argv[4]==='1';
const P = JSON.parse(fs.readFileSync('../qa/sweep-poses.json','utf8')).find(p=>p.id===id);
const p2=M.P[2]; const Wd=weld(p2.X,p2.pos.n); const jc=jcAttr('hip',M.R.names,M.restW,p2.X,p2.J.arr,p2.W.arr,p2.pos.n);
const L={}; for(const[k,v] of Object.entries(P.q)) L[k]=new T.Quaternion(...v);
const {out,W}=skinAll(M,L,[0,0.9633,0.0082],{mask:M.dqsMask,prims:[2]});
const F=jointFrames(M,W,JOINTS.hip); if(useC) applyContact(out[2],jc,F);
console.log('F',F.map(f=>({phi:f.phi.toFixed(0),n:f.n.toArray().map(v=>v.toFixed(2)),m:f.m.toArray().map(v=>v.toFixed(2))})));
const c=new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
const r=countIsect([{X:out[2],ix:p2.idx.arr,Wd}],c,0.34);
// 归类：每个相交对两三角形的 (左髋 s, 左髋 w) 平均，静止位置区域
const H={}; const lab=t=>{const ix=p2.idx.arr; const vs=[ix[t.t],ix[t.t+1],ix[t.t+2]]; const s=vs.reduce((a,v)=>a+jc[4*v+1],0)/3, w=vs.reduce((a,v)=>a+jc[4*v],0)/3, wr=vs.reduce((a,v)=>a+jc[4*v+2],0)/3, sr=vs.reduce((a,v)=>a+jc[4*v+3],0)/3; const X=p2.X; const v=vs[0];
 const x=X[3*v],y=X[3*v+1],z=X[3*v+2]; const reg=(Math.abs(x)<0.05?'mid':x>0?'L':'R')+(y>0.95?'-hi':y>0.85?'-mid':'-lo')+(z>0.03?'-front':z<-0.03?'-back':'-side');
 const side=w>0.05?(s>0.6?'Lthigh':s<0.4?'Lpelvis':'Lband'):wr>0.05?(sr>0.6?'Rthigh':sr<0.4?'Rpelvis':'Rband'):'none'; return reg+':'+side;};
for(const [A,B] of r.hitPairs){const k=[lab(A),lab(B)].sort().join(' x '); H[k]=(H[k]||0)+1;}
console.log('pairs',r.pairs); console.log(Object.entries(H).sort((a,b)=>b[1]-a[1]).slice(0,25).map(e=>e[1]+'  '+e[0]).join('\n'));
