// 页面法线 vs 几何法线（焊接、面积加权，皮肤+衬衫+其余图元）偏差，按区域统计
import fs from 'node:fs'; import { readGlb, meshData } from '../lib/glb.mjs';
const [topo, bin, nbin] = process.argv.slice(2); const g = await readGlb(topo); const P = meshData(g);
const F = new Float32Array(fs.readFileSync(bin).buffer.slice(0)), N = new Float32Array(fs.readFileSync(nbin).buffer.slice(0));
const off = []; let n = 0; for (const p of P) { off.push(n); n += p.pos.n; }
const km = new Map(), wid = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(F[3*i]*1e5)},${Math.round(F[3*i+1]*1e5)},${Math.round(F[3*i+2]*1e5)}`; let id = km.get(k); if (id == null) { id = km.size; km.set(k, id); } wid[i] = id; }
const NW = new Float64Array(km.size * 3);
for (const p of P) { const I = p.idx.arr, o = off[p.pi]; if (p.pi > 4) continue; for (let t = 0; t < I.length; t += 3) { const a = o + I[t], b = o + I[t+1], c = o + I[t+2]; const u = [F[3*b]-F[3*a], F[3*b+1]-F[3*a+1], F[3*b+2]-F[3*a+2]], v = [F[3*c]-F[3*a], F[3*c+1]-F[3*a+1], F[3*c+2]-F[3*a+2]];
  const fn = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; for (const x of [a, b, c]) for (let k = 0; k < 3; k++) NW[3*wid[x]+k] += fn[k]; } }
const rows = [];
for (const pi of [0, 1]) for (let i = 0; i < P[pi].pos.n; i++) { const v = off[pi] + i, w = wid[v]; const gx = NW[3*w], gy = NW[3*w+1], gz = NW[3*w+2]; const l = Math.hypot(gx, gy, gz); if (!l) continue;
  const d = (gx*N[3*v] + gy*N[3*v+1] + gz*N[3*v+2]) / l; const ang = Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI; const x = F[3*v], y = F[3*v+1], z = F[3*v+2];
  rows.push([pi, i, x, y, z, ang]); }
const box = (r, cx) => Math.abs(r[2] - cx) < 0.06 && r[3] > 1.18 && r[3] < 1.36 && Math.abs(r[4]) < 0.08;
for (const [nm, cx] of [['L(+x)', 0.165], ['R(-x)', -0.165]]) { const R = rows.filter(r => box(r, cx)); const a = R.map(r => r[5]).sort((p, q) => p - q);
  console.log(nm, 'verts', R.length, 'ang p50', a[a.length >> 1]?.toFixed(1), 'p90', a[Math.floor(a.length * 0.9)]?.toFixed(1), 'max', a[a.length - 1]?.toFixed(1), '>10°', a.filter(x => x > 10).length, '>20°', a.filter(x => x > 20).length);
  const top = R.sort((p, q) => q[5] - p[5]).slice(0, 8); for (const r of top) console.log('  ', r[0], r[1], r.slice(2, 5).map(x => x.toFixed(3)).join(','), r[5].toFixed(1)); }
const all = rows.map(r => r[5]).sort((p, q) => p - q); console.log('whole skin+shirt p50', all[all.length >> 1].toFixed(1), 'p90', all[Math.floor(all.length * 0.9)].toFixed(1), 'p99', all[Math.floor(all.length * 0.99)].toFixed(1));
fs.writeFileSync(process.env.OUT || '/tmp/ndev.json', JSON.stringify(rows.filter(r => r[3] > 1.1 && r[3] < 1.45 && Math.abs(r[2]) > 0.08 && Math.abs(r[2]) < 0.26).map(r => r.map((x, k) => k < 2 ? x : +x.toFixed(4)))));
