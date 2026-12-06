// 肘/膝全范围基线扫描（只测量）：node tools/ekscan.mjs <elbow|knee> <模型.glb> <poses.json> <out.json>
// 复用 wrist-wb/lib/rig.mjs（同页面蒙皮：LBS/DQS/辅助骨/修正形状；WA 关 = wristfix-r2 运行时）与 lib/isect.mjs（Möller 三角形相交）。
// 指标（每侧）：
//   n  = 姿势引起的相交对数（扣除静止时已相交的三角形对），区域 = 关节枢轴半径 R 内（肘 10 cm：皮肤 0 + 衬衫 1 + 手 4；膝 12 cm：裤 2）
//   L  = 其中「局部」对（两三角形静止重心距离 < 5 cm）——任务要求的主指标
//   F  = 翻折边（相邻面姿势后夹角 > 120° 且静止 < 60°），Fz = 翻折位置分区
//   cls = 相交对按部位归类（按静止坐标：上臂/肘带/前臂/手/衬衫；大腿/膝带/小腿 × 前/后）
//   sec = 截面凸包面积 / 静止同站面积：近端段 s=0.7/0.8/0.9、远端段 s=0.05/0.1/0.2/0.3（只取静止时属于该段的三角形），
//         mit = 过枢轴、法向 = 两段轴平分方向 的斜截面（全部三角形）；secMin = 段截面最小值（不含 mit，mit 折叠时会 >1）
// 续跑：已在 out.json 里的姿势跳过；每 5 个姿势落盘；MemAvailable < 1.5 GB 即停；TMAX 秒预算。
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [J, mf, pf, of] = process.argv.slice(2); const PROG = process.env.PROG;
const memAvail = () => { const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8')); return +m[1] / 1024; };
const log = s => { if (PROG) fs.appendFileSync(PROG, `${new Date().toISOString().slice(11, 19)}Z ${s}\n`); };
const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const ELB = J === 'elbow'; const PR = ELB ? [0, 1, 4] : [2]; const RAD = ELB ? 0.10 : 0.12;
const NAMES = ELB ? ['UpperArm', 'Forearm', 'Hand'] : ['Thigh', 'Shin', 'Foot'];
function combo(prims, sg) { const off = []; let n = 0; for (const pi of prims) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n); const ix = []; prims.forEach((pi, k) => { const p = M.P[pi]; X.set(p.X, off[k] * 3); PI.fill(pi, off[k], off[k] + p.pos.n); const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { if ((p.X[3 * I[t]] + p.X[3 * I[t + 1]] + p.X[3 * I[t + 2]]) * sg <= 0) continue; ix.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); } });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; }
  const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const L = E.get(kk); if (L) L.push(t); else E.set(kk, [t]); }
  return { prims, off, X, PI, ix: Uint32Array.from(ix), Wd, EDG: [...E.values()].filter(L => L.length === 2) }; }
