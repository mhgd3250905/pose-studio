// 全身关节降采样体检（只测量，单进程）：node tools/auditscan.mjs <coach.glb> <poses.json> <out.json>
// 相交/翻折/压扁 口径 = shoulder-s2/tools/snsscan.mjs（n 区域相交扣静止已相交对；L 局部 = 静止重心距 <5 cm；F 翻折边 = 姿势后相邻面点积 <−0.5 且静止 ≥0.5；
//   F90 = 姿势后点积 <0 且静止 >0.7；Fl = 面法线与蒙皮静止法线反向；Cr = 面积 <静止 25%；cls = 相交对按图元对归类 [全部, 局部]）。
// 截面 sec = 凸包截面积 / REST 同站（肩/颈/腰/胸 = snsscan 同定义；肘/膝/腕/髋/踝 = ekscan 式近端/远端段站点，只取静止属该段的三角形）。
// 新增：seam = 静止同位顶点对（跨图元缝 + 图元内拆分）姿势后最大分离 mm；BF = 正交光栅（1 mm/px，含全部 8 图元做遮挡）区域圆内「最前面是背面」的像素数（=可见破洞/翻面），
//   视角 前 0 / 本侧 90 / 后 180 / 转 25；cusp = 区域圆内全身轮廓去趋势尖点 E（同 contour.mjs：0.5 mm 重采样、σ 2.5 mm（1 mm 光栅去台阶）、10 mm 窗转角 − 50 mm 窗趋势），报最凹/最凸。
// 续跑：out.json 已有姿势跳过；每 5 个落盘；MemAvailable < 2000 MB 停；PROG 进度文件。
import fs from 'node:fs';
import { loadModel, skinAll, boneWorld, T, WA } from '../cpu/lib/rig.mjs';
import { countIsect } from '../cpu/lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';   // 页面 wristfix-r3（be2e2b85）= CPU WA sepa
const [mf, pf, of] = process.argv.slice(2); const PROG = process.env.PROG; const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null; const IDS = process.env.IDS ? new Set(process.env.IDS.split(',')) : null;
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
const log = s => { if (PROG) fs.appendFileSync(PROG, `${new Date().toISOString().slice(11, 19)}Z ${s}\n`); };
const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
// neck-n1：CPU 快试颈部 DQS 混合比（不改 glb）。DQSK=k：只含 torso/neck/head 权重、且 neck 或 head 权重∈(0,1) 的皮肤/衬衫顶点 dqs := k（DQSMODE=max 取 max(原, k)；DQSSH=1 时含肩部影响的颈环顶点也取 max(原,k)）
if (process.env.DQSK != null) { const k = +process.env.DQSK, nm = M.R.names, iN = nm.indexOf('neck'), iH = nm.indexOf('head'), iT = nm.indexOf('torso'); let cnt = 0;
  for (const pi of [0, 1]) { const p = M.P[pi]; if (!p.dqs) p.dqs = new Float32Array(p.pos.n); const d = Float32Array.from(p.dqs);
    for (let i = 0; i < p.pos.n; i++) { let wn = 0, wh = 0, wo = 0; for (let q = 0; q < 4; q++) { const w = p.W.arr[4*i+q], j = p.J.arr[4*i+q]; if (!w) continue; if (j === iN) wn += w; else if (j === iH) wh += w; else if (j !== iT) wo += w; }
      if (!(wn + wh > 1e-6) || (wn > 0.999999 && wo === 0 && wh === 0) || wh > 0.999999) continue; if (wo > 0 && !process.env.DQSSH) continue;
      d[i] = process.env.DQSMODE === 'scale' ? d[i] * (1 - Math.min(1, (wn + wh) * k)) : (process.env.DQSMODE === 'max' || wo > 0) ? Math.max(d[i], k) : k; cnt++; } p.dqs = d; }
  M.dqsMask = (pi, i) => (M.P[pi].dqs ? M.P[pi].dqs[i] : 0); console.error('DQSK', k, 'verts', cnt); }
