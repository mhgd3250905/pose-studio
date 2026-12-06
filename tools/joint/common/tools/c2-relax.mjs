// 实验：在一个关键姿势上离线松弛，看局部相交/翻折能否降下来
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { topo, metrics, badness, sstep } from './c2-lib.mjs';
const [mf, pid, K = '40', lam = '0.5', r0 = '0.6', r1 = '0.95', dil = '3'] = process.argv.slice(2);
const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], tp = topo(p), X = out[2]; const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
console.log('base', JSON.stringify((({ isect, local, fold }) => ({ isect, local, fold }))(metrics(p, tp, X, c))));
const bd = badness(p, tp, X); let s = new Float64Array(tp.nw); for (let v = 0; v < tp.nw; v++) { const q = p.X.subarray(3 * tp.rep[v], 3 * tp.rep[v] + 3); const dh = Math.min(Math.hypot(q[0]-0.0815, q[1]-0.9157, q[2]), Math.hypot(q[0]+0.0815, q[1]-0.9157, q[2])); s[v] = (1 - sstep((bd[v] - +r0) / (+r1 - +r0))) * (1 - sstep((dh - 0.2) / 0.08)); }
for (let r = 0; r < +dil; r++) { const nx = s.slice(); for (let v = 0; v < tp.nw; v++) { let m = s[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, s[u]); a += s[u]; } nx[v] = 0.5 * m + 0.5 * a / tp.nb[v].length; } s = nx; }
const Y = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Y[3 * v + k] = X[3 * tp.rep[v] + k];
for (let it = 0; it < +K; it++) for (const lm of (process.env.MU === "0" ? [+lam] : [+lam, -(+lam) - 0.02])) { const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { if (!s[v]) continue; let ax = 0, ay = 0, az = 0; for (const u of tp.nb[v]) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; } const m = tp.nb[v].length, a = lm * s[v];
  Z[3*v] += a * (ax / m - Y[3*v]); Z[3*v+1] += a * (ay / m - Y[3*v+1]); Z[3*v+2] += a * (az / m - Y[3*v+2]); } Y.set(Z); }
const X2 = new Float64Array(X.length); for (let i = 0; i < p.pos.n; i++) for (let k = 0; k < 3; k++) X2[3 * i + k] = Y[3 * tp.Wd[i] + k];
let mx = 0; for (let i = 0; i < X.length; i += 3) mx = Math.max(mx, Math.hypot(X2[i]-X[i], X2[i+1]-X[i+1], X2[i+2]-X[i+2]));
console.log('relaxed', JSON.stringify((({ isect, local, fold }) => ({ isect, local, fold }))(metrics(p, tp, X2, c))), 'region', s.filter(x => x > 0.01).length, 'maxDisp cm', (mx * 100).toFixed(2));
{ const m = metrics(p, tp, X2, c); const ix = tp.ix; const cen = (Y, t) => [0, 1, 2].map(k => (Y[3 * ix[t] + k] + Y[3 * ix[t + 1] + k] + Y[3 * ix[t + 2] + k]) / 3); const bins = {};
  for (const [A, B] of m.hitPairs) { const a = cen(p.X, A.t), b = cen(p.X, B.t); const d = Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]); if (d >= 0.05) continue; const k = `x${Math.round(a[0]*20)*5} y${Math.round(a[1]*20)*5} z${Math.round(a[2]*20)*5} d${Math.round(d*100)}`; bins[k] = (bins[k] || 0) + 1; }
  console.log(Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ':' + v).join('  ')); }
