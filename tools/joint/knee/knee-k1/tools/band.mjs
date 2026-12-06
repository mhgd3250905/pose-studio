// 权重过渡带宽：沿段轴（肘 x、膝 y）统计近端骨权重 ∈ (0.05, 0.95) 的顶点分布（前/后侧分开）
import { loadModel } from '../../../wrist/wrist-wb/lib/rig.mjs';
const A = await loadModel(process.argv[2]);
for (const [pi, prox, dist, axis, side] of [[0,'leftUpperArm','leftForearm','x',1],[2,'leftThigh','leftShin','y',-1]]) {
  const p = A.P[pi], c = A.restW[dist]; const ai = {x:0,y:1}[axis]; const bins = {};
  for (let i=0;i<p.pos.n;i++){ const X=[p.X[3*i],p.X[3*i+1],p.X[3*i+2]]; const r=Math.hypot(...X.map((v,k)=>k===ai?0:v-[c.x,c.y,c.z][k])); if(r>0.08) continue;
    const d = side*(X[ai]-[c.x,c.y,c.z][ai]); if (Math.abs(d)>0.08) continue; let wp=0; for(let k=0;k<4;k++) if(A.R.names[p.J.arr[4*i+k]]===prox) wp+=p.W.arr[4*i+k];
    const fb = (axis==='x' ? X[2]-c.z : X[2]-c.z) > 0 ? 'front' : 'back'; const b = Math.round(d*100); const key=fb+':'+b; (bins[key] ||= []).push(wp); }
  console.log(prox,'→',dist,'（d = 沿远端方向 cm；值 = 近端骨权重均值）');
  for (const fb of ['front','back']) console.log(' ', fb, Array.from({length:17},(_,j)=>j-8).map(b=>{const a=bins[fb+':'+b]; return a? `${b}:${(a.reduce((s,v)=>s+v,0)/a.length).toFixed(2)}`:''}).filter(Boolean).join(' '));
}
