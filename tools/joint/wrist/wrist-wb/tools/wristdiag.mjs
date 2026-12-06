// 腕区相交对分类（与 geoscan 同网格：皮肤 prim0 + 手 prim4 按静止位置焊接，扣静止相交）：node tools/wristdiag.mjs <glb> <poses.json> id side [mode]
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [mf, pf, id, side, mode] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === id);
const sg = side === 'left' ? 1 : -1; const prims = [0, 4]; const off = [0, M.P[0].pos.n]; const n = off[1] + M.P[4].pos.n;
const X = new Float64Array(n * 3); X.set(M.P[0].X, 0); X.set(M.P[4].X, off[1] * 3); const PI = new Int8Array(n); PI.fill(4, off[1]);
const ix = []; prims.forEach((pi, k) => { const p = M.P[pi]; const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { if ((p.X[3*I[t]] + p.X[3*I[t+1]] + p.X[3*I[t+2]]) * sg <= 0) continue; ix.push(I[t] + off[k], I[t+1] + off[k], I[t+2] + off[k]); } });
const Wd = new Int32Array(n); { const m = new Map(); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; } }
const ixa = Uint32Array.from(ix);
const E = M.restW[side + 'Forearm'], H = M.restW[side + 'Hand']; const ax = H.clone().sub(E).normalize();
const loc = i => { const v = new T.Vector3(X[3*i], X[3*i+1], X[3*i+2]).sub(H); const d = v.dot(ax); const r = v.clone().sub(ax.clone().multiplyScalar(d)); return [Math.round(d * 100), Math.round(Math.atan2(r.y, r.z * sg) * 180 / Math.PI / 45) * 45]; };
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); WA.on = !!mode; if (mode) WA.mode = mode;
const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims });
const Y = new Float64Array(n * 3); Y.set(out[0], 0); Y.set(out[4], off[1] * 3);
const c = new T.Vector3().setFromMatrixPosition(W[side + 'Hand']).toArray(); const cr = [sg * 0.556, 1.345, -0.017];
const rs = countIsect([{ X, ix: ixa, Wd }], cr, 0.25); const RS = new Set(rs.hitPairs.map(([A, B]) => (A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t)));
const ci = countIsect([{ X: Y, ix: ixa, Wd }], c, 0.10); const H2 = {}; let nn = 0;
for (const [A, B] of ci.hitPairs) { if (RS.has(A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t)) continue; nn++; const a = ixa[A.t], b = ixa[B.t]; const k = `p${PI[a]}${JSON.stringify(loc(a))}×p${PI[b]}${JSON.stringify(loc(b))}`; const kk = `p${PI[a]}×p${PI[b]}`; H2[kk] = (H2[kk] || 0) + 1; H2['@' + (PI[a] === PI[b] ? 'same' : 'cross') + ' d' + loc(a)[0] + '/' + loc(b)[0]] = (H2['@' + (PI[a] === PI[b] ? 'same' : 'cross') + ' d' + loc(a)[0] + '/' + loc(b)[0]] || 0) + 1; }
console.log(id, side, mode || 'base', 'n', nn, JSON.stringify(Object.entries(H2).sort((x, y) => y[1] - x[1]).slice(0, 14)));
