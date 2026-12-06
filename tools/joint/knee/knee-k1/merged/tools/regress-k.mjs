// K1 回归（CPU，全部 8 个图元所有顶点，W-B 运行时 WA=1 WAMODE=sepa）：基础模型（e1a 或 wb3）vs 叠加膝修正后逐顶点差。
// 膝区 = 裤子图元 prim2 中静止离任一膝枢轴 ≤ 17 cm（= 膝修正形状渐退外沿 rad1）的顶点；报告膝区以外变化顶点数（应为 0）。
// node tools/regress-k.mjs <base.glb> <k1.glb>
import fs from 'node:fs';
import { loadModel, skinAll, T, WA, corrWK } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const A0 = await loadModel(process.argv[2]), B0 = await loadModel(process.argv[3]);
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose || j.base).map(j => { const base = j.base ? JSON.parse(fs.readFileSync(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]) }; });
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const kg = JSON.parse(fs.readFileSync(V + '/offload-next3/poses/user-poses.json', 'utf8'));
const groups = { 'hip-ds108': ds, 'fit/常规+髋最差': fit, ...Object.fromEntries(['W1', 'W2', 'W3', 'W4', 'W5'].map(k => [k, wp.filter(p => p.set === k)])), '开哥分享码 kaige-tear-2026-12-04': kg };
const piv = ['leftShin', 'rightShin'].map(s => B0.restW[s]);
const elbowZone = (pi, i) => { if (pi !== 2) return false; const p = B0.P[2]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; return piv.some(c => Math.hypot(x - c.x, y - c.y, z - c.z) <= 0.17); };
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const out = [];
for (const [g, poses] of Object.entries(groups)) { let mx = 0, mxOut = 0, worst = '', nOut = 0, nIn = 0, far = 0, mh = 0, nPose = 0, wmax = 0;
  for (const P of poses) { const a = run(A0, P), b = run(B0, P); let pc = false;
    const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const w = corrWK(B0, L) || []; wmax = Math.max(wmax, ...w, 0);
    const pp = ['leftShin', 'rightShin'].map(s => new T.Vector3().setFromMatrixPosition(b.W[s]));
    for (const pi of Object.keys(a.out)) { const A = a.out[pi], B = b.out[pi]; for (let i = 0; i < A.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true;
      if (d > mx) { mx = d; worst = P.id + ' prim' + pi; } if (elbowZone(+pi, i)) { nIn++; const v = new T.Vector3(B[3*i], B[3*i+1], B[3*i+2]); far = Math.max(far, Math.min(...pp.map(c => c.distanceTo(v)))); } else { nOut++; mxOut = Math.max(mxOut, d); } } }
    if (pc) nPose++; for (const s of ['leftFoot', 'rightFoot', 'leftShin', 'rightShin', 'leftHand', 'rightHand']) mh = Math.max(mh, new T.Vector3().setFromMatrixPosition(a.W[s]).distanceTo(new T.Vector3().setFromMatrixPosition(b.W[s]))); }
  out.push(`${g}: n=${poses.length}  有变化的姿势 ${nPose}  膝修正最大权重 ${wmax.toFixed(3)}  顶点最大差 ${(mx * 1000).toFixed(3)} mm${worst ? '（' + worst + '）' : ''}  膝区外变化顶点 ${nOut}（最大 ${(mxOut * 1000).toFixed(4)} mm）  膝区内变化顶点·姿势 ${nIn}，离膝枢轴最远 ${(far * 100).toFixed(1)} cm  脚/小腿/手骨位置最大差 ${mh.toExponential(2)} m`); }
console.log(out.join('\n'));
