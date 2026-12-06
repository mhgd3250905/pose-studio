// 静止网格径向剖面 r(θ,y)：水平射线从轴 (0,y,zc) 沿 (cosθ,0,sinθ)（θ 从 +x 量，+ 朝前 z+）求与图元最远交点
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
const [f, pis, ths] = process.argv.slice(2); const g = await readGlb(f); const R = rig(g); const P = meshData(g);
export const ZC = +(process.env.ZC || 0.0432);
const prims = (pis||'1,2').split(',').map(Number); const TH = (ths||'0,20,40,-20,-40,160,180,200').split(',').map(Number);
const T = []; for (const pi of prims) { const X = restPos(R, P[pi]), I = P[pi].idx.arr; for (let t = 0; t < I.length; t += 3) { const a=I[t],b=I[t+1],c=I[t+2]; const ys=[X[3*a+1],X[3*b+1],X[3*c+1]]; if (Math.max(...ys)<0.95||Math.min(...ys)>1.3) continue; T.push([pi,[X[3*a],X[3*a+1],X[3*a+2]],[X[3*b],X[3*b+1],X[3*b+2]],[X[3*c],X[3*c+1],X[3*c+2]]]); } }
function ray(o, d, pi) { let best = -1; for (const [p, A, B, C] of T) { if (p !== pi) continue; const e1=[B[0]-A[0],B[1]-A[1],B[2]-A[2]], e2=[C[0]-A[0],C[1]-A[1],C[2]-A[2]]; const pv=[d[1]*e2[2]-d[2]*e2[1], d[2]*e2[0]-d[0]*e2[2], d[0]*e2[1]-d[1]*e2[0]]; const det=e1[0]*pv[0]+e1[1]*pv[1]+e1[2]*pv[2]; if (Math.abs(det)<1e-14) continue; const tv=[o[0]-A[0],o[1]-A[1],o[2]-A[2]]; const u=(tv[0]*pv[0]+tv[1]*pv[1]+tv[2]*pv[2])/det; if(u<0||u>1)continue; const q=[tv[1]*e1[2]-tv[2]*e1[1], tv[2]*e1[0]-tv[0]*e1[2], tv[0]*e1[1]-tv[1]*e1[0]]; const v=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])/det; if(v<0||u+v>1)continue; const t=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])/det; if(t>best)best=t; } return best; }
const Y0=+(process.env.Y0||0.98), Y1=+(process.env.Y1||1.26), DY=+(process.env.DY||0.005);
console.log('y\t'+TH.map(t=>prims.map(p=>`${t}:${p}`).join('\t')).join('\t'));
for (let y=Y0;y<=Y1+1e-9;y+=DY){ const row=[y.toFixed(3)]; for(const th of TH){const r=th*Math.PI/180; for(const pi of prims){const t=ray([0,y,ZC],[Math.cos(r),0,Math.sin(r)],pi); row.push(t>0?(t*1000).toFixed(1):'-');}} console.log(row.join('\t')); }
