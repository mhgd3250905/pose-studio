// 肩/颈/脊柱全范围基线扫描（只测量）：node tools/snsscan.mjs <模型.glb> <poses.json> <out.json> [sets，如 S,N,NH]
// 与 qa/ek-baseline/tools/ekscan.mjs 同一相交 / 翻折 / 截面定义；CPU 库 = knee-k1/merged/lib（髋 corr + 肘 corrE + 膝 corrK 三组 morph 按页面同一驱动相加，
//   没有该组的模型自动跳过；肩/颈/脊柱区不在任何 morph 区内，只是保持与页面一致）。WA 默认关（wristfix-r2）：腕扭转链只挂在前臂下，不进这三区。
// 区域（静止三角形先按离区域中心距离预筛，姿势后再按离中心 R 取）：
//   肩 ShL/ShR：中心 = UpperArm 枢轴，R 13 cm，皮肤 0 + 衬衫 1，按 x 符号分侧
//   颈 Nk：中心 = neck 枢轴，R 12 cm，皮肤 0 + 衬衫 1（领口）
//   腰 Lu：中心 = spineLower 枢轴，R 16 cm；胸 Th：中心 = spineUpper 枢轴，R 16 cm；衬衫 1 + 裤 2，只取 |x| < 17 cm（排除袖子）
// 指标：n 区域相交（扣静止已相交对）、L 局部（静止重心距 <5 cm）、F 翻折边（姿势后相邻面夹角 >120° 且静止 <60°）、
//   碎褶（屏幕无关）：Fl = 法线翻转三角形（姿势后面法线 · 按顶点蒙皮矩阵变换的静止面法线 < 0），F90 = 相邻面法线反向（姿势后点积 <0、静止 >0.7），
//   Cr = 压扁三角形（面积 < 静止 25%）；按部位 zone 计数（zF/zFl/zCr）；cls = 相交对部位归类 [全部, 局部]；
//   sec = 截面凸包面积 / 静止（肩：沿当前上臂轴 s=0.15/0.25/0.4 臂长，只取静止在枢轴外侧的三角形；颈：neck→head 轴 s=0.25/0.5/0.75，只取皮肤；
//         腰/胸：骨段中点、垂直于当前段轴），secMin = 最小值。
// 续跑：out.json 已有姿势跳过；每 5 个落盘；MemAvailable < 2000 MB 即停；TMAX 秒预算；PROG 进度文件。
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, boneWorld, drive, T } from '../cpu/lib/rig.mjs';
import { countIsect } from '../cpu/lib/isect.mjs';
const [mf, pf, of, setArg] = process.argv.slice(2); const PROG = process.env.PROG; const SETS = setArg ? new Set(setArg.split(',')) : null;
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
const log = s => { if (PROG) fs.appendFileSync(PROG, `${new Date().toISOString().slice(11, 19)}Z ${s}\n`); };
const M = await loadModel(mf); if (process.env.RESTREF) { const MR = await loadModel(process.env.RESTREF); for (const p of M.P) p.X = MR.P[p.pi].X; } // waist-w2：RESTREF = 用另一模型（同拓扑）的静止位置做静止参考（法线/面积/静止相交），只影响度量参考，不影响蒙皮
const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const RW = n => M.restW[n];
// ---------- 区域定义 ----------
const REG = {
  ShL: { prims: [0, 1], c: 'leftUpperArm', R: 0.13, pre: 0.23, keep: (x) => x[0] > 0.02, side: 1 },
  ShR: { prims: [0, 1], c: 'rightUpperArm', R: 0.13, pre: 0.23, keep: (x) => x[0] < -0.02, side: -1 },
  Nk: { prims: [0, 1], c: 'neck', R: 0.12, pre: 0.24 },
  Lu: { prims: [1, 2], c: 'spineLower', R: 0.16, pre: 0.30, keep: x => Math.abs(x[0]) < 0.17 },
  Th: { prims: [1, 2], c: 'spineUpper', R: 0.16, pre: 0.30, keep: x => Math.abs(x[0]) < 0.17 },
};
const REG_OF = { S: ['ShL', 'ShR'], N: ['Nk'], NH: ['Nk'], SL: ['Lu', 'Th'], ST: ['Lu', 'Th'], SF: ['Lu', 'Th'], TW: ['Lu', 'Th'] };
function zoneOf(key, pi, x) { const mesh = pi === 0 ? 'skin' : pi === 1 ? 'shirt' : 'pants';
  if (key === 'ShL' || key === 'ShR') { const P = RW(REG[key].c); const sg = REG[key].side; const d = sg * (x[0] - P.x), dy = x[1] - P.y, dz = x[2] - P.z;
    const fb = dz > 0.03 ? '前' : dz < -0.03 ? '后' : '中';
    let z; if (d > 0.07) z = dy < -0.02 ? '上臂内下' : '上臂外上'; else if (d > -0.03) z = dy < -0.035 ? '腋窝' + fb : dy > 0.02 ? '肩顶' : '肩' + fb; else z = dy > 0.03 ? '颈肩' : fb === '前' ? '胸' : fb === '后' ? '背' : '侧胸';
    return mesh + ':' + z; }
  if (key === 'Nk') { const P = RW('neck'), H = RW('head'); const dy = x[1] - P.y, dz = x[2] - P.z; const fb = dz > 0.02 ? '前' : dz < -0.02 ? '后' : '侧';
    const z = x[1] > H.y - 0.01 ? '头' : dy > 0.03 ? '颈上' + fb : dy > -0.03 ? '颈下' + fb : '肩胸'; return mesh + ':' + z; }
  const P = RW(key === 'Lu' ? 'spineLower' : 'spineUpper'); const dy = x[1] - P.y; const fb = x[2] > P.z + 0.03 ? '前' : x[2] < P.z - 0.03 ? '后' : '侧';
  return mesh + ':' + (dy > 0.05 ? '上' : dy < -0.05 ? '下' : '中') + fb; }
