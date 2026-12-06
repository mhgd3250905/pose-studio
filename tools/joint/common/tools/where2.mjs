import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
import { jcAttr, JOINTS } from './jcattr.mjs';
import { jointFrames, applyContact, JC_DEFAULT } from './contact.mjs';
const M = await loadModel(process.argv[2]); const id=process.argv[3]; const prm={...JC_DEFAULT,...JSON.parse(process.argv[4]||'{}')};
const P = JSON.parse(fs.readFileSync('../qa/sweep-poses.json','utf8')).find(p=>p.id===id);
const p2=M.P[2]; const ix=p2.idx.arr; const Wd=weld(p2.X,p2.pos.n); const jc=jcAttr('hip',M.R.names,M.restW,p2.X,p2.J.arr,p2.W.arr,p2.pos.n);
const L={}; for(const[k,v] of Object.entries(P.q)) L[k]=new T.Quaternion(...v);
const {out,W}=skinAll(M,L,[0,0.9633,0.0082],{mask:M.dqsMask,prims:[2]});
const before=Float64Array.from(out[2]); const F=jointFrames(M,W,JOINTS.hip); applyContact(out[2],jc,F,prm);
const fn=(X,t)=>{const a=ix[t],b=ix[t+1],c=ix[t+2];const u=[0,1,2].map(k=>X[3*b+k]-X[3*a+k]),v=[0,1,2].map(k=>X[3*c+k]-X[3*a+k]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];};
let flip=0; const H={}; for(let t=0;t<ix.length;t+=3){const a=fn(before,t),b=fn(out[2],t); if(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]<0){flip++; const v=ix[t]; const k=`L(w${jc[4*v].toFixed(1)},s${jc[4*v+1].toFixed(1)}) R(w${jc[4*v+2].toFixed(1)},s${jc[4*v+3].toFixed(1)})`; H[k]=(H[k]||0)+1;}}
const c=new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(); const r0=countIsect([{X:before,ix,Wd}],c,0.34).pairs, r1=countIsect([{X:out[2],ix,Wd}],c,0.34).pairs;
console.log(id,'phi',F.map(f=>f.phi.toFixed(0)),'isect',r0,'->',r1,'flipped tris',flip); console.log(Object.entries(H).sort((a,b)=>b[1]-a[1]).slice(0,12).map(e=>e[1]+' '+e[0]).join('\n'));
