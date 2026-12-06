// corrSF 权重连续性：300 条随机四元数路径（slerp）+ 单轴 −180→180 路径，0.25° 步进，报每步 Σ|Δw| 最大
import { readGlb } from '../lib/glb.mjs'; import { corrWeightsS } from '../site/jointcorr-shoulder.js'; import * as T from 'three';
const C = (await readGlb(process.argv[2])).json.extras.jointFix.corrSF; let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rq = () => { const u = [rnd(), rnd(), rnd()]; return new T.Quaternion(Math.sqrt(1-u[0])*Math.sin(2*Math.PI*u[1]), Math.sqrt(1-u[0])*Math.cos(2*Math.PI*u[1]), Math.sqrt(u[0])*Math.sin(2*Math.PI*u[2]), Math.sqrt(u[0])*Math.cos(2*Math.PI*u[2])); };
let mx = 0, steps = 0, wmax = 0; const run = (qa, qb) => { const ang = qa.angleTo(qb) * 180 / Math.PI; const n = Math.max(1, Math.ceil(ang / 0.25)); let prev = null;
  for (let i = 0; i <= n; i++) { const q = qa.clone().slerp(qb, i / n); const Q = { leftUpperArm: q.toArray(), rightUpperArm: q.toArray() }; const w = corrWeightsS(C, Q); wmax = Math.max(wmax, ...w); if (prev) { mx = Math.max(mx, w.reduce((a, x, k) => a + Math.abs(x - prev[k]), 0)); steps++; } prev = w; } };
for (let k = 0; k < 300; k++) run(rq(), rq());
for (const ax of [[1,0,0],[0,1,0],[0,0,1]]) { const v = new T.Vector3(...ax); for (let a = -180; a < 180; a += 0.25) run(new T.Quaternion().setFromAxisAngle(v, a * Math.PI / 180), new T.Quaternion().setFromAxisAngle(v, (a + 0.25) * Math.PI / 180)); }
console.log(JSON.stringify({ steps, maxStepSumAbsDw: +mx.toFixed(4), wmax: +wmax.toFixed(4) }));