const NM = ['skin', 'shirt', 'pants', 'sock', 'hand', 'shoe', 'shoe', 'shoe']; const ALLP = [0, 1, 2, 3, 4, 5, 6, 7];
const RW = n => M.restW[n];
const side = (sg) => (x) => sg * x[0] > -0.005;
const REG = {
  ShL: { prims: [0, 1], c: 'leftUpperArm', R: 0.13, keep: x => x[0] > 0.02, sg: 1, sec: 'sh' },
  ShR: { prims: [0, 1], c: 'rightUpperArm', R: 0.13, keep: x => x[0] < -0.02, sg: -1, sec: 'sh' },
  Nk: { prims: [0, 1], c: 'neck', R: 0.12, sg: 0, sec: 'nk' },
  Lu: { prims: [1, 2], c: 'spineLower', R: 0.16, keep: x => Math.abs(x[0]) < 0.17, sg: 0, sec: 'lu' },
  Th: { prims: [1, 2], c: 'spineUpper', R: 0.16, keep: x => Math.abs(x[0]) < 0.17, sg: 0, sec: 'th' },
  ElL: { prims: [0, 1, 4], c: 'leftForearm', R: 0.10, keep: side(1), sg: 1, seg: [['leftUpperArm', 'leftForearm', [0.7, 0.8, 0.9], 0.075], ['leftForearm', 'leftHand', [0.1, 0.2, 0.3], 0.06]] },
  ElR: { prims: [0, 1, 4], c: 'rightForearm', R: 0.10, keep: side(-1), sg: -1, seg: [['rightUpperArm', 'rightForearm', [0.7, 0.8, 0.9], 0.075], ['rightForearm', 'rightHand', [0.1, 0.2, 0.3], 0.06]] },
  WrL: { prims: [0, 4], c: 'leftHand', R: 0.08, keep: side(1), sg: 1, seg: [['leftForearm', 'leftHand', [0.8, 0.9], 0.05], ['leftHand', '+leftHand', [0.25, 0.5], 0.06]] },
  WrR: { prims: [0, 4], c: 'rightHand', R: 0.08, keep: side(-1), sg: -1, seg: [['rightForearm', 'rightHand', [0.8, 0.9], 0.05], ['rightHand', '+rightHand', [0.25, 0.5], 0.06]] },
  HpL: { prims: [1, 2], c: 'leftThigh', R: 0.18, keep: side(1), sg: 1, seg: [['leftThigh', 'leftShin', [0.15, 0.3, 0.45], 0.12]] },
  HpR: { prims: [1, 2], c: 'rightThigh', R: 0.18, keep: side(-1), sg: -1, seg: [['rightThigh', 'rightShin', [0.15, 0.3, 0.45], 0.12]] },
  KnL: { prims: [2], c: 'leftShin', R: 0.12, keep: side(1), sg: 1, seg: [['leftThigh', 'leftShin', [0.7, 0.8, 0.9], 0.11], ['leftShin', 'leftFoot', [0.1, 0.2, 0.3], 0.09]] },
  KnR: { prims: [2], c: 'rightShin', R: 0.12, keep: side(-1), sg: -1, seg: [['rightThigh', 'rightShin', [0.7, 0.8, 0.9], 0.11], ['rightShin', 'rightFoot', [0.1, 0.2, 0.3], 0.09]] },
  AnL: { prims: [2, 3, 5, 6, 7], c: 'leftFoot', R: 0.12, keep: side(1), sg: 1, seg: [['leftShin', 'leftFoot', [0.75, 0.85], 0.07]] },
  AnR: { prims: [2, 3, 5, 6, 7], c: 'rightFoot', R: 0.12, keep: side(-1), sg: -1, seg: [['rightShin', 'rightFoot', [0.75, 0.85], 0.07]] },
};
const ALLREG = Object.keys(REG);
const REG_OF = { S: ['ShL', 'ShR'], SP: ['ShL', 'ShR'], N: ['Nk'], SL: ['Lu', 'Th'], ST: ['Lu', 'Th'], SF: ['Lu', 'Th'], E: ['ElL', 'ElR'], W: ['WrL', 'WrR', 'ElL', 'ElR'], H: ['HpL', 'HpR', 'Lu'], K: ['KnL', 'KnR'], F: ['AnL', 'AnR'], G: ALLREG };
// ---------- 区域组合 ----------
function fnA(X, ix, t) { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2];
  const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1e-30; return { n: n.map(x => x / l), A: l / 2 }; }
