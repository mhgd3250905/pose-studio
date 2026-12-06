// 腋前褶顶局部整形（站姿姿势空间）：焊接网格（图元 0–4）上的加权 Taubin λ/μ 平滑 + 平滑几何法线
// 参数 p：{ c:[x,y,z]（+x 侧中心，−x 镜像）, r0, r1（全权半径 / 渐退到 0 半径，可按轴缩放 s:[sx,sy,sz]）, k, lam, mu, nIt（法线平滑次数）, nR0, nR1（法线替换区） }
export function weld(P, F) { const off = []; let n = 0; for (const p of P) { off.push(n); n += p.pos.n; }
  const km = new Map(), wid = new Int32Array(n), rep = []; for (let i = 0; i < n; i++) { const k = `${Math.round(F[3*i]*1e5)},${Math.round(F[3*i+1]*1e5)},${Math.round(F[3*i+2]*1e5)}`; let id = km.get(k); if (id == null) { id = km.size; km.set(k, id); rep.push(i); } wid[i] = id; }
  const U = km.size; const nb = Array.from({ length: U }, () => new Set()); const tris = [];
  for (const p of P) { if (p.pi > 4) continue; const I = p.idx.arr, o = off[p.pi]; for (let t = 0; t < I.length; t += 3) { const A = wid[o + I[t]], B = wid[o + I[t+1]], C = wid[o + I[t+2]]; tris.push(A, B, C); nb[A].add(B).add(C); nb[B].add(A).add(C); nb[C].add(A).add(B); } }
  for (let u = 0; u < U; u++) nb[u].delete(u);
  return { off, n, wid, U, nb: nb.map(s => Int32Array.from(s)), tris: Int32Array.from(tris), rep }; }
const sst = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export function regionW(X, U, c, r0, r1, s = [1, 1, 1], sides = [1, -1]) { const w = new Float64Array(U); for (let u = 0; u < U; u++) { let m = 0; for (const sg of sides) { const d = Math.hypot((X[3*u] - sg * c[0]) / s[0], (X[3*u+1] - c[1]) / s[1], (X[3*u+2] - c[2]) / s[2]); m = Math.max(m, 1 - sst((d - r0) / (r1 - r0))); } w[u] = m; } return w; }
// fill=1：只填凹（拉普拉斯位移的法向分量只保留朝外 > 0 的部分，切向分量保留），凸处不往里缩 → 不打开臂/躯干间的透空缝
export function taubin(X0, Wd, nb, k, lam, mu, fill = 0, tris = null) { let X = Float64Array.from(X0); const U = Wd.length; const act = []; for (let u = 0; u < U; u++) if (Wd[u] > 0) act.push(u);
  for (let it = 0; it < 2 * k; it++) { const f = it % 2 ? mu : lam; if (!f) continue; const Y = Float64Array.from(X); const NN = fill ? geoNormals(X, U, tris, nb, 0) : null;
    for (const u of act) { const N = nb[u]; if (!N.length) continue; let x = 0, y = 0, z = 0; for (const v of N) { x += X[3*v]; y += X[3*v+1]; z += X[3*v+2]; } x /= N.length; y /= N.length; z /= N.length;
      let d = [x - X[3*u], y - X[3*u+1], z - X[3*u+2]];
      if (fill) { const n = [NN[3*u], NN[3*u+1], NN[3*u+2]]; const dn = d[0]*n[0] + d[1]*n[1] + d[2]*n[2]; const keep = f > 0 ? Math.max(0, dn) : Math.min(0, dn); const t = [d[0] - dn*n[0], d[1] - dn*n[1], d[2] - dn*n[2]]; const ts = fill >= 2 ? 0 : 1; d = [ts*t[0] + keep*n[0], ts*t[1] + keep*n[1], ts*t[2] + keep*n[2]]; }
      const a = f * Wd[u]; Y[3*u] += a * d[0]; Y[3*u+1] += a * d[1]; Y[3*u+2] += a * d[2]; } X = Y; } return X; }
export function geoNormals(X, U, tris, nb, it) { const N = new Float64Array(U * 3); for (let t = 0; t < tris.length; t += 3) { const a = tris[t], b = tris[t+1], c = tris[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]];
    const fn = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; for (const x of [a, b, c]) for (let k = 0; k < 3; k++) N[3*x+k] += fn[k]; }
  for (let u = 0; u < U; u++) { const l = Math.hypot(N[3*u], N[3*u+1], N[3*u+2]) || 1; for (let k = 0; k < 3; k++) N[3*u+k] /= l; }
  let S = N; for (let i = 0; i < it; i++) { const S2 = new Float64Array(U * 3); for (let u = 0; u < U; u++) { let x = S[3*u], y = S[3*u+1], z = S[3*u+2]; for (const v of nb[u]) { x += S[3*v]; y += S[3*v+1]; z += S[3*v+2]; } const l = Math.hypot(x, y, z) || 1; S2[3*u] = x/l; S2[3*u+1] = y/l; S2[3*u+2] = z/l; } S = S2; } return S; }
