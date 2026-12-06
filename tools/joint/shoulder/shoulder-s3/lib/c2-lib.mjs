// C2 修正形变工具库：网格邻接、局部相交/翻折计数、压缩场、松弛
import { T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
export const sstep = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export function topo(p) { const n = p.pos.n, ix = p.idx.arr, Wd = weld(p.X, n); let nw = 0; for (let i = 0; i < n; i++) nw = Math.max(nw, Wd[i] + 1);
  const rep = new Int32Array(nw).fill(-1); for (let i = 0; i < n; i++) if (rep[Wd[i]] < 0) rep[Wd[i]] = i;
  const nb = Array.from({ length: nw }, () => new Set()); const E = new Map();
  for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; if (a !== b) { nb[a].add(b); nb[b].add(a); }
    const k = a < b ? a * 1e6 + b : b * 1e6 + a; const L = E.get(k); if (L) L.push(t); else E.set(k, [t]); }
  const vt = Array.from({ length: nw }, () => []); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) vt[Wd[ix[t + e]]].push(t);
  return { n, nw, Wd, rep, nb: nb.map(s => [...s]), edges: [...E.values()].filter(L => L.length === 2), vt, ix };
}
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; return [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; };
const nrm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
export function metrics(p, tp, X, c, r = 0.34) { const ix = tp.ix; const ci = countIsect([{ X, ix, Wd: tp.Wd }], c, r);
  const cen = (Y, t) => [0, 1, 2].map(k => (Y[3 * ix[t] + k] + Y[3 * ix[t + 1] + k] + Y[3 * ix[t + 2] + k]) / 3);
  let loc = 0; for (const [A, B] of ci.hitPairs) { const a = cen(p.X, A.t), b = cen(p.X, B.t); if (Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05) loc++; }
  let f = 0; for (const [t1, t2] of tp.edges) { const a = ix[t1]; if (Math.hypot(X[3*a]-c[0], X[3*a+1]-c[1], X[3*a+2]-c[2]) > r) continue;
    const n1 = nrm(fn(X, ix, t1)), n2 = nrm(fn(X, ix, t2)); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = nrm(fn(p.X, ix, t1)), m2 = nrm(fn(p.X, ix, t2)); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; f++; }
  return { isect: ci.pairs, local: loc, fold: f, hitPairs: ci.hitPairs };
}
// 每个焊接顶点的「坏度」：一圈面的有符号面积比（法线相对静止法线翻转按负）
export function badness(p, tp, X) { const ix = tp.ix; const nw = tp.nw; const b = new Float64Array(nw);
  for (let v = 0; v < nw; v++) { let a1 = 0, a0 = 0; for (const t of tp.vt[v]) { const n0 = fn(p.X, ix, t), n1 = fn(X, ix, t); const l0 = Math.hypot(...n0); const s = n0[0]*n1[0]+n0[1]*n1[1]+n0[2]*n1[2]; a0 += l0; a1 += s / (l0 || 1); } b[v] = a0 > 0 ? a1 / a0 : 1; }
  return b; }