const C = { left: combo(PR, 1), right: combo(PR, -1) };
const posedOf = (Cc, out) => { const Y = new Float64Array(Cc.X.length); Cc.prims.forEach((pi, k) => Y.set(out[pi], Cc.off[k] * 3)); return Y; };
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const cen = (X, ix, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
const pk = (A, B) => A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t;
const RW = s => NAMES.map(n => M.restW[s + n]);
// 部位分区（静止坐标）：沿段轴的参数 + 前/后
function zoneOf(s, Cc, i) { const [P0, P1, P2] = RW(s); const x = Cc.X[3*i], y = Cc.X[3*i+1], z = Cc.X[3*i+2];
  if (ELB) { if (Cc.PI[i] === 1) return 'Shirt'; if (Cc.PI[i] === 4) return 'Hand'; const sg = s === 'left' ? 1 : -1; const d = sg * (x - P1.x);
    const seg = d < -0.03 ? 'UpperArm' : d <= 0.03 ? 'ElbowBand' : 'Forearm'; const side = z > P1.z + 0.005 ? '-ant' : z < P1.z - 0.005 ? '-post' : '-mid'; return seg + side; }
  const d = y - P1.y; const seg = d > 0.04 ? 'Thigh' : d >= -0.04 ? 'KneeBand' : 'Calf'; const side = z > P1.z + 0.01 ? '-front' : z < P1.z - 0.01 ? '-back' : '-side'; return seg + side; }
const ZC = { left: null, right: null }; for (const s of ['left', 'right']) { const Cc = C[s]; ZC[s] = Array.from({ length: Cc.X.length / 3 }, (_, i) => zoneOf(s, Cc, i)); }
const triZone = (s, t) => { const Cc = C[s]; const z = [Cc.ix[t], Cc.ix[t+1], Cc.ix[t+2]].map(i => ZC[s][i]); return z[0]; };
const RS = {}; for (const s of ['left', 'right']) { const c = RW(s)[1].toArray(); RS[s] = new Set(countIsect([{ X: C[s].X, ix: C[s].ix, Wd: C[s].Wd }], c, 0.3).hitPairs.map(([A, B]) => pk(A, B))); }
function region(s, Y, c) { const Cc = C[s];
  const ci = countIsect([{ X: Y, ix: Cc.ix, Wd: Cc.Wd }], c, RAD); let L = 0, n = 0; const cls = {};
  for (const [A, B] of ci.hitPairs) { if (RS[s].has(pk(A, B))) continue; n++; const a = cen(Cc.X, Cc.ix, A.t), b = cen(Cc.X, Cc.ix, B.t); const loc = Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05; if (loc) L++;
    const k = [triZone(s, A.t), triZone(s, B.t)].sort().join('×'); const e = cls[k] || (cls[k] = [0, 0]); e[0]++; if (loc) e[1]++; }
  let F = 0; const Fz = {}; for (const [t1, t2] of Cc.EDG) { const a = Cc.ix[t1]; if (Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) > RAD) continue;
    const n1 = fn(Y, Cc.ix, t1), n2 = fn(Y, Cc.ix, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(Cc.X, Cc.ix, t1), m2 = fn(Cc.X, Cc.ix, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; F++;
    const z = ZC[s][a]; Fz[z] = (Fz[z] || 0) + 1; }
  return { n, raw: ci.pairs, L, F, Fz, cls }; }
function hull2(pts) { if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
  const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
// 截面；triOk(t) 过滤三角形
function section(Cc, Y, p0, nrm, r, triOk) { const n = new T.Vector3(...nrm).normalize(); const u = new T.Vector3(1, 0, 0); if (Math.abs(n.dot(u)) > 0.9) u.set(0, 1, 0); u.sub(n.clone().multiplyScalar(n.dot(u))).normalize(); const w = n.clone().cross(u);
  const pts = []; const d = i => (Y[3*i]-p0[0])*n.x + (Y[3*i+1]-p0[1])*n.y + (Y[3*i+2]-p0[2])*n.z; const ix = Cc.ix;
  for (let t = 0; t < ix.length; t += 3) { if (triOk && !triOk(t)) continue; const v = [ix[t], ix[t+1], ix[t+2]], sv = v.map(d); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
    for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e+1)%3], sa = sv[e], sb = sv[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb);
      const x = Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0[0], y = Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0[1], z = Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0[2]; if (x*x + y*y + z*z > r*r) continue; pts.push([x*u.x + y*u.y + z*u.z, x*w.x + y*w.y + z*w.z]); } }
  return hull2(pts); }