const cen = (X, ix, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
function combo(key) { const r = REG[key]; const C0 = RW(r.c); const pre = r.R + 0.10; const off = []; let n = 0; for (const pi of r.prims) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n), LI = new Int32Array(n); const ix = [];
  r.prims.forEach((pi, k) => { const p = M.P[pi]; X.set(p.X, off[k] * 3); PI.fill(pi, off[k], off[k] + p.pos.n); for (let i = 0; i < p.pos.n; i++) LI[off[k] + i] = i; const I = p.idx.arr;
    for (let t = 0; t < I.length; t += 3) { const c = [0, 1, 2].map(e => (p.X[3 * I[t]+e] + p.X[3 * I[t + 1]+e] + p.X[3 * I[t + 2]+e]) / 3);
      if (Math.hypot(c[0] - C0.x, c[1] - C0.y, c[2] - C0.z) > pre) continue; if (r.keep && !r.keep(c)) continue; ix.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); } });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const kk = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(kk); if (v === undefined) { v = u++; m.set(kk, v); } Wd[i] = v; }
  const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const Lr = E.get(kk); if (Lr) Lr.push(t); else E.set(kk, [t]); }
  const IX = Uint32Array.from(ix); const nt = IX.length / 3; const Z = new Array(nt), RN = new Float64Array(nt * 3), RA = new Float64Array(nt);
  for (let t = 0; t < IX.length; t += 3) { const ti = t / 3; Z[ti] = NM[PI[IX[t]]]; const f = fnA(X, IX, t); RN.set(f.n, ti * 3); RA[ti] = f.A; }
  // 段归属（静止）：三角形重心在段线上的参数 s∈[−0.1,1.1] 且径距 < cut+3 cm
  const segOk = (r.seg || []).map(([a, b, , cut]) => { const A = RW(a), B = b.startsWith('+') ? RW(b.slice(1)).clone().add(RW(b.slice(1)).clone().sub(RW(b.slice(1).replace('Hand', 'Forearm'))).normalize().multiplyScalar(0.09)) : RW(b);
    const ax = B.clone().sub(A); const l = ax.length(); ax.normalize(); const ok = new Uint8Array(nt);
    for (let ti = 0; ti < nt; ti++) { const c = cen(X, IX, 3 * ti); const d = new T.Vector3(c[0] - A.x, c[1] - A.y, c[2] - A.z); const s = d.dot(ax) / l; const rad = d.clone().sub(ax.clone().multiplyScalar(d.dot(ax))).length(); ok[ti] = (s > -0.15 && s < 1.15 && rad < cut + 0.03) ? 1 : 0; }
    return ok; });
  return { key, prims: r.prims, off, X, PI, LI, ix: IX, Wd, EDG: [...E.values()].filter(Lr => Lr.length === 2), Z, RN, RA, segOk }; }
const pk = (A, B) => A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t;
const C = {}; for (const k of ALLREG) C[k] = combo(k);
const posedOf = (Cc, out) => { const Y = new Float64Array(Cc.X.length); Cc.prims.forEach((pi, k) => Y.set(out[pi], Cc.off[k] * 3)); return Y; };
const RS = {}; for (const k of ALLREG) { const c = RW(REG[k].c).toArray(); RS[k] = new Set(countIsect([{ X: C[k].X, ix: C[k].ix, Wd: C[k].Wd }], c, REG[k].R + 0.1).hitPairs.map(([A, B]) => pk(A, B))); }
const inc = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
function region(k, Y, c, S) { const Cc = C[k], R = REG[k].R; const ci = countIsect([{ X: Y, ix: Cc.ix, Wd: Cc.Wd }], c, R); let L = 0, n = 0; const cls = {}; let lc = [0, 0, 0], ln = 0;
  for (const [A, B] of ci.hitPairs) { if (RS[k].has(pk(A, B))) continue; n++; const a = cen(Cc.X, Cc.ix, A.t), b = cen(Cc.X, Cc.ix, B.t); const loc = Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05; if (loc && DUMPA) { for (const tt of [A.t, B.t]) DUMPA.push(triInfo(Cc, tt)); } if (loc) { L++; const y = cen(Y, Cc.ix, A.t); lc[0] += y[0]; lc[1] += y[1]; lc[2] += y[2]; ln++; }
    const kk = [Cc.Z[A.t / 3], Cc.Z[B.t / 3]].sort().join('×'); const e = cls[kk] || (cls[kk] = [0, 0]); e[0]++; if (loc) e[1]++; }
  const inR = t => { const a = Cc.ix[t]; return Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) <= R; };
  let F = 0, F90 = 0; let fc = [0, 0, 0], fn = 0; for (const [t1, t2] of Cc.EDG) { if (!inR(t1)) continue; const n1 = fnA(Y, Cc.ix, t1).n, n2 = fnA(Y, Cc.ix, t2).n; const d = n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]; if (d >= 0) continue;
    const m1 = Cc.RN.subarray(t1, t1 + 3), m2 = Cc.RN.subarray(t2, t2 + 3); const r = m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2]; let hit = false;
    if (r > 0.7) { F90++; hit = true; } if (d < -0.5 && r >= 0.5) { F++; hit = true; } if (hit) { const y = cen(Y, Cc.ix, t1); fc[0] += y[0]; fc[1] += y[1]; fc[2] += y[2]; fn++; } }
  let Fl = 0, Cr = 0; const v = new T.Vector3(); let flc = [0, 0, 0]; const crH = {};
  for (let t = 0; t < Cc.ix.length; t += 3) { if (!inR(t)) continue; const ti = t / 3; const f = fnA(Y, Cc.ix, t);
    if (f.A < 0.25 * Cc.RA[ti]) { Cr++; const ry = Math.round(cen(Cc.X, Cc.ix, t)[1] * 100); crH[ry] = (crH[ry] || 0) + 1; }
    const a = Cc.ix[t], p = M.P[Cc.PI[a]], li = Cc.LI[a]; const rn = Cc.RN.subarray(ti * 3, ti * 3 + 3); let x = 0, y = 0, z = 0;
    for (let q = 0; q < 4; q++) { const w = p.W.arr[4 * li + q]; if (!w) continue; v.set(rn[0], rn[1], rn[2]).transformDirection(S[p.J.arr[4 * li + q]]); x += w * v.x; y += w * v.y; z += w * v.z; }
    if (x * f.n[0] + y * f.n[1] + z * f.n[2] < 0) { Fl++; const yy = cen(Y, Cc.ix, t); flc[0] += yy[0]; flc[1] += yy[1]; flc[2] += yy[2]; } }
  const r3 = (s, k) => k ? s.map(q => +(q / k).toFixed(3)) : null;
  return { n, L, F, F90, Fl, Cr, crH, cls, atL: r3(lc, ln), atF: r3(fc, fn), atFl: r3(flc, Fl) }; }
