// 静态网格体检（rest，只读）：node tools/static.mjs <coach.glb> <hair.glb> <out.json>
// 每图元：开放边/非流形边/边界环（焊接 0.01 mm）、近距未焊接缝（边界点对 0.01–1 mm）、拆分顶点（同位多索引）的权重/morph/法线差（姿势下会裂开或出硬边）、
// 退化/细长三角形、存储法线与绕序面法线反向、相邻面绕序不一致；层间：衣物/袜/鞋/头发 × 皮肤 静止穿插（有符号距离 <0）与过近（0–1 mm）。
import fs from 'node:fs';
import { loadModel, T } from '../lib/rig.mjs';
import { readGlb, acc } from '../lib/glb.mjs';
const [mf, hf, of] = process.argv.slice(2);
const M = await loadModel(mf); const g = M.g; const NAMES = ['skin', 'shirt', 'pants', 'sock', 'hand', 'shoe5', 'shoe6', 'shoe7'];
const BONES = M.R.names.filter(n => !/Twist|Bend|Blend/.test(n));
const near = (x, y, z) => { let b = '', d = 1e9; for (const n of BONES) { const p = M.restW[n]; const e = Math.hypot(x - p.x, y - p.y, z - p.z); if (e < d) { d = e; b = n; } } return b; };
const f3 = a => a.map(v => +v.toFixed(3));
// 读法线（绑定空间，IBM 只含平移/缩放 → 方向用 IBM 线性部分变换后归一）
const ibm0 = M.R.ibm; const rotN = (x, y, z) => { const m = ibm0; const v = [m[0]*x+m[4]*y+m[8]*z, m[1]*x+m[5]*y+m[9]*z, m[2]*x+m[6]*y+m[10]*z]; const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
const prims = g.json.meshes[0].primitives;
function weld(X, n, q = 1e5) { const m = new Map(), W = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*q)},${Math.round(X[3*i+1]*q)},${Math.round(X[3*i+2]*q)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return { W, u }; }
function faceN(X, a, b, c) { const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n); return { n: l ? n.map(v => v / l) : [0, 0, 0], A: l / 2 }; }
const res = { model: mf, prims: {}, layers: {} };
const allMorph = (pi) => (prims[pi].targets || []).length;
const TOP = {};
for (let pi = 0; pi < M.P.length; pi++) {
  const p = M.P[pi], X = p.X, n = p.pos.n, I = p.idx.arr, nt = I.length / 3; const pr = prims[pi];
  const N = pr.attributes.NORMAL != null ? acc(g, pr.attributes.NORMAL).arr : null;
  const { W, u } = weld(X, n); TOP[pi] = { W, u };
  // 边（焊接后）
  const E = new Map(); const dirE = new Map(); let degen = 0, sliver = 0; const degL = [], flipL = []; let flip = 0;
  const FN = new Float64Array(nt * 3), FA = new Float64Array(nt);
  for (let t = 0; t < nt; t++) { const a = I[3*t], b = I[3*t+1], c = I[3*t+2]; const f = faceN(X, a, b, c); FN.set(f.n, 3*t); FA[t] = f.A;
    const wa = W[a], wb = W[b], wc = W[c]; if (wa === wb || wb === wc || wa === wc || f.A < 1e-10) { degen++; if (degL.length < 20) degL.push(f3([X[3*a], X[3*a+1], X[3*a+2]])); continue; }
    // 最小角
    const L = [[a, b], [b, c], [c, a]].map(([i, j]) => Math.hypot(X[3*i]-X[3*j], X[3*i+1]-X[3*j+1], X[3*i+2]-X[3*j+2])); const lmax = Math.max(...L); if (2 * f.A / lmax / lmax < 0.0175) sliver++;   // 高/最长边 < 1°量级
    if (N) { let s = [0, 0, 0]; for (const v of [a, b, c]) { const r = rotN(N[3*v], N[3*v+1], N[3*v+2]); s[0] += r[0]; s[1] += r[1]; s[2] += r[2]; } if (s[0]*f.n[0] + s[1]*f.n[1] + s[2]*f.n[2] < 0) { flip++; if (flipL.length < 2000) flipL.push(t); } }
    for (const [i, j] of [[wa, wb], [wb, wc], [wc, wa]]) { const k = i < j ? i * 4e6 + j : j * 4e6 + i; E.set(k, (E.get(k) || 0) + 1); dirE.set(k, (dirE.get(k) || 0) + (i < j ? 1 : -1)); } }
  let open = 0, nonman = 0, incons = 0; const openE = [], nmL = [];
  for (const [k, c] of E) { if (c === 1) { open++; openE.push(k); } else if (c > 2) { nonman++; if (nmL.length < 50) nmL.push(k); } else if (c === 2 && dirE.get(k) !== 0) incons++; }
  // 焊接后代表点坐标
  const rep = new Int32Array(u).fill(-1); for (let i = 0; i < n; i++) if (rep[W[i]] < 0) rep[W[i]] = i; const PX = w => [X[3*rep[w]], X[3*rep[w]+1], X[3*rep[w]+2]];
  // 边界环
  const adj = new Map(); for (const k of openE) { const i = Math.floor(k / 4e6), j = k % 4e6; (adj.get(i) || adj.set(i, []).get(i)).push(j); (adj.get(j) || adj.set(j, []).get(j)).push(i); }
  const seen = new Set(); const loops = [];
  for (const s of adj.keys()) { if (seen.has(s)) continue; const st = [s]; const comp = []; seen.add(s); while (st.length) { const v = st.pop(); comp.push(v); for (const w of adj.get(v)) if (!seen.has(w)) { seen.add(w); st.push(w); } }
    const P = comp.map(PX); const c = [0, 1, 2].map(k => P.reduce((s, q) => s + q[k], 0) / P.length); let len = 0; for (const v of comp) for (const w of adj.get(v)) if (w > v) { const a = PX(v), b = PX(w); len += Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]); }
    const ext = [0, 1, 2].map(k => +(Math.max(...P.map(q => q[k])) - Math.min(...P.map(q => q[k]))).toFixed(3));
    loops.push({ nv: comp.length, len: +len.toFixed(3), c: f3(c), ext, bone: near(...c) }); }
  loops.sort((a, b) => b.len - a.len);
  // 近距未焊接缝：边界顶点之间 0.01–1 mm
  const bset = [...adj.keys()]; const H = new Map(); const cell = 0.002; for (const w of bset) { const q = PX(w); const k = q.map(v => Math.floor(v / cell)).join(','); (H.get(k) || H.set(k, []).get(k)).push(w); }
  const gaps = []; for (const w of bset) { const q = PX(w); const b = q.map(v => Math.floor(v / cell)); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const L = H.get(`${b[0]+dx},${b[1]+dy},${b[2]+dz}`); if (!L) continue; for (const w2 of L) { if (w2 <= w) continue; const r = PX(w2); const d = Math.hypot(q[0]-r[0], q[1]-r[1], q[2]-r[2]); if (d < 0.001) gaps.push({ d: +(d * 1000).toFixed(3), at: f3(q), bone: near(...q) }); } } }
  // 拆分顶点：同一焊接点的多个索引，比较权重向量、morph、法线
  const groups = new Map(); for (let i = 0; i < n; i++) { const w = W[i]; (groups.get(w) || groups.set(w, []).get(w)).push(i); }
  const wv = i => { const o = {}; for (let q = 0; q < 4; q++) { const ww = p.W.arr[4*i+q]; if (ww) o[p.J.arr[4*i+q]] = (o[p.J.arr[4*i+q]] || 0) + ww; } return o; };
  const dqs = p.dqs;
  let splitN = 0, wDiff = 0, dqDiff = 0, nDiff30 = 0, nDiff60 = 0; const wDL = [], nDL = [], dqL = [];
  // morph 差：读所有 morph target（稀疏），比较同组索引
  const MT = (pr.targets || []).map(t => t.POSITION); let mDiff = 0; const mDL = [];
  const D = MT.length ? MT.map(ai => { const a = g.json.accessors[ai]; return a; }) : [];
  // 只对 jointFix 里登记的 corr 组读
  const corrSets = []; for (const key of ['corr', 'corrE', 'corrK', 'corrA']) { const C = M[key]; if (C && C.cfg.prim === pi) corrSets.push(...C.D); } if (M.corrS && M.corrS.D[pi]) corrSets.push(...M.corrS.D[pi]);
  for (const [w, L] of groups) { if (L.length < 2) continue; splitN++; const a = L[0];
    const wa = wv(a); let md = 0, nd = 0, dd = 0, mm = 0;
    for (const b of L.slice(1)) { const wb = wv(b); const ks = new Set([...Object.keys(wa), ...Object.keys(wb)]); let s = 0; for (const k of ks) s += Math.abs((wa[k] || 0) - (wb[k] || 0)); md = Math.max(md, s);
      if (dqs) dd = Math.max(dd, Math.abs(dqs[a] - dqs[b]));
      if (N) { const r1 = rotN(N[3*a], N[3*a+1], N[3*a+2]), r2 = rotN(N[3*b], N[3*b+1], N[3*b+2]); nd = Math.max(nd, Math.acos(Math.max(-1, Math.min(1, r1[0]*r2[0]+r1[1]*r2[1]+r1[2]*r2[2]))) * 180 / Math.PI); }
      for (const Dk of corrSets) { const e = Math.hypot(Dk[3*a]-Dk[3*b], Dk[3*a+1]-Dk[3*b+1], Dk[3*a+2]-Dk[3*b+2]); if (e > mm) mm = e; } }
    const q = [X[3*a], X[3*a+1], X[3*a+2]];
    if (md > 0.02) { wDiff++; if (wDL.length < 30) wDL.push({ dw: +md.toFixed(3), at: f3(q), bone: near(...q) }); }
    if (dd > 0.05) { dqDiff++; if (dqL.length < 30) dqL.push({ d: +dd.toFixed(3), at: f3(q), bone: near(...q) }); }
    if (nd > 30) { nDiff30++; if (nd > 60) nDiff60++; if (nDL.length < 3000) nDL.push({ deg: +nd.toFixed(0), at: f3(q), bone: near(...q) }); }
    if (mm > 1e-4) { mDiff++; if (mDL.length < 30) mDL.push({ mm: +(mm * 1000).toFixed(2), at: f3(q), bone: near(...q) }); } }
  // 存储法线 vs 焊接邻面法线（面积加权）
  const acN = new Float64Array(u * 3); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const w = W[I[3*t+e]]; acN[3*w] += FN[3*t] * FA[t]; acN[3*w+1] += FN[3*t+1] * FA[t]; acN[3*w+2] += FN[3*t+2] * FA[t]; }
  let nrev = 0; const nrevL = []; if (N) for (let i = 0; i < n; i++) { const w = W[i]; const r = rotN(N[3*i], N[3*i+1], N[3*i+2]); const a = acN.subarray(3*w, 3*w+3); const l = Math.hypot(...a); if (!l) continue; if ((r[0]*a[0]+r[1]*a[1]+r[2]*a[2]) / l < 0) { nrev++; if (nrevL.length < 30) nrevL.push({ at: f3([X[3*i], X[3*i+1], X[3*i+2]]), bone: near(X[3*i], X[3*i+1], X[3*i+2]) }); } }
  const flipLoc = clusterTris(flipL.map(t => { const a = I[3*t]; return [X[3*a], X[3*a+1], X[3*a+2]]; }));
  const nDLc = clusterPts(nDL.map(o => o.at), nDL.map(o => o.deg));
  res.prims[pi] = { name: NAMES[pi], mat: p.mat, verts: n, welded: u, tris: nt, morphs: allMorph(pi), open, nonman, inconsistentEdges: incons, loops: loops.slice(0, 40), loopCount: loops.length,
    nearGap: { count: gaps.length, items: gaps.slice(0, 30) }, degen, degL, sliver, flip, flipLoc, normalReversed: nrev, nrevL,
    split: { groups: splitN, weightDiff: wDiff, weightDiffL: wDL, dqsDiff: dqDiff, dqsL: dqL, morphDiff: mDiff, morphDiffL: mDL, normal30: nDiff30, normal60: nDiff60, normalClusters: nDLc.slice(0, 25) },
    nonmanL: nmL.slice(0, 20).map(k => { const i = Math.floor(k / 4e6); const q = PX(i); return { at: f3(q), bone: near(...q) }; }) };
  console.error('prim', pi, NAMES[pi], JSON.stringify({ open, nonman, incons, loops: loops.length, gaps: gaps.length, degen, sliver, flip, nrev, split: splitN, wDiff, dqDiff, mDiff, nDiff30 }));
}
function clusterPts(P, V, r = 0.03) { const C = []; P.forEach((q, i) => { let c = C.find(c => Math.hypot(c.s[0]/c.n - q[0], c.s[1]/c.n - q[1], c.s[2]/c.n - q[2]) < r); if (!c) C.push(c = { s: [0, 0, 0], n: 0, vmax: 0 }); c.s[0] += q[0]; c.s[1] += q[1]; c.s[2] += q[2]; c.n++; c.vmax = Math.max(c.vmax, V ? V[i] : 0); });
  return C.sort((a, b) => b.n - a.n).map(c => { const q = c.s.map(v => v / c.n); return { n: c.n, at: f3(q), bone: near(...q), vmax: c.vmax }; }); }
