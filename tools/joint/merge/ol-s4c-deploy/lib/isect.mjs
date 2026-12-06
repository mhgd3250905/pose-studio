// 自穿插量测：蒙皮后三角形-三角形相交（Möller 1997），只看给定中心附近的三角形；不相邻（不共焊接顶点）的相交对
import { T } from './rig.mjs';
export function weld(X, n) { const m = new Map(), W = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; }
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], cr = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], dt = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function triTri(V0, V1, V2, U0, U1, U2) {
  const E1 = sub(V1, V0), E2 = sub(V2, V0), N1 = cr(E1, E2), d1 = -dt(N1, V0);
  let du0 = dt(N1, U0) + d1, du1 = dt(N1, U1) + d1, du2 = dt(N1, U2) + d1; const eps = 1e-12;
  if (Math.abs(du0) < eps) du0 = 0; if (Math.abs(du1) < eps) du1 = 0; if (Math.abs(du2) < eps) du2 = 0;
  if (du0 * du1 > 0 && du0 * du2 > 0) return false;
  const F1 = sub(U1, U0), F2 = sub(U2, U0), N2 = cr(F1, F2), d2 = -dt(N2, U0);
  let dv0 = dt(N2, V0) + d2, dv1 = dt(N2, V1) + d2, dv2 = dt(N2, V2) + d2;
  if (Math.abs(dv0) < eps) dv0 = 0; if (Math.abs(dv1) < eps) dv1 = 0; if (Math.abs(dv2) < eps) dv2 = 0;
  if (dv0 * dv1 > 0 && dv0 * dv2 > 0) return false;
  const D = cr(N1, N2); let mx = Math.abs(D[0]), idx = 0; if (Math.abs(D[1]) > mx) { mx = Math.abs(D[1]); idx = 1; } if (Math.abs(D[2]) > mx) idx = 2;
  if (mx < 1e-14 && idx === 0 && Math.abs(D[0]) < 1e-14) return false; // 共面：忽略
  const vp = [V0[idx], V1[idx], V2[idx]], up = [U0[idx], U1[idx], U2[idx]];
  const iv = (p, d) => { // 区间
    const [a, b, c] = p, [da, db, dc] = d; let r;
    if (da * db > 0) r = [c + (a - c) * dc / (dc - da), c + (b - c) * dc / (dc - db)];
    else if (da * dc > 0) r = [b + (a - b) * db / (db - da), b + (c - b) * db / (db - dc)];
    else if (db * dc > 0 || da !== 0) r = [a + (b - a) * da / (da - db), a + (c - a) * da / (da - dc)];
    else if (db !== 0) r = [b + (a - b) * db / (db - da), b + (c - b) * db / (db - dc)];
    else if (dc !== 0) r = [c + (a - c) * dc / (dc - da), c + (b - c) * dc / (dc - db)];
    else return null; return r[0] < r[1] ? r : [r[1], r[0]]; };
  const a = iv(vp, [dv0, dv1, dv2]), b = iv(up, [du0, du1, du2]); if (!a || !b || a.some(isNaN) || b.some(isNaN)) return false;
  return !(a[1] < b[0] || b[1] < a[0]);
}
// meshes: [{X(Float64 posed), ix, Wd(weld), tag}]，center，radius → {pairs, tris:Set per mesh}
export function countIsect(meshes, center, radius, { cell = 0.012, pairsOf = null, crossAdj = false } = {}) { // seam-shoe：crossAdj = 跨图元也跳过共焊接顶点的对（Wd 须为联合焊接编号）
  const T0 = []; const r2 = radius * radius;
  meshes.forEach((m, mi) => { const X = m.X, ix = m.ix; for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2];
    const cx = (X[3*a]+X[3*b]+X[3*c])/3 - center[0], cy = (X[3*a+1]+X[3*b+1]+X[3*c+1])/3 - center[1], cz = (X[3*a+2]+X[3*b+2]+X[3*c+2])/3 - center[2];
    if (cx*cx+cy*cy+cz*cz > r2) continue; const P = [a, b, c].map(v => [X[3*v], X[3*v+1], X[3*v+2]]);
    const mn = [0,1,2].map(k => Math.min(P[0][k], P[1][k], P[2][k])), mxx = [0,1,2].map(k => Math.max(P[0][k], P[1][k], P[2][k]));
    T0.push({ mi, t, P, mn, mx: mxx, w: [m.Wd[a], m.Wd[b], m.Wd[c]] }); } });
  const H = new Map(); T0.forEach((tr, k) => { const lo = tr.mn.map(v => Math.floor(v / cell)), hi = tr.mx.map(v => Math.floor(v / cell));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const kk = x + ',' + y + ',' + z; let L = H.get(kk); if (!L) H.set(kk, L = []); L.push(k); } });
  const seen = new Set(); let pairs = 0; const hit = new Set(); const hitPairs = [];
  for (const L of H.values()) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const A = T0[L[i]], B = T0[L[j]]; const key = L[i] < L[j] ? L[i] * 1e6 + L[j] : L[j] * 1e6 + L[i]; if (seen.has(key)) continue; seen.add(key);
    if (pairsOf && !pairsOf(A.mi, B.mi)) continue;
    if ((A.mi === B.mi || crossAdj) && A.w.some(v => B.w.includes(v))) continue;
    if (A.mx[0] < B.mn[0] || B.mx[0] < A.mn[0] || A.mx[1] < B.mn[1] || B.mx[1] < A.mn[1] || A.mx[2] < B.mn[2] || B.mx[2] < A.mn[2]) continue;
    if (triTri(A.P[0], A.P[1], A.P[2], B.P[0], B.P[1], B.P[2])) { pairs++; hit.add(L[i]); hit.add(L[j]); if (hitPairs.length < 20000) hitPairs.push([A, B]); }
  }
  return { tris: T0.length, pairs, hitTris: hit.size, hitPairs };
}
