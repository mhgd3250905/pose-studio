// W/A 几何扫描：node tools/wa-geoscan.mjs <模型.glb> <poses.json> <out.json> [ds]
// 与 offload-next3 geoscan 同一蒙皮（lib/rig.mjs：LBS/DQS/辅助骨/修正形状），同一自相交（Möller）与翻折定义；区域按侧分开。
//  手腕区 wrist{L,R}：腕枢轴（xxHand）10 cm 内，网格 = 皮肤 prim0 + 手 prim4 按静止位置焊成一张（跨图元接缝不算相交）
//  肘区   elbow{L,R}：肘枢轴（xxForearm）8 cm 内，同一网格（看旋前旋后是否把扭转集中在肘）
//  踝区   ankle{L,R}：踝枢轴（xxFoot）12 cm 内，网格 = 裤 2 + 袜 3 + 鞋 5/6/7 焊成一张；静止就有的层间接触由 REST 基线减掉（报告 …X = 超出静止的部分）
//  指标：<reg> 姿势引起的相交对数（扣除静止时已相交的三角形对）；<reg>raw 原始相交对数；<reg>L 局部（两三角形静止距离 < 5 cm）；<reg>F 翻折边（相邻面夹角 > 120° 且静止 < 60°）；<reg>Fz 翻折边位置分布
//  前臂扭转体积：tw{L,R} = 前臂 s∈[−0.1,0.95]（0 = 肘、1 = 腕，沿姿势后的 肘→腕 轴）12 个截面凸包面积 / 静止同站面积；twMin、twMean、twAt（最小值所在 s）
//  腕截面：wsec{L,R} = 过腕枢轴、法向 = 前臂轴与手轴平分方向 的截面凸包面积比（「手腕缩」）
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [mf, pf, of, filt] = process.argv.slice(2);
const M = await loadModel(mf); let poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
if (filt === 'ds') poses = poses.filter(P => P.set === 'REST' || dsKeep(P));
function dsKeep(P) { const a = P.A; if (P.set === 'W1') return a.flex % 40 === 0 && a.dev % 30 === 0; if (P.set === 'W2') return a.pron % 60 === 30 || Math.abs(a.pron) === 90 ? a.flex % 80 === 0 : false;
  if (P.set === 'W3' || P.set === 'W4') return true; if (P.set === 'A1') return a.pf % 20 === 10 || a.pf === 0 || Math.abs(a.pf) === 50 ? a.inv % 30 === 0 : false; if (P.set === 'A2') return a.pf !== 0; return false; }
// 合并网格（按静止位置焊接）
function combo(prims, sg) { const off = []; let n = 0; for (const pi of prims) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n); const ix = []; prims.forEach((pi, k) => { const p = M.P[pi]; X.set(p.X, off[k] * 3); PI.fill(pi, off[k], off[k] + p.pos.n); const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { if ((p.X[3 * I[t]] + p.X[3 * I[t + 1]] + p.X[3 * I[t + 2]]) * sg <= 0) continue; ix.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); } });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; }
  const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const L = E.get(kk); if (L) L.push(t); else E.set(kk, [t]); }
  return { prims, off, X, PI, ix: Uint32Array.from(ix), Wd, EDG: [...E.values()].filter(L => L.length === 2) }; }
