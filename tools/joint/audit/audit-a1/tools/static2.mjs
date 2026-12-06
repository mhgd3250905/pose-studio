// 静态体检 2（全身焊接，跨图元）：node tools/static2.mjs <coach.glb> <out.json>
// 身体 = 皮肤0/衬衫1/裤2/袜3/手4 是一张连续曲面按材质拆分（缝线顶点同位）。这里：
//  ① 全身焊接后的真开放边界（=身体表面真正的洞/边）与近距未焊接点对（0.01–1 mm，且图距 > 3 环）；
//  ② 跨图元缝线点对的蒙皮权重 / DQS / 每组 corr morph 是否一致（不一致 → 姿势下缝线裂开）；
//  ③ 静止全身非相邻三角形相交（Möller，同 lib/isect）；
//  ④ 过近：顶点到「图距 > 2.5 cm 的其它曲面」< 1 mm（夹层、贴面）。
import fs from 'node:fs';
import { loadModel, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [mf, of] = process.argv.slice(2); const M = await loadModel(mf);
const BODY = [0, 1, 2, 3, 4], NM = ['skin', 'shirt', 'pants', 'sock', 'hand'];
const BONES = M.R.names.filter(n => !/Twist|Bend|Blend/.test(n));
const near = (x, y, z) => { let b = '', d = 1e9; for (const n of BONES) { const p = M.restW[n]; const e = Math.hypot(x - p.x, y - p.y, z - p.z); if (e < d) { d = e; b = n; } } return b; };
const f3 = a => a.map(v => +v.toFixed(3));
// 合并
let n = 0; const off = {}; for (const pi of BODY) { off[pi] = n; n += M.P[pi].pos.n; }
const X = new Float64Array(n * 3), PI = new Int8Array(n), LI = new Int32Array(n); const IX = [];
for (const pi of BODY) { const p = M.P[pi]; X.set(p.X, off[pi] * 3); PI.fill(pi, off[pi], off[pi] + p.pos.n); for (let i = 0; i < p.pos.n; i++) LI[off[pi] + i] = i; for (const v of p.idx.arr) IX.push(v + off[pi]); }
const ix = Uint32Array.from(IX); const nt = ix.length / 3;
const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; }
const rep = new Int32Array(u).fill(-1); const members = Array.from({ length: u }, () => []); for (let i = 0; i < n; i++) { if (rep[Wd[i]] < 0) rep[Wd[i]] = i; members[Wd[i]].push(i); }
const PX = w => [X[3*rep[w]], X[3*rep[w]+1], X[3*rep[w]+2]];
const E = new Map(); const NB = Array.from({ length: u }, () => new Set());
for (let t = 0; t < nt; t++) { const w = [Wd[ix[3*t]], Wd[ix[3*t+1]], Wd[ix[3*t+2]]]; if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue;
  for (let e = 0; e < 3; e++) { const a = w[e], b = w[(e+1)%3]; const k = a < b ? a * 4e6 + b : b * 4e6 + a; E.set(k, (E.get(k) || 0) + 1); NB[a].add(b); NB[b].add(a); } }
const res = { model: mf };
// ① 开放边界
let open = 0, nonman = 0; const adj = new Map(); for (const [k, c] of E) { if (c === 1) { open++; const i = Math.floor(k / 4e6), j = k % 4e6; (adj.get(i) || adj.set(i, []).get(i)).push(j); (adj.get(j) || adj.set(j, []).get(j)).push(i); } else if (c > 2) nonman++; }
const seen = new Set(); const loops = [];
for (const s of adj.keys()) { if (seen.has(s)) continue; const st = [s], comp = []; seen.add(s); while (st.length) { const v = st.pop(); comp.push(v); for (const w of adj.get(v)) if (!seen.has(w)) { seen.add(w); st.push(w); } }
  const P = comp.map(PX); const c = [0, 1, 2].map(k => P.reduce((s, q) => s + q[k], 0) / P.length); let len = 0; for (const v of comp) for (const w of adj.get(v)) if (w > v) { const a = PX(v), b = PX(w); len += Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]); }
  const pr = [...new Set(comp.flatMap(w => members[w].map(i => NM[PI[i]])))];
  loops.push({ nv: comp.length, len: +len.toFixed(3), c: f3(c), ext: [0, 1, 2].map(k => +(Math.max(...P.map(q => q[k])) - Math.min(...P.map(q => q[k]))).toFixed(3)), bone: near(...c), prims: pr }); }
