// 合并 m1 回归（由 regress-e2 改）：wb3 / e2b / k1b / m1 四个模型；手臂区 = m1 中有任一手臂骨权重的顶点，膝区 = 裤子 prim2 静止离膝枢轴 ≤17 cm。
//   m1 vs e2b：膝区外应 0；m1 vs k1b：手臂区外应 0；m1 vs wb3：手臂区∪膝区外应 0。node tools/regress-m.mjs wb3.glb e2b.glb k1b.glb m1.glb
// 原注释：E2 回归（CPU，全部 8 个图元所有顶点，两者都用 W-B 运行时 WA=1 WAMODE=sepa；无上臂扭转骨的模型 = r3b）：base（e1a）vs E2 候选逐顶点差。
// 手臂区 = 该顶点在 E2 模型里有任一手臂骨权重（xxUpperArm / xxUpperArmTwistK / xxForearm / xxForearmTwistK / xxWristBendK / xxHand）；报告手臂区以外变化顶点数（应为 0）、
//   肘区（prim0 离肘枢轴 ≤ 22 cm）以外的手臂区变化（上臂扭转带来，预期只在上臂）、全部原 54 根骨世界位置最大差。
// node tools/regress-e2.mjs <base.glb> <e2.glb>
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const [FW, FE, FK, FM] = process.argv.slice(2); const MW = await loadModel(FW), ME = await loadModel(FE), MK = await loadModel(FK), B0 = await loadModel(FM);
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const sh = sweep.filter(P => P.set === 'S1' || P.set === 'S2');
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose || j.base).map(j => { const base = j.base ? JSON.parse(fs.readFileSync(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]) }; });
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const kg = JSON.parse(fs.readFileSync(V + '/offload-next3/poses/user-poses.json', 'utf8'));
const groups = { 'hip-ds108（髋降采样）': ds, '肩 S1+S2': sh, 'fit/常规+髋最差': fit, 'W1（伸直，屈伸/偏）': wp.filter(p => p.set === 'W1'), 'W2–W4（伸直，旋前旋后/组合）': wp.filter(p => ['W2', 'W3', 'W4'].includes(p.set)), 'W5（屈肘×旋前旋后×屈腕）': wp.filter(p => p.set === 'W5'), '开哥分享码 kaige-tear-2026-12-04': kg };

const ARM = new Set(B0.R.names.map((n, b) => /(UpperArm|Forearm|WristBend|Hand)/.test(n) && !/Scapula|ShoulderBlend/.test(n) ? b : -1).filter(b => b >= 0));
const armZone = B0.P.map(p => { const z = new Uint8Array(p.pos.n); for (let i = 0; i < p.pos.n; i++) for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] > 0 && ARM.has(p.J.arr[4*i+c])) z[i] = 1; return z; });
const kp = ['leftShin', 'rightShin'].map(s => B0.restW[s]);
const kneeZone = B0.P.map((p, pi) => { const z = new Uint8Array(p.pos.n); if (pi === 2) for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z2 = p.X[3*i+2]; if (kp.some(c => Math.hypot(x - c.x, y - c.y, z2 - c.z) <= 0.17)) z[i] = 1; } return z; });
const NAMES = MW.R.names;  // 原 54 骨
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const PAIRS = [['e2b', ME, (pi, i) => kneeZone[pi][i]], ['k1b', MK, (pi, i) => armZone[pi][i]], ['wb3', MW, (pi, i) => armZone[pi][i] || kneeZone[pi][i]]];
const out = [];
for (const [g, poses] of Object.entries(groups)) { const st = Object.fromEntries(PAIRS.map(([k]) => [k, { nPose: 0, nIn: 0, mxIn: 0, nOut: 0, mxOut: 0, mb: 0, worstOut: '' }]));
  for (const P of poses) { const m = run(B0, P);
    for (const [k, M, zone] of PAIRS) { const a = run(M, P); const S = st[k]; let pc = false;
      for (const pi of Object.keys(m.out)) { const A = a.out[pi], B = m.out[pi]; for (let i = 0; i < B.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true;
        if (zone(+pi, i)) { S.nIn++; S.mxIn = Math.max(S.mxIn, d); } else { S.nOut++; if (d > S.mxOut) { S.mxOut = d; S.worstOut = P.id + ' prim' + pi + ' v' + i; } } } }
      if (pc) S.nPose++; for (const n of NAMES) S.mb = Math.max(S.mb, new T.Vector3().setFromMatrixPosition(a.W[n]).distanceTo(new T.Vector3().setFromMatrixPosition(m.W[n]))); } }
  out.push(`${g}: n=${poses.length}\n` + PAIRS.map(([k]) => { const S = st[k]; return `  m1 vs ${k}: 有变化姿势 ${S.nPose}  区内变化顶点·姿势 ${S.nIn}（最大 ${(S.mxIn * 1000).toFixed(3)} mm）  区外 ${S.nOut}（最大 ${(S.mxOut * 1000).toFixed(4)} mm${S.worstOut ? ' ' + S.worstOut : ''}）  原 54 骨位置最大差 ${S.mb.toExponential(2)} m`; }).join('\n')); }
console.log(out.join('\n'));