const DUMPA = process.env.DUMP ? [] : null; const iNk = M.R.names.indexOf('neck'), iHd = M.R.names.indexOf('head'), iTo = M.R.names.indexOf('torso');
function triInfo(Cc, t) { let y = 0, x = 0, z = 0, wn = 0, wo = 0, dq = 0, pr = 0; for (let e = 0; e < 3; e++) { const a = Cc.ix[t + e], p = M.P[Cc.PI[a]], li = Cc.LI[a]; x += Cc.X[3*a] / 3; y += Cc.X[3*a+1] / 3; z += Cc.X[3*a+2] / 3; pr = Cc.PI[a];
  for (let q = 0; q < 4; q++) { const w = p.W.arr[4*li+q], j = p.J.arr[4*li+q]; if (j === iNk || j === iHd) wn += w / 3; else if (j !== iTo) wo += w / 3; } dq += (p.dqs ? p.dqs[li] : 0) / 3; } return [pr, x, y, z, wn, wo, dq]; }
// ---------- 截面 ----------
function hull2(pts) { if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
  const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function section(Cc, Y, p0, nrm, r, triOk) { const n = nrm.clone().normalize(); const u = new T.Vector3(1, 0, 0); if (Math.abs(n.dot(u)) > 0.9) u.set(0, 1, 0); u.sub(n.clone().multiplyScalar(n.dot(u))).normalize(); const w = n.clone().cross(u);
  const pts = []; const d = i => (Y[3*i]-p0.x)*n.x + (Y[3*i+1]-p0.y)*n.y + (Y[3*i+2]-p0.z)*n.z; const ix = Cc.ix;
  for (let t = 0; t < ix.length; t += 3) { if (triOk && !triOk(t)) continue; const vv = [ix[t], ix[t+1], ix[t+2]], sv = vv.map(d); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
    for (let e = 0; e < 3; e++) { const a = vv[e], b = vv[(e+1)%3], sa = sv[e], sb = sv[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const kk = sa / (sa - sb);
      const x = Y[3*a] + kk*(Y[3*b]-Y[3*a]) - p0.x, y = Y[3*a+1] + kk*(Y[3*b+1]-Y[3*a+1]) - p0.y, z = Y[3*a+2] + kk*(Y[3*b+2]-Y[3*a+2]) - p0.z; if (x*x + y*y + z*z > r*r) continue; pts.push([x*u.x + y*u.y + z*u.z, x*w.x + y*w.y + z*w.z]); } }
  return hull2(pts); }
const pos = (W, n) => new T.Vector3().setFromMatrixPosition(W[n]);
// neck-n1 环截面 secR：静止水平面 y = RY 与皮肤 prim0 的交线点（离颈轴 xz 距离 < 7 cm），记边与插值系数；姿势后同一组边插值 → PCA 平面投影 → 绕质心按角排序的多边形面积（能反映凹陷）/ 静止
const RY = [1.43, 1.45, 1.47, 1.49, 1.51]; const RINGS = (() => { const p = M.P[0], X = p.X, I = p.idx.arr, nk = M.restW.neck; return RY.map(h => { const E = [], seen = new Set();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; const ya = X[3*a+1] - h, yb = X[3*b+1] - h; if ((ya > 0) === (yb > 0)) continue; const k = ya / (ya - yb);
    const x = X[3*a] + k * (X[3*b] - X[3*a]), z = X[3*a+2] + k * (X[3*b+2] - X[3*a+2]); if (Math.hypot(x - nk.x, z - nk.z) > 0.07) continue; const kk = `${Math.round(x*1e5)},${Math.round(z*1e5)}`; if (seen.has(kk)) continue; seen.add(kk); E.push([a, b, k]); }
  return E; }); })();
function ringArea(Y, E) { const n = E.length; if (n < 8) return 0; const P = E.map(([a, b, k]) => [0, 1, 2].map(c => Y[3*a+c] + k * (Y[3*b+c] - Y[3*a+c]))); const c = [0, 1, 2].map(j => P.reduce((s, q) => s + q[j], 0) / n);
  const Cm = [[0,0,0],[0,0,0],[0,0,0]]; for (const q of P) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cm[i][j] += (q[i]-c[i]) * (q[j]-c[j]);
  const m = new T.Matrix3().set(...Cm.flat()); // 最小特征向量：逆迭代
  let v = new T.Vector3(0, 1, 0); const inv = m.clone().invert(); for (let it = 0; it < 30; it++) v.applyMatrix3(inv).normalize();
  const u = new T.Vector3(1, 0, 0); if (Math.abs(u.dot(v)) > 0.9) u.set(0, 0, 1); u.sub(v.clone().multiplyScalar(u.dot(v))).normalize(); const w = v.clone().cross(u);
  const Q = P.map(q => { const d = new T.Vector3(q[0]-c[0], q[1]-c[1], q[2]-c[2]); return [d.dot(u), d.dot(w)]; }).sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0]));
  let A = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