function clusterTris(P) { return clusterPts(P, null).slice(0, 20); }
// ---------- 层间：有符号距离 ----------
function triIndex(Xs, Is, cell = 0.02) { const H = new Map(); const tris = []; for (let m = 0; m < Xs.length; m++) { const X = Xs[m], I = Is[m]; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2];
  const P = [a, b, c].map(v => [X[3*v], X[3*v+1], X[3*v+2]]); const f = faceN(X, a, b, c); if (f.A < 1e-12) continue; const k0 = tris.length; tris.push({ P, n: f.n });
  const lo = [0, 1, 2].map(k => Math.floor(Math.min(P[0][k], P[1][k], P[2][k]) / cell)), hi = [0, 1, 2].map(k => Math.floor(Math.max(P[0][k], P[1][k], P[2][k]) / cell));
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const kk = x + ',' + y + ',' + z; (H.get(kk) || H.set(kk, []).get(kk)).push(k0); } } } return { H, tris, cell }; }
function closestPt(p, P) { // Ericson
  const [a, b, c] = P; const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], ac = [c[0]-a[0], c[1]-a[1], c[2]-a[2]], ap = [p[0]-a[0], p[1]-a[1], p[2]-a[2]]; const dt = (u, v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const d1 = dt(ab, ap), d2 = dt(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
  const bp = [p[0]-b[0], p[1]-b[1], p[2]-b[2]]; const d3 = dt(ab, bp), d4 = dt(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0]+v*ab[0], a[1]+v*ab[1], a[2]+v*ab[2]]; }
  const cp = [p[0]-c[0], p[1]-c[1], p[2]-c[2]]; const d5 = dt(ab, cp), d6 = dt(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0]+w*ac[0], a[1]+w*ac[1], a[2]+w*ac[2]]; }
  const va = d3*d6 - d5*d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0]+w*(c[0]-b[0]), b[1]+w*(c[1]-b[1]), b[2]+w*(c[2]-b[2])]; }
  const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den; return [a[0]+ab[0]*v+ac[0]*w, a[1]+ab[1]*v+ac[1]*w, a[2]+ab[2]*v+ac[2]*w]; }
