// 关节量化：截面周长/面积（相对静止）、局部尖折（相邻三角面法线夹角）、翻面三角形（折叠）
// 用法：import { analyze } ...；或 node metrics.mjs <glb> <poses.json> [mode=lbs|dqs|auto]
import { T, loadModel, frameToL, skinAll } from './rig.mjs';
import fs from 'node:fs';

export const JOINTS_M = {
  lShoulder: { prims: [0, 1], pivot: 'leftUpperArm', tip: 'leftForearm', stations: [0.04, 0.06, 0.08, 0.10], rmax: 0.075, band: ['leftUpperArm', 'leftScapula', 'leftShoulderBlend1', 'leftShoulderBlend2', 'leftShoulderBlend3'], side: 1 },
  rShoulder: { prims: [0, 1], pivot: 'rightUpperArm', tip: 'rightForearm', stations: [0.04, 0.06, 0.08, 0.10], rmax: 0.075, band: ['rightUpperArm', 'rightScapula', 'rightShoulderBlend1', 'rightShoulderBlend2', 'rightShoulderBlend3'], side: -1 },
  lHip: { prims: [2], pivot: 'leftThigh', tip: 'leftShin', stations: [0.08, 0.10, 0.12, 0.14, 0.16], rmax: 0.10, band: ['leftThigh', 'leftHipBlend1', 'leftHipBlend2', 'leftHipBlend3'], side: 1 },
  rHip: { prims: [2], pivot: 'rightThigh', tip: 'rightShin', stations: [0.08, 0.10, 0.12, 0.14, 0.16], rmax: 0.10, band: ['rightThigh', 'rightHipBlend1', 'rightHipBlend2', 'rightHipBlend3'], side: -1 },
  lElbow: { prims: [0], pivot: 'leftForearm', tip: 'leftHand', stations: [-0.02, 0, 0.02], rmax: 0.06, side: 1 },
  lKnee: { prims: [2], pivot: 'leftShin', tip: 'leftFoot', stations: [-0.03, 0, 0.03], rmax: 0.08, side: 1 },
  lWrist: { prims: [0, 4], pivot: 'leftHand', tip: null, axisFrom: 'leftForearm', stations: [-0.02, -0.01, 0], rmax: 0.05, side: 1 },
};
// 静止时确定截面顶点环与区域三角形（与模型无关：用 V5 静止几何——各版本静止网格除肩部补体积外相同）
export function prepare(M, keys = Object.keys(JOINTS_M)) {
  const S = {};
  for (const key of keys) {
    const J = JOINTS_M[key]; const o = M.restW[J.pivot]; const a = (J.tip ? M.restW[J.tip].clone().sub(o) : o.clone().sub(M.restW[J.axisFrom])).normalize();
    const rings = Object.fromEntries(J.stations.map(d => [d, []])); const region = {};
    for (const pi of J.prims) { const p = M.P[pi]; const sel = new Uint8Array(p.pos.n);
      for (let i = 0; i < p.pos.n; i++) { const v = new T.Vector3(p.X[3 * i], p.X[3 * i + 1], p.X[3 * i + 2]); if (Math.sign(v.x) !== J.side && Math.abs(v.x) > 0.01) continue;
        const rel = v.clone().sub(o), x = rel.dot(a), r = rel.clone().addScaledVector(a, -x).length();
        if (r < J.rmax) for (const d of J.stations) if (Math.abs(x - d) < 0.002) rings[d].push([pi, i]);
        // 区域：枢轴附近 ±(12cm 轴向、半径 14cm)
        if (x > -0.10 && x < 0.16 && r < 0.14) sel[i] = 1; }
      region[pi] = sel; }
    S[key] = { a, o, rings, region };
  }
  return S;
}
function hull2(P) { P = P.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1)); }
function ringStat(pts) { // PCA 平面 → 凸包周长/面积
  const n = pts.length; if (n < 6) return null; const c = [0, 0, 0]; for (const p of pts) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const p of pts) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += (p[i] - c[i]) * (p[j] - c[j]);
  // 法向 = 最小特征向量（幂迭代求最大两个，叉乘）
  const mul = (M, v) => [0, 1, 2].map(i => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]); const nrm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  let e1 = nrm([1, 0.3, 0.2]); for (let it = 0; it < 60; it++) e1 = nrm(mul(C, e1));
  const l1 = mul(C, e1).reduce((s, x, i) => s + x * e1[i], 0); const C2 = C.map((r, i) => r.map((x, j) => x - l1 * e1[i] * e1[j]));
  let e2 = nrm([0.2, 1, 0.3]); for (let it = 0; it < 60; it++) e2 = nrm(mul(C2, e2));
  const P2 = pts.map(p => [(p[0] - c[0]) * e1[0] + (p[1] - c[1]) * e1[1] + (p[2] - c[2]) * e1[2], (p[0] - c[0]) * e2[0] + (p[1] - c[1]) * e2[1] + (p[2] - c[2]) * e2[2]]);
  const H = hull2(P2); let per = 0, ar = 0; for (let i = 0; i < H.length; i++) { const p = H[i], q = H[(i + 1) % H.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); ar += p[0] * q[1] - q[0] * p[1]; }
  let mn = Infinity; for (let i = 0; i < H.length; i++) { const p = H[i], q = H[(i + 1) % H.length]; const ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey); if (l < 1e-9) continue; let mx = 0; for (const r of H) mx = Math.max(mx, Math.abs((r[0] - p[0]) * ey - (r[1] - p[1]) * ex) / l); mn = Math.min(mn, mx); }
  return { per, area: Math.abs(ar) / 2, minW: mn };
}
function creases(M, pi, X, sel, X0) { // 区域内相邻面法线夹角（度）；翻面 = 面法线相对静止转过 >150°（同一面在区域里的局部翻折，扣掉整体旋转：对比相邻面）
  const ix = M.P[pi].idx.arr; const E = new Map(); const fn = [];
  const nrmOf = (A, k) => { const a = ix[k], b = ix[k + 1], c = ix[k + 2]; const ux = A[3 * b] - A[3 * a], uy = A[3 * b + 1] - A[3 * a + 1], uz = A[3 * b + 2] - A[3 * a + 2], vx = A[3 * c] - A[3 * a], vy = A[3 * c + 1] - A[3 * a + 1], vz = A[3 * c + 2] - A[3 * a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n); return l > 1e-12 ? n.map(x => x / l) : null; };
  const out = []; let f = 0; const cen = [];
  for (let k = 0; k < ix.length; k += 3, f++) { if (!(sel[ix[k]] && sel[ix[k + 1]] && sel[ix[k + 2]])) continue; const n = nrmOf(X, k), n0 = nrmOf(X0, k); if (!n || !n0) continue; fn[f] = [n, n0]; cen[f] = [0, 1, 2].map(c => (X[3 * ix[k] + c] + X[3 * ix[k + 1] + c] + X[3 * ix[k + 2] + c]) / 3);
    for (const [u, v] of [[ix[k], ix[k + 1]], [ix[k + 1], ix[k + 2]], [ix[k + 2], ix[k]]]) { const key = u < v ? u * 1e6 + v : v * 1e6 + u; const g = E.get(key); if (g == null) E.set(key, f); else out.push([g, f]); } }
  const ang = [], vex = [], cav = []; let flips = 0;
  for (const [g, h] of out) { const [n1, m1] = fn[g], [n2, m2] = fn[h]; const d = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2], d0 = m1[0] * m2[0] + m1[1] * m2[1] + m1[2] * m2[2];
    const A = Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI, A0 = Math.acos(Math.max(-1, Math.min(1, d0))) * 180 / Math.PI; ang.push(A - A0); if (A > 150 && A0 < 60) flips++;
    const c1 = cen[g], c2 = cen[h]; const convex = (n1[0] * (c2[0] - c1[0]) + n1[1] * (c2[1] - c1[1]) + n1[2] * (c2[2] - c1[2])) < 0; (convex ? vex : cav).push(A - A0); }
  const srt = a => a.sort((x, y) => x - y); srt(ang); srt(vex); srt(cav); const qq = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0; const q = p => qq(ang, p);
  return { edges: ang.length, max: ang[ang.length - 1] || 0, p999: q(0.999), p99: q(0.99), n45: ang.filter(x => x > 45).length, flips,
    vexMax: vex[vex.length - 1] || 0, vex999: qq(vex, 0.999), vex30: vex.filter(x => x > 30).length, cav999: qq(cav, 0.999), cav45: cav.filter(x => x > 45).length };
}
export function analyze(M, S, pose, mask) {
  const L = frameToL(pose); const { out } = skinAll(M, L, pose.p, { mask });
  const res = {};
  for (const [key, st] of Object.entries(S)) {
    const r = {}; let worst = null;
    for (const [d, ids] of Object.entries(st.rings)) { const pts = ids.map(([pi, i]) => [out[pi][3 * i], out[pi][3 * i + 1], out[pi][3 * i + 2]]); const pts0 = ids.map(([pi, i]) => [M.P[pi].X[3 * i], M.P[pi].X[3 * i + 1], M.P[pi].X[3 * i + 2]]);
      const a = ringStat(pts), b = ringStat(pts0); if (!a || !b) continue; const loss = { per: 1 - a.per / b.per, area: 1 - a.area / b.area, minW: 1 - a.minW / b.minW, restPer: b.per };
      r[d] = loss; if (!worst || loss.area > worst.area) worst = { d: +d, ...loss }; }
    const cr = {}; for (const [pi, sel] of Object.entries(st.region)) { const c = creases(M, +pi, out[pi], sel, M.P[pi].X); cr[pi] = c; }
    res[key] = { worst, rings: r, crease: cr };
  }
  return { res, out };
}
if (process.argv[1].endsWith('/metrics.mjs')) {
  const [glb, posesF, mode = 'lbs'] = process.argv.slice(2);
  const M = await loadModel(glb); const S = prepare(M); const poses = JSON.parse(fs.readFileSync(posesF, 'utf8'));
  const mask = mode === 'dqs' ? () => 1 : mode === 'auto' ? (M.dqsMask || null) : null;
  for (const ps of poses) { const { res } = analyze(M, S, ps, mask);
    console.log('##', ps.id, Object.entries(res).map(([k, v]) => `${k}: area-${(v.worst.area * 100).toFixed(1)}% per-${(v.worst.per * 100).toFixed(1)}% @${v.worst.d} | crease ${Object.values(v.crease).map(c => `max${c.max.toFixed(0)} p99.9 ${c.p999.toFixed(0)} n45 ${c.n45} flip ${c.flips}`).join(' ')}`).join('\n   ')); }
}