const RG = []; function sections(k, W, Y) { const Cc = C[k], r = REG[k]; RG.length = 0;
  if (r.sec === 'sh') { const s = k === 'ShL' ? 'left' : 'right'; const A = pos(W, s + 'UpperArm'), B = pos(W, s + 'Forearm'); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize();
    const P0 = RW(s + 'UpperArm'), sg = r.sg; const ok = t => sg * (Cc.X[3 * Cc.ix[t]] - P0.x) > 0.0;
    return [0.15, 0.25, 0.4].map(st => section(Cc, Y, A.clone().addScaledVector(ax, st * l), ax, 0.075, ok)); }
  if (r.sec === 'nk') { const Y0 = Y.subarray(0, M.P[0].pos.n * 3); RG.push(...RINGS.map(E => ringArea(Y0, E))); const A = pos(W, 'neck'), B = pos(W, 'head'); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize(); const ok = t => Cc.PI[Cc.ix[t]] === 0;
    return [0.25, 0.5, 0.75].map(st => section(Cc, Y, A.clone().addScaledVector(ax, st * l), ax, 0.08, ok)); }
  if (r.sec === 'lu' || r.sec === 'th') { const chain = r.sec === 'lu' ? [['pelvis', 'spineLower'], ['spineLower', 'spineUpper']] : [['spineLower', 'spineUpper'], ['spineUpper', 'torso']];
    return chain.map(([a, b]) => { const A = pos(W, a), B = pos(W, b); const ax = B.clone().sub(A); const mid = A.clone().add(B).multiplyScalar(0.5); return section(Cc, Y, mid, ax.normalize(), 0.3, null); }); }
  const out = []; r.seg.forEach(([a, b, st, cut], si) => { let A = pos(W, a), B; if (b.startsWith('+')) { const h = b.slice(1); const F = pos(W, h.replace('Hand', 'Forearm')); const dir = A.clone().sub(F).normalize();
      // 手：方向取「前臂→手」经手骨旋转（用手骨世界矩阵把静止前臂→手方向转过去）
      const d0 = RW(h).clone().sub(RW(h.replace('Hand', 'Forearm'))).normalize(); const R3 = new T.Matrix4().extractRotation(W[h]); const d1 = d0.clone().applyMatrix4(R3).normalize(); B = A.clone().addScaledVector(d1, 0.09); void dir; } else B = pos(W, b);
    const ax = B.clone().sub(A); const l = ax.length(); ax.normalize(); const ok = t => Cc.segOk[si][t / 3] === 1;
    for (const s of st) out.push(section(Cc, Y, A.clone().addScaledVector(ax, s * l), ax, cut, ok)); }); return out; }
