// 躯干扭转剖面：node tools/stprof.mjs <glb> <poses.json> <out.json> [ids]
// 每个静止高度 h（每 1 cm）：裤 prim2（0.90–1.01）、衬衫 prim1（1.02–1.30）与水平面 y=h 的交线点（|x|<0.17，排除袖子）；姿势后变到骨盆局部系，
// 绕 Y 的平均扭转角 tw（圆均值，相对静止，度）、环内离散 sd、环面积比 ar（PCA 平面投影多边形 / 静止）。另报最大扭转梯度 g（°/cm）及所在高度、最小面积比、裤腰带(0.97–1.03)段承担。
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of, only] = process.argv.slice(2); const M = await loadModel(mf); let poses = JSON.parse(fs.readFileSync(pf, 'utf8')); if (only) { const S = new Set(only.split(',')); poses = poses.filter(p => S.has(p.id)); }
const RING = []; for (let h = 0.90; h <= 1.305; h += 0.01) { const hh = +h.toFixed(3); RING.push({ h: hh, pi: hh < 1.015 ? 2 : 1 }); }
const ax = M.restW.spineLower;
function ringE(pi, h) { const p = M.P[pi], X = p.X, I = p.idx.arr; const E = [], seen = new Set();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; const ya = X[3*a+1] - h, yb = X[3*b+1] - h; if ((ya > 0) === (yb > 0)) continue; const k = ya / (ya - yb);
    const x = X[3*a] + k * (X[3*b] - X[3*a]), z = X[3*a+2] + k * (X[3*b+2] - X[3*a+2]); if (Math.abs(x) > 0.17) continue; const kk = `${Math.round(x*1e5)},${Math.round(z*1e5)}`; if (seen.has(kk)) continue; seen.add(kk); E.push([a, b, k]); } return E; }
const RINGS = RING.map(r => ({ ...r, E: ringE(r.pi, r.h) }));
const ptsOf = (Y, E) => E.map(([a, b, k]) => [0, 1, 2].map(c => Y[3*a+c] + k * (Y[3*b+c] - Y[3*a+c])));
function polyA(P) { const n = P.length; const c = [0, 1, 2].map(j => P.reduce((s, q) => s + q[j], 0) / n); const Cm = [[0,0,0],[0,0,0],[0,0,0]]; for (const q of P) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cm[i][j] += (q[i]-c[i]) * (q[j]-c[j]);
  const m = new T.Matrix3().set(...Cm.flat()); let v = new T.Vector3(0, 1, 0); const inv = m.clone().invert(); for (let it = 0; it < 30; it++) v.applyMatrix3(inv).normalize();
  const u = new T.Vector3(1, 0, 0); if (Math.abs(u.dot(v)) > 0.9) u.set(0, 0, 1); u.sub(v.clone().multiplyScalar(u.dot(v))).normalize(); const w = v.clone().cross(u);
  const Q = P.map(q => { const d = new T.Vector3(q[0]-c[0], q[1]-c[1], q[2]-c[2]); return [d.dot(u), d.dot(w)]; }).sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0]));
  let A = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
const R0 = RINGS.map(r => ptsOf(M.P[r.pi].X, r.E)); const A0 = R0.map(P => polyA(P));
const res = {}; const t0 = Date.now();
for (const P of poses) { const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] });
  const Wi = W.pelvis.clone().invert().premultiply(new T.Matrix4().makeTranslation(M.restW.pelvis.x, M.restW.pelvis.y, M.restW.pelvis.z));
  const rows = RINGS.map((r, ri) => { if (r.E.length < 12) return null; const P1 = ptsOf(out[r.pi], r.E).map(q => new T.Vector3(...q).applyMatrix4(Wi)); const P0 = R0[ri];
    const c1 = [P1.reduce((s, q) => s + q.x, 0) / P1.length, P1.reduce((s, q) => s + q.z, 0) / P1.length], c0 = [P0.reduce((s, q) => s + q[0], 0) / P0.length, P0.reduce((s, q) => s + q[2], 0) / P0.length];
    let sc = 0, sd0 = 0; const d = []; P1.forEach((q, j) => { const ax_ = q.x - c1[0], az = q.z - c1[1], bx = P0[j][0] - c0[0], bz = P0[j][2] - c0[1]; sc += bz * ax_ - bx * az; sd0 += bx * ax_ + bz * az; d.push(Math.atan2(bz * ax_ - bx * az, bx * ax_ + bz * az)); });
    const m = Math.atan2(sc, sd0); const sd = Math.sqrt(d.reduce((s, v) => { let e = v - m; while (e > Math.PI) e -= 2*Math.PI; while (e < -Math.PI) e += 2*Math.PI; return s + e*e; }, 0) / d.length);
    const ar = polyA(P1.map(v => [v.x, v.y, v.z])) / A0[ri]; return { h: r.h, tw: +(m * 180 / Math.PI).toFixed(2), sd: +(sd * 180 / Math.PI).toFixed(1), ar: +ar.toFixed(3) }; }).filter(Boolean);
  let g = 0, gAt = null; for (let i = 1; i < rows.length; i++) { const v = Math.abs(rows[i].tw - rows[i-1].tw) / ((rows[i].h - rows[i-1].h) * 100); if (v > g) { g = v; gAt = rows[i].h; } }
  const twAt = h => (rows.find(r => Math.abs(r.h - h) < 1e-6) || { tw: NaN }).tw;
  res[P.id] = { A: P.A, rows, gmax: +g.toFixed(2), gAt, arMin: Math.min(...rows.map(r => r.ar)), arMinAt: rows.reduce((a, r) => r.ar < a.ar ? r : a).h, sdMax: Math.max(...rows.map(r => r.sd)), tot: twAt(1.30), wb: +(twAt(1.03) - twAt(0.97)).toFixed(1), lo: +(twAt(1.10) - twAt(0.97)).toFixed(1), mid: +(twAt(1.20) - twAt(1.10)).toFixed(1), hi: +(twAt(1.30) - twAt(1.20)).toFixed(1) }; }
fs.writeFileSync(of, JSON.stringify(res));
for (const [k, r] of Object.entries(res)) console.log(k.padEnd(26), `tot ${r.tot}  wb(.97→1.03) ${r.wb}  lo(.97→1.10) ${r.lo}  mid ${r.mid}  hi ${r.hi}  gmax ${r.gmax}°/cm @${r.gAt}  arMin ${r.arMin} @${r.arMinAt}  sdMax ${r.sdMax}`);
console.error('time', (Date.now() - t0) / 1000, 's');
