// W1 腰侧静止网格修形 builder（可在任意同拓扑底版上重放；只改衬衫 prim1 的 POSITION / NORMAL 两个 bufferView + extras.jointFix.waistW1 记录；
//   不动骨、IBM、JOINTS/WEIGHTS/_DQS、morph 槽与 morph delta（delta 原样保留 → 修正形状相对位移语义不变）。
// 做法：衬衫侧腰在 (φ, y) 柱坐标上求径向剖面 r0(φ,y)（水平射线，轴 = (0, y, zc)，φ 从侧向量起、+ 朝 z+），
//   每列（固定 φ）在 [下摆, ytop] 上做 Whittaker 平滑（min Σ(r−r0)² + λΣ(Δ^ord r)²，ord 2/3，下摆 nb 个样本、顶端 nt 个样本硬约束 → 下摆边线、顶端值与斜率连续），
//   Δr 网格再沿 φ 高斯模糊 σφ，乘侧向窗 wφ（|φ|≤phiIn 全量 → phiOut 渐退 0，前后面不动），按顶点 (φ,y) 双线性取 Δr 沿水平径向移动顶点。
//   二阶差分罚项零空间含常数与线性 → 每列面积（体积）近似保持。裤腰保护：有裤子在内侧的高度（y ≤ 裤顶 + pantsPad）只许外移不许内移。
//   法线：焊接网格上按几何重算新旧顶点法线，把原存储法线按 旧→新 几何法线的最小旋转转过去（保留原硬边/平滑分组）。
// usage: node tools/w-build.mjs <in.glb> <params.json|json> <out.glb> [report.json]
import fs from 'node:fs';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
import { weld, countIsect } from '../lib/isect.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(!PJ ? '{}' : PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const PR = { prim: 1, pantsPrim: 2, y0: 0.975, ytop: 1.27, dy: 0.0025, dphi: 1.5, phiMax: 88, phiIn: 50, phiOut: 80, lam: 1000, ord: 2, hole: null, vol: 1, mode: 'col', lc: 0.10, hard: 1e4, topW: 0.04, hemW: 0, hemMu: 0, pfPad: 0.003, pfRamp: 0, xfix: false, xfR: 0.015, cgIt: 4000, nb: 2, nt: 3, sigPhi: 3, pantsPad: 0.008, zc: null, ...C };
const d2r = Math.PI / 180, ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const g = await readGlb(IN); const R = rig(g); const P = meshData(g); const S = P[PR.prim], Pn = P[PR.pantsPrim];
const X = restPos(R, S), XP = restPos(R, Pn); const n = S.pos.n;
// 轴 zc：衬衫在 y∈[1.08,1.14] 的 z 范围中点
let zc = PR.zc; if (zc == null) { let a = 1e9, b = -1e9; for (let i = 0; i < n; i++) { const y = X[3*i+1]; if (y < 1.08 || y > 1.14) continue; a = Math.min(a, X[3*i+2]); b = Math.max(b, X[3*i+2]); } zc = (a + b) / 2; }
// 三角形按 (side, φ 桶) 分桶
function tris(Xa, I) { const L = []; for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t+1], I[t+2]].map(k => [Xa[3*k], Xa[3*k+1], Xa[3*k+2]]); const ys = v.map(p => p[1]); if (Math.max(...ys) < PR.y0 - 0.01 || Math.min(...ys) > PR.ytop + 0.03) continue; L.push(v); } return L; }
const NB = 120; function bucket(L) { const B = [new Map(), new Map()]; for (const v of L) for (let s = 0; s < 2; s++) { const sg = s ? -1 : 1; const ph = v.map(p => Math.atan2(p[2] - zc, sg * p[0]) / d2r); if (v.some(p => sg * p[0] < 0.02)) continue;
    const lo = Math.floor((Math.min(...ph) + 180) / 3), hi = Math.floor((Math.max(...ph) + 180) / 3); if (hi - lo > 30) continue; for (let k = lo; k <= hi; k++) { let a = B[s].get(k); if (!a) B[s].set(k, a = []); a.push(v); } } return B; }