function signedD(idx, p, maxR = 0.03) { const b = p.map(v => Math.floor(v / idx.cell)); let best = 1e9, bs = 1; const seen = new Set(); const R = Math.ceil(maxR / idx.cell);
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) { const L = idx.H.get(`${b[0]+dx},${b[1]+dy},${b[2]+dz}`); if (!L) continue; for (const k of L) { if (seen.has(k)) continue; seen.add(k); const tr = idx.tris[k];
    const q = closestPt(p, tr.P); const d = Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]); if (d < best - 1e-9) { best = d; const s = (p[0]-q[0])*tr.n[0] + (p[1]-q[1])*tr.n[1] + (p[2]-q[2])*tr.n[2]; bs = s >= 0 ? 1 : -1; } } }
  return best > maxR ? null : best * bs; }
function layer(name, outerPts, innerIdx, thrClose = 0.001) { let inside = 0, close = 0, tot = 0; const inL = [], clL = [], depth = [];
  for (const p of outerPts) { const d = signedD(innerIdx, p); if (d === null) continue; tot++; if (d < 0 && d > -0.025) { inside++; inL.push(p); depth.push(-d * 1000); } else if (d >= 0 && d < thrClose) { close++; clL.push(p); } }
  depth.sort((a, b) => b - a);
  const r = { tested: tot, inside, close, depthMax: +(depth[0] || 0).toFixed(2), depthP90: +(depth[Math.floor(depth.length * 0.1)] || 0).toFixed(2), insideClusters: clusterPts(inL, null, 0.04).slice(0, 15), closeClusters: clusterPts(clL, null, 0.04).slice(0, 15) };
  res.layers[name] = r; console.error('layer', name, JSON.stringify({ tested: tot, inside, close, depthMax: r.depthMax })); }