loops.sort((a, b) => b.len - a.len); res.open = { edges: open, nonmanifold: nonman, loops };
// 图距 BFS（沿边长，限半径）
function ball(w0, R) { const d = new Map([[w0, 0]]); const q = [w0]; while (q.length) { const v = q.shift(); const dv = d.get(v); const pv = PX(v); for (const w of NB[v]) { const pw = PX(w); const nd = dv + Math.hypot(pv[0]-pw[0], pv[1]-pw[1], pv[2]-pw[2]); if (nd > R) continue; if (!d.has(w) || d.get(w) > nd + 1e-9) { d.set(w, nd); q.push(w); } } } return d; }
// 近距未焊接：边界顶点对 <1 mm 且图距 > 5 mm
{ const B = [...adj.keys()]; const H = new Map(), c = 0.002; for (const w of B) { const k = PX(w).map(v => Math.floor(v / c)).join(','); (H.get(k) || H.set(k, []).get(k)).push(w); }
  const gaps = []; for (const w of B) { const q = PX(w), b = q.map(v => Math.floor(v / c)); let bl = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const w2 of H.get(`${b[0]+dx},${b[1]+dy},${b[2]+dz}`) || []) { if (w2 <= w) continue; const r = PX(w2); const d = Math.hypot(q[0]-r[0], q[1]-r[1], q[2]-r[2]); if (d >= 0.001) continue; bl ??= ball(w, 0.006); if (bl.has(w2)) continue; gaps.push({ d_mm: +(d * 1000).toFixed(3), at: f3(q), bone: near(...q), prims: [...new Set([...members[w], ...members[w2]].map(i => NM[PI[i]]))] }); } }
  res.nearGap = { count: gaps.length, items: gaps.slice(0, 40) }; }
// ② 缝线一致性
{ const wv = i => { const p = M.P[PI[i]], li = LI[i]; const o = {}; for (let q = 0; q < 4; q++) { const ww = p.W.arr[4*li+q]; if (ww) o[p.J.arr[4*li+q]] = (o[p.J.arr[4*li+q]] || 0) + ww; } return o; };
  const dq = i => M.P[PI[i]].dqs ? M.P[PI[i]].dqs[LI[i]] : 0;
  const morphOf = (i) => { const pi = PI[i], li = LI[i]; const o = {}; for (const key of ['corr', 'corrE', 'corrK', 'corrA']) { const C = M[key]; if (!C) continue; C.D.forEach((D, k) => { const v = C.cfg.prim === pi ? [D[3*li], D[3*li+1], D[3*li+2]] : [0, 0, 0]; o[key + k] = v; }); }
    if (M.corrS) M.corrS.cfg.targets.forEach((_, k) => { const D = M.corrS.D[pi]?.[k]; o['corrS' + k] = D ? [D[3*li], D[3*li+1], D[3*li+2]] : [0, 0, 0]; }); return o; };
  const seams = {}; const bad = [];
  for (let w = 0; w < u; w++) { const L = members[w]; const ps = [...new Set(L.map(i => PI[i]))]; if (ps.length < 2) continue; const key = ps.map(p => NM[p]).sort().join('|'); const S = seams[key] || (seams[key] = { pairs: 0, wDiff: 0, dqDiff: 0, mDiff: 0, mMax_mm: 0, mGroups: {}, at: [] });
    S.pairs++; const a = L[0]; const wa = wv(a), ma = morphOf(a);
    for (const b of L.slice(1)) { if (PI[b] === PI[a]) continue; const wb = wv(b); const ks = new Set([...Object.keys(wa), ...Object.keys(wb)]); let s = 0; for (const k of ks) s += Math.abs((wa[k] || 0) - (wb[k] || 0)); if (s > 0.02) S.wDiff++;
      if (Math.abs(dq(a) - dq(b)) > 0.05) S.dqDiff++; const mb = morphOf(b); let mm = 0, gk = null; for (const k of Object.keys(ma)) { const e = Math.hypot(ma[k][0]-mb[k][0], ma[k][1]-mb[k][1], ma[k][2]-mb[k][2]); if (e > mm) { mm = e; gk = k; } }
      if (mm > 2e-4) { S.mDiff++; S.mMax_mm = Math.max(S.mMax_mm, +(mm * 1000).toFixed(2)); const g = gk.replace(/\d+$/, ''); S.mGroups[g] = (S.mGroups[g] || 0) + 1; if (S.at.length < 12) S.at.push({ mm: +(mm * 1000).toFixed(2), slot: gk, at: f3(PX(w)), bone: near(...PX(w)) }); } } }
  res.seams = seams; }
// ③ 静止相交（全身，按部位分区）
{ const t0 = Date.now(); const ci = countIsect([{ X, ix, Wd }], [0, 0.9, 0], 2.0, { cell: 0.01 }); const cls = {}; const at = [];
  const cen = t => [0, 1, 2].map(c => (X[3*ix[t]+c] + X[3*ix[t+1]+c] + X[3*ix[t+2]+c]) / 3);
  for (const [A, B] of ci.hitPairs) { const a = cen(A.t), b = cen(B.t); const k = [NM[PI[ix[A.t]]], NM[PI[ix[B.t]]]].sort().join('×') + '@' + near(...a); cls[k] = (cls[k] || 0) + 1; if (at.length < 4000) at.push(a); }
  res.restIsect = { pairs: ci.pairs, cls: Object.fromEntries(Object.entries(cls).sort((a, b) => b[1] - a[1])), sec: ((Date.now() - t0) / 1000).toFixed(1) }; }