function combo(key) { const r = REG[key]; const C0 = RW(r.c); const off = []; let n = 0; for (const pi of r.prims) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n), LI = new Int32Array(n); const ix = [];
  r.prims.forEach((pi, k) => { const p = M.P[pi]; X.set(p.X, off[k] * 3); PI.fill(pi, off[k], off[k] + p.pos.n); for (let i = 0; i < p.pos.n; i++) LI[off[k] + i] = i; const I = p.idx.arr;
    for (let t = 0; t < I.length; t += 3) { const c = [0, 1, 2].map(e => (p.X[3 * I[t]+e] + p.X[3 * I[t + 1]+e] + p.X[3 * I[t + 2]+e]) / 3);
      if (Math.hypot(c[0] - C0.x, c[1] - C0.y, c[2] - C0.z) > r.pre) continue; if (r.keep && !r.keep(c)) continue; ix.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); } });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const kk = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(kk); if (v === undefined) { v = u++; m.set(kk, v); } Wd[i] = v; }
  const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const Lr = E.get(kk); if (Lr) Lr.push(t); else E.set(kk, [t]); }
  const IX = Uint32Array.from(ix); const nt = IX.length / 3; const Z = new Array(nt), RN = new Float64Array(nt * 3), RA = new Float64Array(nt);
  for (let t = 0; t < IX.length; t += 3) { const ti = t / 3; const a = IX[t]; Z[ti] = zoneOf(key, PI[a], [X[3*a], X[3*a+1], X[3*a+2]]); const f = fnA(X, IX, t); RN.set(f.n, ti * 3); RA[ti] = f.A; }
  return { key, prims: r.prims, off, X, PI, LI, ix: IX, Wd, EDG: [...E.values()].filter(Lr => Lr.length === 2), Z, RN, RA }; }
function fnA(X, ix, t) { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2];
  const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1e-30; return { n: n.map(x => x / l), A: l / 2 }; }
