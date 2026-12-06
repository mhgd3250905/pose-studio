// h2 诊断：node tools/diag.mjs <glb> <poses.json> id1,id2...  —— 髋/腹区（衬衫 prim1 + 裤 prim2）压扁三角形（面积 < 25% 静止）与局部相交对按静止位置分箱
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, ids] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8')); const want = new Set(ids.split(','));
const area = (X, ix, t) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]) / 2; };
const cen = (X, ix, t) => [0, 1, 2].map(k => (X[3*ix[t]+k] + X[3*ix[t+1]+k] + X[3*ix[t+2]+k]) / 3);
const TP = { 1: topo(M.P[1]), 2: topo(M.P[2]) };
const pk = (A, B) => { const a = A.mi * 1e7 + A.t, b = B.mi * 1e7 + B.t; return a < b ? a + ',' + b : b + ',' + a; };
const REST = (() => { const S = new Set(); const ci = countIsect([{ X: M.P[2].X, ix: TP[2].ix, Wd: TP[2].Wd }, { X: M.P[1].X, ix: TP[1].ix, Wd: TP[1].Wd }], [0, 0.95, 0], 0.6); for (const [A, B] of ci.hitPairs) S.add(pk(A, B)); return S; })();
for (const P of poses.filter(p => want.has(p.id))) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] }); const cL = new T.Vector3().setFromMatrixPosition(W.spineLower).toArray();
  console.log(`== ${P.id}`);
  for (const pi of [1, 2]) { const p = M.P[pi], ix = p.idx.arr, X = out[pi]; const bins = {}; let n = 0;
    for (let t = 0; t < ix.length; t += 3) { const c = cen(X, ix, t); if (Math.hypot(c[0]-cL[0], c[1]-cL[1], c[2]-cL[2]) > 0.30) continue; const r = cen(p.X, ix, t); if (r[1] < 0.6) continue;
      if (area(X, ix, t) < 0.25 * area(p.X, ix, t)) { n++; const k = `${r[0] > 0.02 ? 'L' : r[0] < -0.02 ? 'R' : 'M'} y${(Math.floor(r[1] * 20) / 20).toFixed(2)} ${r[2] > 0.03 ? 'F' : r[2] < -0.03 ? 'B' : 'S'}`; bins[k] = (bins[k] || 0) + 1; } }
    console.log(`  prim${pi} Cr(30cm of spineLower, rest y>0.6) ${n}:`, Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}:${v}`).join(' ')); }
  const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const ci = countIsect([{ X: out[2], ix: TP[2].ix, Wd: TP[2].Wd }, { X: out[1], ix: TP[1].ix, Wd: TP[1].Wd }], c, 0.34);
  const bins = {}; let nn = 0; for (const [A, B] of ci.hitPairs) { if (REST.has(pk(A, B))) continue; nn++; const pa = A.mi === 0 ? 2 : 1, pb = B.mi === 0 ? 2 : 1; const ra = cen(M.P[pa].X, M.P[pa].idx.arr, A.t), rb = cen(M.P[pb].X, M.P[pb].idx.arr, B.t); const loc = Math.hypot(ra[0]-rb[0], ra[1]-rb[1], ra[2]-rb[2]) < 0.05;
    const lab = r => `${r[0] > 0.02 ? 'L' : r[0] < -0.02 ? 'R' : 'M'}${(Math.floor(r[1] * 20) / 20).toFixed(2)}${r[2] > 0.03 ? 'F' : r[2] < -0.03 ? 'B' : 'S'}`;
    const k = `${pa}${lab(ra)}×${pb}${lab(rb)}${loc ? ' loc' : ''}`; bins[k] = (bins[k] || 0) + 1; }
  console.log(`  isect pairs ${ci.pairs} new ${nn}:`, Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => `${k}:${v}`).join(' | ')); }
