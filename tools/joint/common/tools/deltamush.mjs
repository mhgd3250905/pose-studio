/* deltamush.js（关节优化 r2，2026-12-04）：关节区「Delta Mush」修正——与姿势无关的通用蒙皮后处理（浏览器与 node 共用，纯数组，不依赖 three）。
 * 原理（Mancewicz et al. 2014）：静止网格 X 做 k 次拉普拉斯平滑得 S0，记下每个顶点相对平滑面的细节 δ = X − S0（在 S0 的局部切空间 t,b,n 里）；
 * 任意姿势：蒙皮结果 P 做同样的平滑得 S，再把 δ 按 S 的局部切空间加回 → 关节折缝里的塌陷、尖折、互相翻折（锯齿）被平滑掉，
 * 而肌肉/衣褶等静止细节保留；静止姿势下结果与原网格逐点相同（P = X ⇒ S = S0）。
 * 只在 mask > 0 的顶点（肩/髋关节区，模型 _DM 属性）上做，最终位移 = mask ×（结果 − P）；mask 在区外平滑落到 0。
 * 输出：每顶点位移 delta（对象空间）与法线旋转四元数 nq（把 P 的面法线转到结果的面法线，再按 mask 部分作用），交给 shader / CPU 取样。 */
export function dmSetup({ rest, index, mask, iters = 16, lambda = 0.5, pad = 2, weldEps = 1e-5 }) {
  const n = rest.length / 3;
  // 焊接（缝线处重复顶点）
  const key = i => Math.round(rest[3 * i] / weldEps) + ',' + Math.round(rest[3 * i + 1] / weldEps) + ',' + Math.round(rest[3 * i + 2] / weldEps);
  const wm = new Map(), W = new Int32Array(n); let nw = 0; const rep = [];
  for (let i = 0; i < n; i++) { const k = key(i); let v = wm.get(k); if (v === undefined) { v = nw++; wm.set(k, v); rep.push(i); } W[i] = v; }
  const wmask = new Float32Array(nw); for (let i = 0; i < n; i++) if (mask[i] > wmask[W[i]]) wmask[W[i]] = mask[i];
  // 邻接（焊接后）
  const nb = Array.from({ length: nw }, () => new Set());
  for (let t = 0; t < index.length; t += 3) { const a = W[index[t]], b = W[index[t + 1]], c = W[index[t + 2]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } if (b !== c) { nb[b].add(c); nb[c].add(b); } if (a !== c) { nb[a].add(c); nb[c].add(a); } }
  // 更新集合 U = mask>0 + pad 圈；固定边界 = U 的邻居
  let inU = new Uint8Array(nw); for (let v = 0; v < nw; v++) if (wmask[v] > 0) inU[v] = 1;
  for (let r = 0; r < pad; r++) { const nx = inU.slice(); for (let v = 0; v < nw; v++) if (inU[v]) for (const u of nb[v]) nx[u] = 1; inU = nx; }
  const U = []; for (let v = 0; v < nw; v++) if (inU[v]) U.push(v);
  const loc = new Int32Array(nw).fill(-1); U.forEach((v, k) => loc[v] = k);
  const ext = [...U]; const extLoc = new Int32Array(nw).fill(-1); U.forEach((v, k) => extLoc[v] = k);
  for (const v of U) for (const u of nb[v]) if (extLoc[u] < 0) { extLoc[u] = ext.length; ext.push(u); }
  const off = new Int32Array(U.length + 1); for (let k = 0; k < U.length; k++) off[k + 1] = off[k] + nb[U[k]].size;
  const adj = new Int32Array(off[U.length]); for (let k = 0; k < U.length; k++) { let j = off[k]; for (const u of nb[U[k]]) adj[j++] = extLoc[u]; }
  // 区内三角形（三个顶点都在 ext 里且至少一个在 U）→ 法线
  const tri = []; for (let t = 0; t < index.length; t += 3) { const a = W[index[t]], b = W[index[t + 1]], c = W[index[t + 2]]; if (a === b || b === c || a === c) continue; if (!(inU[a] || inU[b] || inU[c])) continue; if (extLoc[a] < 0 || extLoc[b] < 0 || extLoc[c] < 0) continue; tri.push(extLoc[a], extLoc[b], extLoc[c]); }
  const triA = Int32Array.from(tri);
  // 每个原顶点 → ext 位置；只输出 mask>0 的顶点
  const outV = [], outE = [], outM = []; for (let i = 0; i < n; i++) if (mask[i] > 0) { outV.push(i); outE.push(extLoc[W[i]]); outM.push(mask[i]); }
  const st = { n, nw, W, rep, U: Int32Array.from(U), ext: Int32Array.from(ext), off, adj, tri: triA, iters, lambda, outV: Int32Array.from(outV), outE: Int32Array.from(outE), outM: Float32Array.from(outM),
    A: new Float64Array(ext.length * 3), B: new Float64Array(ext.length * 3), N: new Float64Array(ext.length * 3), T: new Float64Array(ext.length * 3), delta0: null, P0: new Float64Array(ext.length * 3), NP: new Float64Array(ext.length * 3) };
  // 静止：平滑 + 局部细节
  gather(st, rest); const S0 = smooth(st); frames(st, S0); st.delta0 = new Float64Array(U.length * 3);
  for (let k = 0; k < U.length; k++) { const e = 3 * k; const d = [st.P0[e] - S0[e], st.P0[e + 1] - S0[e + 1], st.P0[e + 2] - S0[e + 2]]; const [t, b, nn] = tbn(st, k);
    st.delta0[e] = dot(d, t); st.delta0[e + 1] = dot(d, b); st.delta0[e + 2] = dot(d, nn); }
  st.stats = { welded: nw, update: U.length, ext: ext.length, out: outV.length, tris: triA.length / 3 };
  return st;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function gather(st, pos) { const P = st.P0, ext = st.ext, rep = st.rep; for (let k = 0; k < ext.length; k++) { const i = rep[ext[k]]; P[3 * k] = pos[3 * i]; P[3 * k + 1] = pos[3 * i + 1]; P[3 * k + 2] = pos[3 * i + 2]; } }
function smooth(st) { // 只更新 U（前 U.length 个），边界固定为输入值
  let a = st.A, b = st.B; a.set(st.P0); b.set(st.P0); const nU = st.U.length, off = st.off, adj = st.adj, L = st.lambda;
  for (let it = 0; it < st.iters; it++) { for (let k = 0; k < nU; k++) { let x = 0, y = 0, z = 0; const o0 = off[k], o1 = off[k + 1]; for (let j = o0; j < o1; j++) { const e = 3 * adj[j]; x += a[e]; y += a[e + 1]; z += a[e + 2]; } const c = o1 - o0, e = 3 * k;
      b[e] = a[e] + L * (x / c - a[e]); b[e + 1] = a[e + 1] + L * (y / c - a[e + 1]); b[e + 2] = a[e + 2] + L * (z / c - a[e + 2]); } const t = a; a = b; b = t; }
  st.A = a; st.B = b; return a; }
function faceNormals(st, S, N) { N.fill(0); const tr = st.tri; for (let t = 0; t < tr.length; t += 3) { const a = 3 * tr[t], b = 3 * tr[t + 1], c = 3 * tr[t + 2];
    const ux = S[b] - S[a], uy = S[b + 1] - S[a + 1], uz = S[b + 2] - S[a + 2], vx = S[c] - S[a], vy = S[c + 1] - S[a + 1], vz = S[c + 2] - S[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const e of [a, b, c]) { N[e] += nx; N[e + 1] += ny; N[e + 2] += nz; } } }
function frames(st, S) { faceNormals(st, S, st.N); const nU = st.U.length, T = st.T, off = st.off, adj = st.adj;
  for (let k = 0; k < nU; k++) { const e = 3 * k, f = 3 * adj[off[k]]; T[e] = S[f] - S[e]; T[e + 1] = S[f + 1] - S[e + 1]; T[e + 2] = S[f + 2] - S[e + 2]; } st.S = S; }
function tbn(st, k) { const e = 3 * k, N = st.N, T = st.T; let n = [N[e], N[e + 1], N[e + 2]]; let l = Math.hypot(...n) || 1; n = n.map(x => x / l);
  let t = [T[e], T[e + 1], T[e + 2]]; const d = dot(t, n); t = [t[0] - d * n[0], t[1] - d * n[1], t[2] - d * n[2]]; l = Math.hypot(...t) || 1; t = t.map(x => x / l);
  const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; return [t, b, n]; }
// 姿势：posed = 蒙皮后对象空间位置（长度 3n，至少 ext 顶点有效）→ 写 delta（3n）与 nq（4n，xyzw），只写 outV
export function dmApply(st, posed, delta, nq) {
  gather(st, posed); const P = st.P0; const S = smooth(st); frames(st, S); const nU = st.U.length;
  const R = st.B; R.set(P); // 结果（ext 大小；U 之外 = P）
  for (let k = 0; k < nU; k++) { const e = 3 * k, [t, b, n] = tbn(st, k), d0 = st.delta0[e], d1 = st.delta0[e + 1], d2 = st.delta0[e + 2];
    R[e] = S[e] + t[0] * d0 + b[0] * d1 + n[0] * d2; R[e + 1] = S[e + 1] + t[1] * d0 + b[1] * d1 + n[1] * d2; R[e + 2] = S[e + 2] + t[2] * d0 + b[2] * d1 + n[2] * d2; }
  // 法线：P 与 R 的面法线
  faceNormals(st, P, st.NP); const NR = st.N; faceNormals(st, R, NR);
  const ov = st.outV, oe = st.outE, om = st.outM;
  for (let j = 0; j < ov.length; j++) { const i = ov[j], k = oe[j], m = om[j], e = 3 * k;
    if (k < nU) { delta[3 * i] = m * (R[e] - P[e]); delta[3 * i + 1] = m * (R[e + 1] - P[e + 1]); delta[3 * i + 2] = m * (R[e + 2] - P[e + 2]); } else { delta[3 * i] = delta[3 * i + 1] = delta[3 * i + 2] = 0; }
    if (nq) { let ax = st.NP[e], ay = st.NP[e + 1], az = st.NP[e + 2], bx = NR[e], by = NR[e + 1], bz = NR[e + 2]; const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
      let qx = 0, qy = 0, qz = 0, qw = 1;
      if (la > 1e-20 && lb > 1e-20) { ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb; const c = ax * bx + ay * by + az * bz;
        if (c > -0.999) { qx = ay * bz - az * by; qy = az * bx - ax * bz; qz = ax * by - ay * bx; qw = 1 + c; const l = Math.hypot(qx, qy, qz, qw); qx /= l; qy /= l; qz /= l; qw /= l;
          // 按 mask 部分作用：slerp(I, q, m) ≈ nlerp
          qx *= m; qy *= m; qz *= m; qw = 1 - m + m * qw; const l2 = Math.hypot(qx, qy, qz, qw); qx /= l2; qy /= l2; qz /= l2; qw /= l2; } }
      nq[4 * i] = qx; nq[4 * i + 1] = qy; nq[4 * i + 2] = qz; nq[4 * i + 3] = qw; } }
  return R;
}
