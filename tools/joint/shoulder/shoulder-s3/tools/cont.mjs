// 肩过顶/±180 连续性：沿路径 0.5° 步进，测肩区顶点每步最大位移（mm）与中位数比（跳变 = 比 > 4 且 >2 mm）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa'; const M = await loadModel(process.argv[2]); const R = Math.PI / 180;
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * R, y * R, z * R, 'XYZ'));
const C = M.restW.leftUpperArm; const sel = {}; for (const pi of [0, 1]) { const X = M.P[pi].X; const s = []; for (let i = 0; i < X.length / 3; i++) if (X[3*i] > 0.05 && Math.hypot(X[3*i]-C.x, X[3*i+1]-C.y, X[3*i+2]-C.z) < 0.22) s.push(i); sel[pi] = s; }
const paths = []; for (const x of [-90, -45, 0, 45, 90]) for (const y of [0, -45, -90, -135]) paths.push({ x, y });
const out = []; const t0 = Date.now();
for (const P of paths) { let prev = null; const st = []; for (let z = 80; z <= 100.001; z += 0.5) { const L = { leftUpperArm: qE(P.x, P.y, z) }; const { out: O } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] });
    const cur = [O[0], O[1]]; if (prev) { let mx = 0, at = null; for (const pi of [0, 1]) for (const i of sel[pi]) { const a = cur[pi], b = prev[pi]; const d = Math.hypot(a[3*i]-b[3*i], a[3*i+1]-b[3*i+1], a[3*i+2]-b[3*i+2]); if (d > mx) { mx = d; at = [a[3*i], a[3*i+1], a[3*i+2]].map(v => +v.toFixed(3)); } } st.push({ z, mm: +(mx * 1000).toFixed(2), at }); } prev = cur; }
  const med = st.map(s => s.mm).sort((a, b) => a - b)[Math.floor(st.length / 2)]; const worst = st.reduce((a, b) => b.mm > a.mm ? b : a); out.push({ ...P, med, worst, ratio: +(worst.mm / med).toFixed(2) }); }
fs.writeFileSync(process.argv[3] || 'out/cont-shoulder.json', JSON.stringify(out, null, 1)); for (const o of out) console.log(`x${o.x} y${o.y} 中位 ${o.med} mm/0.5° 最大 ${o.worst.mm} @z${o.worst.z} ${JSON.stringify(o.worst.at)} 比 ${o.ratio}`); console.log(((Date.now() - t0) / 1000).toFixed(0), 's');