// ---------- 缝线点对 ----------
const SEAM = (() => { const m = new Map(); const L = []; for (const pi of [0, 1, 2, 3, 4]) { const X = M.P[pi].X; for (let i = 0; i < M.P[pi].pos.n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; const e = m.get(k); if (e) L.push([e[0], e[1], pi, i]); else m.set(k, [pi, i]); } } return L; })();
// ---------- 光栅（背面可见 + 轮廓尖点） ----------
const RES = 0.001; const IDX = ALLP.map(pi => M.P[pi].idx.arr);
function raster(out, ctr, half, yaw) { const cy = Math.cos(yaw), sy = Math.sin(yaw); const N = Math.ceil(2 * half / RES); const zb = new Float32Array(N * N).fill(-1e9), fb = new Int8Array(N * N); // 0 空 1 正 −1 背
  const cx0 = ctr[0] * cy - ctr[2] * sy, cy0 = ctr[1];
  for (const pi of ALLP) { const X = out[pi]; if (!X) continue; const I = IDX[pi]; const n = X.length / 3; const sx = new Float64Array(n), sY = new Float64Array(n), sz = new Float64Array(n);
    for (let i = 0; i < n; i++) { const x = X[3*i], y = X[3*i+1], z = X[3*i+2]; sx[i] = (x * cy - z * sy - cx0 + half) / RES; sY[i] = (y - cy0 + half) / RES; sz[i] = x * sy + z * cy; }
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; const ax = sx[a], ay = sY[a], bx = sx[b], by = sY[b], cx = sx[c], cyy = sY[c];
      let x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cyy))), y1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, cyy)));
      if (x0 > x1 || y0 > y1) continue; const A = (bx - ax) * (cyy - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-9) continue; const s = A > 0 ? 1 : -1; const front = A > 0 ? 1 : -1;
      for (let y = y0; y <= y1; y++) { const yc = y + 0.5; for (let x = x0; x <= x1; x++) { const xc = x + 0.5;
        const w0 = s * ((cx - bx) * (yc - by) - (cyy - by) * (xc - bx)), w1 = s * ((ax - cx) * (yc - cyy) - (ay - cyy) * (xc - cx)), w2 = s * ((bx - ax) * (yc - ay) - (by - ay) * (xc - ax));
        if (w0 < 0 || w1 < 0 || w2 < 0) continue; const z = (w0 * sz[a] + w1 * sz[b] + w2 * sz[c]) / (w0 + w1 + w2); const k = y * N + x; if (z > zb[k]) { zb[k] = z; fb[k] = front; } } } } }
  return { N, zb, fb, cx0, cy0, cy, sy }; }
