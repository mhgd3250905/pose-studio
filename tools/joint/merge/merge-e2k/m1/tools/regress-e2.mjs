// E2 回归（CPU，全部 8 个图元所有顶点，两者都用 W-B 运行时 WA=1 WAMODE=sepa；无上臂扭转骨的模型 = r3b）：base（e1a）vs E2 候选逐顶点差。
// 手臂区 = 该顶点在 E2 模型里有任一手臂骨权重（xxUpperArm / xxUpperArmTwistK / xxForearm / xxForearmTwistK / xxWristBendK / xxHand）；报告手臂区以外变化顶点数（应为 0）、
//   肘区（prim0 离肘枢轴 ≤ 22 cm）以外的手臂区变化（上臂扭转带来，预期只在上臂）、全部原 54 根骨世界位置最大差。
// node tools/regress-e2.mjs <base.glb> <e2.glb>
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
WA.on = true; WA.mode = 'sepa';
const A0 = await loadModel(process.argv[2]), B0 = await loadModel(process.argv[3]);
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
const piv = ['leftForearm', 'rightForearm'].map(s => B0.restW[s]);
const elbowZone = (pi, i) => { if (pi !== 0) return false; const p = B0.P[0]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; return piv.some(c => Math.hypot(x - c.x, y - c.y, z - c.z) <= 0.22); };
function run(M, P) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
const out = []; const NAMES = A0.R.names;
for (const [g, poses] of Object.entries(groups)) { let mx = 0, worst = '', nOut = 0, mxOut = 0, nArmNotElb = 0, mxArmNotElb = 0, nPose = 0, mb = 0, byPrim = {};
  for (const P of poses) { const a = run(A0, P), b = run(B0, P); let pc = false;
    for (const pi of Object.keys(a.out)) { const A = a.out[pi], B = b.out[pi]; for (let i = 0; i < A.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d <= 1e-7) continue; pc = true; byPrim[pi] = (byPrim[pi] || 0) + 1;
      if (d > mx) { mx = d; worst = P.id + ' prim' + pi; } if (!armZone[pi][i]) { nOut++; mxOut = Math.max(mxOut, d); } else if (!elbowZone(+pi, i)) { nArmNotElb++; mxArmNotElb = Math.max(mxArmNotElb, d); } } }
    if (pc) nPose++; for (const n of NAMES) mb = Math.max(mb, new T.Vector3().setFromMatrixPosition(a.W[n]).distanceTo(new T.Vector3().setFromMatrixPosition(b.W[n]))); }
  out.push(`${g}: n=${poses.length}  有变化的姿势 ${nPose}  顶点最大差 ${(mx * 1000).toFixed(3)} mm${worst ? '（' + worst + '）' : ''}  手臂区外变化顶点·姿势 ${nOut}（最大 ${(mxOut * 1000).toFixed(4)} mm）  手臂区内、肘区外 ${nArmNotElb}（最大 ${(mxArmNotElb * 1000).toFixed(2)} mm）  按图元 ${JSON.stringify(byPrim)}  原 54 骨世界位置最大差 ${mb.toExponential(2)} m`); }
console.log(out.join('\n'));
