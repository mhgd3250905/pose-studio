// 手部静态体检（prim4）：骨权重构成、DQS、morph 非零槽、连通块、几何分段（指）。node tools/handinfo.mjs <glb> <out.json>
import fs from 'node:fs';
import { loadModel, readAccS } from '../lib/rig.mjs';
const [mf, of] = process.argv.slice(2);
const M = await loadModel(mf); const p = M.P[4]; const n = p.pos.n; const X = p.X; const names = M.R.names;
const out = { n, tris: p.idx.arr.length / 3 };
// 骨影响
const inf = {}; const perV = new Array(n);
for (let i = 0; i < n; i++) { const s = []; for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (w > 1e-6) { const b = names[p.J.arr[4 * i + c]]; inf[b] = (inf[b] || 0) + 1; s.push([b, w]); } } perV[i] = s; }
out.boneVertCount = inf;
// 手侧拆分、按骨分区的 x 范围
const side = i => X[3 * i] > 0 ? 'L' : 'R';
const rng = {}; for (let i = 0; i < n; i++) { const k = side(i) + ':' + perV[i].map(([b, w]) => b + (w < 0.999 ? '~' : '')).sort().join('+'); const r = rng[k] || (rng[k] = { c: 0, xmin: 9, xmax: -9 }); r.c++; const ax = Math.abs(X[3 * i]); r.xmin = Math.min(r.xmin, ax); r.xmax = Math.max(r.xmax, ax); }
out.weightGroups = rng;
out.dqs = p.dqs ? (() => { let c = 0, s = 0; for (let i = 0; i < n; i++) if (p.dqs[i] > 0) { c++; s += p.dqs[i]; } return { nonzero: c, mean: c ? s / c : 0 }; })() : null;
// morph 槽在 prim4 非零
const pr = M.g.json.meshes[0].primitives[4]; const tn = M.g.json.meshes[0].extras.targetNames; const nz = [];
pr.targets.forEach((t, k) => { const D = readAccS(M.g, t.POSITION); let m = 0, c = 0; for (let j = 0; j < D.length; j += 3) { const l = Math.hypot(D[j], D[j + 1], D[j + 2]); if (l > 1e-7) { c++; m = Math.max(m, l); } } if (c) nz.push([k, tn[k], c, +(m * 1000).toFixed(3)]); });
out.morphNonzero = nz;
// 包围盒
const bb = s => { const a = [9, 9, 9], b = [-9, -9, -9]; for (let i = 0; i < n; i++) if (side(i) === s) for (let e = 0; e < 3; e++) { a[e] = Math.min(a[e], X[3 * i + e]); b[e] = Math.max(b[e], X[3 * i + e]); } return [a.map(v => +v.toFixed(4)), b.map(v => +v.toFixed(4))]; };
out.bbox = { L: bb('L'), R: bb('R') };
// 连通块（焊接后）
const key = i => `${Math.round(X[3 * i] * 1e5)},${Math.round(X[3 * i + 1] * 1e5)},${Math.round(X[3 * i + 2] * 1e5)}`; const wm = new Map(); const Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = key(i); let v = wm.get(k); if (v === undefined) { v = u++; wm.set(k, v); } Wd[i] = v; }
const par = Int32Array.from({ length: u }, (_, i) => i); const f = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { const a = f(Wd[I[t]]), b = f(Wd[I[t + 1]]), c = f(Wd[I[t + 2]]); par[b] = a; par[f(c)] = a; }
const comp = {}; for (let i = 0; i < n; i++) { const r = f(Wd[i]); (comp[r] || (comp[r] = [])).push(i); }
out.components = Object.values(comp).map(a => ({ n: a.length, side: side(a[0]), xr: [Math.min(...a.map(i => Math.abs(X[3 * i]))).toFixed(4), Math.max(...a.map(i => Math.abs(X[3 * i]))).toFixed(4)] })).sort((a, b) => b.n - a.n).slice(0, 20);
// 开放边
const E = new Map(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[I[t + e]], b = Wd[I[t + (e + 1) % 3]]; const k = a < b ? a * 1e7 + b : b * 1e7 + a; E.set(k, (E.get(k) || 0) + 1); }
let open = 0, nm = 0; for (const c of E.values()) { if (c === 1) open++; else if (c > 2) nm++; } out.openEdges = open; out.nonManifold = nm;
fs.writeFileSync(of, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 4000));
