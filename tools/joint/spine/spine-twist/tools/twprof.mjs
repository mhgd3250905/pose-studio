// 颈部扭转剖面：node tools/twprof.mjs <glb> <poses.json> <out.json> [ids,...]
// 每个静止高度 h（皮肤 prim0 与水平面 y=h 的交线点，离颈轴 xz < 7 cm）：姿势后变到颈骨局部系，绕局部 Y 的平均扭转角 tw（圆均值，度）、环内扭转离散 sd、
// 环多边形面积比 ar（PCA 平面投影，绕质心按角排序 / 静止）。另报：最大扭转梯度 g（°/cm，相邻环）、最小面积比、颈头带(1.47–1.51)/颈根带(1.39–1.46) 各自承担的扭转。
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of, only] = process.argv.slice(2); const M = await loadModel(mf); let poses = JSON.parse(fs.readFileSync(pf, 'utf8')); if (only) { const S = new Set(only.split(',')); poses = poses.filter(p => S.has(p.id)); }
const H = []; for (let h = 1.39; h <= 1.565; h += 0.01) H.push(+h.toFixed(3));
const p0 = M.P[0], X = p0.X, I = p0.idx.arr, nk = M.restW.neck;
const RINGS = H.map(h => { const E = [], seen = new Set(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; const ya = X[3*a+1] - h, yb = X[3*b+1] - h; if ((ya > 0) === (yb > 0)) continue; const k = ya / (ya - yb);
  const x = X[3*a] + k * (X[3*b] - X[3*a]), z = X[3*a+2] + k * (X[3*b+2] - X[3*a+2]); if (Math.hypot(x - nk.x, z - nk.z) > 0.07) continue; const kk = `${Math.round(x*1e5)},${Math.round(z*1e5)}`; if (seen.has(kk)) continue; seen.add(kk); E.push([a, b, k]); } return E; });
const ptsOf = (Y, E) => E.map(([a, b, k]) => [0, 1, 2].map(c => Y[3*a+c] + k * (Y[3*b+c] - Y[3*a+c])));
function polyA(P) { const n = P.length; const c = [0, 1, 2].map(j => P.reduce((s, q) => s + q[j], 0) / n); const Cm = [[0,0,0],[0,0,0],[0,0,0]]; for (const q of P) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cm[i][j] += (q[i]-c[i]) * (q[j]-c[j]);
  const m = new T.Matrix3().set(...Cm.flat()); let v = new T.Vector3(0, 1, 0); const inv = m.clone().invert(); for (let it = 0; it < 30; it++) v.applyMatrix3(inv).normalize();
  const u = new T.Vector3(1, 0, 0); if (Math.abs(u.dot(v)) > 0.9) u.set(0, 0, 1); u.sub(v.clone().multiplyScalar(u.dot(v))).normalize(); const w = v.clone().cross(u);
  const Q = P.map(q => { const d = new T.Vector3(q[0]-c[0], q[1]-c[1], q[2]-c[2]); return [d.dot(u), d.dot(w)]; }).sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0]));
  let A = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function xzA(P) { const n = P.length, c = [P.reduce((s, q) => s + q[0], 0) / n, P.reduce((s, q) => s + q[2], 0) / n]; const Q = P.map(q => [q[0] - c[0], q[2] - c[1]]).sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0])); let A = 0; for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
const R0 = RINGS.map(E => ptsOf(X, E)); const A0 = R0.map(P => { const a = polyA(P); return isFinite(a) ? a : NaN; });
const res = {};
for (const P of poses) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0] }); const Wi = W.torso.clone().invert().premultiply(M.restWm || (M.restWm = new T.Matrix4().makeTranslation(M.restW.torso.x, M.restW.torso.y, M.restW.torso.z))); const Y = out[0];
  const rows = RINGS.map((E, ri) => { if (E.length < 8) return null; const P1 = ptsOf(Y, E).map(q => new T.Vector3(...q).applyMatrix4(Wi)); const P0 = R0[ri];
    const c1 = [0, 2].map(j => P1.reduce((s, q) => s + (j ? q.z : q.x), 0) / P1.length), c0 = [0, 2].map(j => P0.reduce((s, q) => s + q[j], 0) / P0.length);
    let sc = 0, sd0 = 0; const d = []; P1.forEach((q, j) => { const ax = q.x - c1[0], az = q.z - c1[1], bx = P0[j][0] - c0[0], bz = P0[j][2] - c0[1];
      sc += bz * ax - bx * az; sd0 += bx * ax + bz * az; d.push(Math.atan2(bz * ax - bx * az, bx * ax + bz * az)); });
    const m = Math.atan2(sc, sd0); const sd = Math.sqrt(d.reduce((s, v) => { let e = v - m; while (e > Math.PI) e -= 2*Math.PI; while (e < -Math.PI) e += 2*Math.PI; return s + e*e; }, 0) / d.length);
    let ar = polyA(P1.map(v => [v.x, v.y, v.z])) / A0[ri]; if (!isFinite(ar)) ar = xzA(P1.map(v => [v.x, v.y, v.z])) / xzA(P0);
    return { h: H[ri], tw: +(m * 180 / Math.PI).toFixed(1), sd: +(sd * 180 / Math.PI).toFixed(1), ar: +ar.toFixed(3) }; }).filter(Boolean);
  let g = 0, gAt = null; for (let i = 1; i < rows.length; i++) { const v = Math.abs(rows[i].tw - rows[i-1].tw); if (v > g) { g = v; gAt = rows[i].h; } }
  const twAt = h => (rows.find(r => Math.abs(r.h - h) < 1e-6) || { tw: NaN }).tw; const tot = twAt(1.56);
  res[P.id] = { A: P.A, rows, gmax: +g.toFixed(1), gAt, arMin: Math.min(...rows.map(r => r.ar)), arMinAt: rows.reduce((a, r) => r.ar < a.ar ? r : a).h, sdMax: Math.max(...rows.map(r => r.sd)), root: +(twAt(1.47) - rows[0].tw).toFixed(1), h0: rows[0].h, top: +(twAt(1.52) - twAt(1.47)).toFixed(1), tot }; }
fs.writeFileSync(of, JSON.stringify(res, null, 0));
for (const [k, r] of Object.entries(res)) console.log(k.padEnd(18), `tot ${r.tot}  root(h0→1.47) ${r.root}  top(1.47→1.52) ${r.top}  gmax ${r.gmax}°/cm @${r.gAt}  arMin ${r.arMin} @${r.arMinAt}  sdMax ${r.sdMax}`);
