// 新增翻面（Fl，同 auditscan 口径：面法线与蒙皮后静止法线反向）与新增相交对的静止位置分箱：node tools/fldiag.mjs <base.glb> <cand.glb> <poses> <id>
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [A, B, PF, ID] = process.argv.slice(2); const P = JSON.parse(fs.readFileSync(PF)).find(p => p.id === ID);
const fn = (X, ix, t) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; };
const lab = r => `${r[0] > 0.02 ? 'L' : r[0] < -0.02 ? 'R' : 'M'}${(Math.floor(r[1] * 20) / 20).toFixed(2)}${r[2] > 0.03 ? 'F' : r[2] < -0.03 ? 'B' : 'S'}`;
const res = [];
for (const g of [A, B]) { const M = await loadModel(g); const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] });
  const S = M.R.names.map((nm, b) => W[nm].clone().multiply(M.ibm[b])); const flip = new Set(); const v = new T.Vector3();
  for (const pi of [1, 2]) { const p = M.P[pi], ix = p.idx.arr, X = out[pi]; for (let t = 0; t < ix.length; t += 3) { const r = [0, 1, 2].map(k => (p.X[3*ix[t]+k] + p.X[3*ix[t+1]+k] + p.X[3*ix[t+2]+k]) / 3); if (r[1] < 0.55 || r[1] > 1.15) continue;
    const rn = fn(p.X, ix, t); const a = ix[t]; let x = 0, y = 0, z = 0; for (let q = 0; q < 4; q++) { const w = p.W.arr[4*a+q]; if (!w) continue; v.set(...rn).transformDirection(S[p.J.arr[4*a+q]]); x += w*v.x; y += w*v.y; z += w*v.z; }
    const f = fn(X, ix, t); if (x*f[0] + y*f[1] + z*f[2] < 0) flip.add(pi * 1e7 + t); } }
  const TP = { 1: topo(M.P[1]), 2: topo(M.P[2]) }; const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const ci = countIsect([{ X: out[2], ix: TP[2].ix, Wd: TP[2].Wd }, { X: out[1], ix: TP[1].ix, Wd: TP[1].Wd }], c, 0.34); const pairs = new Set(ci.hitPairs.map(([a, b]) => { const x = a.mi * 1e7 + a.t, y = b.mi * 1e7 + b.t; return x < y ? x + ',' + y : y + ',' + x; }));
  res.push({ M, flip, pairs }); }
const [r0, r1] = res; const M = r0.M; const cen = (pi, t) => { const p = M.P[pi], ix = p.idx.arr; return [0, 1, 2].map(k => (p.X[3*ix[t]+k] + p.X[3*ix[t+1]+k] + p.X[3*ix[t+2]+k]) / 3); };
const bin = (set, other) => { const b = {}; for (const k of set) if (!other.has(k)) { const pi = Math.floor(k / 1e7), t = k % 1e7; const l = pi + lab(cen(pi, t)); b[l] = (b[l] || 0) + 1; } return Object.entries(b).sort((a, c) => c[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(' '); };
console.log(ID, 'flip', r0.flip.size, '→', r1.flip.size, '\n  新增:', bin(r1.flip, r0.flip), '\n  消失:', bin(r0.flip, r1.flip));
const pb = (set, other) => { const b = {}; for (const k of set) if (!other.has(k)) { const [x, y] = k.split(',').map(Number); const pa = Math.floor(x / 1e7) === 0 ? 2 : 1, pc = Math.floor(y / 1e7) === 0 ? 2 : 1; const l = pa + lab(cen(pa, x % 1e7)) + '×' + pc + lab(cen(pc, y % 1e7)); b[l] = (b[l] || 0) + 1; } return Object.entries(b).sort((a, c) => c[1] - a[1]).slice(0, 10).map(([k, v]) => `${k}:${v}`).join(' '); };
console.log('isect', r0.pairs.size, '→', r1.pairs.size, '\n  新增:', pb(r1.pairs, r0.pairs), '\n  消失:', pb(r0.pairs, r1.pairs));
