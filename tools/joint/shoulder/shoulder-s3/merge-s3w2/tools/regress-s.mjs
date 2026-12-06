// S1 回归（CPU，8 个图元全部顶点，WA=1 WAMODE=sepa 两边相同）：base vs 候选 逐顶点差。
// 肩/上臂区 = 静止离任一侧肩枢轴（xxUpperArm）≤ 0.22 m 的顶点（s1-build 权重/DQS 与 corrS 只改这个范围内）∪ 有 xxUpperArm / xxShoulderBlend 权重的顶点。
// 报告：区外变化顶点·姿势数（应 0）、区内变化与最大差、原 54 骨世界位置最大差（应 0；辅助骨除外）。node tools/regress-s.mjs base.glb cand.glb
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const [FB, FC] = process.argv.slice(2); const MB = await loadModel(FB), MC = await loadModel(FC);
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const sweep = J(V + '/qa/sweep-poses.json');
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = J(V + '/qa/jobs-final-c15.json').filter(j => j.pose || j.base).map(j => { const base = j.base ? J(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json') : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]) }; });
const wp = J(V + '/wrist-wa/qa/wrist-poses.json'); const kg = J('out/poses-kaige.json').filter(p => p.id !== 'REST');
const groups = { '肘组 78': J(V + '/elbow-e2/out/poses-elbow.json'), 'W1': wp.filter(p => p.set === 'W1'), 'W2–W4': wp.filter(p => ['W2', 'W3', 'W4'].includes(p.set)), 'W5': wp.filter(p => p.set === 'W5'),
  '膝组 111': J(V + '/knee-k1/out/poses-knee.json'), '髋降采样 108': ds, '常规 fit': fit, '开哥 tear + airchair': kg };
const piv = ['left', 'right'].map(s => MB.restW[s + 'UpperArm']); const AB = new Set(MC.R.names.map((n, b) => /UpperArm|ShoulderBlend/.test(n) ? b : -1).filter(b => b >= 0));
const zone = MC.P.map(p => { const z = new Uint8Array(p.pos.n); for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], zz = p.X[3*i+2]; if (piv.some(c => Math.hypot(x - c.x, y - c.y, zz - c.z) <= 0.22)) z[i] = 1; for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] > 0 && AB.has(p.J.arr[4*i+c])) z[i] = 1; } return z; });
const NAMES = MB.R.names.filter(n => !/Blend/.test(n));
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const out = []; const t0 = Date.now();
for (const [g, poses] of Object.entries(groups)) { if (process.env.RG && !new RegExp(process.env.RG).test(g)) continue; const S = { nPose: 0, nIn: 0, mxIn: 0, nOut: 0, mxOut: 0, mb: 0, worst: '' };
  for (const P of poses) { const a = run(MB, P), m = run(MC, P); let pc = false;
    for (const pi of Object.keys(m.out)) { const A = a.out[pi], B = m.out[pi]; for (let i = 0; i < B.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true;
      if (zone[+pi][i]) { S.nIn++; S.mxIn = Math.max(S.mxIn, d); } else { S.nOut++; if (d > S.mxOut) { S.mxOut = d; S.worst = P.id + ' prim' + pi + ' v' + i; } } } }
    if (pc) S.nPose++; for (const n of NAMES) S.mb = Math.max(S.mb, new T.Vector3().setFromMatrixPosition(a.W[n]).distanceTo(new T.Vector3().setFromMatrixPosition(m.W[n]))); }
  out.push(`${g}: n=${poses.length}  有变化姿势 ${S.nPose}  肩/上臂区内 变化顶点·姿势 ${S.nIn}（最大 ${(S.mxIn * 1000).toFixed(3)} mm）  区外 ${S.nOut}（最大 ${(S.mxOut * 1000).toFixed(4)} mm${S.worst ? ' ' + S.worst : ''}）  非辅助骨位置最大差 ${S.mb.toExponential(2)} m`); console.error(out[out.length - 1]); }
console.log(out.join('\n')); console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
