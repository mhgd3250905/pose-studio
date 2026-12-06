// 全关节扭转剖面（只测量）：node tools/tprof.mjs <glb> <out.json> [prof,...] [poseIds,...]
// 每个剖面：沿静止骨轴 A→B 每 1 cm 一个垂直截面环（指定 prims、离轴 ≤ rmax、按侧取 x 符号）；姿势后变到参考骨（近端）静止系，
//   环的刚体拟合（Horn 四元数）→ 摆动·扭转分解（绕静止骨轴）得环扭转 tw；环面积比 ar（PCA 平面多边形 / 静止）；环拟合残差 rms（mm，剪切/离散）。
//   过渡带 = 总扭转 10%→90% 的 s 位置与宽度；最大扭转梯度 °/cm（相邻环）；最小环面积比。
//   自相交：中心骨枢轴半径 R 内，扣静止已相交对，n = 全部、L = 局部（静止重心距 < 5 cm）、Cr = 压扁三角形（面积 < 静止 25%）；
//   衣物交叉 xp：两图元间（跳过共焊点），报 posed 与静止对数；chain：各分摊骨的局部扭转（度，绕静止轴）与权重重心 s。
// 左右都测（右 = 镜像姿势）。WA = 页面 wristfix-r3b（sepa）。
import fs from 'node:fs';
import { loadModel, skinAll, drive, T, WA } from '../cpu/lib/rig.mjs';
import { countIsect, weld } from '../cpu/lib/isect.mjs';
import { PROF, POSES, sidePose, bn } from './joints.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, of, profArg, idArg] = process.argv.slice(2);
const M = await loadModel(mf); const RW = n => M.restW[n];
if (process.env.ADAPT) for (const kv of process.env.ADAPT.split(';')) { const [k, js] = kv.split('='); for (const a of k.split(',')) Object.assign(M.jf.adapt[a], JSON.parse(js)); } // 快试：ADAPT='leftHip,rightHip={"swing":true}'
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {};
const PROFS = profArg && profArg !== 'all' ? profArg.split(',') : Object.keys(PROF); const IDS = idArg ? new Set(idArg.split(',')) : null;
// ---- 几何工具 ----
function polyA(P, nv) { const n = P.length; const c = [0, 1, 2].map(j => P.reduce((s, q) => s + q[j], 0) / n); const v = nv.clone().normalize(); // 投影平面法线 = 环当前轴（静止 d，姿势后 = 拟合旋转·d）
  const u = new T.Vector3(1, 0, 0); if (Math.abs(u.dot(v)) > 0.9) u.set(0, 0, 1); u.sub(v.clone().multiplyScalar(u.dot(v))).normalize(); const w = v.clone().cross(u);
  const Q = P.map(q => { const d = new T.Vector3(q[0]-c[0], q[1]-c[1], q[2]-c[2]); return [d.dot(u), d.dot(w)]; }).sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0]));
  let A = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function jacobi4(A) { const a = A.map(r => r.slice()); const V = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
  for (let sw = 0; sw < 50; sw++) { let off = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) off += a[i][j] ** 2; if (off < 1e-22) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) { if (Math.abs(a[p][q]) < 1e-300) continue; const th = (a[q][q] - a[p][p]) / (2 * a[p][q]); const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)); const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; } for (let k = 0; k < 4; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; } } }
  let bi = 0; for (let i = 1; i < 4; i++) if (a[i][i] > a[bi][bi]) bi = i; return [V[0][bi], V[1][bi], V[2][bi], V[3][bi]]; }
