// 衬衫×裤 穿插对位置（xs3 同口径）：node tools/xsloc.mjs <glb> <poses.json> id,id
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, ids] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const TP = [0, 1, 2].map(pi => topo(M.P[pi])); const m = new Map(); let u = 0; const J = pi => { const X = M.P[pi].X, n = M.P[pi].pos.n, W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; };
const WJ = [0, 1, 2].map(J);
for (const id of ids.split(',')) { const P = poses.find(p => p.id === id); const L = {}; for (const [k, v] of Object.entries(P.q || {})) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1, 2] }); const cp = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const mk = pi => ({ X: out[pi], ix: TP[pi].ix, Wd: WJ[pi] }); const ci = countIsect([mk(2), mk(1)], cp, 0.34, { pairsOf: (a, b) => a !== b, crossAdj: true });
  const H = {}; for (const [A, B] of ci.hitPairs) { const S = A.mi === 1 ? A : B; const t = S.t; const X = M.P[1].X; const ix = TP[1].ix; let c = [0, 0, 0]; for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) c[k] += X[3 * ix[t + e] + k] / 3;
    const key = `x${c[0] > 0.05 ? '+' : c[0] < -0.05 ? '-' : '0'} y${(Math.floor(c[1] * 20) / 20).toFixed(2)} z${c[2] > 0.03 ? 'F' : c[2] < -0.03 ? 'B' : 'S'}`; H[key] = (H[key] || 0) + 1; }
  console.log(id, ci.pairs, JSON.stringify(Object.entries(H).sort((a, b) => b[1] - a[1]).slice(0, 8))); }
