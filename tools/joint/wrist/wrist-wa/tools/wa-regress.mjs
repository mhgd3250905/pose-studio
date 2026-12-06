// 回归（CPU，全部 8 个图元所有顶点）：W-A 开/关 逐顶点最大差 + 左右手骨世界位置差。node tools/wa-regress.mjs > qa/regress-cpu.txt
// 姿势：降采样 108 髋（qa/sweep-poses.json，sweep3 ds 规则）、全 450 髋扫描、常规 fit-*（qa/jobs-final-c15.json）、W1（只屈伸/偏，无旋前旋后）、W5 中旋前旋后 = 0 的（纯屈肘）。
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
const M = await loadModel(V + '/offload-next3/models/r3.glb');
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose).map(j => ({ id: j.id, q: j.pose.q, p: j.pose.p }));
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const groups = { 'hip-ds108': ds, 'hip-all450': sweep, 'fit/常规+髋最差': fit, 'W1（无旋前旋后）': wp.filter(p => p.set === 'W1'), 'W5 p=0（纯屈肘×屈腕）': wp.filter(p => p.set === 'W5' && p.A.pron === 0) };
function run(P, on) { WA.on = on; const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const r = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); return r; }
for (const [g, poses] of Object.entries(groups)) { let mx = 0, mh = 0, worst = '', n = 0;
  for (const P of poses) { const a = run(P, false), b = run(P, true); n++;
    for (const pi of Object.keys(a.out)) { const A = a.out[pi], B = b.out[pi]; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); if (d > mx) { mx = d; worst = P.id + ' prim' + pi; } } }
    for (const s of ['leftHand', 'rightHand']) mh = Math.max(mh, new T.Vector3().setFromMatrixPosition(a.W[s]).distanceTo(new T.Vector3().setFromMatrixPosition(b.W[s]))); }
  console.log(`${g}: n=${n}  顶点最大坐标差 ${(mx * 1000).toExponential(2)} mm${worst ? '（' + worst + '）' : ''}  手骨位置最大差 ${(mh * 1000).toExponential(2)} mm`); }
