// 定位 衬衫×皮肤 新增穿插对：node tools/xsloc.mjs <A.glb> <B.glb> <poses.json> <id>
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa'; const [a, b, pf, id] = process.argv.slice(2); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === id);
const res = []; for (const f of [a, b]) { const M = await loadModel(f); const TP = [0, 1].map(pi => topo(M.P[pi])); const m = new Map(); let u = 0;
  const WJ = [0, 1].map(pi => { const X = M.P[pi].X, n = M.P[pi].pos.n, W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; });
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] });
  const mk = pi => ({ X: out[pi], ix: TP[pi].ix, Wd: WJ[pi] }); const S = new Set();
  for (const c of [W.pelvis, W.spineUpper, W.leftUpperArm, W.rightUpperArm]) { const r = countIsect([mk(0), mk(1)], new T.Vector3().setFromMatrixPosition(c).toArray(), 0.34, { pairsOf: (x, y) => x !== y, crossAdj: true }); for (const [A, B] of r.hitPairs) { const ca = [0,1,2].map(k => (M.P[A.mi].X[3*TP[A.mi].ix[A.t]+k] + M.P[B.mi].X[3*TP[B.mi].ix[B.t]+k]) / 2); S.add(`${A.mi}:${A.t}|${B.mi}:${B.t}|${ca.map(x => x.toFixed(3)).join(',')}`); } }
  res.push(S); }
console.log('新增', [...res[1]].filter(x => !res[0].has(x))); console.log('消失', [...res[0]].filter(x => !res[1].has(x)).length);
