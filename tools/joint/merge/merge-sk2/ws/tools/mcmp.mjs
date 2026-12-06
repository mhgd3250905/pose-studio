// merge-sk2 合并核对（CPU，WA=1 sepa，8 个图元全部顶点）：node tools/mcmp.mjs ref.glb cand.glb 组名[,组名…]
// 每组：全模型最大顶点差、变化顶点·姿势数、区外（肩区 ∪ 腿区）变化数、非辅助骨位置最大差。
// 肩区 = 静止离任一肩枢轴 ≤0.22 m ∪ 有 UpperArm/ShoulderBlend 权重（同 regress-s）；腿区 = 裤子 prim2 静止离膝枢轴 ≤0.30 m（同 regress-k2）∪ 有腿骨权重。
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const [FR, FC, GS] = process.argv.slice(2); const MR = await loadModel(FR), MC = await loadModel(FC);
const J = f => JSON.parse(fs.readFileSync(f, 'utf8')); const nr = a => a.filter(p => p.id !== 'REST');
const sweep = J(V + '/qa/sweep-poses.json');
const hip108 = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const G = {
  shoulder: () => J(V + '/shoulder-s1/out/poses-sns.json').filter(p => p.set === 'S'),
  knee: () => nr(J(V + '/knee-k2/out/poses-knee.json')),
  squat: () => [...nr(J(V + '/knee-k2/out/poses-squat.json')), ...nr(J(V + '/knee-k2/out/poses-sq-q.json')), ...nr(J(V + '/knee-k2/out/poses-sq165.json'))],
  elbow: () => nr(J(V + '/elbow-e2/out/poses-elbow.json')),
  hip108: () => hip108,
  kaige: () => nr(J(V + '/shoulder-s1/out/poses-kaige.json')),
};
const piv = ['left', 'right'].map(s => MR.restW[s + 'UpperArm']); const kp = ['left', 'right'].map(s => MR.restW[s + 'Shin']);
const AB = new Set(MC.R.names.map((n, b) => /UpperArm|ShoulderBlend/.test(n) ? b : -1).filter(b => b >= 0));
const LB = new Set(MC.R.names.map((n, b) => /Thigh|Shin|Foot|Toe|UpperLeg|LowerLeg/.test(n) ? b : -1).filter(b => b >= 0));
const zone = MC.P.map((p, pi) => { const z = new Uint8Array(p.pos.n); for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], zz = p.X[3*i+2];
  if (piv.some(c => Math.hypot(x - c.x, y - c.y, zz - c.z) <= 0.22)) z[i] |= 1; if (pi === 2 && kp.some(c => Math.hypot(x - c.x, y - c.y, zz - c.z) <= 0.30)) z[i] |= 2;
  for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] > 0) { if (AB.has(p.J.arr[4*i+c])) z[i] |= 1; if (LB.has(p.J.arr[4*i+c])) z[i] |= 2; } } return z; });
const NAMES = MR.R.names.filter(n => !/Blend|Twist/.test(n));
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const out = [];
for (const g of GS.split(',')) { const poses = G[g](); const S = { nPose: 0, nCh: 0, mx: 0, worst: '', nSh: 0, mxSh: 0, nLeg: 0, mxLeg: 0, nOut: 0, mxOut: 0, mb: 0 };
  for (const P of poses) { const a = run(MR, P), m = run(MC, P); let pc = false;
    for (const pi of Object.keys(m.out)) { const A = a.out[pi], B = m.out[pi]; for (let i = 0; i < B.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true; S.nCh++;
      if (d > S.mx) { S.mx = d; S.worst = P.id + ' prim' + pi + ' v' + i; } const z = zone[+pi][i];
      if (z & 1) { S.nSh++; S.mxSh = Math.max(S.mxSh, d); } else if (z & 2) { S.nLeg++; S.mxLeg = Math.max(S.mxLeg, d); } else { S.nOut++; S.mxOut = Math.max(S.mxOut, d); } } }
    if (pc) S.nPose++; for (const n of NAMES) if (a.W[n] && m.W[n]) S.mb = Math.max(S.mb, new T.Vector3().setFromMatrixPosition(a.W[n]).distanceTo(new T.Vector3().setFromMatrixPosition(m.W[n]))); }
  const mm = x => (x * 1000).toFixed(4);
  out.push(`${g}: n=${poses.length} 有变化姿势 ${S.nPose}  全模型最大差 ${mm(S.mx)} mm${S.worst ? ' (' + S.worst + ')' : ''}  变化顶点·姿势 ${S.nCh} = 肩区 ${S.nSh}（≤${mm(S.mxSh)}）+ 腿区 ${S.nLeg}（≤${mm(S.mxLeg)}）+ 区外 ${S.nOut}（≤${mm(S.mxOut)}）  骨位置最大差 ${S.mb.toExponential(2)} m`); console.error(out[out.length - 1]); }
console.log(out.join('\n'));
