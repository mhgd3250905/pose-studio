// 肩胛探针：左肩胛 (前伸 p, 上提 e)，左臂相对肩胛静止；左侧各区 平均位移 cur/ref 与差 Δ
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; WA.on = true; WA.mode = 'sepa';
const [FA, FB] = process.argv.slice(2); const MA = await loadModel(FA), MB = await loadModel(FB);
const REG = { sc: (x, y, z) => x > 0.12 && x < 0.185 && y > 1.12 && y < 1.27 && Math.abs(z) < 0.05, pa: (x, y, z) => x > 0.09 && x < 0.20 && y > 1.18 && y < 1.30 && z < -0.02, sb: (x, y, z) => x > 0.03 && x < 0.15 && y > 1.20 && y < 1.42 && z < -0.05, cl: (x, y, z) => x > 0.03 && x < 0.17 && y > 1.37 && y < 1.46 && z > -0.01, ch: (x, y, z) => x > 0.05 && x < 0.16 && y > 1.20 && y < 1.36 && z > 0.05 };
const SA = Object.fromEntries(Object.entries(REG).map(([k, f]) => { const L = []; for (const pi of [0, 1]) { const X = MA.P[pi].X; for (let i = 0; i < X.length / 3; i++) if (f(X[3*i], X[3*i+1], X[3*i+2])) L.push([pi, i]); } return [k, L]; }));
const R = Math.PI / 180; const qPE = (p, e) => new T.Quaternion().setFromEuler(new T.Euler(0, -p * R, e * R, 'XYZ'));
for (const [p, e] of [[12.5, 0], [25, 0], [50, 0], [-20, 0], [0, 15], [0, 30], [0, -15], [25, 30], [25, -15]]) { const L = () => ({ leftScapula: qPE(p, e) });
  const A = skinAll(MA, L(), [0, 0.9633, 0.0082], { mask: MA.dqsMask, prims: [0, 1] }).out, B = skinAll(MB, L(), [0, 0.9633, 0.0082], { mask: MB.dqsMask, prims: [0, 1] }).out;
  const m = (O, M, S) => { let s = 0; for (const [pi, i] of S) s += Math.hypot(O[pi][3*i] - M.P[pi].X[3*i], O[pi][3*i+1] - M.P[pi].X[3*i+1], O[pi][3*i+2] - M.P[pi].X[3*i+2]); return (s / S.length * 1000).toFixed(0); };
  const dd = S => { let s = 0; for (const [pi, i] of S) s += Math.hypot(A[pi][3*i] - B[pi][3*i], A[pi][3*i+1] - B[pi][3*i+1], A[pi][3*i+2] - B[pi][3*i+2]); return (s / S.length * 1000).toFixed(0); };
  console.log(`p${p} e${e}: ` + Object.keys(REG).map(k => `${k} ${m(A, MA, SA[k])}/${m(B, MB, SA[k])} Δ${dd(SA[k])}`).join('  ')); }
