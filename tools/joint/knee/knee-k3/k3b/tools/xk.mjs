// 跨图元穿插（只计真穿插：跨图元共焊接顶点的对跳过，同 merge-a5f2/tools/xs3.mjs 口径）：膝区两侧（小腿枢轴 0.35 m 内）
//   pk = 裤×皮肤，ps = 裤×衬衫；另报 pelvis 0.34 m 内 裤×衬衫 psP（腰口叠层基线）。node tools/xk.mjs <glb> <poses.json> <out.json>
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const TP = [0, 1, 2].map(pi => topo(M.P[pi])); const m = new Map(); let u = 0; const J = pi => { const X = M.P[pi].X, n = M.P[pi].pos.n, W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; };
const WJ = [0, 1, 2].map(J); const R = {};
for (const P of poses) { if (P.id === 'REST') continue; const L = {}; for (const [k, v] of Object.entries(P.q || {})) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1, 2] }); const c = s => new T.Vector3().setFromMatrixPosition(W[s]).toArray();
  const mk = pi => ({ X: out[pi], ix: TP[pi].ix, Wd: WJ[pi] }); const o = { pairsOf: (a, b) => a !== b, crossAdj: true };
  const r = { pk: 0, ps: 0 }; for (const s of ['leftShin', 'rightShin']) { r.pk += countIsect([mk(2), mk(0)], c(s), 0.35, o).pairs; r.ps += countIsect([mk(2), mk(1)], c(s), 0.35, o).pairs; }
  r.psP = countIsect([mk(2), mk(1)], c('pelvis'), 0.34, o).pairs; R[P.id] = r; }
fs.writeFileSync(of, JSON.stringify(R)); console.error(Object.keys(R).length);