const SP = [0.7, 0.8, 0.9], SD = [0.05, 0.1, 0.2, 0.3]; const RP = ELB ? 0.07 : +(process.env.RPX || 0.11), RD = ELB ? 0.07 : +(process.env.RDX || 0.09), RM = ELB ? 0.06 : 0.08;
const pos = (W, n) => new T.Vector3().setFromMatrixPosition(W[n]);
// 段归属（静止）：近端 = 枢轴近侧且不是手/衬衫/远端
function segOk(s, which) { const Cc = C[s]; const [P0, P1] = RW(s); const sg = s === 'left' ? 1 : -1;
  return t => { const i = Cc.ix[t]; const pi = Cc.PI[i]; if (ELB && pi !== 0) return false; const d = ELB ? sg * (Cc.X[3*i] - P1.x) : -(Cc.X[3*i+1] - P1.y); return which === 'p' ? d < 0 : d > 0; }; }
const SOK = { left: { p: segOk('left', 'p'), d: segOk('left', 'd') }, right: { p: segOk('right', 'p'), d: segOk('right', 'd') } };
function measures(s, W, Y) { const Cc = C[s]; const [A, B, D] = NAMES.map(n => pos(W, s + n)); const up = B.clone().sub(A), dn = D.clone().sub(B); const lu = up.length(), ld = dn.length(); up.normalize(); dn.normalize();
  const p = SP.map(st => section(Cc, Y, A.clone().addScaledVector(up, st * lu).toArray(), up.toArray(), RP, SOK[s].p));
  const d = SD.map(st => section(Cc, Y, B.clone().addScaledVector(dn, st * ld).toArray(), dn.toArray(), RD, SOK[s].d));
  const bis = up.clone().add(dn); const mit = bis.length() > 1e-6 ? section(Cc, Y, B.toArray(), bis.normalize().toArray(), RM, null) : 0; return { p, d, mit }; }
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); const BUD = +(process.env.TMAX || 1e9) * 1000;
let REF = res.REST?.__ref; let k = 0, stop = '';
const order = [poses.find(P => P.id === 'REST'), ...poses.filter(P => P.id !== 'REST')];
for (const P of order) { if (res[P.id]) continue; if (Date.now() - t0 > BUD) { stop = 'budget'; break; } const ma = memAvail(); if (ma < 1500) { stop = `mem ${ma.toFixed(0)}MB`; log(`停：可用内存 ${ma.toFixed(0)} MB < 1500`); break; }
  const L = {}; for (const [kk, v] of Object.entries(P.q)) L[kk] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: PR });
  const r = {};
  for (const s of ['left', 'right']) { const S = s[0].toUpperCase(); const Y = posedOf(C[s], out); const g = region(s, Y, pos(W, s + NAMES[1]).toArray()); const m = measures(s, W, Y);
    r[S] = { n: g.n, raw: g.raw, L: g.L, F: g.F, Fz: g.Fz, cls: g.cls, secA: { p: m.p, d: m.d, mit: m.mit } }; }
  if (P.id === 'REST') { REF = { L: r.L.secA, R: r.R.secA }; r.__ref = REF; }
  for (const S of ['L', 'R']) { const a = r[S].secA, b = REF[S]; const rp = a.p.map((v, i) => +(v / b.p[i]).toFixed(4)), rd = a.d.map((v, i) => +(v / b.d[i]).toFixed(4));
    r[S].sec = { p: rp, d: rd, mit: +(a.mit / b.mit).toFixed(4) }; r[S].secMin = Math.min(...rp, ...rd); delete r[S].secA; r[S].secA = undefined; }
  r.A = P.A; res[P.id] = r; if (++k % 5 === 0) fs.writeFileSync(of, JSON.stringify(res)); }
fs.writeFileSync(of, JSON.stringify(res)); const done = Object.keys(res).length;
console.log(`${J} ${mf.split('/').pop()} ${done}/${poses.length} ${(Date.now() - t0) / 1000}s ${stop}`); log(`${J} ${mf.split('/').pop()}: ${done}/${poses.length}（本次 ${k} 个，${((Date.now() - t0) / 1000).toFixed(0)} s）${stop ? ' ' + stop : ''}`);
