/* jointrelax.js（关节优化 r2，2026-12-04）：关节区「压缩松弛」——与姿势无关的通用蒙皮后修正（浏览器与 node 共用，纯数组）。
 * 根因：大角度屈髋/外展时，折缝凹侧与裆部（两腿 + 骨盆三方交界）的蒙皮表面被压缩到小于静止面积，压不下就自我翻折成几道小褶，
 *   褶的背面从正面穿出 → 描边外壳沿交线画出一串短斜线（「撕裂」），明暗也碎成锯齿块。
 * 机制：每次姿势变化后，算每个顶点一圈面的「面积比」ρ = 当前面积 / 静止面积（翻折的面按负面积计），
 *   压缩越狠（ρ 越小、有翻折）松弛强度 a 越大（ρ ≥ rho1 时为 0 → 静止与常规姿势逐点不变），a 再沿网格外扩、平滑；
 *   在 a > 0 的顶点上做 K 次拉普拉斯松弛（只动这些顶点，边界固定）→ 多道小褶被理成一个平顺的折面；
 *   同时用松弛后表面的面法线替换明暗/描边法线（按 a 混合）。只处理模型 _CTL 标出的网格里、离关节枢轴一定距离内的顶点。 */
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const RX_DEFAULT = { K: 24, lambda: 0.6, rho: [0.35, 0.85], grow: 3, soft: 3, weldEps: 1e-5 };
export function rxSetup({ rest, index, mask, params = RX_DEFAULT }) {
  const P = { ...RX_DEFAULT, ...params }; const n = rest.length / 3; const e = P.weldEps;
  const wm = new Map(), W = new Int32Array(n); let nw = 0; const rep = [];
  for (let i = 0; i < n; i++) { const k = Math.round(rest[3 * i] / e) + ',' + Math.round(rest[3 * i + 1] / e) + ',' + Math.round(rest[3 * i + 2] / e); let v = wm.get(k); if (v === undefined) { v = nw++; wm.set(k, v); rep.push(i); } W[i] = v; }
  const wmask = new Float32Array(nw); for (let i = 0; i < n; i++) if (mask[i] > wmask[W[i]]) wmask[W[i]] = mask[i];
  const nb = Array.from({ length: nw }, () => new Set()); const tris = [];
  for (let t = 0; t < index.length; t += 3) { const a = W[index[t]], b = W[index[t + 1]], c = W[index[t + 2]]; if (a === b || b === c || a === c) continue; tris.push(a, b, c); nb[a].add(b); nb[b].add(a); nb[b].add(c); nb[c].add(b); nb[a].add(c); nb[c].add(a); }
  // 区域：mask>0 的焊接顶点 + 1 圈（固定边界）
  const U = []; const loc = new Int32Array(nw).fill(-1); for (let v = 0; v < nw; v++) if (wmask[v] > 0) { loc[v] = U.length; U.push(v); }
  const ext = [...U]; for (const v of U) for (const u of nb[v]) if (loc[u] < 0) { loc[u] = ext.length; ext.push(u); }
  const nU = U.length; const off = new Int32Array(nU + 1); for (let k = 0; k < nU; k++) off[k + 1] = off[k] + nb[U[k]].size; const adj = new Int32Array(off[nU]); for (let k = 0; k < nU; k++) { let j = off[k]; for (const u of nb[U[k]]) adj[j++] = loc[u]; }
  const T = []; for (let t = 0; t < tris.length; t += 3) { const a = loc[tris[t]], b = loc[tris[t + 1]], c = loc[tris[t + 2]]; if (a < 0 || b < 0 || c < 0) continue; if (a >= nU && b >= nU && c >= nU) continue; T.push(a, b, c); }
  const TA = Int32Array.from(T); const nE = ext.length;
  const st = { n, W, rep, ext: Int32Array.from(ext), nU, off, adj, T: TA, mask: Float32Array.from(U.map(v => wmask[v])), P,
    X: new Float64Array(3 * nE), Y: new Float64Array(3 * nE), R: new Float64Array(3 * nE), NN: new Float64Array(3 * nE), N0: new Float64Array(3 * nE), A0: new Float64Array(nE), A: new Float64Array(nE), a: new Float32Array(nE), a2: new Float32Array(nE), Nr: new Float64Array(3 * nE) };
  // 静止：每顶点一圈面积 + 面法线和（作为「朝向」参考）
  gather(st, rest); faceAcc(st, st.X, st.A0, st.Nr, null); faceAcc(st, st.X, st.A0, st.N0, st.Nr);   // 与姿势下同一算法（带符号面积）→ 静止时 ρ ≡ 1
  // 每个原顶点 → ext 位置（只输出 mask>0 的）
  const oV = [], oE = []; for (let i = 0; i < n; i++) if (mask[i] > 0) { oV.push(i); oE.push(loc[W[i]]); } st.oV = Int32Array.from(oV); st.oE = Int32Array.from(oE);
  st.stats = { welded: nw, region: nU, tris: TA.length / 3, out: oV.length };
  return st;
}
function gather(st, pos) { const X = st.X, ext = st.ext, rep = st.rep; for (let k = 0; k < ext.length; k++) { const i = rep[ext[k]]; X[3 * k] = pos[3 * i]; X[3 * k + 1] = pos[3 * i + 1]; X[3 * k + 2] = pos[3 * i + 2]; } }
// 面积（带符号：面法线与参考朝向 ref 同向为正）与法线累加
function faceAcc(st, X, A, N, ref) { A.fill(0); N.fill(0); const T = st.T;
  for (let t = 0; t < T.length; t += 3) { const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2];
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const ar = 0.5 * Math.hypot(nx, ny, nz);
    for (const e of [a, b, c]) { let s = ar; if (ref) { const k = e; const d = nx * ref[k] + ny * ref[k + 1] + nz * ref[k + 2]; if (d < 0) s = -ar; } A[e / 3] += s; N[e] += nx; N[e + 1] += ny; N[e + 2] += nz; } } }
