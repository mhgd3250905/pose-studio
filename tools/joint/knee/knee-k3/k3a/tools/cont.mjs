// 连续性：沿姿势路径逐步蒙皮裤子 prim2，报每步最大顶点位移（mm）的最大值与中位数，及最大值所在步。
//   路径 A：左右小腿欧拉 (α, β)，α 160→185 每 0.25°（β = −30/0/15）；路径 B：α = 180，β −2→2 每 0.1°（扭转过 0，ψ 在此奇异）。
import { loadModel, skinAll, T } from '../lib/rig.mjs';
const qE = (x, y) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, 0, 'XYZ'));
const M = await loadModel(process.argv[2]); const res = {};
const pose = (a, b) => skinAll(M, { leftShin: qE(a, b), rightShin: qE(a, -b) }, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] }).out[2];
function path(tag, pts) { let prev = null, mx = 0, at = null; const st = []; for (const [a, b] of pts) { const Y = pose(a, b); if (prev) { let m = 0; for (let i = 0; i < Y.length / 3; i++) m = Math.max(m, Math.hypot(Y[3*i]-prev[3*i], Y[3*i+1]-prev[3*i+1], Y[3*i+2]-prev[3*i+2])); st.push(m); if (m > mx) { mx = m; at = [a, b]; } } prev = Y; }
  const s = st.slice().sort((x, y) => x - y); res[tag] = { maxStepMm: +(mx * 1000).toFixed(2), at, medianStepMm: +(s[s.length >> 1] * 1000).toFixed(2), ratio: +(mx / s[s.length >> 1]).toFixed(1) }; }
for (const b of [-30, 0, 15]) { const P = []; for (let a = 160; a <= 185.001; a += 0.25) P.push([a, b]); path(`A b${b}`, P); }
{ const P = []; for (let b = -2; b <= 2.0001; b += 0.1) P.push([180, +b.toFixed(2)]); path('B a180', P); }
console.log(JSON.stringify(res));
