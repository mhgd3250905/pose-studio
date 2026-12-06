// 定位：给定姿势/侧，列出 Cr/Fl/F/self/L 三角形按图元与骨权重区的分布 + 平均位置（静止坐标），并给出手 Euler（相对 UI 限位）
// nice -n 19 node tools/fdbg.mjs <glb> <poses.json> <id> <L|R>
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, id, s] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync(pf, 'utf8')).find(p => p.id === id);
const sg = s === 'L' ? 1 : -1, hb = s === 'L' ? 'leftHand' : 'rightHand'; const names = M.R.names;
const L = {}; for (const [k, q] of Object.entries(P.q)) L[k] = new T.Quaternion(...q).normalize();
for (const j of ['Forearm', 'Hand']) { const q = L[(s === 'L' ? 'left' : 'right') + j]; if (!q) continue; const qq = s === 'L' ? q : new T.Quaternion(q.x, -q.y, -q.z, q.w); const e = new T.Euler().setFromQuaternion(qq, 'XYZ'); console.log(j, 'euler(左侧等效) deg', [e.x, e.y, e.z].map(v => +(v * 180 / Math.PI).toFixed(1))); }
const PR = [0, 4]; const { out, W } = skinAll(M, L, P.p, { mask: M.dqsMask, prims: PR }); const wp = M.restW[hb];
const zone = (pi, i) => { const p = M.P[pi]; const ws = []; for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] > 1e-6) ws.push(names[p.J.arr[4*i+c]].replace(/^(left|right)/, '')); return ws.sort().join('+'); };
const stat = {}; const add = (k, pi, t, X) => { const I = M.P[pi].idx.arr; const a = I[t]; const z = (pi === 4 ? 'hand:' : 'skin:') + zone(pi, a); const e = stat[k] || (stat[k] = {}); const r = e[z] || (e[z] = { n: 0, c: [0, 0, 0] }); r.n++; for (let q = 0; q < 3; q++) r.c[q] += (X[3*a+q] + X[3*I[t+1]+q] + X[3*I[t+2]+q]) / 3; };
const fn = (X, a, b, c) => { const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n); return { n: n.map(x => x / (l || 1)), A: l / 2 }; };
for (const pi of PR) { const p = M.P[pi], X = p.X, Y = out[pi], I = p.idx.arr; const NB = M.g.json.meshes[0].primitives[pi];
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; const cx = (X[3*a]+X[3*b]+X[3*c])/3; if (sg * cx <= 0) continue; const d = Math.hypot(cx - wp.x, (X[3*a+1]+X[3*b+1]+X[3*c+1])/3 - wp.y, (X[3*a+2]+X[3*b+2]+X[3*c+2])/3 - wp.z); if (pi === 0 && d > 0.08) continue;
    const f0 = fn(X, a, b, c), f1 = fn(Y, a, b, c); if (f1.A < 0.25 * f0.A) add('Cr', pi, t, X);
    // Fl：蒙皮后面法线 vs 静止面法线经主骨旋转
    let best = 0, bj = 0; for (let q = 0; q < 4; q++) if (p.W.arr[4*a+q] > best) { best = p.W.arr[4*a+q]; bj = p.J.arr[4*a+q]; }
    const Sm = W[names[bj]].clone().multiply(M.ibm[bj]); const rn = new T.Vector3(...f0.n).transformDirection(Sm); if (rn.x*f1.n[0] + rn.y*f1.n[1] + rn.z*f1.n[2] < 0) add('Fl', pi, t, X); } }
const r3 = v => v.map(x => +x.toFixed(3));
for (const [k, e] of Object.entries(stat)) { console.log(k); for (const [z, r] of Object.entries(e).sort((a, b) => b[1].n - a[1].n)) console.log('  ', z, r.n, 'rest@', r3(r.c.map(x => x / r.n)), 'dist-from-wrist-pivot mm', +(Math.hypot(r.c[0]/r.n - wp.x, r.c[1]/r.n - wp.y, r.c[2]/r.n - wp.z) * 1000).toFixed(0)); }
// 手 prim 自相交：位置
const H = M.P[4]; const ix = []; for (let t = 0; t < H.idx.arr.length; t += 3) { const a = H.idx.arr[t]; if (sg * H.X[3*a] > 0) ix.push(a, H.idx.arr[t+1], H.idx.arr[t+2]); }
const Wd = (() => { const m = new Map(), w = new Int32Array(H.pos.n); let u = 0; for (let i = 0; i < H.pos.n; i++) { const k = `${Math.round(H.X[3*i]*1e5)},${Math.round(H.X[3*i+1]*1e5)},${Math.round(H.X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } w[i] = v; } return w; })();
const c = new T.Vector3().setFromMatrixPosition(W[hb]).toArray(); const ci = countIsect([{ X: out[4], ix: Uint32Array.from(ix), Wd }], c, 0.2); const zs = {};
for (const [A, B] of ci.hitPairs) { const za = zone(4, ix[A.t]), zb = zone(4, ix[B.t]); const k = [za, zb].sort().join(' × '); zs[k] = (zs[k] || 0) + 1; }
console.log('hand self pairs (含静止)', ci.pairs, zs);
