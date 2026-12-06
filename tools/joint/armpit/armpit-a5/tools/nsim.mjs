// 模拟：腋区页面法线 → 平滑几何法线（世界空间混合），输出新的 .nbin 供 ssol 看效果
// usage: node tools/nsim.mjs <topo> <bin> <nbin> <out.nbin> [R0=0.05 R1=0.09 IT=3 CX=0.17 CY=1.27 CZ=0.0]
import fs from 'node:fs'; import { readGlb, meshData } from '../lib/glb.mjs';
const [topo, bin, nbin, outN] = process.argv.slice(2); const E = k => +(process.env[k]); const R0 = E('R0') || 0.05, R1 = E('R1') || 0.09, IT = isNaN(E('IT')) ? 3 : E('IT'), CX = E('CX') || 0.17, CY = E('CY') || 1.27, CZ = E('CZ') || 0, SY = E('SY') || 1;
const g = await readGlb(topo); const P = meshData(g); const F = new Float32Array(fs.readFileSync(bin).buffer.slice(0)), N = new Float32Array(fs.readFileSync(nbin).buffer.slice(0));
const off = []; let n = 0; for (const p of P) { off.push(n); n += p.pos.n; }
const km = new Map(), wid = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(F[3*i]*1e5)},${Math.round(F[3*i+1]*1e5)},${Math.round(F[3*i+2]*1e5)}`; let id = km.get(k); if (id == null) { id = km.size; km.set(k, id); } wid[i] = id; }
const U = km.size; const NW = new Float64Array(U * 3); const nb = Array.from({ length: U }, () => new Set());
for (const p of P) { if (p.pi > 4) continue; const I = p.idx.arr, o = off[p.pi]; for (let t = 0; t < I.length; t += 3) { const a = o + I[t], b = o + I[t+1], c = o + I[t+2]; const u = [F[3*b]-F[3*a], F[3*b+1]-F[3*a+1], F[3*b+2]-F[3*a+2]], v = [F[3*c]-F[3*a], F[3*c+1]-F[3*a+1], F[3*c+2]-F[3*a+2]];
  const fn = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; for (const x of [a, b, c]) for (let k = 0; k < 3; k++) NW[3*wid[x]+k] += fn[k];
  const A = wid[a], B = wid[b], C = wid[c]; nb[A].add(B).add(C); nb[B].add(A).add(C); nb[C].add(A).add(B); } }
for (let u = 0; u < U; u++) { const l = Math.hypot(NW[3*u], NW[3*u+1], NW[3*u+2]) || 1; for (let k = 0; k < 3; k++) NW[3*u+k] /= l; }
let S = NW; for (let it = 0; it < IT; it++) { const S2 = new Float64Array(U * 3); for (let u = 0; u < U; u++) { let x = S[3*u], y = S[3*u+1], z = S[3*u+2]; for (const v of nb[u]) { x += S[3*v]; y += S[3*v+1]; z += S[3*v+2]; } const l = Math.hypot(x, y, z) || 1; S2[3*u] = x/l; S2[3*u+1] = y/l; S2[3*u+2] = z/l; } S = S2; }
const sst = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const O = Float32Array.from(N); let cnt = 0;
for (const pi of [0, 1]) for (let i = 0; i < P[pi].pos.n; i++) { const v = off[pi] + i; const x = F[3*v], y = F[3*v+1], z = F[3*v+2];
  let wmax = 0; for (const sg of [1, -1]) { const d = Math.hypot(x - sg * CX, (y - CY) / SY, z - CZ); wmax = Math.max(wmax, 1 - sst((d - R0) / (R1 - R0))); }
  if (!wmax) continue; cnt++; const u = wid[v]; let a = (1 - wmax) * N[3*v] + wmax * S[3*u], b = (1 - wmax) * N[3*v+1] + wmax * S[3*u+1], c = (1 - wmax) * N[3*v+2] + wmax * S[3*u+2]; const l = Math.hypot(a, b, c) || 1; O[3*v] = a/l; O[3*v+1] = b/l; O[3*v+2] = c/l; }
fs.writeFileSync(outN, Buffer.from(O.buffer)); console.log('changed verts', cnt);
