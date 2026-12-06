// C2 修正目标（离线，关键姿势上）：压缩区拉普拉斯松弛 + 互穿推开；返回每个原顶点的世界位移 Δ
import { T } from './rig.mjs';
import { countIsect } from './isect.mjs';
import { badness, sstep } from './c2-lib.mjs';
export function vnormals(tp, Y) { const ix = tp.ix, N = new Float64Array(tp.nw * 3);
  for (let t = 0; t < ix.length; t += 3) { const a = tp.Wd[ix[t]], b = tp.Wd[ix[t+1]], c = tp.Wd[ix[t+2]];
    const ux = Y[3*b]-Y[3*a], uy = Y[3*b+1]-Y[3*a+1], uz = Y[3*b+2]-Y[3*a+2], vx = Y[3*c]-Y[3*a], vy = Y[3*c+1]-Y[3*a+1], vz = Y[3*c+2]-Y[3*a+2];
    const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[3*v+k] += n[k]; }
  for (let v = 0; v < tp.nw; v++) { const l = Math.hypot(N[3*v], N[3*v+1], N[3*v+2]) || 1; for (let k = 0; k < 3; k++) N[3*v+k] /= l; } return N; }
export function relaxTarget(p, tp, X, c, piv, R) {
  const bd = badness(p, tp, X); let s = new Float64Array(tp.nw);
  for (let v = 0; v < tp.nw; v++) { const q = p.X.subarray(3 * tp.rep[v], 3 * tp.rep[v] + 3); const dh = Math.min(...piv.map(h => Math.hypot(q[0]-h[0], q[1]-h[1], q[2]-h[2])));
    s[v] = (1 - sstep((bd[v] - R.r0) / (R.r1 - R.r0))) * (1 - sstep((dh - R.rad[0]) / (R.rad[1] - R.rad[0]))) * (1 - sstep((q[1] - R.ytop[0]) / (R.ytop[1] - R.ytop[0]))); }
  for (let r = 0; r < R.dil; r++) { const nx = s.slice(); for (let v = 0; v < tp.nw; v++) { let m = s[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, s[u]); a += s[u]; } nx[v] = 0.5 * m + 0.5 * a / tp.nb[v].length; } s = nx; }
  const Y = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Y[3 * v + k] = X[3 * tp.rep[v] + k];
  const lap = (K, lam, w) => { for (let it = 0; it < K; it++) { const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { const sv = w[v]; if (!sv) continue; let ax = 0, ay = 0, az = 0; for (const u of tp.nb[v]) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; } const m = tp.nb[v].length, a = lam * sv;
    Z[3*v] += a * (ax / m - Y[3*v]); Z[3*v+1] += a * (ay / m - Y[3*v+1]); Z[3*v+2] += a * (az / m - Y[3*v+2]); } Y.set(Z); } };
  lap(R.K, R.lam, s);
  // 互穿推开：命中三角形的顶点沿自身法线外推（两侧各自外推 = 肉被挤出），推量场再沿网格平滑
  const st = { push: 0 };
  for (let r = 0; r < (R.pushR || 0); r++) { const Xf = new Float64Array(X.length); for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) Xf[3*i+k] = Y[3*tp.Wd[i]+k];
    const ci = countIsect([{ X: Xf, ix: tp.ix, Wd: tp.Wd }], c, 0.34); if (!ci.pairs) break; const N = vnormals(tp, Y); let pw = new Float64Array(tp.nw);
    for (const [A, B] of ci.hitPairs) for (const t of [A.t, B.t]) for (let e = 0; e < 3; e++) { const v = tp.Wd[tp.ix[t + e]]; if (s[v] > 0.05) pw[v] = 1; }
    for (let k = 0; k < R.pushSm; k++) { const nx = pw.slice(); for (let v = 0; v < tp.nw; v++) { let a = 0; for (const u of tp.nb[v]) a += pw[u]; nx[v] = Math.max(pw[v] * 0.7, a / tp.nb[v].length) * Math.min(1, s[v] * 4); } pw = nx; }
    for (let v = 0; v < tp.nw; v++) if (pw[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += R.pushStep * pw[v] * N[3*v+k];
    lap(R.pushLap || 2, R.lam, s); st.push = r + 1; }
  const D = new Float64Array(X.length); for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) D[3*i+k] = Y[3*tp.Wd[i]+k] - X[3*i+k];
  return { D, s, st, Y };
}