/* posed: 姿势对象空间位置（3n）→ 写 delta（3n，加到已有值上）与 nrm（4n：xyz 法线 + w 混合份额），只写 oV；返回 {active, maxA} */
export function rxApply(st, posed, delta, nrm) {
  const P = st.P, nU = st.nU, X = st.X, Y = st.Y, a = st.a, a2 = st.a2, off = st.off, adj = st.adj; gather(st, posed);
  // 带符号面积：以该顶点当前一圈面法线之和为「朝向」参考（与骨骼旋转无关）；翻折的面算负
  faceAcc(st, X, st.A, st.Nr, null); faceAcc(st, X, st.A, Y, st.Nr);
  // 松弛强度
  let active = 0; for (let k = 0; k < nU; k++) { const rho = st.A[k] / (st.A0[k] || 1e-12); a[k] = st.mask[k] * (1 - sstep(P.rho[0], P.rho[1], rho)); if (a[k] > 0) active++; }
  for (let k = nU; k < a.length; k++) a[k] = 0;
  if (!active) { for (let j = 0; j < st.oV.length; j++) { const i = st.oV[j]; nrm[4 * i + 3] = 0; } return { active: 0 }; }
  for (let r = 0; r < P.grow; r++) { a2.set(a); for (let k = 0; k < nU; k++) { let m = a2[k]; for (let j = off[k]; j < off[k + 1]; j++) if (a2[adj[j]] > m) m = a2[adj[j]]; a[k] = m * st.mask[k]; } }
  for (let r = 0; r < P.soft; r++) { a2.set(a); for (let k = 0; k < nU; k++) { let s = 0; for (let j = off[k]; j < off[k + 1]; j++) s += a2[adj[j]]; a[k] = Math.max(a2[k] * 0.5 + 0.5 * s / (off[k + 1] - off[k]), 0) * st.mask[k]; } }
  // 拉普拉斯松弛（只动 a>0）
  let A = st.R, B = Y; A.set(X); B.set(X); let maxA = 0; for (let k = 0; k < nU; k++) if (a[k] > maxA) maxA = a[k];
  for (let it = 0; it < P.K; it++) { for (let k = 0; k < nU; k++) { const w = a[k] * P.lambda; const e = 3 * k; if (!(w > 0)) { B[e] = A[e]; B[e + 1] = A[e + 1]; B[e + 2] = A[e + 2]; continue; }
      let x = 0, y = 0, z = 0; for (let j = off[k]; j < off[k + 1]; j++) { const q = 3 * adj[j]; x += A[q]; y += A[q + 1]; z += A[q + 2]; } const c = off[k + 1] - off[k];
      B[e] = A[e] + w * (x / c - A[e]); B[e + 1] = A[e + 1] + w * (y / c - A[e + 1]); B[e + 2] = A[e + 2] + w * (z / c - A[e + 2]); } const t = A; A = B; B = t; }
  const R = A; const NN = st.NN; faceAcc(st, R, st.A, NN, null);
  for (let j = 0; j < st.oV.length; j++) { const i = st.oV[j], k = st.oE[j], e = 3 * k;
    delta[3 * i] += R[e] - X[e]; delta[3 * i + 1] += R[e + 1] - X[e + 1]; delta[3 * i + 2] += R[e + 2] - X[e + 2];
    let nx = NN[e], ny = NN[e + 1], nz = NN[e + 2]; const l = Math.hypot(nx, ny, nz) || 1; nrm[4 * i] = nx / l; nrm[4 * i + 1] = ny / l; nrm[4 * i + 2] = nz / l; nrm[4 * i + 3] = k < nU ? a[k] : 0; }
  return { active, maxA };
}
