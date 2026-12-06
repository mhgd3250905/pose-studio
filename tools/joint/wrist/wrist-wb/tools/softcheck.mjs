// 手背靠腕一段是否变软：r3c15 vs W-B，在屈伸 ±80 姿势下「手」prim4 与皮肤 prim0 顶点位移按 (d 沿前臂轴到腕枢轴 cm, 背/掌侧) 分箱；另报手背 d 0–3 cm 各点到手骨的距离变化（拉伸/压缩）。
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`; const A0 = await loadModel(V + '/offload-next3/models/r3.glb'), B0 = await loadModel(process.argv[2]);
const wp = JSON.parse(fs.readFileSync(V + '/wrist-wa/qa/wrist-poses.json', 'utf8'));
const s = 'left'; const E = A0.restW[s + 'Forearm'], H = A0.restW[s + 'Hand']; const ax = H.clone().sub(E).normalize();
for (const id of ['W1-f80-d0', 'W1-f-80-d0', 'W1-f80-d-30', 'W1-f-40-d0']) { const P = wp.find(p => p.id === id); const L = () => { const o = {}; for (const [k, v] of Object.entries(P.q)) o[k] = new T.Quaternion(...v); return o; };
  WA.on = false; const a = skinAll(A0, L(), [0, 0.9633, 0.0082], { mask: A0.dqsMask, prims: [0, 4] }); WA.on = true; WA.mode = 'sepa'; const b = skinAll(B0, L(), [0, 0.9633, 0.0082], { mask: B0.dqsMask, prims: [0, 4] });
  const bins = {};
  for (const pi of [0, 4]) { const X = A0.P[pi].X; for (let i = 0; i < X.length / 3; i++) { if (X[3*i] < 0.3) continue; const v = new T.Vector3(X[3*i], X[3*i+1], X[3*i+2]).sub(H); const d = v.dot(ax); const r = v.clone().sub(ax.clone().multiplyScalar(d)); if (r.length() > 0.06 || d < -0.07 || d > 0.05) continue;
    const side = r.y > 0.005 ? '背' : r.y < -0.005 ? '掌' : '侧'; const k = `p${pi} d${Math.round(d * 100)} ${side}`; const A = a.out[pi], B = b.out[pi]; const dd = Math.hypot(A[3*i]-B[3*i], A[3*i+1]-B[3*i+1], A[3*i+2]-B[3*i+2]); const Bn = bins[k] ||= { n: 0, s: 0, m: 0 }; Bn.n++; Bn.s += dd; Bn.m = Math.max(Bn.m, dd); } }
  const rows = Object.entries(bins).filter(([, B]) => B.m > 0.0005).sort((x, y) => { const f = k => [k.split(' ')[0], +k.split(' ')[1].slice(1)]; const [p1, d1] = f(x[0]), [p2, d2] = f(y[0]); return p1 < p2 ? -1 : p1 > p2 ? 1 : d1 - d2; });
  console.log(id, rows.map(([k, B]) => `${k}:${(B.s / B.n * 1000).toFixed(1)}/${(B.m * 1000).toFixed(1)}`).join('  ')); }