const BS = bucket(tris(X, S.idx.arr)), BP = bucket(tris(XP, Pn.idx.arr));
function ray(B, s, phi, y) { const sg = s ? -1 : 1; const o = [0, y, zc], d = [sg * Math.cos(phi * d2r), 0, Math.sin(phi * d2r)]; const L = B[s].get(Math.floor((phi + 180) / 3)) || []; let best = -1;
  for (const [A, Bv, Cv] of L) { const e1 = [Bv[0]-A[0], Bv[1]-A[1], Bv[2]-A[2]], e2 = [Cv[0]-A[0], Cv[1]-A[1], Cv[2]-A[2]]; const pv = [d[1]*e2[2]-d[2]*e2[1], d[2]*e2[0]-d[0]*e2[2], d[0]*e2[1]-d[1]*e2[0]]; const det = e1[0]*pv[0]+e1[1]*pv[1]+e1[2]*pv[2]; if (Math.abs(det) < 1e-14) continue;
    const tv = [o[0]-A[0], o[1]-A[1], o[2]-A[2]]; const u = (tv[0]*pv[0]+tv[1]*pv[1]+tv[2]*pv[2]) / det; if (u < -1e-9 || u > 1 + 1e-9) continue; const q = [tv[1]*e1[2]-tv[2]*e1[1], tv[2]*e1[0]-tv[0]*e1[2], tv[0]*e1[1]-tv[1]*e1[0]]; const v = (d[0]*q[0]+d[1]*q[1]+d[2]*q[2]) / det; if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    const t = (e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2]) / det; if (t > best) best = t; } return best; }
