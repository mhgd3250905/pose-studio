// H2 深屈髋（体检 #12）修正形状构建：新 morph 组 corrHF，只追加槽（原 BIN 逐字节保留），裤子 prim2，驱动 = site/jointcorr.js corrWeights（每侧 屈 f × 展 a 帐篷，左右各自独立）。
// 根因：屈 ≥ 120 时前腹股沟的真实挤压超过 r3 过渡带角宽 —— 大腿前侧离髋 6–15 cm 的材料被拖进折缝、沉向骨轴（大腿局部半径比静止小 3–4 cm），
//   同时大腿前面又穿进下腹（衬衫/裤腰），折缝里三角形压扁（面积 < 25%）、局部互穿。
// 目标形状（第一性原则：大腿肉不会因屈髋变细；被挤的软组织贴着肚子压平、向两侧鼓，不穿进去，折缝集中在髋线上）：
//   在结点姿势（本侧大腿 (f, a)，对侧静止）上，对本侧裤子材料：
//   ① 截面保持：大腿刚体局部柱坐标 (t, ρ, θ)，Δρ = max(0, ρ_ref(t, θ) − ρ)（ρ_ref = 静止本侧大腿外轮廓表，同 h1），× 姿势 t 渐入（髋线附近不推）× 材料 t0 渐入；拉普拉斯平滑。
//   ② 接触压平：大腿材料顶点若在躯干面（衬衫 + 裤腰/下腹 + 对侧腿）内侧或离它 < gap，沿该面法线推到 gap 外（软组织贴面压平 = 不穿插）；推量平滑。
//   ③ 折缝松弛：一圈面有符号面积比 < relB 的顶点在可动区内做拉普拉斯松弛 relK 次（压扁三角形摊开），之后再做一次 ②。
//   可动区（静止量，连续）：本侧 × 离髋枢轴 rad 渐退 × 腰线冻结（静止 y 从 waist[0] 到 waist[1] 渐退到 0 → 腰缝点位移恒 0，衬衫不动）。
//   世界位移 → 绑定空间：同 h1-build（LBS/DQS 混合的逐顶点线性部分求逆），再定点迭代 fix 次（含该姿势已激活的其他 morph）。
// usage: node tools/hf-build.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T, WA } from '../lib/rig.mjs';
import { topo, sstep, badness } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { faDir } from '../site/jointcorr.js';
import { vnormals } from '../lib/c2-target.mjs';
import { loadPair } from '../lib/sptarget.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready; WA.on = true; WA.mode = 'sepa';
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const R = { mid: [0.005, 0.02], rad: [0.28, 0.38], waist: [0.945, 0.975], t: [0.03, 0.08], mt: [0.0, 0.04], rgain: 1, dmax: 0.05, sm: 6, lam: 0.5,
  contact: true, gap: 0.002, rq: 0.03, torsoT0: -0.02, thighT0: 0.02, cmax: 0.05, csm: 3, relK: 20, relB: [0.4, 0.85], relDil: 2, fsm: 2, fix: 2, dt: 0.01, nth: 60, ...(C.R || {}) };
