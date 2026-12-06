// spine-f1 f1j：衬衫在裤外的层次守护（结点目标用，姿势空间）。
// 衬衫 prim1 顶点（可动、且不与裤 prim2 共焊接 = 非腰缝点）若落在裤面内侧：取最近裤三角形，投影落在三角形内部（重心 ≥ -eps），
//   且有符号距离 d = (p − q)·n_face ∈ (−depth, gap) → 沿裤面法线推到 gap 处；位移场在衬衫上平滑 sm 次（只扩散到可动点），迭代 it 轮。
// 裤面不动；腰缝点不动（缝不开）。参数 G = { trig: 0（d < trig 才推）, gap: 0.002, depth: 0.03, eps: 0.05, it: 3, sm: 2, cell: 0.02 }。
// 输入 Y（组合网格 CB 顶点的姿势空间位置，Float64Array，原地修改）、mv（可动权重）、CB（combo：prims [1,2]）。返回统计。
export function guard(CB, Y, mv, G) {
  const { p, tp, off } = CB; const gap = G.gap ?? 0.002, depth = G.depth ?? 0.03, eps = G.eps ?? 0.05, cell = G.cell ?? 0.02;
  const o1 = off[1], o2 = off[2]; if (o1 == null || o2 == null) return { moved: 0 };
  const n1 = CB.n - 0; const ix = p.idx.arr; const isP = i => i >= o2; const isS = i => i >= o1 && i < (o2 > o1 ? o2 : CB.n);
  // 共焊接于裤的焊接点
  const wP = new Uint8Array(tp.nw); for (let i = 0; i < CB.n; i++) if (isP(i)) wP[tp.Wd[i]] = 1;
  // 裤三角形列表
  const PT = []; for (let t = 0; t < ix.length; t += 3) if (isP(ix[t])) PT.push(t);
  // 衬衫邻接（按顶点，用三角形）
  const nb = new Map(); const addN = (a, b) => { let s = nb.get(a); if (!s) nb.set(a, s = new Set()); s.add(b); };
  for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2]; if (!isS(a)) continue; addN(a, b); addN(a, c); addN(b, a); addN(b, c); addN(c, a); addN(c, b); }
  const st = { moved: 0, rounds: 0, maxMM: 0 }; const tot = new Float64Array(CB.n * 3);
  for (let r = 0; r < (G.it ?? 3); r++) {
    const H = new Map(); const key = (x, y, z) => x + ',' + y + ',' + z;
    const FN = new Float64Array(PT.length * 3);
    PT.forEach((t, k) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const A = [Y[3*a], Y[3*a+1], Y[3*a+2]], B = [Y[3*b], Y[3*b+1], Y[3*b+2]], C = [Y[3*c], Y[3*c+1], Y[3*c+2]];
      const u = [B[0]-A[0], B[1]-A[1], B[2]-A[2]], v = [C[0]-A[0], C[1]-A[1], C[2]-A[2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1e-30; FN[3*k] = n[0]/l; FN[3*k+1] = n[1]/l; FN[3*k+2] = n[2]/l;
      const mn = [0,1,2].map(j => Math.floor(Math.min(A[j], B[j], C[j]) / cell)), mx = [0,1,2].map(j => Math.floor(Math.max(A[j], B[j], C[j]) / cell));
      for (let x = mn[0]; x <= mx[0]; x++) for (let y = mn[1]; y <= mx[1]; y++) for (let z = mn[2]; z <= mx[2]; z++) { const kk = key(x, y, z); let L = H.get(kk); if (!L) H.set(kk, L = []); L.push(k); } });
    const push = new Map(); // 衬衫顶点 → 位移
    for (let i = o1; i < CB.n; i++) { if (!isS(i) || !(mv[i] > 0.05) || wP[tp.Wd[i]]) continue; const P0 = [Y[3*i], Y[3*i+1], Y[3*i+2]];
      const c0 = P0.map(v => Math.floor(v / cell)); let best = null;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const L = H.get(key(c0[0]+dx, c0[1]+dy, c0[2]+dz)); if (!L) continue;
        for (const k of L) { const t = PT[k]; const a = ix[t], b = ix[t+1], c = ix[t+2]; const n = [FN[3*k], FN[3*k+1], FN[3*k+2]];
          const A = [Y[3*a], Y[3*a+1], Y[3*a+2]]; const d = (P0[0]-A[0])*n[0] + (P0[1]-A[1])*n[1] + (P0[2]-A[2])*n[2];
          if (!(d < (G.trig ?? 0) && d > -depth)) continue; const Q = [P0[0]-d*n[0], P0[1]-d*n[1], P0[2]-d*n[2]];
          // 重心坐标
          const B = [Y[3*b], Y[3*b+1], Y[3*b+2]], C = [Y[3*c], Y[3*c+1], Y[3*c+2]]; const v0 = [B[0]-A[0], B[1]-A[1], B[2]-A[2]], v1 = [C[0]-A[0], C[1]-A[1], C[2]-A[2]], v2 = [Q[0]-A[0], Q[1]-A[1], Q[2]-A[2]];
          const d00 = v0[0]*v0[0]+v0[1]*v0[1]+v0[2]*v0[2], d01 = v0[0]*v1[0]+v0[1]*v1[1]+v0[2]*v1[2], d11 = v1[0]*v1[0]+v1[1]*v1[1]+v1[2]*v1[2], d20 = v2[0]*v0[0]+v2[1]*v0[1]+v2[2]*v0[2], d21 = v2[0]*v1[0]+v2[1]*v1[1]+v2[2]*v1[2];
          const den = d00 * d11 - d01 * d01; if (!(Math.abs(den) > 1e-20)) continue; const bv = (d11 * d20 - d01 * d21) / den, bw = (d00 * d21 - d01 * d20) / den, bu = 1 - bv - bw;
          if (bu < -eps || bv < -eps || bw < -eps) continue;
          if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, n }; } }
      if (best) { (st.hist ||= {})[Math.min(5, Math.floor(-best.d * 200))] = ((st.hist ||= {})[Math.min(5, Math.floor(-best.d * 200))] || 0) + (r === 0 ? 1 : 0); if (r === 0) { const yy = CB.p.X[3*i+1]; (st.yh ||= {})[yy.toFixed(2)] = (st.yh[yy.toFixed(2)] || 0) + 1; } const s = (gap - best.d) * Math.min(1, mv[i] / 0.5); push.set(i, [s * best.n[0], s * best.n[1], s * best.n[2]]); } }
    if (!push.size) break; st.rounds = r + 1; st.moved = Math.max(st.moved, push.size);
    // 平滑扩散（只在可动、非缝衬衫点；被推点保持至少自身推量）
    let F = push; for (let k = 0; k < (G.sm ?? 2); k++) { const NF = new Map(F); const cand = new Set(); for (const i of F.keys()) for (const j of (nb.get(i) || [])) cand.add(j);
      for (const j of cand) { if (!(mv[j] > 0.05) || wP[tp.Wd[j]] || push.has(j)) continue; const s = [0, 0, 0]; let c = 0; for (const u of nb.get(j)) { const f = F.get(u); if (f) { s[0] += f[0]; s[1] += f[1]; s[2] += f[2]; } c++; } if (c) NF.set(j, [0.5 * s[0] / c, 0.5 * s[1] / c, 0.5 * s[2] / c]); }
      F = NF; }
    for (const [i, f] of F) { for (let k = 0; k < 3; k++) { Y[3*i+k] += f[k]; tot[3*i+k] += f[k]; } }
  }
  for (let i = 0; i < CB.n; i++) st.maxMM = Math.max(st.maxMM, Math.hypot(tot[3*i], tot[3*i+1], tot[3*i+2]) * 1000); st.maxMM = +st.maxMM.toFixed(2);
  return st; }