// Whittaker：(W + λDᵀD) r = W r0，硬约束用大权重
function whit(r0, fixed, lam, dw) { const m = r0.length; const A = Array.from({ length: m }, () => new Float64Array(m)), b = new Float64Array(m);
  for (let i = 0; i < m; i++) { const w = fixed[i] ? 1e9 : dw ? dw[i] : 1; A[i][i] += w; b[i] = w * r0[i]; }
  const c = PR.ord === 3 ? [-1, 3, -3, 1] : [1, -2, 1], o = c.length; for (let i = 0; i + o - 1 < m; i++) for (let a = 0; a < o; a++) for (let e = 0; e < o; e++) A[i+a][i+e] += lam * c[a] * c[e];
  for (let k = 0; k < m; k++) { let p = k; for (let i = k + 1; i < Math.min(m, k + 4); i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i; if (p !== k) { [A[p], A[k]] = [A[k], A[p]]; [b[p], b[k]] = [b[k], b[p]]; }
    for (let i = k + 1; i < Math.min(m, k + 4); i++) { const f = A[i][k] / A[k][k]; if (!f) continue; for (let j = k; j < Math.min(m, k + 6); j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; } }
  const r = new Float64Array(m); for (let i = m - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < Math.min(m, i + 6); j++) s -= A[i][j] * r[j]; r[i] = s / A[i][i]; } return r; }
const NY = Math.round((PR.ytop - PR.y0) / PR.dy) + 1, PHI = []; for (let p = -PR.phiMax; p <= PR.phiMax + 1e-9; p += PR.dphi) PHI.push(+p.toFixed(4));
const D = [0, 1].map(() => PHI.map(() => new Float64Array(NY))); const PT = [0, 1].map(() => new Float64Array(PHI.length)); const rep = { PR: { ...PR, zc }, cols: 0, colsSkipped: 0, maxAbsCol: 0 };
for (let s = 0; s < 2; s++) PHI.forEach((ph, k) => { const r0 = [], ys = []; let first = -1;
  for (let j = 0; j < NY; j++) { const y = PR.y0 + j * PR.dy; const t = ray(BS, s, ph, y); if (t > 0) { if (first < 0) first = j; r0.push(t); ys.push(j); } else if (first >= 0) { r0.length = 0; first = -2; break; } }
  let pt = -1; for (let j = 0; j < NY; j++) { const y = PR.y0 + j * PR.dy; if (y > 1.1) break; if (ray(BP, s, ph, y) > 0) pt = y; } PT[s][k] = pt;
  if (first < 0 || r0.length < PR.nb + PR.nt + 8 || ys[ys.length - 1] !== NY - 1) { rep.colsSkipped++; (rep.skip = rep.skip || []).push([s, ph, first, r0.length]); return; }
  const fixed = r0.map((_, i) => i < PR.nb || i >= r0.length - PR.nt);
  // hole = [yA, yB]：下摆以上到 yA 数据权重 0（最小 Δ^ord 能量填洞 = 重塑），yA→yB 渐入 1；vol = 列面积 Σr 恢复比例（加 sin² 泡函数，下摆与 yB 处值/斜率为 0）
  const dw = PR.hole ? r0.map((_, i) => { const y = PR.y0 + ys[i] * PR.dy; return ss((y - PR.hole[0]) / (PR.hole[1] - PR.hole[0])); }) : null;
  let rs = whit(r0, fixed, PR.lam, dw); rep.cols++;
  if (PR.hole && PR.vol) { const yh = PR.y0 + ys[PR.nb - 1] * PR.dy, yb = PR.hole[1]; const bub = r0.map((_, i) => { const y = PR.y0 + ys[i] * PR.dy; if (y <= yh || y >= yb) return 0; const t = (y - yh) / (yb - yh); return Math.sin(Math.PI * t) ** 2; });
    const sb = bub.reduce((a, c) => a + c, 0); let d0 = 0; for (let i = 0; i < r0.length; i++) d0 += r0[i] - rs[i]; const al = sb > 0 ? PR.vol * d0 / sb : 0; rs = rs.map((v, i) => v + al * bub[i]); (rep.volAlpha = rep.volAlpha || []).push(+(al * 1000).toFixed(2)); }
  for (let i = 0; i < r0.length; i++) { D[s][k][ys[i]] = rs[i] - r0[i]; rep.maxAbsCol = Math.max(rep.maxAbsCol, Math.abs(rs[i] - r0[i])); } });
// 沿 φ 模糊 + 侧向窗
const KW = Math.ceil(3 * PR.sigPhi / PR.dphi), ker = []; for (let q = -KW; q <= KW; q++) ker.push(Math.exp(-((q * PR.dphi) ** 2) / (2 * PR.sigPhi ** 2)));
const DF = [0, 1].map(s => PHI.map((ph, k) => { const o = new Float64Array(NY); const wphi = 1 - ss((Math.abs(ph) - PR.phiIn) / (PR.phiOut - PR.phiIn));
  for (let j = 0; j < NY; j++) { let a = 0, w = 0; for (let q = -KW; q <= KW; q++) { const kk = k + q; if (kk < 0 || kk >= PHI.length) continue; a += ker[q + KW] * D[s][kk][j]; w += ker[q + KW]; } o[j] = wphi * a / w; } return o; }));
const samp = (s, ph, y) => { const fk = (ph + PR.phiMax) / PR.dphi, fj = (y - PR.y0) / PR.dy; if (fk < 0 || fk > PHI.length - 1 || fj < 0 || fj > NY - 1) return 0; const k = Math.min(PHI.length - 2, Math.floor(fk)), j = Math.min(NY - 2, Math.floor(fj)), a = fk - k, b = fj - j;
  return (1 - a) * ((1 - b) * DF[s][k][j] + b * DF[s][k][j+1]) + a * ((1 - b) * DF[s][k+1][j] + b * DF[s][k+1][j+1]); };
const ptAt = (s, ph) => { const k = Math.round((ph + PR.phiMax) / PR.dphi); return k >= 0 && k < PHI.length ? PT[s][k] : -1; };
// 顶点移动（焊接组同一位移）
const Wd = weld(X, n); const NX = new Float64Array(X); let moved = 0, maxD = 0, inward = 0, clamped = 0; const mv = new Uint8Array(n);
for (let i = 0; i < n; i++) { const x = X[3*i], y = X[3*i+1], z = X[3*i+2]; if (y < PR.y0 - 0.005 || y > PR.ytop) continue; const s = x >= 0 ? 0 : 1, sg = s ? -1 : 1; if (sg * x < 0.02) continue;
  const ph = Math.atan2(z - zc, sg * x) / d2r; if (Math.abs(ph) > PR.phiMax) continue; let dr = samp(s, ph, Math.max(PR.y0, y)); if (Math.abs(dr) < 1e-6) continue;
  const pt = ptAt(s, ph); if (dr < 0 && pt > 0 && y <= pt + PR.pantsPad) { dr = 0; clamped++; }
  const ux = sg * Math.cos(ph * d2r), uz = Math.sin(ph * d2r); NX[3*i] = x + dr * ux; NX[3*i+2] = z + dr * uz; mv[i] = 1; moved++; maxD = Math.max(maxD, Math.abs(dr)); if (dr < 0) inward++; }
rep.moved = moved; rep.maxDisp_mm = +(maxD * 1000).toFixed(2); rep.inward = inward; rep.pantsClamped = clamped;
// ---------- mode 'fair'：曲面上屏蔽双调和（screened bi-Laplacian，余切权重）平滑径向标量 r ----------
//   min Σ_Ω |L r|²_M⁻¹ + Σ μ_i M_i (r_i − r0_i)²；μ_i = (2π/lc)⁴ ·(1 + hard·(1 − w_i))，w = 侧向窗 × 顶端窗；Ω 外与衬衫边界环（下摆/领/袖口）Dirichlet 固定；
//   φ、y 两向同时平滑（轮廓是各列的包络，单列平滑不够）。vol>0：加双调和泡函数（Bb = M·1，Ω 外 0）把 Σ M_i Δr_i 恢复 vol 比例。
if (PR.mode === 'fair') { NX.set(X); mv.fill(0); moved = 0; maxD = 0; inward = 0; clamped = 0;
  const nu0 = Math.max(...Wd) + 1, rep0 = new Int32Array(nu0).fill(-1); for (let i = 0; i < n; i++) if (rep0[Wd[i]] < 0) rep0[Wd[i]] = i; const I0 = S.idx.arr;
  const nbr = Array.from({ length: nu0 }, () => new Map()), Ms = new Float64Array(nu0), ecnt = new Map();
  for (let t = 0; t < I0.length; t += 3) { const w3 = [Wd[I0[t]], Wd[I0[t+1]], Wd[I0[t+2]]]; const p = w3.map(w => { const i = rep0[w]; return [X[3*i], X[3*i+1], X[3*i+2]]; });
    const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], crs = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const A2 = Math.hypot(...crs(sub(p[1], p[0]), sub(p[2], p[0]))); if (A2 < 1e-14) continue; for (const w of w3) Ms[w] += A2 / 6;
    for (let e = 0; e < 3; e++) { const a = w3[e], b = w3[(e+1)%3], c = (e+2)%3; const u = sub(p[e], p[c]), v = sub(p[(e+1)%3], p[c]); const ct = dot(u, v) / Math.hypot(...crs(u, v)); nbr[a].set(b, (nbr[a].get(b) || 0) + ct / 2); nbr[b].set(a, (nbr[b].get(a) || 0) + ct / 2);
      const k = a < b ? a * 1e7 + b : b * 1e7 + a; ecnt.set(k, (ecnt.get(k) || 0) + 1); } }
  for (const m of nbr) for (const [k, v] of m) if (v < 1e-4) m.set(k, 1e-4);   // 负余切截断，保持正定
  const bnd = new Uint8Array(nu0); for (const [k, c] of ecnt) if (c === 1) { bnd[Math.floor(k / 1e7)] = 1; bnd[k % 1e7] = 1; }
  // 每个焊接点：侧、φ、r0、窗 w
  const sd = new Int8Array(nu0), r0 = new Float64Array(nu0), wv = new Float64Array(nu0), phv = new Float64Array(nu0);
  for (let w = 0; w < nu0; w++) { const i = rep0[w]; const x = X[3*i], y = X[3*i+1], z = X[3*i+2]; const s = x >= 0 ? 0 : 1, sg = s ? -1 : 1; sd[w] = s; r0[w] = Math.hypot(x, z - zc); const ph = Math.atan2(z - zc, sg * x) / d2r; phv[w] = ph;
    if (sg * x < 0.02 || (bnd[w] && !(PR.hemMu > 0 && y < 1.1)) || y < PR.y0 - 0.02) continue; wv[w] = (1 - ss((Math.abs(ph) - PR.phiIn) / (PR.phiOut - PR.phiIn))) * (1 - ss((y - (PR.ytop - PR.topW)) / PR.topW)); }
  // 下摆渐入：到下摆边界环（y < 1.1 的边界点）的测地距离（Dijkstra，边长）d，w *= ss(d / hemW)
  if (PR.hemW > 0) { const dist = new Float64Array(nu0).fill(1e9); const hq = []; for (let w = 0; w < nu0; w++) if (bnd[w] && X[3*rep0[w]+1] < 1.1) { dist[w] = 0; hq.push(w); }
    const pv2 = w => { const i = rep0[w]; return [X[3*i], X[3*i+1], X[3*i+2]]; }; // 简单 SPFA（距离上限 hemW）
    while (hq.length) { const a = hq.shift(); const pa2 = pv2(a); for (const b of nbr[a].keys()) { const pb2 = pv2(b); const dd = dist[a] + Math.hypot(pa2[0]-pb2[0], pa2[1]-pb2[1], pa2[2]-pb2[2]); if (dd < dist[b] && dd < PR.hemW) { dist[b] = dd; hq.push(b); } } }
    for (let w = 0; w < nu0; w++) wv[w] *= ss(dist[w] / PR.hemW); }
  // 裤腰冻结：本列有裤子的最高处 pt 以下（+pfPad）不动，向上 pfRamp 渐入（衬衫下摆与裤腰本来交错，避免改变交错格局）
  if (PR.pfRamp > 0) for (let w = 0; w < nu0; w++) { if (wv[w] <= 0) continue; const pt = ptAt(sd[w], phv[w]); if (pt > 0) wv[w] *= ss((X[3*rep0[w]+1] - pt - PR.pfPad) / PR.pfRamp); }
  const om = []; const oi = new Int32Array(nu0).fill(-1); for (let w = 0; w < nu0; w++) if (wv[w] > 1e-4) { oi[w] = om.length; om.push(w); }
  const mu0 = (2 * Math.PI / PR.lc) ** 4; const mu = new Float64Array(nu0); for (let w = 0; w < nu0; w++) mu[w] = mu0 * (1 + PR.hard * (1 - wv[w]));
  // hemMu>0：下摆边界环不做 Dirichlet，改为软约束 μ = μ0·hemMu·(侧向窗内)；只许径向小移（高度、走向不变）
  if (PR.hemMu > 0) for (let w = 0; w < nu0; w++) if (bnd[w] && wv[w] > 1e-4 && X[3*rep0[w]+1] < 1.1) mu[w] = mu0 * (PR.hemMu + PR.hard * (1 - wv[w]));
  const Lap = v => { const o = new Float64Array(nu0); for (let a = 0; a < nu0; a++) { let s = 0; for (const [b, c] of nbr[a]) s += c * (v[a] - v[b]); o[a] = s; } return o; };
  const Bop = v => { const l = Lap(v); for (let a = 0; a < nu0; a++) l[a] /= Math.max(Ms[a], 1e-12); return Lap(l); };
  const full = x => { const v = new Float64Array(nu0); om.forEach((w, k) => v[w] = x[k]); return v; };
  const Aop = (x, withMu = true) => { const v = full(x); const b = Bop(v); return Float64Array.from(om, (w, k) => b[w] + (withMu ? mu[w] * Ms[w] * x[k] : 0)); };
  const cg = (rhs, x0, opf, it = PR.cgIt) => { let x = Float64Array.from(x0), r = rhs.map((v, k) => v - opf(x)[k]), p = Float64Array.from(r); let rr = r.reduce((a, v) => a + v * v, 0); const r00 = Math.sqrt(rr); let k = 0;
    for (; k < it && Math.sqrt(rr) > 1e-9 * r00; k++) { const Ap = opf(p); const al = rr / p.reduce((a, v, j) => a + v * Ap[j], 0); for (let j = 0; j < x.length; j++) { x[j] += al * p[j]; r[j] -= al * Ap[j]; } const rn = r.reduce((a, v) => a + v * v, 0); const be = rn / rr; rr = rn; for (let j = 0; j < x.length; j++) p[j] = r[j] + be * p[j]; }
    return { x, it: k, rel: Math.sqrt(rr) / (r00 || 1) }; };
  // 右端：μ M r0 − B(固定部分)
  const vf = Float64Array.from(r0); om.forEach(w => vf[w] = 0); const bf = Bop(vf); const rhs = Float64Array.from(om, w => mu[w] * Ms[w] * r0[w] - bf[w]);
  // 直接解：显式组装 A_ΩΩ = (L M⁻¹ L)_ΩΩ + diag(μM)，RCM 排序 + 包络（skyline）LDLᵀ
  const nO = om.length; const rowsB = Array.from({ length: nO }, () => new Map());
  for (let k = 0; k < nu0; k++) { const sk = [[k, 0]]; let dk = 0; for (const [b, c] of nbr[k]) { sk.push([b, -c]); dk += c; } sk[0][1] = dk; const im = 1 / Math.max(Ms[k], 1e-12);
    for (const [i, li] of sk) { const oi_ = oi[i]; if (oi_ < 0) continue; for (const [j, lj] of sk) { const oj = oi[j]; if (oj < 0) continue; rowsB[oi_].set(oj, (rowsB[oi_].get(oj) || 0) + li * lj * im); } } }
  const factor = (withMu) => { // RCM
    const deg = rowsB.map(m => m.size); const start = deg.indexOf(Math.min(...deg)); const perm = [], seen = new Uint8Array(nO);
    for (let s0 = start; perm.length < nO;) { if (seen[s0]) { s0 = seen.indexOf(0); continue; } const q = [s0]; seen[s0] = 1; while (q.length) { const v = q.shift(); perm.push(v); const nb2 = [...rowsB[v].keys()].filter(u => !seen[u]).sort((a, b) => deg[a] - deg[b]); for (const u of nb2) { seen[u] = 1; q.push(u); } } }
    perm.reverse(); const pos = new Int32Array(nO); perm.forEach((v, i) => pos[v] = i);
    const fst = new Int32Array(nO); for (let i = 0; i < nO; i++) { let f = i; for (const j of rowsB[perm[i]].keys()) f = Math.min(f, pos[j]); fst[i] = f; }
    const off = new Float64Array(nO + 1); for (let i = 0; i < nO; i++) off[i + 1] = off[i] + (i - fst[i] + 1); const E = new Float64Array(off[nO]);
    for (let i = 0; i < nO; i++) { const v = perm[i]; for (const [j, a] of rowsB[v]) { const pj = pos[j]; if (pj <= i) E[off[i] + pj - fst[i]] += a; } if (withMu) E[off[i] + i - fst[i]] += mu[om[v]] * Ms[om[v]]; }
    // LDLᵀ（包络内）：E 行 i 存 L(i, fst..i-1) 与 D(i)
    for (let i = 0; i < nO; i++) { const fi = fst[i], oi2 = off[i] - fi; for (let j = fi; j < i; j++) { const fj = fst[j], oj = off[j] - fj; let s = E[oi2 + j]; const k0 = Math.max(fi, fj); for (let k = k0; k < j; k++) s -= E[oi2 + k] * E[oj + k];  /* 行 i 尚存 W_ik = L_ik·D_k，行 j 已是 L_jk */ E[oi2 + j] = s; }
      let d = E[oi2 + i]; for (let j = fi; j < i; j++) { const dj = E[off[j] + j - fst[j]]; const l = E[oi2 + j] / dj; d -= l * E[oi2 + j]; E[oi2 + j] = l; } E[oi2 + i] = d; if (!(d > 0)) throw Error('LDLᵀ 非正定 at ' + i); }
    const solve = b => { const y = Float64Array.from(perm, v => b[v]); for (let i = 0; i < nO; i++) { const fi = fst[i], oi2 = off[i] - fi; let s = y[i]; for (let j = fi; j < i; j++) s -= E[oi2 + j] * y[j]; y[i] = s; }
      for (let i = 0; i < nO; i++) y[i] /= E[off[i] + i - fst[i]]; for (let i = nO - 1; i >= 0; i--) { const fi = fst[i], oi2 = off[i] - fi, yi = y[i]; for (let j = fi; j < i; j++) y[j] -= E[oi2 + j] * yi; }
      const x = new Float64Array(nO); perm.forEach((v, i) => x[v] = y[i]); return x; };
    return { solve, env: off[nO] }; };
  const F1 = factor(true); let rs = F1.solve(rhs); { const res = Aop(rs); let e = 0, b2 = 0; for (let k = 0; k < nO; k++) { e += (res[k] - rhs[k]) ** 2; b2 += rhs[k] ** 2; } rep.solve = { n: nO, env: F1.env, rel: +Math.sqrt(e / b2).toExponential(2), mu0: +mu0.toExponential(3) }; }
  if (PR.vol) { const bub = factor(false).solve(Float64Array.from(om, w => Ms[w])); let dV = 0, bV = 0; om.forEach((w, k) => { dV += Ms[w] * (r0[w] - rs[k]); bV += Ms[w] * bub[k]; }); const al = PR.vol * dV / bV; rs = rs.map((v, k) => v + al * bub[k]); rep.vol = { dV_cm3: +(dV * 1e6 * 1).toFixed(2), bubMax_mm: +(al * Math.max(...bub) * 1000).toFixed(2) }; }
  // 位移 + 裤腰保护（内侧有裤子的高度只许外移）
  const dW = new Float64Array(nu0); om.forEach((w, k) => { let dr = rs[k] - r0[w]; const i = rep0[w]; const y = X[3*i+1]; const pt = ptAt(sd[w], phv[w]); if (dr < 0 && pt > 0 && y <= pt + PR.pantsPad) { dr = 0; clamped++; } dW[w] = dr; });
  // xfix：静止位衬衫×裤子相交对不许新增——新增对涉及的衬衫顶点 Δ 归零，周围 xfR 内按 ss(d/xfR) 衰减，迭代至无新增
  if (PR.xfix) { const pa = restPos(R, Pn); const mPa = { X: pa, ix: Pn.idx.arr, Wd: weld(pa, Pn.pos.n) }; const C0 = [0, 1.08, 0.03];
    const pairsOf = (a, b) => a !== b; const key = (A, B) => { const s0 = A.mi === 0 ? A : B, p0 = A.mi === 0 ? B : A; return s0.t + ':' + p0.t; };
    const base = new Set(countIsect([{ X, ix: I0, Wd }, mPa], C0, 0.30, { pairsOf }).hitPairs.map(([A, B]) => key(A, B)));
    const cellK = (x, y, z) => `${Math.floor(x / PR.xfR)},${Math.floor(y / PR.xfR)},${Math.floor(z / PR.xfR)}`; const H = new Map(); for (let w = 0; w < nu0; w++) if (oi[w] >= 0) { const i = rep0[w]; const k = cellK(X[3*i], X[3*i+1], X[3*i+2]); let a = H.get(k); if (!a) H.set(k, a = []); a.push(w); }
    rep.xfix = []; for (let it = 0; it < 8; it++) { const Xn = new Float64Array(X); for (let i = 0; i < n; i++) { const dr = dW[Wd[i]]; if (!dr) continue; const x = X[3*i], z = X[3*i+2]; const r = Math.hypot(x, z - zc); Xn[3*i] = x + dr * x / r; Xn[3*i+2] = z + dr * (z - zc) / r; }
      const hp = countIsect([{ X: Xn, ix: I0, Wd }, mPa], C0, 0.30, { pairsOf }).hitPairs; const bad = new Set(); let nn = 0; for (const [A, B] of hp) { if (base.has(key(A, B))) continue; nn++; const s0 = A.mi === 0 ? A : B; for (const v of [I0[s0.t], I0[s0.t+1], I0[s0.t+2]]) bad.add(Wd[v]); }
      rep.xfix.push(nn); if (!nn) break;
      for (const b of bad) { const ib = rep0[b]; const bx = X[3*ib], by = X[3*ib+1], bz = X[3*ib+2]; const cx = Math.floor(bx / PR.xfR), cy = Math.floor(by / PR.xfR), cz = Math.floor(bz / PR.xfR);
        for (let a1 = -1; a1 <= 1; a1++) for (let a2 = -1; a2 <= 1; a2++) for (let a3 = -1; a3 <= 1; a3++) for (const w of H.get(`${cx+a1},${cy+a2},${cz+a3}`) || []) { const i = rep0[w]; const d = Math.hypot(X[3*i]-bx, X[3*i+1]-by, X[3*i+2]-bz); if (d < PR.xfR) dW[w] *= ss(d / PR.xfR); } dW[b] = 0; } } }
  for (let i = 0; i < n; i++) { const w = Wd[i], dr = dW[w]; if (Math.abs(dr) < 1e-7) continue; const x = X[3*i], z = X[3*i+2]; const r = Math.hypot(x, z - zc); NX[3*i] = x + dr * x / r; NX[3*i+2] = z + dr * (z - zc) / r; mv[i] = 1; moved++; maxD = Math.max(maxD, Math.abs(dr)); if (dr < 0) inward++; }
  rep.moved = moved; rep.maxDisp_mm = +(maxD * 1000).toFixed(2); rep.inward = inward; rep.pantsClamped = clamped; delete rep.skip; }
