// 连续性：沿姿势路径逐步蒙皮裤子 prim2，报每步最大顶点位移（mm）的最大值与中位数，及最大值所在步。
//   EXT=1 加路径 C：α 175、β −30，γ（欧拉 z）−20→20 每 0.25°；路径 D：α 175，β −55→−20 每 0.25°。
//   路径 A：左右小腿欧拉 (α, β)，α 160→185 每 0.25°（β = −30/0/15）；路径 B：α = 180，β −2→2 每 0.1°（扭转过 0，ψ 在此奇异）。
import { loadModel, skinAll, T } from '../lib/rig.mjs';
const qE = (x, y, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const M = await loadModel(process.argv[2]); const res = {};
const pose = (a, b, g = 0) => skinAll(M, { leftShin: qE(a, b, g), rightShin: qE(a, -b, -g) }, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] }).out[2];
function path(tag, pts) { let prev = null, mx = 0, at = null; const st = []; for (const [a, b, g] of pts) { const Y = pose(a, b, g); if (prev) { let m = 0; for (let i = 0; i < Y.length / 3; i++) m = Math.max(m, Math.hypot(Y[3*i]-prev[3*i], Y[3*i+1]-prev[3*i+1], Y[3*i+2]-prev[3*i+2])); st.push(m); if (m > mx) { mx = m; at = [a, b, g]; } } prev = Y; }
  const s = st.slice().sort((x, y) => x - y); res[tag] = { maxStepMm: +(mx * 1000).toFixed(2), at, medianStepMm: +(s[s.length >> 1] * 1000).toFixed(2), ratio: +(mx / s[s.length >> 1]).toFixed(1) }; }
for (const b of [-30, 0, 15]) { const P = []; for (let a = 160; a <= 185.001; a += 0.25) P.push([a, b]); path(`A b${b}`, P); }
{ const P = []; for (let b = -2; b <= 2.0001; b += 0.1) P.push([180, +b.toFixed(2)]); path('B a180', P); }
if (process.env.EXT) { { const P = []; for (let g = -20; g <= 20.001; g += 0.25) P.push([175, -30, +g.toFixed(2)]); path('C a175 b-30 γ−20→20', P); }
  { const P = []; for (let b = -55; b <= -20.001; b += 0.25) P.push([175, +b.toFixed(2), 0]); path('D a175 β−55→−20', P); } }
console.log(JSON.stringify(res));