// 每侧单独建网格（只含该侧三角形）：两只脚/两只手互相碰到不算进本侧
const ARMS = { left: combo([0, 4], 1), right: combo([0, 4], -1) }, LEGS = { left: combo([2, 3, 5, 6, 7], 1), right: combo([2, 3, 5, 6, 7], -1) };
const posedOf = (C, out) => { const Y = new Float64Array(C.X.length); C.prims.forEach((pi, k) => Y.set(out[pi], C.off[k] * 3)); return Y; };
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const cen = (X, ix, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
const pk = (A, B) => A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t;
function restSet(C, c, rad) { const ci = countIsect([{ X: C.X, ix: C.ix, Wd: C.Wd }], c, rad); return new Set(ci.hitPairs.map(([A, B]) => pk(A, B))); }
// 只数「姿势引起的」相交：静止时已相交的三角形对（手指互贴、衣层叠穿、图元接缝重叠）不算
function region(C, Y, c, rad, zoneFn, RS) {
  const ci = countIsect([{ X: Y, ix: C.ix, Wd: C.Wd }], c, rad); let loc = 0, cross = 0, nn = 0;
  for (const [A, B] of ci.hitPairs) { if (RS.has(pk(A, B))) continue; nn++; const a = cen(C.X, C.ix, A.t), b = cen(C.X, C.ix, B.t); if (Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05) loc++; if (C.PI[C.ix[A.t]] !== C.PI[C.ix[B.t]]) cross++; }
  let F = 0; const Z = {}; for (const [t1, t2] of C.EDG) { const a = C.ix[t1]; if (Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) > rad) continue;
    const n1 = fn(Y, C.ix, t1), n2 = fn(Y, C.ix, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(C.X, C.ix, t1), m2 = fn(C.X, C.ix, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; F++;
    if (zoneFn) { const z = zoneFn(a); Z[z] = (Z[z] || 0) + 1; } }
  return { n: nn, raw: ci.pairs, L: loc, X: cross, F, Fz: Z };
}
// 截面：平面 (p0, nrm) 与三角形边的交点，限半径 r 内，投影到平面求凸包面积
function hull2(pts) { if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
  const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function section(C, Y, p0, nrm, r, onlyPrims) { const n = new T.Vector3(...nrm).normalize(); const u = new T.Vector3(1, 0, 0); if (Math.abs(n.dot(u)) > 0.9) u.set(0, 1, 0); u.sub(n.clone().multiplyScalar(n.dot(u))).normalize(); const w = n.clone().cross(u);
  const pts = []; const d = i => (Y[3*i]-p0[0])*n.x + (Y[3*i+1]-p0[1])*n.y + (Y[3*i+2]-p0[2])*n.z; const ix = C.ix;
  for (let t = 0; t < ix.length; t += 3) { if (onlyPrims && !onlyPrims.includes(C.PI[ix[t]])) continue; const v = [ix[t], ix[t+1], ix[t+2]], s = v.map(d); if ((s[0] > 0 && s[1] > 0 && s[2] > 0) || (s[0] < 0 && s[1] < 0 && s[2] < 0)) continue;
    for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e+1)%3], sa = s[e], sb = s[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb);
      const x = Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0[0], y = Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0[1], z = Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0[2]; if (x*x + y*y + z*z > r*r) continue; pts.push([x*u.x + y*u.y + z*u.z, x*w.x + y*w.y + z*w.z]); } }
  return hull2(pts); }
const STA = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95];
const pos = (W, n) => new T.Vector3().setFromMatrixPosition(W[n]);
const axisOf = (W, n, tipLocal) => { const v = new T.Vector3(...tipLocal).applyMatrix4(W[n]).sub(pos(W, n)); return v.normalize(); };
function armMeasures(W, Y, s) { const ARM = ARMS[s]; const E = pos(W, s + 'Forearm'), H = pos(W, s + 'Hand'); const ax = H.clone().sub(E); const len = ax.length(); ax.normalize();
  const tw = STA.map(st => section(ARM, Y, E.clone().addScaledVector(ax, st * len).toArray(), ax.toArray(), st < 0.8 ? 0.07 : 0.055, st < 0.8 ? [0] : [0, 4]));
  const ha = axisOf(W, s + 'Hand', [s === 'left' ? 0.09 : -0.09, 0, 0]); const bis = ax.clone().add(ha).normalize();
  const ws = section(ARM, Y, H.toArray(), bis.toArray(), 0.05, [0, 4]); return { tw, ws }; }
// 位置分区（按静止坐标）
const armZone = s => i => { const ARM = ARMS[s]; const x = ARM.X[3*i], y = ARM.X[3*i+1]; const sg = s === 'left' ? 1 : -1; const xe = sg * 0.443, xw = sg * 0.670; const t = (x - xe) / (xw - xe); const yy = y - 1.339;
  const ax = t < 0.15 ? 'elbow' : t < 0.8 ? 'forearm' : t < 1.08 ? 'wrist' : 'hand'; return ax + (yy > 0.005 ? '-dorsal' : yy < -0.005 ? '-palmar' : '-side'); };
