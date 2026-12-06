// 站姿蒙皮比对 + corrS 重叠顶点上的 delta 量级：node tools/chk-ovl.mjs base.glb new.glb pose.json
import fs from 'node:fs'; import { loadModel, skinAll, T, corrWS } from '../lib/rig.mjs';
const [a, b, pf] = process.argv.slice(2); const A = await loadModel(a), B = await loadModel(b);
let P = JSON.parse(fs.readFileSync(pf, 'utf8')); if (P.frames) P = P.frames[0];
const mk = () => { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v).normalize(); return L; };
const ra = skinAll(A, mk(), P.p || [0, 0.9633, 0.0082], { mask: A.dqsMask }), rb = skinAll(B, mk(), P.p || [0, 0.9633, 0.0082], { mask: B.dqsMask });
const w = corrWS(B, mk()); console.log('corrS 权重非零', w.map((x, i) => [i, +x.toFixed(3)]).filter(e => e[1]));
for (const p of A.P) { const X = ra.out[p.pi], Y = rb.out[p.pi]; let n = 0, mx = 0, y0 = 9, y1 = -9; const mv = [];
  for (let i = 0; i < p.pos.n; i++) { const d = Math.hypot(X[3*i]-Y[3*i], X[3*i+1]-Y[3*i+1], X[3*i+2]-Y[3*i+2]); if (d > 1e-6) { n++; mv.push(i); y0 = Math.min(y0, X[3*i+1]); y1 = Math.max(y1, X[3*i+1]); } mx = Math.max(mx, d); }
  console.log('prim', p.pi, '姿势差顶点', n, 'max mm', (mx*1000).toFixed(3), n ? `y ${y0.toFixed(3)}–${y1.toFixed(3)}` : '');
  if (n && B.corrS?.D[p.pi]) { let mxd = 0, cnt = 0, mxw = 0; for (const i of mv) { let s = 0; B.corrS.D[p.pi].forEach((D, k) => { const l = Math.hypot(D[3*i], D[3*i+1], D[3*i+2]); s = Math.max(s, l); if (l) mxw = Math.max(mxw, l * (w[k] || 0)); }); if (s > 0) cnt++; mxd = Math.max(mxd, s); }
    console.log('  其中带 corrS delta 的', cnt, '最大 delta(绑定单位)', mxd.toExponential(2), '站姿加权最大', mxw.toExponential(2)); } }