// 焊接一致性
{ const grp = new Map(); for (let i = 0; i < n; i++) { const a = grp.get(Wd[i]); if (a) a.push(i); else grp.set(Wd[i], [i]); } let fix = 0; for (const a of grp.values()) if (a.length > 1 && a.some(i => mv[a[0]] !== mv[i] || Math.abs(NX[3*i] - NX[3*a[0]]) > 1e-9)) { for (const i of a) { NX[3*i] = NX[3*a[0]]; NX[3*i+2] = NX[3*a[0]+2]; mv[i] = mv[a[0]]; } fix++; } rep.weldFix = fix; }
// morph delta 在受影响顶点上的非零统计（保持不变）
{ const pr = g.json.meshes[0].primitives[PR.prim]; let nz = 0; pr.targets.forEach(t => { const a = g.json.accessors[t.POSITION]; if (a.max && a.max.every(v => v === 0) && a.min.every(v => v === 0)) return; nz++; }); rep.morphTargetsNonzeroOnPrim = nz; }
// 法线：几何法线 旧/新 → 最小旋转作用于存储法线
const I = S.idx.arr; const nu = Math.max(...Wd) + 1; const GN = (Xa) => { const N = new Float64Array(nu * 3); for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; const ux = Xa[3*b]-Xa[3*a], uy = Xa[3*b+1]-Xa[3*a+1], uz = Xa[3*b+2]-Xa[3*a+2], vx = Xa[3*c]-Xa[3*a], vy = Xa[3*c+1]-Xa[3*a+1], vz = Xa[3*c+2]-Xa[3*a+2];
  const fx = uy*vz-uz*vy, fy = uz*vx-ux*vz, fz = ux*vy-uy*vx; for (const v of [a, b, c]) { const w = Wd[v]; N[3*w] += fx; N[3*w+1] += fy; N[3*w+2] += fz; } } for (let w = 0; w < nu; w++) { const l = Math.hypot(N[3*w], N[3*w+1], N[3*w+2]) || 1; N[3*w] /= l; N[3*w+1] /= l; N[3*w+2] /= l; } return N; };
