// 方向网格探针：左臂 (θ,φ,ψ) 下 左侧 侧胸/腋后/肩胛背/肩后 平均位移 mm（cur vs ref）
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; WA.on = true; WA.mode = 'sepa';
const [FA, FB] = process.argv.slice(2); const MA = await loadModel(FA), MB = await loadModel(FB);
const REG = { sc: (x, y, z) => x > 0.12 && x < 0.185 && y > 1.12 && y < 1.27 && Math.abs(z) < 0.05, pa: (x, y, z) => x > 0.09 && x < 0.20 && y > 1.18 && y < 1.30 && z < -0.02, sb: (x, y, z) => x > 0.03 && x < 0.15 && y > 1.20 && y < 1.42 && z < -0.05, ch: (x, y, z) => x > 0.05 && x < 0.16 && y > 1.20 && y < 1.36 && z > 0.05 };
const sel = M => Object.fromEntries(Object.entries(REG).map(([k, f]) => { const L = []; for (const pi of [0, 1]) { const X = M.P[pi].X; for (let i = 0; i < X.length / 3; i++) if (f(X[3*i], X[3*i+1], X[3*i+2])) L.push([pi, i]); } return [k, L]; }));
const SA = sel(MA);
const d0 = MA.restW.leftForearm.clone().sub(MA.restW.leftUpperArm).normalize(); const r0 = new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(1, 0, 0));
const dirTP = (th, ph) => { const r = Math.PI / 180; return new T.Vector3(Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)); };
const nodeQ = (th, ph, ps) => { const d = dirTP(th, ph).applyQuaternion(r0.clone().invert()).normalize(); return new T.Quaternion().setFromUnitVectors(d0, d).multiply(new T.Quaternion().setFromAxisAngle(d0, ps * Math.PI / 180)); };
const TH = (process.env.TH || '50,70,90,110,130').split(',').map(Number), PH = (process.env.PH || '-60,-30,0,40,90,135,180').split(',').map(Number), PS = (process.env.PS || '-45,0,45').split(',').map(Number);
for (const th of TH) for (const ps of PS) { const row = []; for (const ph of PH) { const L = () => ({ leftUpperArm: nodeQ(th, ph, ps) });
    const A = skinAll(MA, L(), [0, 0.9633, 0.0082], { mask: MA.dqsMask, prims: [0, 1] }).out, B = skinAll(MB, L(), [0, 0.9633, 0.0082], { mask: MB.dqsMask, prims: [0, 1] }).out;
    const m = (O, M, S) => { let s = 0; for (const [pi, i] of S) s += Math.hypot(O[pi][3*i] - M.P[pi].X[3*i], O[pi][3*i+1] - M.P[pi].X[3*i+1], O[pi][3*i+2] - M.P[pi].X[3*i+2]); return s / S.length * 1000; };
    const dd = S => { let s = 0; for (const [pi, i] of S) s += Math.hypot(A[pi][3*i] - B[pi][3*i], A[pi][3*i+1] - B[pi][3*i+1], A[pi][3*i+2] - B[pi][3*i+2]); return s / S.length * 1000; };
    row.push(`φ${ph}:` + ['sc', 'pa', 'sb', 'ch'].map(k => `${m(A, MA, SA[k]).toFixed(0)}/${m(B, MB, SA[k]).toFixed(0)}`).join(',') + ` Δ${Math.max(...['sc', 'pa', 'sb', 'ch'].map(k => dd(SA[k]))).toFixed(0)}`); }
  console.log(`θ${th} ψ${ps}  ` + row.join('  ')); }
