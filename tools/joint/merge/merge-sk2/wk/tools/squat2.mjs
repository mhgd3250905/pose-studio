// K2 深蹲/深屈远区测量（只测）：每侧裤子 prim2
//  Xcalf = 裤腿下段（静止膝枢轴下 >15 cm）×大腿/臀部（膝枢轴上 >12 cm）三角形相交对（同 K1 squat.mjs 定义）；
//  Xmid = 裤腿 膝下 >5 cm × 膝上 >5 cm 的相交对（含 K1 修正区外沿 5–17 cm，扣静止已相交）；
//  sec = 截面凸包面积/静止：大腿 s=0.3/0.4/0.5/0.6（离膝 0.7·Lt…0.4·Lt）、小腿 s=0.4/0.5/0.6/0.7（只取该段静止三角形）；secMin = 其最小。
// node tools/squat2.mjs <glb> <poses.json> <out.json>
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [MF, PF, OF] = process.argv.slice(2); const M = await loadModel(MF); const poses = JSON.parse(fs.readFileSync(PF, 'utf8'));
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
const p = M.P[2]; const n = p.pos.n; const SG = { left: 1, right: -1 };
function hull2(pts) { if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
  const lo = [], up = []; for (const q of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], q) <= 0) lo.pop(); lo.push(q); } for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], q) <= 0) up.pop(); up.push(q); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
function section(Y, ix, p0, nrm, r) { const nn = new T.Vector3(...nrm).normalize(); const u = new T.Vector3(1, 0, 0); if (Math.abs(nn.dot(u)) > 0.9) u.set(0, 1, 0); u.sub(nn.clone().multiplyScalar(nn.dot(u))).normalize(); const w = nn.clone().cross(u);
  const pts = []; const d = i => (Y[3*i]-p0[0])*nn.x + (Y[3*i+1]-p0[1])*nn.y + (Y[3*i+2]-p0[2])*nn.z;
  for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t+1], ix[t+2]], sv = v.map(d); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
    for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e+1)%3], sa = sv[e], sb = sv[(e+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb);
      const x = Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0[0], y = Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0[1], z = Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0[2]; if (x*x + y*y + z*z > r*r) continue; pts.push([x*u.x + y*u.y + z*u.z, x*w.x + y*w.y + z*w.z]); } }
  return hull2(pts); }
const SEG = {}; const I = p.idx.arr;
for (const s of ['left', 'right']) { const sg = SG[s]; const K = M.restW[s + 'Shin']; const g = new Int8Array(n), gm = new Int8Array(n);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1]; if (x * sg <= 0) continue; if (y > K.y + 0.12) g[i] = 2; else if (y < K.y - 0.15) g[i] = 1; if (y > K.y + 0.05) gm[i] = 2; else if (y < K.y - 0.05) gm[i] = 1; }
  const tri = (G, want) => { const o = []; for (let t = 0; t < I.length; t += 3) { const a = G[I[t]]; if (a && a === G[I[t+1]] && a === G[I[t+2]] && (!want || a === want)) o.push(I[t], I[t+1], I[t+2]); } return Uint32Array.from(o); };
  const Wd = Int32Array.from({ length: n }, (_, i) => i);
  SEG[s] = { far: tri(g), mid: tri(gm), th: tri(gm, 2), sh: tri(gm, 1), g, gm, Wd }; }
const ST = process.env.ST ? JSON.parse(process.env.ST) : { th: [0.3, 0.4, 0.5, 0.6, 0.7], sh: [0.3, 0.4, 0.5, 0.6, 0.7] }; const RTH = +(process.env.RTH || 0.11), RSH = +(process.env.RSH || 0.09);
const grpPairs = (X, ix, G, Wd, c, R) => { const ci = countIsect([{ X, ix, Wd }], c, R); let k = 0; const keys = []; for (const [A, B] of ci.hitPairs) { if (G[ix[A.t]] !== G[ix[B.t]]) { k++; keys.push(A.t < B.t ? A.t * 1e7 + B.t : B.t * 1e7 + A.t); } } return { k, keys }; };
const pos = (W, nm) => new T.Vector3().setFromMatrixPosition(W[nm]);
function meas(out, W) { const Y = out[2]; const r = {};
  for (const s of ['left', 'right']) { const S = SEG[s]; const c = pos(W, s + 'Shin').toArray();
    const far = grpPairs(Y, S.far, S.g, S.Wd, c, 0.6), mid = grpPairs(Y, S.mid, S.gm, S.Wd, c, 0.6);
    const A = pos(W, s + 'Thigh'), B = pos(W, s + 'Shin'), D = pos(W, s + 'Foot'); const up = B.clone().sub(A), dn = D.clone().sub(B); const lu = up.length(), ld = dn.length(); up.normalize(); dn.normalize();
    const sec = [...ST.th.map(st => section(Y, S.th, A.clone().addScaledVector(up, st * lu).toArray(), up.toArray(), RTH)), ...ST.sh.map(st => section(Y, S.sh, B.clone().addScaledVector(dn, st * ld).toArray(), dn.toArray(), RSH))];
    r[s[0].toUpperCase()] = { Xcalf: far.k, Xmid: mid.k, midKeys: mid.keys, sec }; } return r; }
const res = {}; let REF = null, REST0 = null;
for (const P of [poses.find(q => q.id === 'REST'), ...poses.filter(q => q.id !== 'REST')]) { if (memAvail() < 2000) { console.log('停：可用内存 <2GB'); break; }
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] }); const r = meas(out, W);
  if (P.id === 'REST') { REF = { L: r.L.sec, R: r.R.sec }; REST0 = { L: new Set(r.L.midKeys), R: new Set(r.R.midKeys) }; }
  for (const S of ['L', 'R']) { r[S].Xmid = r[S].midKeys.filter(k => !REST0[S].has(k)).length; delete r[S].midKeys; r[S].sec = r[S].sec.map((v, i) => +(v / REF[S][i]).toFixed(4)); r[S].secMin = Math.min(...r[S].sec); }
  r.A = P.A; res[P.id] = r; }
fs.writeFileSync(OF, JSON.stringify(res)); console.log('squat2', MF.split('/').pop(), Object.keys(res).length);
