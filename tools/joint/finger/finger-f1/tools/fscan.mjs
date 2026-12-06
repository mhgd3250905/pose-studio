// 手指/手体检扫描（只测量，单进程，可续跑）：nice -n 19 node tools/fscan.mjs <glb> <poses.json> <out.json>
// 每侧（L/R）指标：
//   rig  = 指部（静止 100% Hand 权重的顶点）姿势后相对「Hand 骨刚体变换 × 静止位置」的最大偏差 mm（=0 说明手指整块刚体、任何姿势都不形变）
//   self = 手 prim4 本侧自相交（不相邻三角形对，扣静止已相交对）；selfF = 其中指部×指部
//   L/F/Fl/Cr = audit-a1 口径，统计范围 = 本侧手 prim4 + 前臂远端皮肤（腕枢轴 8 cm 内）：L 局部相交（静止重心距 <5 cm、扣静止对），F 翻折边，Fl 法线翻转，Cr 面积 <25%
//   Lw = 其中腕口（hand×前臂 skin）局部相交
//   ct = 本侧手 × 身体其他（skin/shirt/pants/sock + 对侧手；不含本侧前臂远端 8 cm 皮肤 = 腕口，归 L/Lw）相交对数，扣静止对；ctF = 其中手侧三角形属指部；ctBy = 按对方图元分；dep = 穿入深度估计 mm（指/掌顶点在对方三角形背面的最大距离，仅取投影落在三角形内的）
//   sec = 指根/掌截面凸包面积比（掌中 s=0.5、指根 s=0.8，沿 Hand 骨轴）— 刚体时恒为 1
// 资源：MemAvailable <2000 MB 停；/tmp/pose-browser-test.busy 存在时在两姿势之间等待；每 4 个落盘。
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of] = process.argv.slice(2); const PROG = process.env.PROG || 'progress.txt';
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
const log = s => fs.appendFileSync(PROG, `${new Date().toISOString().slice(0, 19)}Z fscan ${s}\n`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const PR = [0, 1, 2, 3, 4]; const NM = ['skin', 'shirt', 'pants', 'sock', 'hand'];
const H = M.P[4]; const names = M.R.names;
const pureHand = new Uint8Array(H.pos.n); for (let i = 0; i < H.pos.n; i++) { const b = names[H.J.arr[4 * i]]; let s = 0; for (let c = 0; c < 4; c++) if (/Hand$/.test(names[H.J.arr[4 * i + c]])) s += H.W.arr[4 * i + c]; pureHand[i] = s > 0.9999 ? 1 : 0; void b; }
const SIDES = { L: { hb: 'leftHand', fb: 'leftForearm', sg: 1 }, R: { hb: 'rightHand', fb: 'rightForearm', sg: -1 } };
const RW = n => M.restW[n];
const fnA = (X, a, b, c) => { const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1e-30; return { n: [n[0]/l, n[1]/l, n[2]/l], A: l / 2 }; };
// 联合网格（每侧）：prim0..3 全部 + prim4 两侧；三角形按静止重心离本侧手中心 < 0.32 m 预筛（站姿/接触姿势手会碰到躯干腿）—— 接触在姿势后再按半径筛
function build(s) { const S = SIDES[s]; const off = []; let n = 0; for (const pi of PR) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n), LI = new Int32Array(n); PR.forEach((pi, k) => { X.set(M.P[pi].X, off[k] * 3); PI.fill(pi, off[k], off[k] + M.P[pi].pos.n); for (let i = 0; i < M.P[pi].pos.n; i++) LI[off[k] + i] = i; });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const kk = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(kk); if (v === undefined) { v = u++; m.set(kk, v); } Wd[i] = v; }
  const all = []; PR.forEach((pi, k) => { const I = M.P[pi].idx.arr; for (let t = 0; t < I.length; t += 3) all.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); });
  const IX = Uint32Array.from(all); const nt = IX.length / 3;
  const wp = RW(S.hb); const isMine = new Uint8Array(nt), isFing = new Uint8Array(nt), isLoc = new Uint8Array(nt), isCuff = new Uint8Array(nt); const RN = new Float64Array(nt * 3), RA = new Float64Array(nt), RC = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) { const a = IX[3*t], b = IX[3*t+1], c = IX[3*t+2]; const f = fnA(X, a, b, c); RN.set(f.n, 3 * t); RA[t] = f.A; for (let e = 0; e < 3; e++) RC[3*t+e] = (X[3*a+e] + X[3*b+e] + X[3*c+e]) / 3;
    const d = Math.hypot(RC[3*t]-wp.x, RC[3*t+1]-wp.y, RC[3*t+2]-wp.z); const ph = PI[a] === 4;
    if (ph && S.sg * RC[3*t] > 0) { isMine[t] = 1; if (pureHand[LI[a]] && pureHand[LI[b]] && pureHand[LI[c]] && S.sg * (RC[3*t] - wp.x) > 0.045) isFing[t] = 1; }
    if ((ph && S.sg * RC[3*t] > 0) || (PI[a] === 0 && S.sg * RC[3*t] > 0 && d < 0.08)) isLoc[t] = 1;
    if (isLoc[t] && d < 0.03) isCuff[t] = 1; }
  const E = new Map(); for (let t = 0; t < nt; t++) { if (!isLoc[t]) continue; for (let e = 0; e < 3; e++) { const a = Wd[IX[3*t+e]], b = Wd[IX[3*t+(e+1)%3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const Lr = E.get(kk); if (Lr) Lr.push(t); else E.set(kk, [t]); } }
  return { S, X, PI, LI, Wd, IX, nt, isMine, isFing, isLoc, isCuff, RN, RA, RC, EDG: [...E.values()].filter(l => l.length === 2) }; }
const B = { L: build('L'), R: build('R') };
const pk = (a, b) => a < b ? a * 1e7 + b : b * 1e7 + a;
function posed(Bs, out) { const Y = new Float64Array(Bs.X.length); let o = 0; for (const pi of PR) { Y.set(out[pi], o); o += out[pi].length; } return Y; }
// 子网格：一侧手相关三角形（本侧手全部 + 半径内其他）
function sub(Bs, Y, ctr, R, sel) { const ix = []; const tmap = []; for (let t = 0; t < Bs.nt; t++) { if (!sel(t)) continue; const a = Bs.IX[3*t], b = Bs.IX[3*t+1], c = Bs.IX[3*t+2];
    const cx = (Y[3*a]+Y[3*b]+Y[3*c])/3 - ctr[0], cy = (Y[3*a+1]+Y[3*b+1]+Y[3*c+1])/3 - ctr[1], cz = (Y[3*a+2]+Y[3*b+2]+Y[3*c+2])/3 - ctr[2]; if (cx*cx+cy*cy+cz*cz > R*R) continue; ix.push(a, b, c); tmap.push(t); }
  return { ix: Uint32Array.from(ix), tmap }; }
function isectPairs(Bs, Y, ctr, R, sel, sel2) { const s = sub(Bs, Y, ctr, R, sel); if (!sel2) { const ci = countIsect([{ X: Y, ix: s.ix, Wd: Bs.Wd }], ctr, R + 1, { crossAdj: true }); return ci.hitPairs.map(([A, Bq]) => [s.tmap[A.t / 3], s.tmap[Bq.t / 3]]); }
  const s2 = sub(Bs, Y, ctr, R, sel2); const ci = countIsect([{ X: Y, ix: s.ix, Wd: Bs.Wd }, { X: Y, ix: s2.ix, Wd: Bs.Wd }], ctr, R + 1, { crossAdj: true, pairsOf: (a, b) => a !== b }); return ci.hitPairs.map(([A, Bq]) => { const m = [A, Bq].map(x => (x.mi === 0 ? s.tmap : s2.tmap)[x.t / 3]); return A.mi === 0 ? m : [m[1], m[0]]; }); }
const handCtr = (W, s) => { const S = SIDES[s]; const Hm = W[S.hb]; const R3 = new T.Matrix4().extractRotation(Hm); return new T.Vector3(S.sg * 0.06, 0, 0).applyMatrix4(R3).add(new T.Vector3().setFromMatrixPosition(Hm)).toArray(); };
// 静止参考对
const REF = {}; { const { out, W } = skinAll(M, {}, [0, 0.9633286653284275, 0.0082285], { mask: M.dqsMask, prims: PR });
  for (const s of ['L', 'R']) { const Bs = B[s]; const Y = posed(Bs, out); const c = handCtr(W, s);
    const self = isectPairs(Bs, Y, c, 0.16, t => Bs.isMine[t]); const ct = isectPairs(Bs, Y, c, 0.16, t => Bs.isMine[t], t => !Bs.isLoc[t]);
    const loc = isectPairs(Bs, Y, RW(SIDES[s].hb).toArray(), 0.16, t => Bs.isLoc[t]);
    REF[s] = { self: new Set(self.map(([a, b]) => pk(a, b))), ct: new Set(ct.map(([a, b]) => pk(a, b))), loc: new Set(loc.map(([a, b]) => pk(a, b))), n: { self: self.length, ct: ct.length, loc: loc.length } }; } }
log(`静止参考：L self ${REF.L.n.self} ct ${REF.L.n.ct} loc ${REF.L.n.loc}；R self ${REF.R.n.self} ct ${REF.R.n.ct} loc ${REF.R.n.loc}`);
function hull2(pts) { if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]); const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function section(Bs, Y, p0, n, r) { const u = new T.Vector3(0, 1, 0); if (Math.abs(n.dot(u)) > 0.9) u.set(0, 0, 1); u.sub(n.clone().multiplyScalar(n.dot(u))).normalize(); const w = n.clone().cross(u); const pts = [];
  for (let t = 0; t < Bs.nt; t++) { if (!Bs.isMine[t]) continue; const vv = [Bs.IX[3*t], Bs.IX[3*t+1], Bs.IX[3*t+2]]; const sv = vv.map(i => (Y[3*i]-p0.x)*n.x + (Y[3*i+1]-p0.y)*n.y + (Y[3*i+2]-p0.z)*n.z); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
    for (let e = 0; e < 3; e++) { const a = vv[e], b = vv[(e+1)%3], sa = sv[e], sb = sv[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb); const x = Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0.x, y = Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0.y, z = Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0.z; if (x*x+y*y+z*z > r*r) continue; pts.push([x*u.x+y*u.y+z*u.z, x*w.x+y*w.y+z*w.z]); } }
  return hull2(pts); }