const G0 = GN(X), G1 = GN(NX);
// 受影响 = 自身或一环邻居移动过
const touch = new Uint8Array(nu); for (let t = 0; t < I.length; t += 3) if (mv[I[t]] || mv[I[t+1]] || mv[I[t+2]]) for (let e = 0; e < 3; e++) touch[Wd[I[t+e]]] = 1;
// 写回量化
const pr = g.json.meshes[0].primitives[PR.prim]; const pa = g.json.accessors[pr.attributes.POSITION], na = g.json.accessors[pr.attributes.NORMAL]; if (pa.componentType !== 5122 || na.componentType !== 5122) throw Error('期望 int16 POSITION/NORMAL');
const pv = pa.bufferView, nv = na.bufferView; const PB = new Uint8Array(g.views[pv]).slice(), NB2 = new Uint8Array(g.views[nv]).slice(); const pdv = new DataView(PB.buffer), ndv = new DataView(NB2.buffer); const pst = g.json.bufferViews[pv].byteStride || 8, nst = g.json.bufferViews[nv].byteStride || 8;
const M = R.ibm, t0 = R.rest[0]; const A3 = [[M[0], M[4], M[8]], [M[1], M[5], M[9]], [M[2], M[6], M[10]]]; const det3 = m => m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1]) - m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0]) + m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]);
const dt = det3(A3); const inv = [[0,0,0],[0,0,0],[0,0,0]]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const m = A3.filter((_, i) => i !== c).map(row => row.filter((_, j) => j !== r)); inv[r][c] = ((r + c) % 2 ? -1 : 1) * (m[0][0]*m[1][1]-m[0][1]*m[1][0]) / dt; }
let qerr = 0, nchg = 0;
for (let i = 0; i < n; i++) { if (mv[i]) { const w = [NX[3*i] - M[12] - t0[0], NX[3*i+1] - M[13] - t0[1], NX[3*i+2] - M[14] - t0[2]]; const v = [0, 1, 2].map(r => inv[r][0]*w[0] + inv[r][1]*w[1] + inv[r][2]*w[2]);
    for (let c = 0; c < 3; c++) { const q = Math.max(-32767, Math.min(32767, Math.round(v[c] * 32767))); pdv.setInt16(i * pst + 2 * c, q, true); }
    const q3 = [0, 1, 2].map(c => pdv.getInt16(i * pst + 2 * c, true) / 32767); const back = [0, 1, 2].map(r => A3[r][0]*q3[0] + A3[r][1]*q3[1] + A3[r][2]*q3[2] + M[12 + r] + t0[r]); qerr = Math.max(qerr, Math.hypot(back[0]-NX[3*i], back[1]-NX[3*i+1], back[2]-NX[3*i+2])); }
  const w = Wd[i]; if (!touch[w]) continue; const a = [G0[3*w], G0[3*w+1], G0[3*w+2]], b = [G1[3*w], G1[3*w+1], G1[3*w+2]]; const c = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; if (c > 1 - 1e-10) continue;
  const k = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; const nn = [0, 1, 2].map(cc => ndv.getInt16(i * nst + 2 * cc, true) / 32767);
  // Rodrigues（k 未归一，|k| = sinθ）：v' = v c + (k×v) + k (k·v)/(1+c)
  const kv = [k[1]*nn[2]-k[2]*nn[1], k[2]*nn[0]-k[0]*nn[2], k[0]*nn[1]-k[1]*nn[0]], kd = k[0]*nn[0]+k[1]*nn[1]+k[2]*nn[2]; let o = [0, 1, 2].map(cc => nn[cc]*c + kv[cc] + k[cc]*kd/(1 + c)); const l = Math.hypot(...o) || 1; o = o.map(v => v / l);
  for (let cc = 0; cc < 3; cc++) ndv.setInt16(i * nst + 2 * cc, Math.round(o[cc] * 32767), true); nchg++; }
