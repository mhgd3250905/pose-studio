// spine-f1 压缩区松弛（姿势空间，结点目标用）：衬衫 prim1 + 裤 prim2 合成一张焊接网格（缝点同位 → 同一焊接点，缝不会开）。
//   起点 Y0 = 现形状 + g·(V5 目标 − 现形状)。在「可动区」（权重差掩码的焊接闭包 × 静止 y 带）内：
//   ① 压缩场 s：一圈面的有符号面积比 < r1 起作用（c2-lib badness），向外膨胀 dil 圈；
//   ② 拉普拉斯松弛 K 次（λ·s）：压扁三角形被摊开（褶内布料向外鼓 = 不缩体积的展平），
//   ③ 互穿推开 pushR 轮：命中三角形的顶点沿自身法线外推 pushStep，推量沿网格平滑，再松弛 pushLap 次。
// 返回每个原顶点的姿势空间位移（只在可动区内非零）。
import { topo, badness, sstep } from './c2-lib.mjs';
import { countIsect } from './isect.mjs';
import { vnormals } from './c2-target.mjs';
export function combo(M, prims = [1, 2]) { let n = 0; const off = {}; for (const pi of prims) { off[pi] = n; n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), idx = []; for (const pi of prims) { const p = M.P[pi]; X.set(p.X, off[pi] * 3); for (const v of p.idx.arr) idx.push(v + off[pi]); }
  const p = { X, pos: { n }, idx: { arr: Uint32Array.from(idx) } }; const tp = topo(p); return { p, tp, off, prims, n }; }
export function relax(CB, Y0, movable, R) { const { p, tp } = CB; const nw = tp.nw;
  const Xw = new Float64Array(nw * 3); for (let v = 0; v < nw; v++) for (let k = 0; k < 3; k++) Xw[3*v+k] = Y0[3*tp.rep[v]+k];
  const mv = new Float64Array(nw); for (let i = 0; i < p.pos.n; i++) mv[tp.Wd[i]] = Math.max(mv[tp.Wd[i]], movable[i]); // 焊接点：任一成员可动即可动（调用方保证闭包）
  const bd = badness(p, tp, Y0); let s = new Float64Array(nw); for (let v = 0; v < nw; v++) s[v] = (1 - sstep((bd[v] - R.r0) / (R.r1 - R.r0))) * mv[v];
  for (let r = 0; r < R.dil; r++) { const nx = s.slice(); for (let v = 0; v < nw; v++) { let m = s[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, s[u]); a += s[u]; } nx[v] = (0.5 * m + 0.5 * a / tp.nb[v].length) * mv[v]; } s = nx; }
  const Y = Xw; const lap = (K, lam, w) => { for (let it = 0; it < K; it++) { const Z = Y.slice(); for (let v = 0; v < nw; v++) { const sv = w[v]; if (!sv) continue; let ax = 0, ay = 0, az = 0; for (const u of tp.nb[v]) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; } const m = tp.nb[v].length, a = lam * sv;
    Z[3*v] += a * (ax / m - Y[3*v]); Z[3*v+1] += a * (ay / m - Y[3*v+1]); Z[3*v+2] += a * (az / m - Y[3*v+2]); } Y.set(Z); } };
  lap(R.K, R.lam, s); const st = { push: 0, sMax: Math.max(...s), sN: s.filter(x => x > 0.05).length };
  const pushPh = (NR) => {
  for (let r = 0; r < NR; r++) { const Xf = new Float64Array(p.pos.n * 3); for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) Xf[3*i+k] = Y[3*tp.Wd[i]+k];
    const ci = countIsect([{ X: Xf, ix: tp.ix, Wd: tp.Wd }], R.c, R.cr); if (!ci.pairs) break; const N = vnormals(tp, Y); let pw = new Float64Array(nw);
    for (const [A, B] of ci.hitPairs) for (const t of [A.t, B.t]) for (let e = 0; e < 3; e++) { const v = tp.Wd[tp.ix[t + e]]; if (mv[v] > 0.05) pw[v] = 1; }
    for (let k = 0; k < R.pushSm; k++) { const nx = pw.slice(); for (let v = 0; v < nw; v++) { let a = 0; for (const u of tp.nb[v]) a += pw[u]; nx[v] = Math.max(pw[v] * 0.7, a / tp.nb[v].length) * mv[v]; } pw = nx; }
    for (let v = 0; v < nw; v++) if (pw[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += R.pushStep * pw[v] * N[3*v+k];
    const s2 = s.map((x, v) => Math.max(x, pw[v] ? 0.5 * mv[v] : 0)); lap(R.pushLap || 2, R.lam, s2); st.push = r + 1; st.pairs = ci.pairs; }
  };
  if (!R.pushAfter) pushPh(R.pushR || 0);
  // ④ 面积恢复外鼓（不缩体积）：可动区内面积比 < rT 的焊接点沿法线外推 step·(rT − 比)，再轻松弛 1 次；压缩的布料变成外鼓的褶而不是压扁
  if (R.infl) { const I = R.infl; const Xf = new Float64Array(p.pos.n * 3);
    for (let it = 0; it < I.it; it++) { for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) Xf[3*i+k] = Y[3*tp.Wd[i]+k]; const b2 = badness(p, tp, Xf); const N = vnormals(tp, Y); let pw = new Float64Array(nw);
      for (let v = 0; v < nw; v++) if (mv[v] > 0.05 && b2[v] < I.rT) pw[v] = (I.rT - Math.max(b2[v], -0.5)) * mv[v];
      for (let k = 0; k < (I.sm || 2); k++) { const nx = pw.slice(); for (let v = 0; v < nw; v++) { let a = 0; for (const u of tp.nb[v]) a += pw[u]; nx[v] = (0.5 * pw[v] + 0.5 * a / tp.nb[v].length) * mv[v]; } pw = nx; }
      for (let v = 0; v < nw; v++) if (pw[v]) for (let k = 0; k < 3; k++) Y[3*v+k] += I.step * pw[v] * N[3*v+k];
      lap(1, I.lam ?? 0.3, pw.map(x => Math.min(1, x * 4))); } st.infl = I.it; }
  if (R.pushAfter) pushPh(R.pushAfter);
  const D = new Float64Array(p.pos.n * 3); for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) D[3*i+k] = Y[3*tp.Wd[i]+k] - Y0[3*i+k];
  return { D, st }; }
