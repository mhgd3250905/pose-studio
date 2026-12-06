// 顶点差：node tools/vdiff.mjs <A.glb> <B.glb> <out.json> <poses.json>...   每姿势全部 8 图元蒙皮后逐顶点差（mm）；报最大值、非零顶点数、是否全落在衬衫 corrHS 缝点内
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [a, b, of, ...pfs] = process.argv.slice(2); const MA = await loadModel(a), MB = await loadModel(b);
const SV = new Set(); if (MB.jf.corrHS) { const D = MB.XG.find(x => x.k === 'corrHS').D[1]; for (const d of D) for (let i = 0; i < d.length / 3; i++) if (d[3*i] || d[3*i+1] || d[3*i+2]) SV.add(i); }
const res = {}; const sum = {};
for (const pf of pfs) { const tag = pf.split('/').pop().replace('.json', ''); let nz = 0, mx = 0, out = 0, mxOut = 0, n = 0;
  for (const P of (j => Array.isArray(j) ? j : [{ id: 'STAND', ...j }])(JSON.parse(fs.readFileSync(pf, 'utf8')))) { const L = {}; const LB = {}; for (const [k, v] of Object.entries(P.q || {})) { L[k] = new T.Quaternion(...v); LB[k] = new T.Quaternion(...v); }
    const pp = P.p || [0, 0.9633, 0.0082]; const A = skinAll(MA, L, pp, { mask: MA.dqsMask }).out, B = skinAll(MB, LB, pp, { mask: MB.dqsMask }).out; let pm = 0, po = 0, cnt = 0;
    for (const pi of Object.keys(A)) { const x = A[pi], y = B[pi]; for (let i = 0; i < x.length / 3; i++) { const d = Math.hypot(x[3*i]-y[3*i], x[3*i+1]-y[3*i+1], x[3*i+2]-y[3*i+2]) * 1000; if (d > 0) { cnt++; pm = Math.max(pm, d); if (!(+pi === 1 && SV.has(i))) po = Math.max(po, d); } } }
    n++; if (cnt) { nz++; res[tag + ':' + P.id] = { cnt, max: +pm.toFixed(3), outside: po }; } mx = Math.max(mx, pm); mxOut = Math.max(mxOut, po); }
  sum[tag] = { poses: n, posesChanged: nz, maxmm: +mx.toFixed(3), maxOutsideSeamVerts: mxOut }; console.error(tag, JSON.stringify(sum[tag])); }
fs.writeFileSync(of, JSON.stringify({ seamVerts: SV.size, sum, changed: res }, null, 1));
