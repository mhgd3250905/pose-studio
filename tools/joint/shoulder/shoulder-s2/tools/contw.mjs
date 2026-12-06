// corrS 权重连续性：随机四元数路径（slerp 0.25° 步）+ 单轴 −180→180，报每步 Σ|Δw| 最大值。node tools/contw.mjs <glb>
import { loadModel, T, corrWS } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rq = () => { const u = [rnd(), rnd(), rnd()]; return new T.Quaternion(Math.sqrt(1-u[0])*Math.sin(2*Math.PI*u[1]), Math.sqrt(1-u[0])*Math.cos(2*Math.PI*u[1]), Math.sqrt(u[0])*Math.sin(2*Math.PI*u[2]), Math.sqrt(u[0])*Math.cos(2*Math.PI*u[2])); };
const W = q => corrWS(M, { leftUpperArm: q, rightUpperArm: new T.Quaternion(q.x, -q.y, -q.z, q.w) });
let mx = 0, at = '', nz = 0, steps = 0;
const path = (a, b, tag) => { const ang = a.angleTo(b) * 180 / Math.PI; const n = Math.max(2, Math.ceil(ang / 0.25)); let prev = W(a);
  for (let k = 1; k <= n; k++) { const q = a.clone().slerp(b, k / n); const w = W(q); const d = w.reduce((s, x, i) => s + Math.abs(x - prev[i]), 0); if (w.some(x => x > 0)) nz++; steps++; if (d > mx) { mx = d; at = tag + ' k' + k; } prev = w; } };
for (let i = 0; i < 300; i++) path(rq(), rq(), 'rand' + i);
for (const ax of [[1,0,0],[0,1,0],[0,0,1],[0.7,0,0.7],[0,0.6,0.8]]) { const v = new T.Vector3(...ax).normalize(); let prev = null; for (let d = -180; d <= 180; d += 0.25) { const q = new T.Quaternion().setFromAxisAngle(v, d * Math.PI / 180); const w = W(q); if (prev) { const dd = w.reduce((s, x, i) => s + Math.abs(x - prev[i]), 0); if (dd > mx) { mx = dd; at = 'axis ' + ax + ' ' + d; } } steps++; prev = w; } }
console.log(JSON.stringify({ steps, nonzeroSteps: nz, maxStepSumAbsDw: +mx.toFixed(4), at }));