// ---- f1j 第二版（guard.mode = 'isect'）：只推真正与裤相交的衬衫三角形顶点（xs3 同口径 countIsect，跨图元共焊接对跳过），
//   沿所交裤三角形外法线推 step，推量在衬衫上平滑 sm 圈，再数一次；最多 it 轮，取相交对最少的一轮；不比起点少就整体回退（结点级不变差，自证）。
import { countIsect } from './isect.mjs';
export function guardIsect(CB, Y, mv, G) {
  const { p, tp, off } = CB; const o1 = off[1], o2 = off[2]; const n1 = o2 - o1, n2 = CB.n - o2; const ix = p.idx.arr;
  const ixS = [], ixP = []; for (let t = 0; t < ix.length; t += 3) { const a = ix[t]; if (a >= o2) ixP.push(ix[t] - o2, ix[t+1] - o2, ix[t+2] - o2); else ixS.push(ix[t] - o1, ix[t+1] - o1, ix[t+2] - o1); }
  const IS = Uint32Array.from(ixS), IP = Uint32Array.from(ixP); const WS = new Int32Array(n1), WP = new Int32Array(n2); for (let i = 0; i < n1; i++) WS[i] = tp.Wd[o1 + i]; for (let i = 0; i < n2; i++) WP[i] = tp.Wd[o2 + i];
  const wP = new Uint8Array(tp.nw); for (let i = 0; i < n2; i++) wP[WP[i]] = 1;
  const nb = Array.from({ length: n1 }, () => []); for (let t = 0; t < IS.length; t += 3) for (let e = 0; e < 3; e++) { const a = IS[t + e], b = IS[t + (e + 1) % 3]; nb[a].push(b); nb[b].push(a); }
  let cx = 0, cy = 0, cz = 0, cn = 0; for (let i = 0; i < CB.n; i++) if (mv[i] > 0.05) { cx += Y[3*i]; cy += Y[3*i+1]; cz += Y[3*i+2]; cn++; } if (!cn) return { pairs0: 0, best: 0, rounds: 0 };
  const C = [cx / cn, cy / cn, cz / cn]; const R = G.r ?? 0.4;
  const count = (Yc) => countIsect([{ X: Yc.subarray(o2 * 3, CB.n * 3), ix: IP, Wd: WP }, { X: Yc.subarray(o1 * 3, o2 * 3), ix: IS, Wd: WS }], C, R, { pairsOf: (a, b) => a !== b, crossAdj: true });
  const Yw = Float64Array.from(Y); let ci = count(Yw); const p0 = ci.pairs; let best = p0, bestY = null; const st = { pairs0: p0, rounds: 0 };
  const fn = (X, I, t) => { const a = I[t], b = I[t+1], c = I[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1e-30; return n.map(x => x / l); };
  for (let r = 0; r < (G.it ?? 10) && ci.pairs; r++) { const PX = Yw.subarray(o2 * 3, CB.n * 3); const push = new Map();
    for (const [A, B] of ci.hitPairs) { const Pt = A.mi === 0 ? A : B, St = A.mi === 0 ? B : A; const n = fn(PX, IP, Pt.t);
      for (let e = 0; e < 3; e++) { const i = IS[St.t + e]; if (!(mv[o1 + i] > 0.05) || wP[WS[i]]) continue; const f = push.get(i) || [0, 0, 0, 0]; f[0] += n[0]; f[1] += n[1]; f[2] += n[2]; f[3]++; push.set(i, f); } }
    if (!push.size) break; let F = new Map(); for (const [i, f] of push) { const l = Math.hypot(f[0], f[1], f[2]) || 1; F.set(i, [G.step * f[0] / l, G.step * f[1] / l, G.step * f[2] / l]); }
    for (let k = 0; k < (G.sm ?? 2); k++) { const NF = new Map(F); const cand = new Set(); for (const i of F.keys()) for (const j of nb[i]) cand.add(j);
      for (const j of cand) { if (push.has(j) || !(mv[o1 + j] > 0.05) || wP[WS[j]]) continue; const s = [0, 0, 0]; for (const u of nb[j]) { const f = F.get(u); if (f) { s[0] += f[0]; s[1] += f[1]; s[2] += f[2]; } } const c = nb[j].length; NF.set(j, [0.5 * s[0] / c, 0.5 * s[1] / c, 0.5 * s[2] / c]); } F = NF; }
    for (const [i, f] of F) for (let k = 0; k < 3; k++) Yw[3 * (o1 + i) + k] += f[k] * Math.min(1, mv[o1 + i] / 0.5);
    ci = count(Yw); st.rounds = r + 1; if (ci.pairs < best) { best = ci.pairs; bestY = Float64Array.from(Yw); } }
  st.best = best; if (bestY && best < p0) Y.set(bestY); else st.reverted = true;
  let mx = 0; for (let i = 0; i < CB.n; i++) mx = Math.max(mx, Math.hypot(Y[3*i] - (bestY ? Y[3*i] : Y[3*i]), 0, 0)); return st; }