function rasterStats(Rr, half, Rcirc) { const { N, zb, fb } = Rr; let bf = 0; const acc = [0, 0, 0]; const c = N / 2, r2 = (Rcirc / RES) ** 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; if (fb[k] !== -1) continue; if ((x - c) ** 2 + (y - c) ** 2 > r2) continue; bf++; const sxw = (x + 0.5) * RES - half + Rr.cx0, syw = (y + 0.5) * RES - half + Rr.cy0, z = zb[k];
    acc[0] += sxw * Rr.cy + z * Rr.sy; acc[1] += syw; acc[2] += -sxw * Rr.sy + z * Rr.cy; }
  const at = bf ? acc.map(v => +(v / bf).toFixed(3)) : null;
  // 轮廓：marching squares 链接 → 尖点
  const m = (x, y) => (x >= 0 && y >= 0 && x < N && y < N && fb[y * N + x] !== 0) ? 1 : 0; const segs = new Map(); const key = (x, y) => x * 100000 + y;
  const addS = (p, q) => { const a = key(...p), b = key(...q); (segs.get(a) || segs.set(a, []).get(a)).push(b); (segs.get(b) || segs.set(b, []).get(b)).push(a); };
  for (let y = -1; y < N; y++) for (let x = -1; x < N; x++) { const v = m(x, y) | (m(x + 1, y) << 1) | (m(x + 1, y + 1) << 2) | (m(x, y + 1) << 3); if (v === 0 || v === 15) continue;
    const e = { b: [2 * x + 1, 2 * y], r: [2 * x + 2, 2 * y + 1], t: [2 * x + 1, 2 * y + 2], l: [2 * x, 2 * y + 1] };   // 半像素网格坐标
    const tab = { 1: [['l', 'b']], 2: [['b', 'r']], 3: [['l', 'r']], 4: [['r', 't']], 5: [['l', 't'], ['b', 'r']], 6: [['b', 't']], 7: [['l', 't']], 8: [['t', 'l']], 9: [['t', 'b']], 10: [['t', 'r'], ['l', 'b']], 11: [['t', 'r']], 12: [['r', 'l']], 13: [['r', 'b']], 14: [['b', 'l']] }[v];
    for (const [p, q] of tab) addS(e[p], e[q]); }
  const used = new Set(); let Emin = 0, Emax = 0, atMin = null, atMax = null;
  for (const s of segs.keys()) { if (used.has(s)) continue; const chain = [s]; used.add(s); let cur = s; for (;;) { const nx = (segs.get(cur) || []).find(z => !used.has(z)); if (nx === undefined) break; used.add(nx); chain.push(nx); cur = nx; }
    if (chain.length < 120) continue; const pts = chain.map(k => [Math.floor(k / 100000) / 2, (k % 100000) / 2]);
    const r = cusp(pts, (p) => (p[0] - c) ** 2 + (p[1] - c) ** 2 < r2 && p[0] > 8 && p[1] > 8 && p[0] < N - 8 && p[1] < N - 8);
    if (r && r.Emin < Emin) { Emin = r.Emin; atMin = r.atMin; } if (r && r.Emax > Emax) { Emax = r.Emax; atMax = r.atMax; } }
  const w = p => p ? [+((p[0] * RES - half + Rr.cx0)).toFixed(3), +((p[1] * RES - half + Rr.cy0)).toFixed(3)] : null;
  return { bf, at, Ecav: +Emin.toFixed(1), Ecvx: +Emax.toFixed(1), atCav: w(atMin), atCvx: w(atMax) }; }
function cusp(pts, filt) { // pts 像素坐标闭合链；返回去趋势尖点 E（像素=1 mm）
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])); const tot = L[L.length - 1]; const ds = 0.5, Nn = Math.floor(tot / ds); if (Nn < 200) return null;
  const Q = []; let k = 0; for (let s = 0; s <= Nn; s++) { const S = s * ds; while (k < L.length - 2 && L[k+1] < S) k++; const f = (S - L[k]) / ((L[k+1] - L[k]) || 1); Q.push([pts[k][0] + f * (pts[k+1][0]-pts[k][0]), pts[k][1] + f * (pts[k+1][1]-pts[k][1])]); }
  const sig = 5, W = 12, ker = []; for (let i = -W; i <= W; i++) ker.push(Math.exp(-i*i/(2*sig*sig))); const ks = ker.reduce((a, b) => a + b); const n = Q.length;
  const S = Q.map((_, i) => { let x = 0, y = 0; for (let j = -W; j <= W; j++) { const q = Q[(i + j + n) % n]; x += q[0]*ker[j+W]; y += q[1]*ker[j+W]; } return [x/ks, y/ks]; });
  const th = []; for (let i = 0; i < n; i++) { const a = S[i], b = S[(i + 1) % n]; th.push(Math.atan2(b[1]-a[1], b[0]-a[0])); } const un = [th[0]]; for (let i = 1; i < n; i++) { let d = th[i] - th[i-1]; while (d > Math.PI) d -= 2*Math.PI; while (d < -Math.PI) d += 2*Math.PI; un.push(un[i-1] + d); }
  const tt = i => { const q = ((i % n) + n) % n; return un[q] + Math.round((i - q) / n) * (un[n - 1] - un[0] + (un[0] - un[n-1] + (th[0] - th[n-1]))) ; };
  const h = 20, H = 100; let Emin = 0, Emax = 0, iMin = -1, iMax = -1;   // 0.5 mm 采样：10 mm 窗 = ±10 样本... h=20 → ±10 mm? 取 ±h/2
  for (let i = 0; i < n; i++) { if (!filt(S[i])) continue; const K = (un[(i + h / 2) % n] - un[(i - h / 2 + n) % n]); const Kl = (un[(i + H / 2) % n] - un[(i - H / 2 + n) % n]) * h / H;
    if (i + H / 2 >= n || i - H / 2 < 0) continue;   // 跨起点不算（简化）
    const E = (K - Kl) * 180 / Math.PI; if (E < Emin) { Emin = E; iMin = i; } if (E > Emax) { Emax = E; iMax = i; } }
  void tt; return { Emin, Emax, atMin: iMin >= 0 ? S[iMin] : null, atMax: iMax >= 0 ? S[iMax] : null }; }