const legZone = s => i => { const LEG = LEGS[s]; const y = LEG.X[3*i+1], z = LEG.X[3*i+2]; const dz = z - (-0.021), dy = y - 0.090; const v = dy > 0.03 ? 'shin' : dy > -0.03 ? 'ankle' : 'foot'; const h = dz > 0.02 ? '-front' : dz < -0.02 ? '-back' : '-mid'; return v + h + '#' + ({ 2: 'pants', 3: 'sock', 5: 'shoe5', 6: 'shoe6', 7: 'shoe7' })[LEG.PI[i]]; };
const RSA = {}, RSL = {}; for (const s of ['left', 'right']) { const sg = s === 'left' ? 1 : -1; RSA[s] = restSet(ARMS[s], [sg * 0.556, 1.345, -0.017], 0.25); RSL[s] = restSet(LEGS[s], [sg * 0.083, 0.09, -0.021], 0.22); }
// SIMTWIST=1（W-A；与页面 wrist-wa/site/wristfix-r3.js 逐顶点一致，见 tools/wa-pagecheck.mjs）：前臂局部旋转拆成 摆动·扭转（绕前臂静止轴），前臂只留摆动，扭转并入手的局部旋转
//   （手的世界位姿、肘、手位置逐值不变），于是由现成的 6 节前臂扭转链 + 腕弯链按 k/6 从肘到腕分摊。
function simTwist(L) { for (const s of ['left', 'right']) { const f = L[s + 'Forearm']; if (!f) continue; let a = M.restW[s + 'Hand'].clone().sub(M.restW[s + 'Forearm']).normalize(); if (process.env.WAX !== 'a') a = new T.Vector3(a.x, 0, a.z).normalize();   // 默认 = 页面 wristfix-r3 的 ah（去肘铰链 y 分量）；WAX=a 用前臂骨轴本身
  const q = f.clone().normalize(); const p = q.x * a.x + q.y * a.y + q.z * a.z; let tw = new T.Quaternion(a.x * p, a.y * p, a.z * p, q.w); const l = Math.hypot(tw.x, tw.y, tw.z, tw.w); tw = l < 1e-9 ? new T.Quaternion() : new T.Quaternion(tw.x / l, tw.y / l, tw.z / l, tw.w / l);
  const sw = q.clone().multiply(tw.clone().invert()); L[s + 'Forearm'] = sw; L[s + 'Hand'] = tw.clone().multiply(L[s + 'Hand'] || new T.Quaternion()); } }
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now();
const BUD = +(process.env.TMAX || 1e9) * 1000; let k = 0;
for (const P of poses) { if (res[P.id]) continue; if (Date.now() - t0 > BUD) break; if (++k % 20 === 0) fs.writeFileSync(of, JSON.stringify(res));
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  if (process.env.SIMTWIST) simTwist(L);   // 旧估算（手位置会随轴偏移，已弃用）；W-A 用 WA=1（lib/rig.mjs 代理骨，同页面）
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 2, 3, 4, 5, 6, 7] });
  const r = {};
  for (const s of ['left', 'right']) { const S = s[0].toUpperCase(); const ARM = ARMS[s], LEG = LEGS[s];
    if (P.kind !== 'ankle') { const Y = posedOf(ARM, out);
      const w = region(ARM, Y, pos(W, s + 'Hand').toArray(), 0.10, armZone(s), RSA[s]), e = region(ARM, Y, pos(W, s + 'Forearm').toArray(), 0.08, armZone(s), RSA[s]);
      r['wrist' + S] = w.n; r['wrist' + S + 'raw'] = w.raw; r['wrist' + S + 'L'] = w.L; r['wrist' + S + 'F'] = w.F; r['wrist' + S + 'Fz'] = w.Fz; r['elbow' + S] = e.n; r['elbow' + S + 'L'] = e.L; r['elbow' + S + 'F'] = e.F; r['elbow' + S + 'Fz'] = e.Fz;
      const m = armMeasures(W, Y, s); r['tw' + S] = m.tw.map(a => +(a * 1e4).toFixed(3)); r['ws' + S] = +(m.ws * 1e4).toFixed(3); }
    if (P.kind !== 'wrist') { const Y = posedOf(LEG, out); const a = region(LEG, Y, pos(W, s + 'Foot').toArray(), 0.12, legZone(s), RSL[s]);
      r['ankle' + S] = a.n; r['ankle' + S + 'raw'] = a.raw; r['ankle' + S + 'L'] = a.L; r['ankle' + S + 'X'] = a.X; r['ankle' + S + 'F'] = a.F; r['ankle' + S + 'Fz'] = a.Fz; } }
  res[P.id] = r; process.stdout.write('.'); }
fs.writeFileSync(of, JSON.stringify(res)); console.log('\n', Object.keys(res).length, 'done', (Date.now() - t0) / 1000, 's');