// ④ 过近（贴面 <1 mm，排除图距 2.5 cm 内）
{ const H = new Map(), c = 0.01; const tri = []; for (let t = 0; t < nt; t++) { const a = ix[3*t], b = ix[3*t+1], cc = ix[3*t+2]; const P = [a, b, cc].map(v => [X[3*v], X[3*v+1], X[3*v+2]]); tri.push({ P, w: [Wd[a], Wd[b], Wd[cc]] });
    const lo = [0, 1, 2].map(k => Math.floor(Math.min(P[0][k], P[1][k], P[2][k]) / c)), hi = [0, 1, 2].map(k => Math.floor(Math.max(P[0][k], P[1][k], P[2][k]) / c)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const kk = x + ',' + y + ',' + z; (H.get(kk) || H.set(kk, []).get(kk)).push(t); } }
  const cp = (p, [a, b, cc]) => { const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], ac = [cc[0]-a[0], cc[1]-a[1], cc[2]-a[2]], ap = [p[0]-a[0], p[1]-a[1], p[2]-a[2]]; const dt = (u, v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    const d1 = dt(ab, ap), d2 = dt(ac, ap); if (d1 <= 0 && d2 <= 0) return a; const bp = [p[0]-b[0], p[1]-b[1], p[2]-b[2]]; const d3 = dt(ab, bp), d4 = dt(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0]+v*ab[0], a[1]+v*ab[1], a[2]+v*ab[2]]; }
    const cq = [p[0]-cc[0], p[1]-cc[1], p[2]-cc[2]]; const d5 = dt(ab, cq), d6 = dt(ac, cq); if (d6 >= 0 && d5 <= d6) return cc;
    const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0]+w*ac[0], a[1]+w*ac[1], a[2]+w*ac[2]]; }
    const va = d3*d6 - d5*d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0]+w*(cc[0]-b[0]), b[1]+w*(cc[1]-b[1]), b[2]+w*(cc[2]-b[2])]; }
    const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den; return [a[0]+ab[0]*v+ac[0]*w, a[1]+ab[1]*v+ac[1]*w, a[2]+ab[2]*v+ac[2]*w]; };
  const close = []; const t0 = Date.now(); let tested = 0;
  for (let w = 0; w < u; w++) { const p = PX(w); const b = p.map(v => Math.floor(v / c)); let cand = new Set(); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const t of H.get(`${b[0]+dx},${b[1]+dy},${b[2]+dz}`) || []) cand.add(t);
    let best = 1e9, bt = -1; const hits = []; for (const t of cand) { const q = cp(p, tri[t].P); const d = Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]); if (d < 0.001) hits.push([t, d]); }
    if (!hits.length) continue; tested++; let bl = null; for (const [t, d] of hits) { if (tri[t].w.includes(w)) continue; bl ??= ball(w, 0.025); if (tri[t].w.some(x => bl.has(x))) continue; if (d < best) { best = d; bt = t; } }
    if (bt >= 0) close.push({ d: best, p, a: NM[PI[rep[w]]], b: NM[PI[ix[3*bt]]] }); }
  const cl = {}; for (const o of close) { const k = [o.a, o.b].sort().join('×') + '@' + near(...o.p); const e = cl[k] || (cl[k] = { n: 0, s: [0, 0, 0], dmin: 1 }); e.n++; e.s[0] += o.p[0]; e.s[1] += o.p[1]; e.s[2] += o.p[2]; e.dmin = Math.min(e.dmin, o.d); }
  res.close1mm = { verts: close.length, sec: ((Date.now() - t0) / 1000).toFixed(1), cls: Object.fromEntries(Object.entries(cl).sort((a, b) => b[1].n - a[1].n).map(([k, e]) => [k, { n: e.n, at: f3(e.s.map(v => v / e.n)), dmin_mm: +(e.dmin * 1000).toFixed(3) }])) }; }
fs.writeFileSync(of, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ open: res.open.edges, nonman: res.open.nonmanifold, loops: res.open.loops.map(l => `${l.prims}@${l.bone}:${l.len}`), gaps: res.nearGap.count, seams: Object.fromEntries(Object.entries(res.seams).map(([k, s]) => [k, [s.pairs, s.wDiff, s.dqDiff, s.mDiff, s.mMax_mm, s.mGroups]])), isect: res.restIsect.pairs, close: res.close1mm.verts }, null, 0));