function sections(Bs, W, Y) { const S = Bs.S; const Hm = W[S.hb]; const R3 = new T.Matrix4().extractRotation(Hm); const ax = new T.Vector3(S.sg, 0, 0).applyMatrix4(R3).normalize(); const p = new T.Vector3().setFromMatrixPosition(Hm);
  return [0.05, 0.085].map(d => section(Bs, Y, p.clone().addScaledVector(ax, d), ax, 0.07)); }
function sideMetrics(s, out, W, Sm) { const Bs = B[s], S = Bs.S; const Y = posed(Bs, out); const r = {};
  // 刚体偏差
  const hi = names.indexOf(S.hb); const Mh = Sm[hi]; const v = new T.Vector3(); let dev = 0; for (let i = 0; i < H.pos.n; i++) { if (!pureHand[i] || S.sg * H.X[3*i] < 0) continue; v.set(H.pos.arr[3*i], H.pos.arr[3*i+1], H.pos.arr[3*i+2]).applyMatrix4(Mh); const o = out[4]; dev = Math.max(dev, Math.hypot(o[3*i]-v.x, o[3*i+1]-v.y, o[3*i+2]-v.z)); }
  r.rig = +(dev * 1000).toFixed(4);
  const c = handCtr(W, s);
  // 自相交
  const self = isectPairs(Bs, Y, c, 0.16, t => Bs.isMine[t]).filter(([a, b]) => !REF[s].self.has(pk(a, b))); r.self = self.length; r.selfF = self.filter(([a, b]) => Bs.isFing[a] && Bs.isFing[b]).length;
  // 局部区域 L/Lw
  const wpos = new T.Vector3().setFromMatrixPosition(W[S.hb]).toArray();
  const loc = isectPairs(Bs, Y, wpos, 0.16, t => Bs.isLoc[t]).filter(([a, b]) => !REF[s].loc.has(pk(a, b)));
  let L = 0, Lw = 0; for (const [a, b] of loc) { const d = Math.hypot(Bs.RC[3*a]-Bs.RC[3*b], Bs.RC[3*a+1]-Bs.RC[3*b+1], Bs.RC[3*a+2]-Bs.RC[3*b+2]); if (d < 0.05) { L++; if ((Bs.PI[Bs.IX[3*a]] === 4) !== (Bs.PI[Bs.IX[3*b]] === 4)) Lw++; } } r.L = L; r.Lw = Lw;
  // F / Fl / Cr（局部区域）
  let F = 0, Fl = 0, Cr = 0, FlF = 0; const fn = t => fnA(Y, Bs.IX[3*t], Bs.IX[3*t+1], Bs.IX[3*t+2]);
  for (const [t1, t2] of Bs.EDG) { const n1 = fn(t1).n, n2 = fn(t2).n; const d = n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]; const m = Bs.RN; const rr = m[3*t1]*m[3*t2]+m[3*t1+1]*m[3*t2+1]+m[3*t1+2]*m[3*t2+2]; if (d < -0.5 && rr >= 0.5) F++; }
  for (let t = 0; t < Bs.nt; t++) { if (!Bs.isLoc[t]) continue; const f = fn(t); if (f.A < 0.25 * Bs.RA[t]) Cr++;
    const a = Bs.IX[3*t], p = M.P[Bs.PI[a]], li = Bs.LI[a]; let x = 0, y = 0, z = 0; for (let q = 0; q < 4; q++) { const w = p.W.arr[4*li+q]; if (!w) continue; v.set(Bs.RN[3*t], Bs.RN[3*t+1], Bs.RN[3*t+2]).transformDirection(Sm[p.J.arr[4*li+q]]); x += w*v.x; y += w*v.y; z += w*v.z; }
    if (x*f.n[0] + y*f.n[1] + z*f.n[2] < 0) { Fl++; if (Bs.isFing[t]) FlF++; } }
  Object.assign(r, { F, Fl, FlF, Cr });
  // 接触：本侧手 × 其他（含对侧手）
  const ct = isectPairs(Bs, Y, c, 0.16, t => Bs.isMine[t], t => !Bs.isLoc[t]).filter(([a, b]) => !REF[s].ct.has(pk(a, b)));
  const by = {}; let ctF = 0, dep = 0, depF = 0; const at = [0, 0, 0];
  for (const [a0, b0] of ct) { const [hm, ot] = Bs.isMine[a0] ? [a0, b0] : [b0, a0]; const op = Bs.PI[Bs.IX[3*ot]]; const k = op === 4 ? 'hand2' : NM[op]; by[k] = (by[k] || 0) + 1; if (Bs.isFing[hm]) ctF++;
    // 深度：手三角形顶点在对方三角形背面的距离（投影在三角形内）
    const oa = Bs.IX[3*ot], ob = Bs.IX[3*ot+1], oc = Bs.IX[3*ot+2]; const f = fnA(Y, oa, ob, oc);
    for (let e = 0; e < 3; e++) { const h = Bs.IX[3*hm+e]; const dx = Y[3*h]-Y[3*oa], dy = Y[3*h+1]-Y[3*oa+1], dz = Y[3*h+2]-Y[3*oa+2]; const sd = dx*f.n[0]+dy*f.n[1]+dz*f.n[2]; if (sd >= 0) continue; if (-sd > dep) dep = -sd; if (Bs.isFing[hm] && -sd > depF) depF = -sd; }
    const cc = [0, 1, 2].map(e => (Y[3*Bs.IX[3*hm]+e] + Y[3*Bs.IX[3*hm+1]+e] + Y[3*Bs.IX[3*hm+2]+e]) / 3); at[0] += cc[0]; at[1] += cc[1]; at[2] += cc[2]; }
  r.ct = ct.length; r.ctF = ctF; r.ctBy = by; r.dep = +(Math.min(dep, 0.05) * 1000).toFixed(1); r.depF = +(Math.min(depF, 0.05) * 1000).toFixed(1); r.ctAt = ct.length ? at.map(q => +(q / ct.length).toFixed(3)) : null;
  r.secA = sections(Bs, W, Y); return r; }
