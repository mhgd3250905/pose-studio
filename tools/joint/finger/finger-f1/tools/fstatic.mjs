// 手指静态网格体检（静止位，左右各一）：nice -n 19 node tools/fstatic.mjs <glb> <out.json>
// 指分段：指部顶点（100% Hand、距腕枢轴 >4.5 cm）按焊接图连通 + 指根切割（距掌心轴线投影）——用「去掉掌部后」的连通块近似五指。
// 指标：每指顶点数/三角形数/平均边长 mm/截面周向段数；指间最小间隙 mm（不同指顶点最近距离）；近接触对（欧氏 <1.5 mm 且图距 >25 mm）；
//   退化三角形（面积 <1e-10 m² 或最小角 <3°）；尖锐二面角边（>70°）；存储法线与面法线反向；开放边位置。
import fs from 'node:fs';
import { loadModel, T } from '../lib/rig.mjs';
import { acc } from '../lib/glb.mjs';
const [mf, of] = process.argv.slice(2); const M = await loadModel(mf); const p = M.P[4]; const X = p.X; const n = p.pos.n; const I = p.idx.arr; const names = M.R.names;
const NB = acc(M.g, M.g.json.meshes[0].primitives[4].attributes.NORMAL).arr;
const key = i => `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; const wm = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = key(i); let v = wm.get(k); if (v === undefined) { v = u++; wm.set(k, v); } Wd[i] = v; }
const adj = Array.from({ length: u }, () => new Map()); const edgeCnt = new Map();
for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t+e], b = I[t+(e+1)%3]; const wa = Wd[a], wb = Wd[b]; const l = Math.hypot(X[3*a]-X[3*b], X[3*a+1]-X[3*b+1], X[3*a+2]-X[3*b+2]); adj[wa].set(wb, l); adj[wb].set(wa, l); const k = wa < wb ? wa * 1e7 + wb : wb * 1e7 + wa; edgeCnt.set(k, (edgeCnt.get(k) || 0) + 1); }
const wpos = new Float64Array(u * 3); for (let i = 0; i < n; i++) wpos.set([X[3*i], X[3*i+1], X[3*i+2]], 3 * Wd[i]);
const pure = new Uint8Array(u).fill(1); for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < 4; c++) if (/Hand$/.test(names[p.J.arr[4*i+c]])) s += p.W.arr[4*i+c]; if (s < 0.9999) pure[Wd[i]] = 0; }
const res = {};
for (const [s, sg, hb] of [['L', 1, 'leftHand'], ['R', -1, 'rightHand']]) { const wp = M.restW[hb]; const r = {};
  // 掌心中心与五指：取「离腕 > d0」的顶点，d0 从 5 cm 起增大，直到连通块 = 5（拇指单独）
  let comps = null, d0;
  for (d0 = 0.050; d0 <= 0.12; d0 += 0.0025) { const ok = w => sg * wpos[3*w] > 0 && pure[w] && Math.hypot(wpos[3*w]-wp.x, wpos[3*w+1]-wp.y, wpos[3*w+2]-wp.z) > d0;
    const lab = new Int32Array(u).fill(-1); const cs = []; for (let w = 0; w < u; w++) { if (lab[w] >= 0 || !ok(w)) continue; const q = [w]; lab[w] = cs.length; const mem = []; while (q.length) { const x = q.pop(); mem.push(x); for (const y of adj[x].keys()) if (lab[y] < 0 && ok(y)) { lab[y] = cs.length; q.push(y); } } cs.push(mem); }
    const big = cs.filter(c => c.length > 30); if (big.length >= 5) { comps = big.sort((a, b) => b.length - a.length).slice(0, 5); break; } }
  r.cutRadius_mm = +(d0 * 1000).toFixed(1);
  if (!comps) { r.err = 'five-finger split failed'; res[s] = r; continue; }
  // 命名：按 z（前=拇指侧 +z）排序 → 拇指 z 最大？T 字掌心朝下，拇指在前（+z）
  const cen = c => [0, 1, 2].map(e => c.reduce((a, w) => a + wpos[3*w+e], 0) / c.length);
  const F = comps.map(c => ({ c, m: cen(c) })).sort((a, b) => b.m[2] - a.m[2]); const NMS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  const fid = new Int8Array(u).fill(-1); F.forEach((f, k) => f.c.forEach(w => fid[w] = k));
  r.fingers = F.map((f, k) => { const set = new Set(f.c); let tri = 0, el = 0, ne = 0; for (let t = 0; t < I.length; t += 3) { const ws = [Wd[I[t]], Wd[I[t+1]], Wd[I[t+2]]]; if (!ws.every(w => set.has(w))) continue; tri++; for (let e = 0; e < 3; e++) { el += adj[ws[e]].get(ws[(e+1)%3]); ne++; } }
    const len = Math.max(...f.c.map(w => Math.hypot(wpos[3*w]-wp.x, wpos[3*w+1]-wp.y, wpos[3*w+2]-wp.z))) - d0;
    return { name: NMS[k], verts: f.c.length, tris: tri, meanEdge_mm: +(el / ne * 1000).toFixed(2), freeLen_mm: +(len * 1000).toFixed(1), centroid: f.m.map(v => +v.toFixed(4)) }; });
  // 指间最小间隙（相邻指）：网格哈希
  const cell = 0.004; const Hh = new Map(); for (let w = 0; w < u; w++) { if (fid[w] < 0) continue; const k = `${Math.floor(wpos[3*w]/cell)},${Math.floor(wpos[3*w+1]/cell)},${Math.floor(wpos[3*w+2]/cell)}`; (Hh.get(k) || Hh.set(k, []).get(k)).push(w); }
  const gap = {}; for (let w = 0; w < u; w++) { if (fid[w] < 0) continue; const cx = Math.floor(wpos[3*w]/cell), cy = Math.floor(wpos[3*w+1]/cell), cz = Math.floor(wpos[3*w+2]/cell);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (const v of (Hh.get(`${cx+dx},${cy+dy},${cz+dz}`) || [])) { if (fid[v] <= fid[w]) continue; const d = Math.hypot(wpos[3*w]-wpos[3*v], wpos[3*w+1]-wpos[3*v+1], wpos[3*w+2]-wpos[3*v+2]); const k = NMS[fid[w]] + '-' + NMS[fid[v]]; if (!(k in gap) || d < gap[k].mm / 1000) gap[k] = { mm: +(d * 1000).toFixed(2), at: [wpos[3*w], wpos[3*w+1], wpos[3*w+2]].map(q => +q.toFixed(4)) }; } }
  r.minGap = gap;
  // 近接触（整只手，欧氏 <1.5 mm 且图距 >25 mm）
  const cellN = 0.002; const H2 = new Map(); const mine = []; for (let w = 0; w < u; w++) if (sg * wpos[3*w] > 0) { mine.push(w); const k = `${Math.floor(wpos[3*w]/cellN)},${Math.floor(wpos[3*w+1]/cellN)},${Math.floor(wpos[3*w+2]/cellN)}`; (H2.get(k) || H2.set(k, []).get(k)).push(w); }
  const geo = (a, b, lim) => { const dist = new Map([[a, 0]]); const Q = [[0, a]]; while (Q.length) { Q.sort((x, y) => y[0] - x[0]); const [d, x] = Q.pop(); if (x === b) return d; if (d > lim) return Infinity; if (d > dist.get(x)) continue; for (const [y, l] of adj[x]) { const nd = d + l; if (nd < (dist.get(y) ?? Infinity)) { dist.set(y, nd); Q.push([nd, y]); } } } return Infinity; };
  let near = 0; const nearAt = []; for (const w of mine) { const cx = Math.floor(wpos[3*w]/cellN), cy = Math.floor(wpos[3*w+1]/cellN), cz = Math.floor(wpos[3*w+2]/cellN);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const v of (H2.get(`${cx+dx},${cy+dy},${cz+dz}`) || [])) { if (v <= w) continue; const d = Math.hypot(wpos[3*w]-wpos[3*v], wpos[3*w+1]-wpos[3*v+1], wpos[3*w+2]-wpos[3*v+2]); if (d > 0.0015) continue; if (geo(w, v, 0.025) <= 0.025) continue; near++; if (nearAt.length < 10) nearAt.push([wpos[3*w], wpos[3*w+1], wpos[3*w+2]].map(q => +q.toFixed(4)).concat([+(d * 1000).toFixed(2)])); } }
  r.nearContact = { pairs: near, sample: nearAt };
  // 三角形质量
  let deg = 0, flipN = 0, sharp = 0; const degAt = [], flipAt = [];
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; if (sg * (X[3*a] + X[3*b] + X[3*c]) < 0) continue;
    const P3 = [a, b, c].map(i => new T.Vector3(X[3*i], X[3*i+1], X[3*i+2])); const e1 = P3[1].clone().sub(P3[0]), e2 = P3[2].clone().sub(P3[0]); const nn = e1.clone().cross(e2); const A = nn.length() / 2;
    const ang = [0, 1, 2].map(k => { const u1 = P3[(k+1)%3].clone().sub(P3[k]), u2 = P3[(k+2)%3].clone().sub(P3[k]); return u1.angleTo(u2) * 180 / Math.PI; });
    if (A < 1e-10 || Math.min(...ang) < 3) { deg++; if (degAt.length < 8) degAt.push(P3[0].toArray().map(q => +q.toFixed(4))); }
    const ns = new T.Vector3(NB[3*a] + NB[3*b] + NB[3*c], NB[3*a+1] + NB[3*b+1] + NB[3*c+1], NB[3*a+2] + NB[3*b+2] + NB[3*c+2]); if (A > 1e-10 && ns.dot(nn) < 0) { flipN++; if (flipAt.length < 8) flipAt.push(P3[0].toArray().map(q => +q.toFixed(4))); } }
  // 二面角
  const fnm = new Map(); for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; if (sg * X[3*a] < 0) continue; const P3 = [a, b, c].map(i => new T.Vector3(X[3*i], X[3*i+1], X[3*i+2])); const nn = P3[1].clone().sub(P3[0]).cross(P3[2].clone().sub(P3[0])).normalize();
    for (let e = 0; e < 3; e++) { const wa = Wd[[a, b, c][e]], wb = Wd[[a, b, c][(e+1)%3]]; const k = wa < wb ? wa * 1e7 + wb : wb * 1e7 + wa; const L = fnm.get(k); if (L) L.push(nn); else fnm.set(k, [nn]); } }
  let open = 0; const openX = []; for (const [k, L] of fnm) { if (L.length === 2 && L[0].angleTo(L[1]) * 180 / Math.PI > 70) sharp++; if (L.length === 1) { open++; const wa = Math.floor(k / 1e7); openX.push(Math.abs(wpos[3*wa])); } }
  r.tri = { degenerate: deg, degAt, storedNormalFlip: flipN, flipAt, sharpEdges70: sharp, openEdges: open, openAbsX: open ? [Math.min(...openX), Math.max(...openX)].map(q => +q.toFixed(4)) : null };
  res[s] = r; }
fs.writeFileSync(of, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1));