const pts = pi => { const X = M.P[pi].X; const o = []; for (let i = 0; i < X.length; i += 3) o.push([X[i], X[i+1], X[i+2]]); return o; };
const skinIdx = triIndex([M.P[0].X, M.P[4].X], [M.P[0].idx.arr, M.P[4].idx.arr]);
// 去重：同位顶点只测一次
const uniq = P => { const m = new Map(); for (const p of P) m.set(p.map(v => Math.round(v * 1e5)).join(','), p); return [...m.values()]; };
layer('shirt×skin', uniq(pts(1)), skinIdx);
layer('pants×skin', uniq(pts(2)), skinIdx);
layer('sock×skin', uniq(pts(3)), skinIdx);
for (const pi of [5, 6, 7]) layer(`shoe${pi}×skin`, uniq(pts(pi)), skinIdx);
const pantsIdx = triIndex([M.P[2].X], [M.P[2].idx.arr]); layer('shirt×pants(衬衫点在裤内=塞进)', uniq(pts(1)), pantsIdx);
const shirtIdx = triIndex([M.P[1].X], [M.P[1].idx.arr]); layer('pants×shirt(裤点在衬衫内)', uniq(pts(2)), shirtIdx);
const sockIdx = triIndex([M.P[3].X], [M.P[3].idx.arr]); for (const pi of [5, 6, 7]) layer(`shoe${pi}×sock`, uniq(pts(pi)), sockIdx); layer('pants×sock', uniq(pts(2)).filter(p => p[1] < 0.35), sockIdx);
// 头发（head 局部坐标 + head 静止位置）
{ const hg = await readGlb(hf); const node = hg.json.nodes.find(n => n.name === 'hair_spiky'); const hp = hg.json.meshes[node.mesh].primitives[0]; const P = acc(hg, hp.attributes.POSITION).arr; const H = M.restW.head; const o = [];
  const tr = node.translation || [0, 0, 0]; for (let i = 0; i < P.length; i += 3) o.push([P[i] + tr[0] + H.x, P[i+1] + tr[1] + H.y, P[i+2] + tr[2] + H.z]);
  const ys = o.map(p => p[1]); res.hairInfo = { verts: o.length, yRange: [Math.min(...ys), Math.max(...ys)].map(v => +v.toFixed(3)) };
  layer('hair×skin', uniq(o), skinIdx);
  // 头发自身开放边
  const I = acc(hg, hp.indices).arr; const { W } = weld(P, P.length / 3); const E = new Map(); for (let t = 0; t < I.length; t += 3) for (const [i, j] of [[W[I[t]], W[I[t+1]]], [W[I[t+1]], W[I[t+2]]], [W[I[t+2]], W[I[t]]]]) { const k = i < j ? i * 4e6 + j : j * 4e6 + i; E.set(k, (E.get(k) || 0) + 1); }
  let open = 0, nm = 0; for (const c of E.values()) { if (c === 1) open++; else if (c > 2) nm++; } res.hairInfo.open = open; res.hairInfo.nonman = nm; }
fs.writeFileSync(of, JSON.stringify(res, null, 1)); console.error('done');