rep.quantErr_mm = +(qerr * 1000).toFixed(4); rep.normalsChanged = nchg;
// 写出（只重编码 POSITION / NORMAL 两个 view，其余字节原样）
const b0 = fs.readFileSync(IN); const jl = b0.readUInt32LE(12); const J = JSON.parse(b0.subarray(20, 20 + jl).toString()); const binLen = b0.readUInt32LE(20 + jl); const bin0 = b0.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.extras?.jointFix?.waistW1) throw Error('输入已有 waistW1');
const BV = [[pv, PB], [nv, NB2]]; const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
for (const [bv, data] of BV) { const e = J.bufferViews[bv].extensions.EXT_meshopt_compression; if (e.filter && e.filter !== 'NONE') throw Error('view 带 filter'); const enc = MeshoptEncoder.encodeGltfBuffer(data, e.count, e.byteStride, e.mode);
  e.byteOffset = off; e.byteLength = enc.byteLength; parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); } }
// POSITION accessor min/max 更新
{ const a = J.accessors[pr.attributes.POSITION]; const mn = [32767, 32767, 32767], mx = [-32767, -32767, -32767]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const q = pdv.getInt16(i * pst + 2 * c, true); mn[c] = Math.min(mn[c], q); mx[c] = Math.max(mx[c], q); } a.min = mn; a.max = mx; }
J.buffers[0].byteLength = off; J.asset.generator = 'coach-v6j w1 waist (waist-w2/tools/w-build.mjs) + ' + J.asset.generator;
J.extras.jointFix.waistW1 = { version: 'w1', params: { ...PR, zc: +zc.toFixed(5) }, tool: 'waist-w2/tools/w-build.mjs' };
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); const M2 = new Map(BV); let bad = 0; g.views.forEach((v, i) => { const ref = M2.get(i) || v; if (Buffer.compare(Buffer.from(ref), Buffer.from(g2.views[i])) !== 0) bad++; });
rep.verify = { mismatch: bad, size: fs.statSync(OUT).size }; console.log(JSON.stringify(rep)); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
