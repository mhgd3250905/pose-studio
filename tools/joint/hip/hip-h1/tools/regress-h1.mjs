// H1 回归（CPU，8 个图元全部顶点，W-B 运行时 WA=1 WAMODE=sepa；改自 knee-k2 regress-k2.mjs）：底 vs H1 候选逐顶点差。
// 髋区 = 裤子 prim2 中静止离任一髋枢轴 ≤ 30 cm（= H1 渐退外沿 rad1）；报告髋区外变化顶点数（应 0）、髋区内变化、骨位置差、corrA 权重最大。
// node tools/regress-h1.mjs <base.glb> <h1.glb>
import fs from 'node:fs';
import { loadModel, skinAll, T, WA, corrWA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const A0 = await loadModel(process.argv[2]), B0 = await loadModel(process.argv[3]); const ZR = +(process.env.ZR || 0.30);
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const sh = sweep.filter(P => P.set === 'S1' || P.set === 'S2');
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose || j.base).map(j => { const base = j.base ? JSON.parse(fs.readFileSync(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]) }; });
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const kg = ['kaige-tear', 'kaige-airchair'].map(k => { const o = JSON.parse(fs.readFileSync(V + '/hip-h1/out/' + k + '.json', 'utf8')); return { id: k, q: o.q, p: o.p }; });
const abd = JSON.parse(fs.readFileSync(V + '/hip-h1/out/poses-abd.json', 'utf8')).filter(p => p.set !== 'U');
const el = JSON.parse(fs.readFileSync(V + '/elbow-e2/out/poses-elbow.json', 'utf8')).filter(p => p.id !== 'REST');
const kn = JSON.parse(fs.readFileSync(V + '/knee-k2/out/poses-knee.json', 'utf8')).filter(p => p.id !== 'REST');
const sq = JSON.parse(fs.readFileSync(V + '/knee-k2/out/poses-squat.json', 'utf8')).filter(p => p.id !== 'REST');
const ONLY = process.env.GROUPS ? process.env.GROUPS.split(',') : null;
const groups = { hip108: ds, 'S1+S2': sh, fit, W1: wp.filter(p => p.set === 'W1'), 'W2-W4': wp.filter(p => ['W2', 'W3', 'W4'].includes(p.set)), W5: wp.filter(p => p.set === 'W5'), elbow: el, kaige: kg, knee: kn, squat: sq, abd };
const piv = ['leftThigh', 'rightThigh'].map(s => B0.restW[s]);
const legZone = (pi, i) => { if (pi !== 2) return false; const p = B0.P[2]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; return piv.some(c => Math.hypot(x - c.x, y - c.y, z - c.z) <= ZR); };
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const out = [];
for (const [g, poses] of Object.entries(groups)) { if (ONLY && !ONLY.includes(g)) continue; let mx = 0, mxOut = 0, worst = '', nOut = 0, nIn = 0, nPose = 0, wmax = 0, mb = 0;
  for (const P of poses) { const a = run(A0, P), b = run(B0, P); let pc = false;
    const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const w = corrWA(B0, L) || []; wmax = Math.max(wmax, ...w, 0);
    for (const pi of Object.keys(a.out)) { const A = a.out[pi], B = b.out[pi]; for (let i = 0; i < A.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true;
      if (d > mx) { mx = d; worst = P.id + ' prim' + pi; } if (legZone(+pi, i)) nIn++; else { nOut++; mxOut = Math.max(mxOut, d); } } }
    for (const nm of Object.keys(a.W)) { if (!b.W[nm]) continue; mb = Math.max(mb, new T.Vector3().setFromMatrixPosition(a.W[nm]).distanceTo(new T.Vector3().setFromMatrixPosition(b.W[nm]))); }
    if (pc) nPose++; }
  const line = `${g}: n=${poses.length} 变化姿势 ${nPose} corrA 权重最大 ${wmax.toFixed(3)} 顶点最大差 ${(mx * 1000).toFixed(3)} mm${worst ? '（' + worst + '）' : ''} | 髋区(≤${ZR * 100}cm)外变化顶点 ${nOut}（最大 ${(mxOut * 1000).toFixed(4)} mm） 髋区内变化顶点·姿势 ${nIn} | 骨位置最大差 ${mb.toExponential(2)} m`; out.push(line); console.log(line); }