const VIEWS = sg => [['f', 0], ['s', sg >= 0 ? Math.PI / 2 : -Math.PI / 2], ['b', Math.PI], ['t25', (sg >= 0 ? 1 : -1) * 25 * Math.PI / 180]];
// ---------- 主循环 ----------
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); let k = 0, stop = '';
const REST = poses.find(P => P.id === 'REST'); const order = [REST, ...poses.filter(P => P.id !== 'REST' && (!ONLY || ONLY.has(P.set)) && (!IDS || IDS.has(P.id)))]; // twist-audit：IDS=id,… 只扫这些姿势
const BUD = +(process.env.TMAX || 1e9) * 1000;
for (const P of order) { if (res[P.id]) continue; if (Date.now() - t0 > BUD) { stop = 'budget'; break; } const ma = memAvail(); if (ma < 2000) { stop = `mem ${ma.toFixed(0)}MB`; log(`停：可用内存 ${ma.toFixed(0)} MB < 2000`); break; }
  const L = {}; for (const [kk, vq] of Object.entries(P.q)) L[kk] = new T.Quaternion(...vq);
  const regs = P.id === 'REST' ? ALLREG : REG_OF[P.set];
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: ALLP });
  const S = M.R.names.map((nm, b) => W[nm].clone().multiply(M.ibm[b]));
  const r = { set: P.set, A: P.A };
  // 缝线
  let sg = 0, sat = null; for (const [p1, i1, p2, i2] of SEAM) { const a = out[p1], b = out[p2]; const d = Math.hypot(a[3*i1]-b[3*i2], a[3*i1+1]-b[3*i2+1], a[3*i1+2]-b[3*i2+2]); if (d > sg) { sg = d; sat = [a[3*i1], a[3*i1+1], a[3*i1+2]].map(v => +v.toFixed(3)).concat([NM[p1] + '|' + NM[p2]]); } }
  r.seam = { mm: +(sg * 1000).toFixed(2), at: sat };
  for (const rk of regs) { const Cc = C[rk]; const Y = posedOf(Cc, out); const c = pos(W, REG[rk].c).toArray(); const g = region(rk, Y, c, S); g.secA = sections(rk, W, Y); if (rk === 'Nk') g.rgA = RG.slice();
    g.ras = {}; for (const [vn, yaw] of VIEWS(REG[rk].sg)) { const half = REG[rk].R + 0.05; const Rr = raster(out, c, half, yaw); g.ras[vn] = rasterStats(Rr, half, REG[rk].R); }
    r[rk] = g; }
  if (P.id === 'REST') r.__ref = Object.fromEntries(ALLREG.map(rk => [rk, r[rk].secA])); if (P.id === 'REST') r.__rg = r.Nk.rgA.slice();
  const ref = res.REST?.__ref || r.__ref;
  for (const rk of regs) { const g = r[rk]; g.sec = g.secA.map((v, i) => +(v / ref[rk][i]).toFixed(4)); g.secMin = Math.min(...g.sec); delete g.secA; if (g.rgA) { const R0 = res.REST?.__rg || r.__rg; g.rg = g.rgA.map((v, i) => +(v / R0[i]).toFixed(4)); g.secR = Math.min(...g.rg); delete g.rgA; } }
  if (DUMPA) { r.dump = DUMPA.splice(0).map(a => a.map(v => +(+v).toFixed(3))); }
  res[P.id] = r; if (++k % 5 === 0) { fs.writeFileSync(of, JSON.stringify(res)); log(`scan ${Object.keys(res).length - 1}/${poses.length - 1} 姿势（${((Date.now() - t0) / 1000).toFixed(0)} s）`); } }
fs.writeFileSync(of, JSON.stringify(res)); const msg = `auditscan: ${Object.keys(res).length - 1} 姿势已完成（本次 ${k}，${((Date.now() - t0) / 1000).toFixed(0)} s）${stop ? ' ' + stop : ''}`; console.log(msg); log(msg);