const cen = (X, ix, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
const pk = (A, B) => A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t;
const KEYS = process.env.REGS ? process.env.REGS.split(',') : Object.keys(REG); // spine-twist：REGS=Lu,Th 只建这两区（省启动时间；度量口径不变）
const C = {}; for (const k of KEYS) C[k] = combo(k);
const posedOf = (Cc, out) => { const Y = new Float64Array(Cc.X.length); Cc.prims.forEach((pi, k) => Y.set(out[pi], Cc.off[k] * 3)); return Y; };
const RS = {}; for (const k of KEYS) { const c = RW(REG[k].c).toArray(); RS[k] = new Set(countIsect([{ X: C[k].X, ix: C[k].ix, Wd: C[k].Wd }], c, REG[k].R + 0.1).hitPairs.map(([A, B]) => pk(A, B))); }
const inc = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
function region(k, Y, c, S) { const Cc = C[k], R = REG[k].R; const ci = countIsect([{ X: Y, ix: Cc.ix, Wd: Cc.Wd }], c, R); let L = 0, n = 0; const cls = {};
  for (const [A, B] of ci.hitPairs) { if (RS[k].has(pk(A, B))) continue; n++; const a = cen(Cc.X, Cc.ix, A.t), b = cen(Cc.X, Cc.ix, B.t); const loc = Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05; if (loc) L++;
    const kk = [Cc.Z[A.t / 3], Cc.Z[B.t / 3]].sort().join('×'); const e = cls[kk] || (cls[kk] = [0, 0]); e[0]++; if (loc) e[1]++; }
  const inR = t => { const a = Cc.ix[t]; return Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) <= R; };
  let F = 0, F90 = 0; const zF = {}; for (const [t1, t2] of Cc.EDG) { if (!inR(t1)) continue; const n1 = fnA(Y, Cc.ix, t1).n, n2 = fnA(Y, Cc.ix, t2).n; const d = n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]; if (d >= 0) continue;
    const m1 = Cc.RN.subarray(t1, t1 + 3), m2 = Cc.RN.subarray(t2, t2 + 3); const r = m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2]; let hit = false;
    if (r > 0.7) { F90++; hit = true; } if (d < -0.5 && r >= 0.5) { F++; hit = true; } if (hit) inc(zF, Cc.Z[t1 / 3]); }
  let Fl = 0, Cr = 0; const zFl = {}, zCr = {}; const v = new T.Vector3();
  for (let t = 0; t < Cc.ix.length; t += 3) { if (!inR(t)) continue; const ti = t / 3; const f = fnA(Y, Cc.ix, t);
    if (f.A < 0.25 * Cc.RA[ti]) { Cr++; inc(zCr, Cc.Z[ti]); }
    const a = Cc.ix[t], p = M.P[Cc.PI[a]], li = Cc.LI[a]; const rn = Cc.RN.subarray(ti * 3, ti * 3 + 3); let x = 0, y = 0, z = 0;
    for (let q = 0; q < 4; q++) { const w = p.W.arr[4 * li + q]; if (!w) continue; v.set(rn[0], rn[1], rn[2]).transformDirection(S[p.J.arr[4 * li + q]]); x += w * v.x; y += w * v.y; z += w * v.z; }
    if (x * f.n[0] + y * f.n[1] + z * f.n[2] < 0) { Fl++; inc(zFl, Cc.Z[ti]); } }
  return { n, L, F, F90, Fl, Cr, zF, zFl, zCr, cls }; }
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
function sections(k, W, Y) { const Cc = C[k];
  if (k === 'ShL' || k === 'ShR') { const s = k === 'ShL' ? 'left' : 'right'; const A = pos(W, s + 'UpperArm'), B = pos(W, s + 'Forearm'); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize();
    const P0 = RW(s + 'UpperArm'), sg = REG[k].side; const ok = t => sg * (Cc.X[3 * Cc.ix[t]] - P0.x) > 0.0;
    return [0.15, 0.25, 0.4].map(st => section(Cc, Y, A.clone().addScaledVector(ax, st * l), ax, 0.075, ok)); }
  if (k === 'Nk') { const A = pos(W, 'neck'), B = pos(W, 'head'); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize(); const ok = t => Cc.PI[Cc.ix[t]] === 0;
    return [0.25, 0.5, 0.75].map(st => section(Cc, Y, A.clone().addScaledVector(ax, st * l), ax, 0.08, ok)); }
  const chain = k === 'Lu' ? [['pelvis', 'spineLower'], ['spineLower', 'spineUpper']] : [['spineLower', 'spineUpper'], ['spineUpper', 'torso']];
  return chain.map(([a, b]) => { const A = pos(W, a), B = pos(W, b); const ax = B.clone().sub(A); const mid = A.clone().add(B).multiplyScalar(0.5); return section(Cc, Y, mid, ax.normalize(), 0.3, null); }); }
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); const BUD = +(process.env.TMAX || 1e9) * 1000;
let k = 0, stop = ''; const REST = poses.find(P => P.id === 'REST');
const order = [REST, ...poses.filter(P => P.id !== 'REST' && (!SETS || SETS.has(P.set)))];
const ALLREG = KEYS;
for (const P of order) { if (res[P.id]) continue; if (Date.now() - t0 > BUD) { stop = 'budget'; break; } const ma = memAvail(); if (ma < 2000) { stop = `mem ${ma.toFixed(0)}MB`; log(`停：可用内存 ${ma.toFixed(0)} MB < 2000`); break; }
  const L = {}; for (const [kk, vq] of Object.entries(P.q)) L[kk] = new T.Quaternion(...vq);
  const regs = P.id === 'REST' ? ALLREG : REG_OF[P.set]; const prims = [...new Set(regs.flatMap(r => REG[r].prims))];
  const { out, W, S: S0 } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims });
  const S = S0 || M.R.names.map((nm, b) => W[nm].clone().multiply(M.ibm[b])); // spine-twist：法线参考用实际蒙皮矩阵（含代理骨；φ=0 时与原式逐位同）
  const r = { A: P.A, set: P.set };
  for (const rk of regs) { const Y = posedOf(C[rk], out); const g = region(rk, Y, pos(W, REG[rk].c).toArray(), S); g.secA = sections(rk, W, Y); r[rk] = g; }
  if (P.id === 'REST') r.__ref = Object.fromEntries(ALLREG.map(rk => [rk, r[rk].secA]));
  const ref = res.REST?.__ref || r.__ref;
  for (const rk of regs) { const g = r[rk]; g.sec = g.secA.map((v, i) => +(v / ref[rk][i]).toFixed(4)); g.secMin = Math.min(...g.sec); delete g.secA; }
  res[P.id] = r; if (++k % 5 === 0) fs.writeFileSync(of, JSON.stringify(res)); }
fs.writeFileSync(of, JSON.stringify(res)); const done = Object.keys(res).length;
const msg = `${mf.split('/').pop()} ${setArg || 'all'}: ${done - 1} 姿势已完成（本次 ${k} 个，${((Date.now() - t0) / 1000).toFixed(0)} s）${stop ? ' ' + stop : ''}`; console.log(msg); log(msg);
