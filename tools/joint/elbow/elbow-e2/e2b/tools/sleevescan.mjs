// E2 上臂/袖口扫描（只测量）：上臂扭转后皮肤 prim0 与上衣 prim1 是否互穿、上臂是否翻折。
// 区域 = 每侧上臂中点（静止 xxUpperArm→xxForearm 中点）半径 R=0.15 m 内；网格 = 皮肤 + 上衣按静止位置焊接；扣除静止已相交的三角形对。
// 指标：n = 姿势引起相交对；X = 其中跨图元（皮肤×上衣）的对；U = 两三角形静止都在上臂段（离肘枢轴 >3 cm 近端，含袖子）的对 —— 只反映上臂扭转本身；F = 翻折边（同 ekscan 定义）。
// usage: node tools/sleevescan.mjs <模型.glb> <poses.json> <out.json>
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8')); const PR = [0, 1]; const RAD = 0.15;
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
function combo(prims, sg) { const off = []; let n = 0; for (const pi of prims) { off.push(n); n += M.P[pi].pos.n; }
  const X = new Float64Array(n * 3), PI = new Int8Array(n); const ix = []; prims.forEach((pi, k) => { const p = M.P[pi]; X.set(p.X, off[k] * 3); PI.fill(pi, off[k], off[k] + p.pos.n); const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { if ((p.X[3 * I[t]] + p.X[3 * I[t + 1]] + p.X[3 * I[t + 2]]) * sg <= 0) continue; ix.push(I[t] + off[k], I[t + 1] + off[k], I[t + 2] + off[k]); } });
  const m = new Map(), Wd = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; }
  const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const kk = a < b ? a * 1e7 + b : b * 1e7 + a; const L = E.get(kk); if (L) L.push(t); else E.set(kk, [t]); }
  return { prims, off, X, PI, ix: Uint32Array.from(ix), Wd, EDG: [...E.values()].filter(L => L.length === 2) }; }
const C = { left: combo(PR, 1), right: combo(PR, -1) };
const mid = s => M.restW[s + 'UpperArm'].clone().add(M.restW[s + 'Forearm']).multiplyScalar(0.5);
const pk = (A, B) => A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t;
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const RS = {}; for (const s of ['left', 'right']) RS[s] = new Set(countIsect([{ X: C[s].X, ix: C[s].ix, Wd: C[s].Wd }], mid(s).toArray(), RAD).hitPairs.map(([A, B]) => pk(A, B)));
const res = {};
for (const P of poses) { if (memAvail() < 1500) { console.log('停：内存'); break; }
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: PR }); const r = {};
  for (const s of ['left', 'right']) { const Cc = C[s]; const Y = new Float64Array(Cc.X.length); Cc.prims.forEach((pi, k) => Y.set(out[pi], Cc.off[k] * 3));
    // 区域中心跟着上臂走：姿势后的上臂中点
    const c = new T.Vector3().setFromMatrixPosition(W[s + 'UpperArm']).add(new T.Vector3().setFromMatrixPosition(W[s + 'Forearm'])).multiplyScalar(0.5).toArray();
    const ci = countIsect([{ X: Y, ix: Cc.ix, Wd: Cc.Wd }], c, RAD); let n = 0, X = 0, U = 0; const sg = s === 'left' ? 1 : -1, ex = M.restW[s + 'Forearm'].x; const onUA = t => sg * (Cc.X[3 * Cc.ix[t]] - ex) < -0.03;
    for (const [A, B] of ci.hitPairs) { if (RS[s].has(pk(A, B))) continue; n++; if (Cc.PI[Cc.ix[A.t]] !== Cc.PI[Cc.ix[B.t]]) X++; if (onUA(A.t) && onUA(B.t)) U++; }
    let F = 0; for (const [t1, t2] of Cc.EDG) { const a = Cc.ix[t1]; if (Math.hypot(Y[3*a]-c[0], Y[3*a+1]-c[1], Y[3*a+2]-c[2]) > RAD) continue; const n1 = fn(Y, Cc.ix, t1), n2 = fn(Y, Cc.ix, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(Cc.X, Cc.ix, t1), m2 = fn(Cc.X, Cc.ix, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; F++; }
    r[s[0].toUpperCase()] = { n, X, U, F }; }
  res[P.id] = r; }
fs.writeFileSync(of, JSON.stringify(res));
const ids = Object.keys(res); const agg = m => { const v = ids.flatMap(k => ['L', 'R'].map(s => res[k][s][m])); return `${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}/${Math.max(...v)}`; };
console.log(`${mf.split('/').pop()} ${ids.length} 姿势：n ${agg('n')}  皮肤×上衣 ${agg('X')}  上臂内部 U ${agg('U')}  F ${agg('F')}`);