const M = await loadModel(IN); const PI = 2; const p = M.P[PI]; const tp = topo(p); const n = p.pos.n; const p1 = M.P[1]; const tp1 = topo(p1);
const PAIR = R.v5 ? await loadPair(IN, `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`) : null; // V5 同拓扑权重（映射到 v6j 骨）→ 参考形状（只取份额 g5，不整体拷贝）
const SD = { left: 1, right: -1 }; const D0 = {}; for (const s of ['left', 'right']) D0[s] = M.corr.cfg.sides[s].d0;
// ---- 静止外轮廓表 ρ_ref(t, θ)（每侧，本侧材料；同 h1-build）
const TAB = {};
for (const s of ['left', 'right']) { const sg = SD[s]; const c0 = M.restW[s + 'Thigh']; const d0 = new T.Vector3(...D0[s]).normalize(); const e1 = new T.Vector3(0, 0, 1).cross(d0).normalize(), e2 = d0.clone().cross(e1);
  const nt = Math.round(0.40 / R.dt) + 1, t0 = -0.05; const tab = new Float64Array(nt * R.nth).fill(-1);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg < R.mid[0]) continue; const l = new T.Vector3(x - c0.x, y - c0.y, z - c0.z); if (l.length() > 0.45) continue;
    const t = l.dot(d0); const r1 = l.dot(e1), r2 = l.dot(e2); const rho = Math.hypot(r1, r2); const th = Math.atan2(r2, r1);
    const bt = Math.round((t - t0) / R.dt); if (bt < 0 || bt >= nt) continue; const bh = ((Math.round((th + Math.PI) / (2 * Math.PI) * R.nth) % R.nth) + R.nth) % R.nth; const k = bt * R.nth + bh; if (rho > tab[k]) tab[k] = rho; }
  for (let it = 0; it < 20; it++) { let miss = 0; const nx = tab.slice(); for (let bt = 0; bt < nt; bt++) for (let bh = 0; bh < R.nth; bh++) { const k = bt * R.nth + bh; if (tab[k] >= 0) continue; miss++; let a = 0, c = 0;
      for (const [u, v] of [[bt - 1, bh], [bt + 1, bh], [bt, bh - 1], [bt, bh + 1]]) { if (u < 0 || u >= nt) continue; const kk = u * R.nth + ((v + R.nth) % R.nth); if (tab[kk] >= 0) { a += tab[kk]; c++; } } if (c) nx[k] = a / c; } tab.set(nx); if (!miss) break; }
  const look = (t, th) => { const ft = Math.min(nt - 1.001, Math.max(0, (t - t0) / R.dt)), fh = (th + Math.PI) / (2 * Math.PI) * R.nth; const it = Math.floor(ft), ih = Math.floor(fh); const at = ft - it, ah = fh - ih;
    const g = (u, v) => tab[u * R.nth + (((v % R.nth) + R.nth) % R.nth)]; return (1 - at) * ((1 - ah) * g(it, ih) + ah * g(it, ih + 1)) + at * ((1 - ah) * g(it + 1, ih) + ah * g(it + 1, ih + 1)); };
  TAB[s] = { c0, d0, e1, e2, look }; }
// ---- 几何小工具
const triN = (X, ix, t) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2];
  const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; };
function closest(P, A, B, Cc) { // 点到三角形最近点（Ericson）
  const ab = [B[0]-A[0], B[1]-A[1], B[2]-A[2]], ac = [Cc[0]-A[0], Cc[1]-A[1], Cc[2]-A[2]], ap = [P[0]-A[0], P[1]-A[1], P[2]-A[2]]; const dot = (u, v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return A;
  const bp = [P[0]-B[0], P[1]-B[1], P[2]-B[2]]; const d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return B;
  const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [A[0]+v*ab[0], A[1]+v*ab[1], A[2]+v*ab[2]]; }
  const cp = [P[0]-Cc[0], P[1]-Cc[1], P[2]-Cc[2]]; const d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return Cc;
  const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [A[0]+w*ac[0], A[1]+w*ac[1], A[2]+w*ac[2]]; }
  const va = d3*d6 - d5*d4; if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [B[0]+w*(Cc[0]-B[0]), B[1]+w*(Cc[1]-B[1]), B[2]+w*(Cc[2]-B[2])]; }
  const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den; return [A[0]+ab[0]*v+ac[0]*w, A[1]+ab[1]*v+ac[1]*w, A[2]+ab[2]*v+ac[2]*w]; }
// ---- 静止量
const T0 = { left: new Float64Array(n), right: new Float64Array(n) }; for (const s of ['left', 'right']) { const c0 = TAB[s].c0, d0 = TAB[s].d0; for (let i = 0; i < n; i++) T0[s][i] = (p.X[3*i] - c0.x) * d0.x + (p.X[3*i+1] - c0.y) * d0.y + (p.X[3*i+2] - c0.z) * d0.z; }
const mov = s => { const sg = SD[s], c0 = TAB[s].c0; const m = new Float64Array(n); for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2];
    const ws = sstep((x * sg - R.mid[0]) / (R.mid[1] - R.mid[0])); if (!ws) continue; const r0 = Math.hypot(x - c0.x, y - c0.y, z - c0.z); const wr = 1 - sstep((r0 - R.rad[0]) / (R.rad[1] - R.rad[0])); if (!wr) continue;
    const ww = 1 - sstep((y - R.waist[0]) / (R.waist[1] - R.waist[0])); m[i] = ws * wr * ww; } return m; };