const BATCH = +(process.env.BATCH || 1e9);
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); let k = 0, stop = '';
for (const P of poses) { if (res[P.id]) continue;
  if (fs.existsSync('/tmp/pose-browser-test.busy')) { stop = 'busy'; log('busy 出现：落盘退出（runner 等它消失后续跑）'); break; }
  if (k >= BATCH) { stop = 'batch'; break; }
  const ma = memAvail(); if (ma < 2000) { stop = `mem ${ma.toFixed(0)}MB`; log(`停：可用内存 ${ma.toFixed(0)} MB < 2000`); break; }
  const L = {}; for (const [kk, q] of Object.entries(P.q)) L[kk] = new T.Quaternion(...q).normalize();
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633286653284275, 0.0082285], { mask: M.dqsMask, prims: PR });
  const Sm = names.map((nm, b) => W[nm].clone().multiply(M.ibm[b]));
  const r = { set: P.set, A: P.A, L: sideMetrics('L', out, W, Sm), R: sideMetrics('R', out, W, Sm) };
  res[P.id] = r; if (++k % 4 === 0) { fs.writeFileSync(of, JSON.stringify(res)); log(`${Object.keys(res).length}/${poses.length}（${((Date.now() - t0) / 1000).toFixed(0)} s）`); } }
const ref = res.REST; if (ref) for (const r of Object.values(res)) for (const s of ['L', 'R']) if (r[s].secA) { r[s].sec = r[s].secA.map((v, i) => +(v / ref[s].secA[i]).toFixed(4)); }
fs.writeFileSync(of, JSON.stringify(res)); const msg = `完成 ${Object.keys(res).length}/${poses.length}（本次 ${k}，${((Date.now() - t0) / 1000).toFixed(0)} s）${stop}`; console.log(msg); log(msg); process.exitCode = stop === 'busy' || stop === 'batch' ? 3 : stop ? 4 : 0;