function horn(P0, P1) { // P1 ≈ R·P0（均已去中心）→ 四元数 [x,y,z,w]
  let S = [[0,0,0],[0,0,0],[0,0,0]]; for (let i = 0; i < P0.length; i++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[a][b] += P0[i][a] * P1[i][b];
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const [w, x, y, z] = jacobi4(N); return new T.Quaternion(x, y, z, w).normalize(); }
const twistOf = (q, d) => { const p = q.x * d.x + q.y * d.y + q.z * d.z; let a = 2 * Math.atan2(p, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a * 180 / Math.PI; };
// ---- 剖面构建（每侧） ----
const CACHE = {};
const CF = of.replace(/[^/]*$/, '') + 'cache-' + mf.split('/').pop().replace(/\.glb$/, '') + '.json'; const DC = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, 'utf8')) : {}; // 静止量缓存（环边、静止相交对、静止交叉数）
function build(pk, side) { const key = pk + side; if (CACHE[key]) return CACHE[key]; const C = PROF[pk]; const sg = side === 'R' ? -1 : 1; const dc = DC[key] || (DC[key] = {});
  const A = RW(bn(C.A, side)), B = RW(bn(C.B, side)), J = RW(bn(C.J, side)); const d = B.clone().sub(A).normalize();
  let rings = dc.rings; if (!rings) { rings = []; for (let s = C.s[0]; s <= C.s[1] + 1e-9; s += 1) { const O = J.clone().addScaledVector(d, s / 100); const E = [];
    for (const pi of C.prims) { const p = M.P[pi], X = p.X, I = p.idx.arr; const seen = new Set();
      for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; const da = (X[3*a]-O.x)*d.x + (X[3*a+1]-O.y)*d.y + (X[3*a+2]-O.z)*d.z, db = (X[3*b]-O.x)*d.x + (X[3*b+1]-O.y)*d.y + (X[3*b+2]-O.z)*d.z;
        if ((da > 0) === (db > 0)) continue; const k = da / (da - db); const x = [0, 1, 2].map(c => X[3*a+c] + k * (X[3*b+c] - X[3*a+c]));
        if (Math.hypot(x[0]-O.x, x[1]-O.y, x[2]-O.z) > C.rmax) continue; if (C.side && sg * x[0] < 0.004) continue; if (!C.side && !C.mid && sg * (x[0] - 0) < 0) continue;
        const kk = `${Math.round(x[0]*1e5)},${Math.round(x[1]*1e5)},${Math.round(x[2]*1e5)}`; if (seen.has(kk)) continue; seen.add(kk); E.push([pi, a, b, k]); } }
    rings.push({ s, E }); } dc.rings = rings; fs.writeFileSync(CF, JSON.stringify(DC)); }
  const ptsOf = (out, E) => E.map(([pi, a, b, k]) => { const Y = out[pi]; return [0, 1, 2].map(c => Y[3*a+c] + k * (Y[3*b+c] - Y[3*a+c])); });
  const rest = {}; for (const p of M.P) rest[p.pi] = p.X; const R0 = rings.map(r => ptsOf(rest, r.E)); const A0 = R0.map(P => P.length >= 8 ? polyA(P, d) : 0);
  // 自相交区域
  const regs = []; for (let i = 0; i < C.reg.length; i += 3) { const c = RW(bn(C.reg[i], side)), R = C.reg[i + 1], prims = C.reg[i + 2]; const off = []; let n = 0; for (const pi of prims) { off.push(n); n += M.P[pi].pos.n; }
    const X = new Float64Array(n * 3); prims.forEach((pi, k) => X.set(M.P[pi].X, off[k] * 3)); const ix = []; prims.forEach((pi, k) => { const p = M.P[pi], I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { const cc = [0, 1, 2].map(e => (p.X[3*I[t]+e] + p.X[3*I[t+1]+e] + p.X[3*I[t+2]+e]) / 3); if (Math.hypot(cc[0]-c.x, cc[1]-c.y, cc[2]-c.z) > R + 0.08) continue; ix.push(I[t] + off[k], I[t+1] + off[k], I[t+2] + off[k]); } });
    const IX = Uint32Array.from(ix); const Wd = weld(X, n); const RA = new Float64Array(IX.length / 3); for (let t = 0; t < IX.length; t += 3) RA[t / 3] = triA(X, IX, t);
    const ck = 'rs' + i; if (!dc[ck]) { dc[ck] = countIsect([{ X, ix: IX, Wd }], c.toArray(), R).hitPairs.map(([a, b]) => pkey(a, b)); fs.writeFileSync(CF, JSON.stringify(DC)); } const rs = new Set(dc[ck]); regs.push({ cb: bn(C.reg[i], side), R, prims, off, X, ix: IX, Wd, RA, rs }); }
  const xps = (C.xp || []).map(([pa, pb, cb, R]) => { const mk = pi => { const p = M.P[pi]; return { ix: p.idx.arr, n: p.pos.n }; }; const n0 = M.P[pa].pos.n; const X = new Float64Array((n0 + M.P[pb].pos.n) * 3); X.set(M.P[pa].X); X.set(M.P[pb].X, n0 * 3);
    const Wd = weld(X, n0 + M.P[pb].pos.n); return { pa, pb, cb: bn(cb, side), R, WdA: Wd.subarray(0, n0), WdB: Wd.subarray(n0) }; });
  xps.forEach((x, i) => { const ck = 'xr' + i; if (dc[ck] == null) { dc[ck] = xcount(x, rest, RW(x.cb).toArray()); fs.writeFileSync(CF, JSON.stringify(DC)); } x.rest = dc[ck]; });
  // 分摊骨权重重心 s（cm）
  const chain = C.chain.map(b => bn(b, side)).filter(b => M.R.names.includes(b)); const wc = {};
  for (const b of chain) { const bi = M.R.names.indexOf(b); let sw = 0, ss = 0, lo = 1e9, hi = -1e9; for (const pi of C.prims) { const p = M.P[pi]; for (let i = 0; i < p.pos.n; i++) for (let c = 0; c < 4; c++) { if (p.J.arr[4*i+c] !== bi) continue; const w = p.W.arr[4*i+c]; if (w < 0.02) continue; const s = ((p.X[3*i]-J.x)*d.x + (p.X[3*i+1]-J.y)*d.y + (p.X[3*i+2]-J.z)*d.z) * 100; sw += w; ss += w * s; if (w > 0.2) { lo = Math.min(lo, s); hi = Math.max(hi, s); } } }
    wc[b] = sw ? { s: +(ss / sw).toFixed(1), w: +sw.toFixed(0), lo: +lo.toFixed(1), hi: +hi.toFixed(1) } : null; }
  return CACHE[key] = { C, d, J, rings, R0, A0, ptsOf, regs, xps, chain, wc, side }; }