const MV = { left: mov('left'), right: mov('right') };
// ---- 结点
const nodes = C.nodes || (() => { const o = []; for (let fi = 1; fi < C.flex.length - 1; fi++) for (let ai = 0; ai < C.abd.length - 1; ai++) o.push([fi, ai]); return o; })();
const qOf = (s, f, a) => { const d0 = new T.Vector3(...D0.left).normalize(); const d = new T.Vector3(...faDir(f, a, 1)).normalize(); let q = new T.Quaternion().setFromUnitVectors(d0, d); if (s === 'right') q = new T.Quaternion(q.x, -q.y, -q.z, q.w); return q; };
const lapW = (P, K, w, lam = R.lam) => { for (let it = 0; it < K; it++) { const Z = P.slice(); for (let v = 0; v < tp.nw; v++) { const a = w ? w[v] : 1; if (!a) continue; const nb = tp.nb[v]; const k = nb.length; if (!k) continue; let ax = 0, ay = 0, az = 0; for (const u of nb) { ax += P[3*u]; ay += P[3*u+1]; az += P[3*u+2]; }
    Z[3*v] += lam * a * (ax / k - P[3*v]); Z[3*v+1] += lam * a * (ay / k - P[3*v+1]); Z[3*v+2] += lam * a * (az / k - P[3*v+2]); } P.set(Z); } };
