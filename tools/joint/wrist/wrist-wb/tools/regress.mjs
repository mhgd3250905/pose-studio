// 回归（CPU，全部 8 个图元所有顶点）：r3c15（原模型、腕驱动 r2）vs W-B（wb 模型 + r3b 轴分离）逐顶点差；变化顶点离最近腕枢轴的最远距离；左右手骨世界位置差。
// node tools/regress.mjs <wb.glb> > qa/regress-cpu.txt
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`;
const A0 = await loadModel(V + '/offload-next3/models/r3.glb'), B0 = await loadModel(process.argv[2]);
const sweep = JSON.parse(fs.readFileSync(V + '/qa/sweep-poses.json', 'utf8'));
const ds = sweep.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
// 常规姿势与页面出图（tools/shots3.mjs）同一构造：base 动作第 0 帧 + pose 覆盖（四元数 q / 欧拉度 e）
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = JSON.parse(fs.readFileSync(V + '/qa/jobs-final-c15.json', 'utf8')).filter(j => j.pose || j.base).map(j => { const base = j.base ? JSON.parse(fs.readFileSync(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: j.id, q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]) }; });
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const groups = { 'hip-ds108': ds, 'hip-all450': sweep, 'fit/常规+髋最差': fit, 'W1（无旋前旋后）': wp.filter(p => p.set === 'W1'), 'W5 p=0（纯屈肘×屈腕）': wp.filter(p => p.set === 'W5' && p.A.pron === 0) };
function run(M, P, on) { WA.on = on; WA.mode = 'sepa'; const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); return skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); }
for (const [g, poses] of Object.entries(groups)) { let mx = 0, mh = 0, worst = '', n = 0, far = 0, nchg = 0, nPoseChg = 0;
  for (const P of poses) { const a = run(A0, P, false), b = run(B0, P, true); n++; let pc = false;
    const piv = ['leftHand', 'rightHand'].map(s => new T.Vector3().setFromMatrixPosition(b.W[s]));
    for (const pi of Object.keys(a.out)) { const A = a.out[pi], B = b.out[pi]; for (let i = 0; i < A.length / 3; i++) { const d = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); if (d > mx) { mx = d; worst = P.id + ' prim' + pi; }
      if (d > 1e-5) { nchg++; pc = true; const v = new T.Vector3(B[3*i], B[3*i+1], B[3*i+2]); far = Math.max(far, Math.min(...piv.map(p => p.distanceTo(v)))); } } }
    if (pc) nPoseChg++;
    for (const s of ['leftHand', 'rightHand']) mh = Math.max(mh, new T.Vector3().setFromMatrixPosition(a.W[s]).distanceTo(new T.Vector3().setFromMatrixPosition(b.W[s]))); }
  console.log(`${g}: n=${n}  有变化的姿势 ${nPoseChg}  顶点最大差 ${(mx * 1000).toFixed(3)} mm${worst ? '（' + worst + '）' : ''}  变化(>0.01 mm)顶点离腕枢轴最远 ${(far * 100).toFixed(1)} cm  手骨位置最大差 ${(mh * 1000).toExponential(2)} mm`); }