function pkey(a, b) { return a.t < b.t ? a.t * 1e7 + b.t : b.t * 1e7 + a.t; }
function triA(X, ix, t) { const a = ix[t], b = ix[t+1], c = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]) / 2; }
function xcount(x, out, c) { return countIsect([{ X: out[x.pa], ix: M.P[x.pa].idx.arr, Wd: x.WdA }, { X: out[x.pb], ix: M.P[x.pb].idx.arr, Wd: x.WdB }], c, x.R, { pairsOf: (a, b) => a !== b, crossAdj: true }).pairs; }
// ---- 主循环 ----
const t0 = Date.now(); let k = 0;
for (const pk of PROFS) for (const side of PROF[pk].mid ? ['C'] : ['L', 'R']) { const G = build(pk, side);
  for (const P of POSES.filter(p => p.prof === pk && (!IDS || IDS.has(p.id)))) { const id = `${P.id}${side === 'C' ? '' : '.' + side}`; if (res[id]) continue;
    if (memAvail() < 2000) { console.error('停：可用内存 < 2 GB'); fs.writeFileSync(of, JSON.stringify(res)); process.exit(3); }
    const L = sidePose(P, side === 'C' ? 'L' : side); const L2 = {}; for (const [kk, v] of Object.entries(L)) L2[kk] = v.clone();
    const prims = [...new Set([...G.C.prims, ...G.regs.flatMap(r => r.prims), ...G.xps.flatMap(x => [x.pa, x.pb])])];
    const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims });
    // 各分摊骨的扭转（drive 后的局部四元数，绕静止轴 d，在其父骨系；对 A 骨的前臂代理：减去 φ）
    drive(M, L2); const tw = {}; for (const b of G.chain) { const q = L2[b] || new T.Quaternion(); tw[b] = +twistOf(q, G.d).toFixed(2); }
    const ref = bn(G.C.ref, side); const Wi = W[ref].clone().invert().premultiply(new T.Matrix4().makeTranslation(RW(ref).x, RW(ref).y, RW(ref).z));
    const rows = G.rings.map((r, ri) => { if (r.E.length < 10) return null; const P0 = G.R0[ri]; const P1 = G.ptsOf(out, r.E).map(q => new T.Vector3(...q).applyMatrix4(Wi));
      const c0 = [0, 1, 2].map(j => P0.reduce((s, q) => s + q[j], 0) / P0.length), c1 = ['x', 'y', 'z'].map(j => P1.reduce((s, q) => s + q[j], 0) / P1.length);
      const a0 = P0.map(q => [q[0]-c0[0], q[1]-c0[1], q[2]-c0[2]]), a1 = P1.map(q => [q.x-c1[0], q.y-c1[1], q.z-c1[2]]); const q = horn(a0, a1);
      let e2 = 0; for (let i = 0; i < a0.length; i++) { const v = new T.Vector3(...a0[i]).applyQuaternion(q); e2 += (v.x-a1[i][0])**2 + (v.y-a1[i][1])**2 + (v.z-a1[i][2])**2; }
      const ar = G.A0[ri] ? polyA(a1, G.d.clone().applyQuaternion(q)) / G.A0[ri] : NaN; return { s: r.s, n: r.E.length, tw: +twistOf(q, G.d).toFixed(2), ar: +ar.toFixed(3), rms: +(Math.sqrt(e2 / a0.length) * 1000).toFixed(2) }; }).filter(Boolean);
    // 展开（相邻环跳 >180 时）
    for (let i = 1; i < rows.length; i++) { while (rows[i].tw - rows[i-1].tw > 180) rows[i].tw -= 360; while (rows[i].tw - rows[i-1].tw < -180) rows[i].tw += 360; }
    let g = 0, gAt = null; for (let i = 1; i < rows.length; i++) { const v = Math.abs(rows[i].tw - rows[i-1].tw) / (rows[i].s - rows[i-1].s); if (v > g) { g = v; gAt = rows[i].s; } }
    const t0r = rows[0]?.tw ?? 0, t1r = rows[rows.length - 1]?.tw ?? 0, Tt = t1r - t0r; let s10 = null, s90 = null;
    if (Math.abs(Tt) > 1) for (const r of rows) { const f = (r.tw - t0r) / Tt; if (s10 == null && f >= 0.1) s10 = r.s; if (s90 == null && f >= 0.9) s90 = r.s; }
    const okA = rows.filter(r => isFinite(r.ar)); const arMinR = okA.reduce((a, r) => r.ar < a.ar ? r : a, { ar: 9 });
    const regOut = G.regs.map(rg => { const Y = new Float64Array(rg.X.length); rg.prims.forEach((pi, kk) => Y.set(out[pi], rg.off[kk] * 3)); const c = new T.Vector3().setFromMatrixPosition(W[rg.cb]).toArray();
      const ci = countIsect([{ X: Y, ix: rg.ix, Wd: rg.Wd }], c, rg.R); let n = 0, Lc = 0; for (const [a, b] of ci.hitPairs) { if (rg.rs.has(pkey(a, b))) continue; n++; const ca = [0, 1, 2].map(e => (rg.X[3*rg.ix[a.t]+e] + rg.X[3*rg.ix[a.t+1]+e] + rg.X[3*rg.ix[a.t+2]+e]) / 3), cb = [0, 1, 2].map(e => (rg.X[3*rg.ix[b.t]+e] + rg.X[3*rg.ix[b.t+1]+e] + rg.X[3*rg.ix[b.t+2]+e]) / 3); if (Math.hypot(ca[0]-cb[0], ca[1]-cb[1], ca[2]-cb[2]) < 0.05) Lc++; }
      let Cr = 0; for (let t = 0; t < rg.ix.length; t += 3) { const a = rg.ix[t]; if (Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) > rg.R) continue; if (triA(Y, rg.ix, t) < 0.25 * rg.RA[t / 3]) Cr++; }
      return { c: rg.cb, n, L: Lc, Cr }; });
    const xo = G.xps.map(x => ({ p: `${x.pa}x${x.pb}`, rest: x.rest, pose: xcount(x, out, new T.Vector3().setFromMatrixPosition(W[x.cb]).toArray()) }));
    res[id] = { prof: pk, side, grade: P.grade, T: +Tt.toFixed(1), s10, s90, band: s10 != null && s90 != null ? s90 - s10 : null, gmax: +g.toFixed(2), gAt, arMin: arMinR.ar, arAt: arMinR.s, rmsMax: Math.max(...rows.map(r => r.rms)), reg: regOut, xp: xo, chainTw: tw, rows };
    ++k; fs.writeFileSync(of, JSON.stringify(res));
    const r = res[id]; console.log(id.padEnd(20), `T ${r.T}  band ${r.s10}→${r.s90} (${r.band}cm)  g ${r.gmax}@${r.gAt}  ar ${r.arMin}@${r.arAt}  rms ${r.rmsMax}  ${regOut.map(x => `${x.c}:n${x.n}/L${x.L}/Cr${x.Cr}`).join(' ')}  ${xo.map(x => `${x.p}:${x.rest}→${x.pose}`).join(' ')}`); }
  if (!res['__wc.' + pk + side]) res['__wc.' + pk + side] = G.wc; }
fs.writeFileSync(of, JSON.stringify(res)); console.error('time', (Date.now() - t0) / 1000, 's', k, 'poses');