const targets = [], stat = [];
for (const [fi, ai] of nodes) for (const s of ['left', 'right']) { const sg = SD[s]; const f = C.flex[fi], a = C.abd[ai];
  const L = { [s + 'Thigh']: qOf(s, f, a) }; const pel = [0, 0.9633, 0.0082];
  const { out, W } = skinAll(M, L, pel, { mask: M.dqsMask, prims: [1, 2] }); const X = out[PI], X1 = out[1];
  const TB = TAB[s]; const Wi = W[s + 'Thigh'].clone().invert(); const qT = new T.Quaternion().setFromRotationMatrix(W[s + 'Thigh']);
  const mv = MV[s]; const mw = new Float64Array(tp.nw); for (let i = 0; i < n; i++) mw[tp.Wd[i]] = Math.max(mw[tp.Wd[i]], mv[i]);
  const Y = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Y[3*v+k] = X[3*tp.rep[v]+k];
  const st = { restore: 0, rmax: 0, cont: [], relax: 0 };
  // ⓪′ V5 份额（可选 v5 = {g, y:[y0,y1,y2,y3]}）：Y += g·wy·(y5 − X)，wy = 静止 y 带（[y0→y1] 渐入、[y2→y3] 渐出）× 可动权重；之后由 ③/⑤ 松弛理顺
  if (R.v5) { const V = R.v5; const L5 = {}; for (const [k, q] of Object.entries(L)) L5[k] = q.clone(); const y5 = skinAll(PAIR.M5, L5, pel, { mask: null, prims: [PI] }).out[PI]; let n5 = 0;
    for (let v = 0; v < tp.nw; v++) { if (!mw[v]) continue; const i = tp.rep[v]; const y = p.X[3*i+1]; const wy = sstep((y - V.y[0]) / (V.y[1] - V.y[0])) * (1 - sstep((y - V.y[2]) / (V.y[3] - V.y[2]))) * (V.front ? sstep((p.X[3*i+2] - V.front[0]) / (V.front[1] - V.front[0])) : 1); if (!wy) continue;
      const g = V.g * wy; for (let k = 0; k < 3; k++) Y[3*v+k] += g * (y5[3*i+k] - X[3*i+k]); n5++; } st.v5 = n5; }
  // ⓪ 离枢轴距离保持（radial，可选）：LBS 在大角度混合时把过渡带材料拉向髋枢轴（|y−c| < |x−c0|）；沿 (y − c) 方向推回静止距离（DQS 式「不缩」），× 可动权重，推量平滑
  if (R.radial) { const RA = R.radial; const cP = new T.Vector3().setFromMatrixPosition(W[s + 'Thigh']); const P = new Float64Array(tp.nw * 3); let nr = 0;
    for (let v = 0; v < tp.nw; v++) { if (!mw[v]) continue; const i = tp.rep[v]; const r0 = Math.hypot(p.X[3*i] - TB.c0.x, p.X[3*i+1] - TB.c0.y, p.X[3*i+2] - TB.c0.z); const dx = Y[3*v] - cP.x, dy = Y[3*v+1] - cP.y, dz = Y[3*v+2] - cP.z; const r = Math.hypot(dx, dy, dz); if (r < 1e-3) continue;
      const t0 = T0[s][i]; const wb = RA.band ? sstep((t0 - RA.band[0]) / (RA.band[1] - RA.band[0])) * (1 - sstep((t0 - RA.band[2]) / (RA.band[3] - RA.band[2]))) : 1; if (!wb) continue;
      const def = Math.min(RA.max ?? 0.05, Math.max(0, r0 - r)) * (RA.g ?? 1) * wb; if (def <= 0) continue; P[3*v] = dx / r * def; P[3*v+1] = dy / r * def; P[3*v+2] = dz / r * def; nr++; }
    lapW(P, RA.sm ?? 6, null); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Y[3*v+k] += P[3*v+k] * mw[v]; st.radial = nr; }
  // ① 截面保持
  if (R.rgain > 0) { const P = new Float64Array(tp.nw * 3);
    for (let v = 0; v < tp.nw; v++) { if (!mw[v]) continue; const i = tp.rep[v]; const t0 = T0[s][i]; const wm = sstep((t0 - R.mt[0]) / (R.mt[1] - R.mt[0])); if (!wm) continue;
      const l = new T.Vector3(Y[3*v], Y[3*v+1], Y[3*v+2]).applyMatrix4(Wi); const t = l.dot(TB.d0); const wt = sstep((t - R.t[0]) / (R.t[1] - R.t[0])); if (!wt) continue;
      const r1 = l.dot(TB.e1), r2 = l.dot(TB.e2); const rho = Math.hypot(r1, r2); if (rho < 1e-4) continue; const def = TB.look(t, Math.atan2(r2, r1)) - rho; if (def <= 0) continue;
      const m = Math.min(R.dmax, def) * wm * wt; const rh = TB.e1.clone().multiplyScalar(r1 / rho).addScaledVector(TB.e2, r2 / rho).applyQuaternion(qT); P[3*v] = rh.x * m; P[3*v+1] = rh.y * m; P[3*v+2] = rh.z * m; }
    lapW(P, R.sm, null);
    // 调和延拓（可选 harm 次 Jacobi）：完全属大腿（t 渐入 × 材料渐入 ≥ hFix）的点固定为外推值，可动区外为 0，过渡带（折缝）自由 → 外推平滑地带上折缝，不在折缝处形成台阶
    if (R.harm) { const fix = new Uint8Array(tp.nw); for (let v = 0; v < tp.nw; v++) { if (!mw[v]) { fix[v] = 1; continue; } const i = tp.rep[v]; const wm = sstep((T0[s][i] - R.mt[0]) / (R.mt[1] - R.mt[0])); const l = new T.Vector3(Y[3*v], Y[3*v+1], Y[3*v+2]).applyMatrix4(Wi); const wt = sstep((l.dot(TB.d0) - R.t[0]) / (R.t[1] - R.t[0])); if (wm * wt >= (R.hFix ?? 0.95)) fix[v] = 1; }
      for (let it = 0; it < R.harm; it++) { const Z = P.slice(); for (let v = 0; v < tp.nw; v++) { if (fix[v]) continue; const nb = tp.nb[v]; const k = nb.length; if (!k) continue; let ax = 0, ay = 0, az = 0; for (const u of nb) { ax += P[3*u]; ay += P[3*u+1]; az += P[3*u+2]; } Z[3*v] = ax / k; Z[3*v+1] = ay / k; Z[3*v+2] = az / k; } P.set(Z); } }
    for (let v = 0; v < tp.nw; v++) { const g = mw[v] * R.rgain; for (let k = 0; k < 3; k++) Y[3*v+k] += P[3*v+k] * g; const d = Math.hypot(P[3*v], P[3*v+1], P[3*v+2]) * g; if (d > 5e-4) st.restore++; st.rmax = Math.max(st.rmax, d); } }
  // ② 接触压平：躯干面 = 衬衫（全部）+ 裤子静止 t0 < torsoT0 的面 + 对侧腿面（静止 x·sg < −mid1）
  const contact = () => { if (!R.contact) return 0; const cell = R.rq; const H = new Map(); const TR = [];
    const addTri = (Xs, ix, t) => { const P3 = [ix[t], ix[t+1], ix[t+2]].map(a => [Xs[3*a], Xs[3*a+1], Xs[3*a+2]]); const nn = triN(Xs, ix, t); const id = TR.length; TR.push({ P: P3, n: nn });
      const lo = [0, 1, 2].map(k => Math.floor((Math.min(P3[0][k], P3[1][k], P3[2][k]) - R.rq) / cell)), hi = [0, 1, 2].map(k => Math.floor((Math.max(P3[0][k], P3[1][k], P3[2][k]) + R.rq) / cell));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const kk = x + ',' + y + ',' + z; let Lr = H.get(kk); if (!Lr) H.set(kk, Lr = []); Lr.push(id); } };
    const cP = new T.Vector3().setFromMatrixPosition(W[s + 'Thigh']);
    { const ix = p1.idx.arr; for (let t = 0; t < ix.length; t += 3) { const a = ix[t]; if (Math.hypot(X1[3*a] - cP.x, X1[3*a+1] - cP.y, X1[3*a+2] - cP.z) > 0.5) continue; addTri(X1, ix, t); } }
    const Yf = new Float64Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) Yf[3*i+k] = Y[3*tp.Wd[i]+k];
    { const ix = p.idx.arr; for (let t = 0; t < ix.length; t += 3) { const v3 = [ix[t], ix[t+1], ix[t+2]]; const a = v3[0]; if (Math.hypot(Yf[3*a] - cP.x, Yf[3*a+1] - cP.y, Yf[3*a+2] - cP.z) > 0.5) continue;
      const torso = v3.every(i => T0[s][i] < R.torsoT0 && p.X[3*i] * sg > -R.mid[1]); const opp = v3.every(i => p.X[3*i] * sg < -R.mid[1] && T0[s][i] > R.torsoT0); if (torso || opp) addTri(Yf, ix, t); } }
    const push = new Float64Array(tp.nw * 3); let np = 0;
    for (let v = 0; v < tp.nw; v++) { if (mw[v] < 1e-3) continue; const i = tp.rep[v]; if (T0[s][i] < R.thighT0) continue; const P3 = [Y[3*v], Y[3*v+1], Y[3*v+2]];
      const kk = P3.map(x => Math.floor(x / cell)).join(','); const Lr = H.get(kk); if (!Lr) continue; let best = null, bd = 1e9;
      for (const id of Lr) { const tr = TR[id]; const q = closest(P3, tr.P[0], tr.P[1], tr.P[2]); const d = Math.hypot(P3[0]-q[0], P3[1]-q[1], P3[2]-q[2]); if (d < bd) { bd = d; best = { q, n: tr.n }; } }
      if (!best || bd > R.rq) continue; const sd = (P3[0]-best.q[0]) * best.n[0] + (P3[1]-best.q[1]) * best.n[1] + (P3[2]-best.q[2]) * best.n[2]; if (sd >= R.gap) continue;
      const m = Math.min(R.cmax, R.gap - sd); push[3*v] = best.n[0] * m; push[3*v+1] = best.n[1] * m; push[3*v+2] = best.n[2] * m; np++; }
    // 推量平滑（保峰：取 max(原, 邻均)）后乘可动权重
    for (let it = 0; it < R.csm; it++) { const Z = push.slice(); for (let v = 0; v < tp.nw; v++) { if (!mw[v]) continue; const nb = tp.nb[v]; let ax = 0, ay = 0, az = 0; for (const u of nb) { ax += push[3*u]; ay += push[3*u+1]; az += push[3*u+2]; } const k = nb.length || 1;
        const l0 = Math.hypot(push[3*v], push[3*v+1], push[3*v+2]), l1 = Math.hypot(ax, ay, az) / k; if (l1 > l0) { Z[3*v] = 0.5 * (push[3*v] + ax / k); Z[3*v+1] = 0.5 * (push[3*v+1] + ay / k); Z[3*v+2] = 0.5 * (push[3*v+2] + az / k); } } push.set(Z); }
    for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Y[3*v+k] += push[3*v+k] * mw[v]; return np; };
  st.cont.push(contact());
  // ③ 折缝松弛
  if (R.relK > 0) { const Yf = new Float64Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) Yf[3*i+k] = Y[3*tp.Wd[i]+k]; const bd = badness(p, tp, Yf);
    let zone = new Float64Array(tp.nw); for (let v = 0; v < tp.nw; v++) zone[v] = mw[v] > 0.05 ? 1 : 0;
    const wv = new Float64Array(tp.nw); for (let v = 0; v < tp.nw; v++) { wv[v] = zone[v] * (1 - sstep((bd[v] - R.relB[0]) / (R.relB[1] - R.relB[0]))); if (wv[v] > 0) st.relax++; }
    for (let r = 0; r < R.relDil; r++) { const nx = wv.slice(); for (let v = 0; v < tp.nw; v++) { if (!zone[v]) continue; let m = wv[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, wv[u]); a += wv[u]; } nx[v] = 0.5 * m + 0.5 * a / (tp.nb[v].length || 1); } wv.set(nx); }
    for (let v = 0; v < tp.nw; v++) wv[v] *= mw[v];
    if (R.relMu) { for (let it = 0; it < R.relK; it++) { lapW(Y, 1, wv, R.lam); lapW(Y, 1, wv, R.relMu); } } else lapW(Y, R.relK, wv);
    st.cont.push(contact()); }
  // ④ 切向松弛（可选 tanK）：拉普拉斯步去掉法向分量 → 只沿曲面重新分布顶点（压扁三角形摊开，不缩形、不改轮廓）；区 = 可动 × 压缩场（同 ③，tanB 阈）
  if (R.tanK > 0) { const Yf = new Float64Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) Yf[3*i+k] = Y[3*tp.Wd[i]+k]; const bd = badness(p, tp, Yf); const tb = R.tanB || R.relB;
    let wt = new Float64Array(tp.nw); for (let v = 0; v < tp.nw; v++) wt[v] = (mw[v] > 0.05 ? 1 : 0) * (1 - sstep((bd[v] - tb[0]) / (tb[1] - tb[0])));
    for (let r = 0; r < (R.tanDil ?? 3); r++) { const nx = wt.slice(); for (let v = 0; v < tp.nw; v++) { if (mw[v] <= 0.05) continue; let m = wt[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, wt[u]); a += wt[u]; } nx[v] = 0.5 * m + 0.5 * a / (tp.nb[v].length || 1); } wt = nx; }
    for (let v = 0; v < tp.nw; v++) wt[v] *= mw[v]; let ntv = 0; for (let v = 0; v < tp.nw; v++) if (wt[v] > 0.05) ntv++; st.tan = ntv;
    for (let it = 0; it < R.tanK; it++) { const N = vnormals(tp, Y); const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { const a = wt[v] * (R.tanLam ?? 0.5); if (!a) continue; const nb = tp.nb[v]; const k = nb.length; if (!k) continue; let ax = 0, ay = 0, az = 0; for (const u of nb) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; }
      let dx = ax / k - Y[3*v], dy = ay / k - Y[3*v+1], dz = az / k - Y[3*v+2]; const nn = dx * N[3*v] + dy * N[3*v+1] + dz * N[3*v+2]; dx -= nn * N[3*v]; dy -= nn * N[3*v+1]; dz -= nn * N[3*v+2]; Z[3*v] += a * dx; Z[3*v+1] += a * dy; Z[3*v+2] += a * dz; } Y.set(Z); } }

  // ⑤ 面积摊开（可选 spK）：可动区内面积比（姿势/静止）< spT 的三角形，三个顶点在切平面内离开面心（目标比 spT 的缩放），逐顶点平均后 × spLam；压缩由邻面分担（不改外形法向）
  if (R.spK > 0) { const ix = tp.ix; const RA = new Float64Array(ix.length / 3); for (let t = 0; t < ix.length; t += 3) { const a = tp.Wd[ix[t]], b = tp.Wd[ix[t+1]], c = tp.Wd[ix[t+2]]; const P0 = p.X; const i0 = ix[t], i1 = ix[t+1], i2 = ix[t+2];
      const u = [P0[3*i1]-P0[3*i0], P0[3*i1+1]-P0[3*i0+1], P0[3*i1+2]-P0[3*i0+2]], w = [P0[3*i2]-P0[3*i0], P0[3*i2+1]-P0[3*i0+1], P0[3*i2+2]-P0[3*i0+2]]; RA[t / 3] = Math.hypot(u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]) / 2; }
    let nsp = 0;
    const spIter = (it) => { const N = vnormals(tp, Y); const acc = new Float64Array(tp.nw * 3), cnt = new Float64Array(tp.nw);
      for (let t = 0; t < ix.length; t += 3) { const vs = [tp.Wd[ix[t]], tp.Wd[ix[t+1]], tp.Wd[ix[t+2]]]; const m = Math.min(mw[vs[0]], mw[vs[1]], mw[vs[2]]); if (m < 0.05 || !RA[t / 3]) continue;
        const [a, b, c] = vs; const u = [Y[3*b]-Y[3*a], Y[3*b+1]-Y[3*a+1], Y[3*b+2]-Y[3*a+2]], w = [Y[3*c]-Y[3*a], Y[3*c+1]-Y[3*a+1], Y[3*c+2]-Y[3*a+2]]; const A = Math.hypot(u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]) / 2;
        const r = A / RA[t / 3]; if (r >= R.spT) continue; if (it === 0) nsp++; const sc = Math.min(R.spMax ?? 0.5, Math.sqrt(R.spT / Math.max(r, 0.02)) - 1);
        const cx = (Y[3*a]+Y[3*b]+Y[3*c]) / 3, cy = (Y[3*a+1]+Y[3*b+1]+Y[3*c+1]) / 3, cz = (Y[3*a+2]+Y[3*b+2]+Y[3*c+2]) / 3;
        for (const v of vs) { let dx = (Y[3*v] - cx) * sc, dy = (Y[3*v+1] - cy) * sc, dz = (Y[3*v+2] - cz) * sc; const nn = dx * N[3*v] + dy * N[3*v+1] + dz * N[3*v+2]; dx -= nn * N[3*v]; dy -= nn * N[3*v+1]; dz -= nn * N[3*v+2];
          acc[3*v] += dx * m; acc[3*v+1] += dy * m; acc[3*v+2] += dz * m; cnt[v] += 1; } }
      for (let v = 0; v < tp.nw; v++) if (cnt[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += (R.spLam ?? 0.3) * acc[3*v+k] / cnt[v] * mw[v]; };
    // mixK：每轮 1 次摊开 + 1 对 Taubin（λ = lam, μ = mixMu，区 = 可动权重 × mixW）—— 摊开去压扁、Taubin 去碎褶且不缩形
    const zw = mw.map(x => x > 0.05 ? x : 0);
    for (let it = 0; it < R.spK; it++) { spIter(it); if (R.mixMu) { lapW(Y, 1, zw, (R.mixLam ?? R.lam) * (R.mixW ?? 1)); lapW(Y, 1, zw, R.mixMu * (R.mixW ?? 1)); } }
    st.sp = nsp; }
  // ⑥ 布料式约束松弛（可选 pbd 次，PBD Jacobi）：边长不短于 cmin×静止、不长于 smax×静止（压扁的折缝带被边撑开 → 向外鼓而不是压扁），每轮加外压 pr（沿法线，只在压缩边的顶点），
  //   轻拉普拉斯 bend 抑制碎褶，每 cEvery 轮做一次接触投影（不穿进躯干/对侧腿）；可动权重 = 质量倒数（区外固定）
  if (R.pbd > 0) { const E2 = []; for (let v = 0; v < tp.nw; v++) for (const u of tp.nb[v]) if (u > v && (mw[v] > 0 || mw[u] > 0)) { const a = tp.rep[v], b = tp.rep[u]; E2.push(v, u, Math.hypot(p.X[3*a]-p.X[3*b], p.X[3*a+1]-p.X[3*b+1], p.X[3*a+2]-p.X[3*b+2])); }
    const zw = mw.map(x => x > 0.02 ? x : 0); let ncomp0 = -1;
    for (let it = 0; it < R.pbd; it++) { const acc = new Float64Array(tp.nw * 3), cnt = new Float64Array(tp.nw), press = new Float64Array(tp.nw); let nc = 0;
      for (let e = 0; e < E2.length; e += 3) { const a = E2[e], b = E2[e+1], L0 = E2[e+2]; const dx = Y[3*b]-Y[3*a], dy = Y[3*b+1]-Y[3*a+1], dz = Y[3*b+2]-Y[3*a+2]; const d = Math.hypot(dx, dy, dz) || 1e-9;
        let tgt = null; if (d < R.cmin * L0) { tgt = R.cmin * L0; nc++; press[a] = 1; press[b] = 1; } else if (d > R.smax * L0) tgt = R.smax * L0; if (tgt === null) continue;
        const wa = zw[a], wb = zw[b], ws = wa + wb; if (!ws) continue; const c = (d - tgt) / d / ws;
        acc[3*a] += wa * c * dx; acc[3*a+1] += wa * c * dy; acc[3*a+2] += wa * c * dz; cnt[a]++; acc[3*b] -= wb * c * dx; acc[3*b+1] -= wb * c * dy; acc[3*b+2] -= wb * c * dz; cnt[b]++; }
      if (ncomp0 < 0) ncomp0 = nc; const N = (R.pr || 0) ? vnormals(tp, Y) : null;
      for (let v = 0; v < tp.nw; v++) { if (!zw[v]) continue; if (cnt[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += (R.pbdLam ?? 0.5) * acc[3*v+k] / cnt[v]; if (N && press[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += R.pr * zw[v] * N[3*v+k]; }
      if (R.bend) lapW(Y, 1, zw, R.bend);
      if (R.contact && R.cEvery && (it + 1) % R.cEvery === 0) contact(); }
    st.pbd = ncomp0; }
  // 位移场 = (Y − X) 末尾平滑 fsm 次（只在可动区），再乘可动权重 → 区外严格 0
  const Dv = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Dv[3*v+k] = Y[3*v+k] - X[3*tp.rep[v]+k];
  lapW(Dv, R.fsm, mw.map(x => x > 0 ? 1 : 0));
  const Dw = new Float64Array(n * 3); let nz = 0, mx = 0; for (let i = 0; i < n; i++) { const v = tp.Wd[i]; const g = mv[i] > 0 ? Math.min(1, mv[i] / Math.max(mw[v], 1e-9)) : 0; for (let k = 0; k < 3; k++) Dw[3*i+k] = Dv[3*v+k] * g;
    const d = Math.hypot(Dw[3*i], Dw[3*i+1], Dw[3*i+2]); if (d > 1e-6) nz++; mx = Math.max(mx, d); }
  const tgt = new Float64Array(n * 3); for (let i = 0; i < 3 * n; i++) tgt[i] = X[i] + Dw[i];
  // 世界 → 绑定空间（同 h1-build 线性部分求逆）+ 定点迭代
  const S = skinMats(M, W); const Sq = S.map(m => { const e = m.elements; const sc = Math.hypot(e[0], e[1], e[2]); const r = new T.Matrix4().set(e[0]/sc, e[4]/sc, e[8]/sc, 0, e[1]/sc, e[5]/sc, e[9]/sc, 0, e[2]/sc, e[6]/sc, e[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const Ainv = new Map(); const A = new T.Matrix3();
  for (let i = 0; i < n; i++) { if (!Dw[3*i] && !Dw[3*i+1] && !Dw[3*i+2]) continue;
    const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sgn = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; b[0] += sgn*Q.q.x; b[1] += sgn*Q.q.y; b[2] += sgn*Q.q.z; b[3] += sgn*Q.q.w; }
      const l = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l, b[1]/l, b[2]/l, b[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
    Ainv.set(i, A.fromArray(e).clone().invert()); }
  const Db = new Float64Array(n * 3); const vv = new T.Vector3(); let res = 0;
  for (let itr = 0; itr <= R.fix; itr++) { let cur = X; if (itr > 0) { const base = p.pos.arr; const arr = Float64Array.from(base); for (let j = 0; j < arr.length; j++) arr[j] += Db[j]; p.pos.arr = arr; try { cur = skinAll(M, L, pel, { mask: M.dqsMask, prims: [PI] }).out[PI]; } finally { p.pos.arr = base; } }
    res = 0; for (const [i, Ai] of Ainv) { const ex = tgt[3*i] - cur[3*i], ey = tgt[3*i+1] - cur[3*i+1], ez = tgt[3*i+2] - cur[3*i+2]; res = Math.max(res, Math.hypot(ex, ey, ez)); if (itr === R.fix) continue; vv.set(ex, ey, ez).applyMatrix3(Ai); Db[3*i] += vv.x; Db[3*i+1] += vv.y; Db[3*i+2] += vv.z; } }
  const nm = `${s}HipFlex_f${f}_a${a}`; targets.push({ side: s, fi, ai, name: nm, d: Float32Array.from(Db) });
  stat.push(`${nm}: verts ${nz} max ${(mx * 1000).toFixed(1)} mm v5 ${st.v5 ?? '-'} radial ${st.radial ?? '-'} restore ${st.restore} (max ${(st.rmax * 1000).toFixed(1)}) contact ${st.cont.join('/')} relax ${st.relax} tan ${st.tan ?? '-'} sp ${st.sp ?? '-'} pbd ${st.pbd ?? '-'} res ${(res * 1000).toFixed(3)} mm`); }
console.log(stat.join('\n'));
// ---------- 写 glb（同 h1-build：原 BIN 逐字节保留，新 morph 的稀疏索引/值 view 用 meshopt 压缩追加到 BIN 末尾）----------
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.extras.jointFix.corrHF) throw Error('输入模型已有 corrHF');
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, C.mbits || 12, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; const zeroAcc = {};
for (let k = 0; k < prims.length; k++) if (k !== PI) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
let nzTot = 0;
for (const t of targets) { const idx = []; for (let i = 0; i < n; i++) if (Math.abs(t.d[3*i]) + Math.abs(t.d[3*i+1]) + Math.abs(t.d[3*i+2]) > (C.thr ?? 2e-6)) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = t.d[3*i]; V[3*j+1] = t.d[3*i+1]; V[3*j+2] = t.d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const acc = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
  J.accessors.push(acc); t.acc = J.accessors.length - 1; nzTot += idx.length; }
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(k === PI ? { POSITION: t.acc } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
J.extras.jointFix.corrHF = { version: C.version || 'h2', prims: [PI], offset: off0, flex: C.flex, abd: C.abd, pole: false,
  sides: { left: { src: 'leftThigh', d0: D0.left, side: 1 }, right: { src: 'rightThigh', d0: D0.right, side: -1 } },
  targets: targets.map(t => ({ side: t.side, fi: t.fi, ai: t.ai, name: t.name })), params: { ...C, R } };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j h2 hip-flex corr (hip-h2/tools/hf-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
