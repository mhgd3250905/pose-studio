// 腰侧外轮廓尖点（只栅格化躯干：衬衫去袖 + 裤子，手臂不挡）。usage: node tools/wcont.mjs <topo.glb> <yaw> <tag...>（读 out/<tag>.bin/.json）
// 指标同 tools/contour.mjs（0.5 mm 重采样、σ=1 mm、K=10 mm 窗转角、E=去 50 mm 趋势）；区域 waist = y∈[Y0,Y1]（默认 1.00–1.22，含下摆台阶与侧腰鼓包）
import fs from 'node:fs';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
const [topo, yawS, ...tags] = process.argv.slice(2); const yaw = +yawS * Math.PI / 180;
const g = await readGlb(topo); const P = meshData(g); const Rg = rig(g); const CNT = P.map(p => p.pos.n);
const keepT = [1, 2].map(pi => { const X = restPos(Rg, P[pi]), I = P[pi].idx.arr, k = []; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; if (pi === 1 && Math.max(Math.abs(X[3*a]), Math.abs(X[3*b]), Math.abs(X[3*c])) > 0.19) continue; if (Math.min(X[3*a+1], X[3*b+1], X[3*c+1]) > 1.32) continue; k.push(a, b, c); } return k; });
const RES = 0.00025, X0 = -0.40, X1 = 0.40, Y0 = 0.85, Y1 = 1.32; const NX = Math.round((X1 - X0) / RES), NY = Math.round((Y1 - Y0) / RES);
const RY0 = +(process.env.RY0 || 1.00), RY1 = +(process.env.RY1 || 1.22);
function raster(F) { const m = new Uint8Array(NX * NY); const cy = Math.cos(yaw), sy = Math.sin(yaw); const base = [CNT[0], CNT[0] + CNT[1]];
  [1, 2].forEach((pi, q) => { const I = keepT[q], o = base[q]; for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t+1], I[t+2]].map(k => { const j = o + k; return [((F[3*j] * cy + F[3*j+2] * sy) - X0) / RES, (F[3*j+1] - Y0) / RES]; });
    const [[ax, ay], [bx, by], [cx, cy2]] = v; let x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(NX - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy2))), y1 = Math.min(NY - 1, Math.ceil(Math.max(ay, by, cy2)));
    if (x0 > x1 || y0 > y1) continue; const A = (bx - ax) * (cy2 - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-12) continue; const s = A > 0 ? 1 : -1;
    for (let y = y0; y <= y1; y++) { const yc = y + 0.5; for (let x = x0; x <= x1; x++) { const xc = x + 0.5; const w0 = s * ((bx - ax) * (yc - ay) - (by - ay) * (xc - ax)), w1 = s * ((cx - bx) * (yc - by) - (cy2 - by) * (xc - bx)), w2 = s * ((ax - cx) * (yc - cy2) - (ay - cy2) * (xc - cx)); if (w0 >= 0 && w1 >= 0 && w2 >= 0) m[y * NX + x] = 1; } } } });
  return m; }
function metrics(pts, convexSign, filt) { // pts 有序折线；convexSign 使「外凸」为 +
  if (pts.length < 10) return null; const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  const ds = 0.0005, N = Math.floor(L[L.length-1] / ds); if (N < 40) return null; const Q = []; let k = 0; for (let s = 0; s <= N; s++) { const S = s * ds; while (k < L.length - 2 && L[k+1] < S) k++; const f = (S - L[k]) / ((L[k+1] - L[k]) || 1); Q.push([pts[k][0] + f * (pts[k+1][0]-pts[k][0]), pts[k][1] + f * (pts[k+1][1]-pts[k][1])]); }
  const sig = 2, W = 6, ker = []; for (let i = -W; i <= W; i++) ker.push(Math.exp(-i*i/(2*sig*sig))); const ks = ker.reduce((a, b) => a + b);
  const S = Q.map((_, i) => { let x = 0, y = 0; for (let j = -W; j <= W; j++) { const q = Q[Math.min(Q.length-1, Math.max(0, i+j))]; x += q[0]*ker[j+W]; y += q[1]*ker[j+W]; } return [x/ks, y/ks]; });
  const th = []; for (let i = 0; i < S.length - 1; i++) th.push(Math.atan2(S[i+1][1]-S[i][1], S[i+1][0]-S[i][0])); for (let i = 1; i < th.length; i++) { while (th[i]-th[i-1] > Math.PI) th[i] -= 2*Math.PI; while (th[i]-th[i-1] < -Math.PI) th[i] += 2*Math.PI; }
  const h = 10, H = 50; let Kmax = 0, Emax = 0, Ecv = 0, Ecc = 0, iK = 0, iE = 0; const prof = [];
  for (let i = H; i < th.length - H; i++) { if (filt && !filt(S[i])) continue; const K = convexSign * (th[i+h] - th[i-h]) * 180 / Math.PI; const Kl = convexSign * (th[i+H] - th[i-H]) * 180 / Math.PI * (2*h) / (2*H); const E = K - Kl;
    if (Math.abs(K) > Math.abs(Kmax)) { Kmax = K; iK = i; } if (Math.abs(E) > Math.abs(Emax)) { Emax = E; iE = i; } if (E > Ecv) Ecv = E; if (E < Ecc) Ecc = E; if (i % 10 === 0) prof.push([+S[i][0].toFixed(4), +S[i][1].toFixed(4), +K.toFixed(1), +E.toFixed(1)]); }
  const r = v => +v.toFixed(2); return { len_mm: r(L[L.length-1]*1000), Kmax: r(Kmax), atK: S[iK]?.map(v=>+v.toFixed(4)), Emax: r(Emax), atE: S[iE]?.map(v=>+v.toFixed(4)), Ecvx: r(Ecv), Ecav: r(Ecc), prof }; }

const OUT = {};
for (const tag of tags) { const F = new Float32Array(fs.readFileSync(`out/${tag}.bin`).buffer.slice(0)); const m = raster(F); const res = {};
  for (const [side, sg] of [['L', 1], ['R', -1]]) { const pts = []; for (let j = NY - 1; j >= 0; j--) { const y = Y0 + (j + 0.5) * RES; if (y > RY1 + 0.03 || y < RY0 - 0.03) continue; const row = j * NX; let i = sg > 0 ? NX - 1 : 0; while (i >= 0 && i < NX && !m[row + i]) i -= sg; if (i < 0 || i >= NX) continue; pts.push([X0 + (i + (sg > 0 ? 1 : 0)) * RES, y]); }
    const vs = sg > 0 ? -1 : 1; const r = metrics(pts, vs, q => q[1] >= RY0 && q[1] <= RY1); res[side] = r ? { Kmax: r.Kmax, Emax: r.Emax, atE: r.atE, atK: r.atK, Ecvx: r.Ecvx, Ecav: r.Ecav, prof: process.env.PROF ? r.prof : undefined } : null; }
  OUT[tag] = res; }
console.log(JSON.stringify(OUT));