// 切向弹簧松弛：边长回到整形前（姿势空间）长度，只沿当前曲面切向移动（不改填凹的法向形状），把填凹造成的三角形压缩摊开到整个区域
export function relaxT(X, X0, Wd, nb, tris, U, it, step) { const act = []; for (let u = 0; u < U; u++) if (Wd[u] > 0) act.push(u); let Y = Float64Array.from(X);
  for (let k = 0; k < it; k++) { const N = geoNormals(Y, U, tris, nb, 0); const Z = Float64Array.from(Y);
    for (const u of act) { let f = [0, 0, 0]; const Nb = nb[u]; if (!Nb.length) continue;
      for (const v of Nb) { const d = [Y[3*v]-Y[3*u], Y[3*v+1]-Y[3*u+1], Y[3*v+2]-Y[3*u+2]]; const l = Math.hypot(...d) || 1e-9; const l0 = Math.hypot(X0[3*v]-X0[3*u], X0[3*v+1]-X0[3*u+1], X0[3*v+2]-X0[3*u+2]); const s = (l - l0) / l; f[0] += s*d[0]; f[1] += s*d[1]; f[2] += s*d[2]; }
      const n = [N[3*u], N[3*u+1], N[3*u+2]]; const fn = f[0]*n[0] + f[1]*n[1] + f[2]*n[2]; const a = step * Wd[u] / Nb.length; Z[3*u] += a * (f[0] - fn*n[0]); Z[3*u+1] += a * (f[1] - fn*n[1]); Z[3*u+2] += a * (f[2] - fn*n[2]); }
    Y = Z; } return Y; }
// 主函数：F（全图元姿势位置 f32）、PN（页面法线 f32）→ { F2（新位置）, N2（目标法线）, dmax, nPos, nNrm }
export function reshape(P, F, PN, p) { const Wl = weld(P, F); const { U, wid, nb, tris, rep } = Wl; const X = new Float64Array(U * 3); for (let u = 0; u < U; u++) for (let k = 0; k < 3; k++) X[3*u+k] = F[3*rep[u]+k];
  // 每侧可单独覆盖（p.L / p.R：c（+x 坐标写法，−x 自动镜像）、r0、r1、s、k、lam、mu）；两侧区域不相交，依次整形
  let X2 = X; const REGS = p.regs ? p.regs.map(r => [r.side === 'R' ? -1 : 1, null, r]) : [[1, 'L'], [-1, 'R']]; /* regs：多区依次整形，每区 {side:'L'|'R', c, r0, r1, k, lam, mu, fill, zg, yg, sp, …}；其余参数取顶层默认 */
  for (const [sg, key, rr] of REGS) { const q = rr ? { ...p, regs: undefined, ...rr } : { ...p, ...(p[key] || {}) }; if (!q.k) continue; const Wd = regionW(X2, U, q.c, q.r0, q.r1, q.s, [sg]); if (q.zg) for (let u = 0; u < U; u++) if (Wd[u]) Wd[u] *= sst((X2[3*u+2] - q.zg[0]) / (q.zg[1] - q.zg[0])); if (q.sp) { const G0 = geoNormals(X2, U, tris, nb, q.sp[2] ?? 2); let m = new Float64Array(U); for (let u = 0; u < U; u++) m[u] = sst((Math.abs(G0[3*u+2]) - q.sp[0]) / (q.sp[1] - q.sp[0])); for (let it = 0; it < (q.sp[3] ?? 3); it++) { const m2 = Float64Array.from(m); for (let u = 0; u < U; u++) { let a = m[u], c = 1; for (const v of nb[u]) { a += m[v]; c++; } m2[u] = Math.min(m[u], a / c); } m = m2; } for (let u = 0; u < U; u++) if (Wd[u]) Wd[u] *= m[u]; } /* sp：护外轮廓——正面视线下侧向（|n.z| 小）的点不整形，掩码取邻域最小平滑 */ if (q.yg) for (let u = 0; u < U; u++) if (Wd[u]) Wd[u] *= sst((X2[3*u+1] - q.yg[0]) / (q.yg[1] - q.yg[0])); /* yg：高度门控（只整形 y > yg 的褶顶，护住腋下外轮廓） */ /* zg：前后门控（只整形 z > zg 的前侧，护住正面外轮廓腋点） */ const X3 = taubin(X2, Wd, nb, q.k, q.lam, q.mu, q.fill || 0, tris); if (q.zonly) for (let u = 0; u < U; u++) { X3[3*u] = X2[3*u]; X3[3*u+1] = X2[3*u+1]; if (q.zonly === 2) X3[3*u+2] = Math.max(X3[3*u+2], X2[3*u+2]); } X2 = q.relax ? relaxT(X3, X2, regionW(X2, U, q.c, q.r0 * (q.relax[2] || 1), q.r1 * (q.relax[2] || 1), q.s, [sg]), nb, tris, U, q.relax[0], q.relax[1]) : X3; } /* relax：[迭代, 步长, 区域放大倍数]；zonly：只保留 z 分量（正面正交投影外轮廓逐值不变）；2 = 且只许往前 */
  const Wn = regionW(X2, U, p.nc || p.c, p.nR0, p.nR1, p.ns || [1, 1, 1]); const GN = geoNormals(X2, U, tris, nb, p.nIt ?? 3);
  const F2 = Float32Array.from(F), N2 = Float32Array.from(PN); let dmax = 0, nPos = 0, nNrm = 0;
  for (let i = 0; i < Wl.n; i++) { const u = wid[i]; const d = Math.hypot(X2[3*u]-X[3*u], X2[3*u+1]-X[3*u+1], X2[3*u+2]-X[3*u+2]); if (d > 1e-7) { nPos++; dmax = Math.max(dmax, d); for (let k = 0; k < 3; k++) F2[3*i+k] = X2[3*u+k]; }
    const w = Wn[u]; if (w > 0) { nNrm++; let a = (1-w)*PN[3*i] + w*GN[3*u], b = (1-w)*PN[3*i+1] + w*GN[3*u+1], c = (1-w)*PN[3*i+2] + w*GN[3*u+2]; const l = Math.hypot(a, b, c) || 1; N2[3*i] = a/l; N2[3*i+1] = b/l; N2[3*i+2] = c/l; } }
  return { F2, N2, dmax, nPos, nNrm }; }
