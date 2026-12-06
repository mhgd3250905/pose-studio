import fs from 'node:fs';
import { kneeEP } from '../knee-k1/merged/site/jointcorr-knee.js';
const S=`${process.env.PS_REPO}/site/anim/`;
const g=JSON.parse(fs.readFileSync(`${process.env.PS_JOINT}/knee-k1/merged/../out/poses-kaige.json`,'utf8'));
// rest axis from k1b glb extras
const b=fs.readFileSync(`${process.env.PS_REPO}/site/model/coach-v6j.glb`); const jl=b.readUInt32LE(12); const J=JSON.parse(b.subarray(20,20+jl).toString()); const ck=J.extras.jointFix.corrK;
const A={left:ck.sides.left.a,right:ck.sides.right.a};
const rows=[];
for(const f of fs.readdirSync(S)){ if(!f.endsWith('.json')||f.includes('seed'))continue; const d=JSON.parse(fs.readFileSync(S+f,'utf8')); if(!d.frames)continue; let mx=0,at=-1,n150=0,n160=0,psiAt=0;
 d.frames.forEach((fr,i)=>{for(const s of ['left','right']){const q=fr.q?.[s+'Shin'];if(!q)continue;const [e,p]=kneeEP(q,A[s]); if(e>150)n150++; if(e>160)n160++; if(e>mx){mx=e;at=i;psiAt=p*ck.sides[s].sg;}}});
 rows.push(`${f}: frames ${d.frames.length} maxE ${mx.toFixed(1)} @${at} psi ${psiAt.toFixed(1)} | >150 ${n150} >160 ${n160}`);}
console.log(rows.join('\n'));
for(const P of (Array.isArray(g)?g:[g])){ for(const s of ['left','right']){const q=P.q[s+'Shin']; if(q){const [e,p]=kneeEP(q,A[s]);console.log('kaige',P.id,s,e.toFixed(1),(p*ck.sides[s].sg).toFixed(1));}}}
