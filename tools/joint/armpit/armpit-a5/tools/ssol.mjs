// CPU 复现屏幕空间描边的「种子」判据（ssoutline.js SEED_FS 同式），用于定位腋顶小钩线的成因。
// usage: node tools/ssol.mjs <topo.glb> <pose.bin> <cam.json|yaw> <outPrefix> [roi x0,x1,y0,y1]
//   cam：{yaw,pitch,dist,tgt}（同 shots.mjs，fov 35，W560 H700）；深度 = 透视正确插值的视空间 z；法线 = 姿势后焊接面积加权顶点法线（逐像素插值）
//   输出 <out>.png（灰度着色 + 种子红点，ROI 框）、<out>.json（ROI 内种子数、各种子的三角形所属图元/顶点、分类：outer(邻居背景)/occl(切平面判据)/d2(二阶)）
import fs from 'node:fs'; import { readGlb, meshData } from '../lib/glb.mjs'; import { writePNG } from '../lib/png.mjs';
const [topo, binF, camA, outP, roiS] = process.argv.slice(2);
const g = await readGlb(topo); const P = meshData(g); const F = new Float32Array(fs.readFileSync(binF).buffer.slice(0));
const W = +(process.env.W || 560), H = +(process.env.H || 700), FOV = 35, PUSH = +(process.env.PUSH || 0.012);
let cam = camA.startsWith('m') ? { yaw: -(+camA.slice(1)), pitch: 0, dist: 0.75, tgt: [-0.16, 1.22, 0] } : isNaN(+camA) ? JSON.parse(fs.readFileSync(camA, 'utf8')) : { yaw: +camA, pitch: 0, dist: 0.75, tgt: [0.16, 1.22, 0] }; // m<yaw> = −x 侧镜像机位
const T = cam.tgt, ry = cam.yaw * Math.PI / 180, e = (cam.pitch || 0) * Math.PI / 180;
const C = [T[0] + Math.sin(ry) * Math.cos(e) * cam.dist, T[1] + Math.sin(e) * cam.dist, T[2] + Math.cos(ry) * Math.cos(e) * cam.dist];
// lookAt basis
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const zA = nrm(sub(C, T)), xA = nrm(cr([0, 1, 0], zA)), yA = cr(zA, xA);
const f = 1 / Math.tan(FOV * Math.PI / 360), asp = W / H;
const PRIMS = (process.env.PRIMS || '0,1,2,3,4,5,6,7').split(',').map(Number);
// global vertex offsets
const off = []; let n = 0; for (const p of P) { off.push(n); n += p.pos.n; }
// view-space positions
const V = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const d = [F[3 * i] - C[0], F[3 * i + 1] - C[1], F[3 * i + 2] - C[2]]; V[3 * i] = dot(d, xA); V[3 * i + 1] = dot(d, yA); V[3 * i + 2] = dot(d, zA); }
// welded normals (view space)
const key = i => `${Math.round(F[3 * i] * 1e5)},${Math.round(F[3 * i + 1] * 1e5)},${Math.round(F[3 * i + 2] * 1e5)}`; const wid = new Int32Array(n); const km = new Map();
for (let i = 0; i < n; i++) { const k = key(i); let id = km.get(k); if (id == null) { id = km.size; km.set(k, id); } wid[i] = id; }
const NW = new Float64Array(km.size * 3);
for (const pi of PRIMS) { const I = P[pi].idx.arr, o = off[pi]; for (let t = 0; t < I.length; t += 3) { const a = o + I[t], b = o + I[t + 1], c = o + I[t + 2];
  const u = [V[3 * b] - V[3 * a], V[3 * b + 1] - V[3 * a + 1], V[3 * b + 2] - V[3 * a + 2]], v = [V[3 * c] - V[3 * a], V[3 * c + 1] - V[3 * a + 1], V[3 * c + 2] - V[3 * a + 2]]; const fn = cr(u, v);
  for (const x of [a, b, c]) for (let k = 0; k < 3; k++) NW[3 * wid[x] + k] += fn[k]; } }
// 页面法线（NBIN=<.nbin>）：转到视空间
let PN = null; if (process.env.NBIN) { const NN = new Float32Array(fs.readFileSync(process.env.NBIN).buffer.slice(0)); PN = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const d = [NN[3 * i], NN[3 * i + 1], NN[3 * i + 2]]; PN[3 * i] = dot(d, xA); PN[3 * i + 1] = dot(d, yA); PN[3 * i + 2] = dot(d, zA); } }
// raster: depth (view z, negative), normal, tri id
const Z = new Float64Array(W * H).fill(-Infinity), NB = new Float32Array(W * H * 3), TID = new Int32Array(W * H).fill(-1), PID = new Int8Array(W * H).fill(-1);
const sx = new Float64Array(n), sy = new Float64Array(n), iw = new Float64Array(n);
for (let i = 0; i < n; i++) { const z = V[3 * i + 2]; const w = -z; iw[i] = 1 / w; sx[i] = (V[3 * i] * f / asp / w + 1) / 2 * W; sy[i] = (1 - V[3 * i + 1] * f / w) / 2 * H; }
const triV = []; let tg = 0;
for (const pi of PRIMS) { const I = P[pi].idx.arr, o = off[pi]; for (let t = 0; t < I.length; t += 3, tg++) { const a = o + I[t], b = o + I[t + 1], c = o + I[t + 2]; triV[tg] = [a, b, c, pi];
  if (V[3 * a + 2] > -0.05 || V[3 * b + 2] > -0.05 || V[3 * c + 2] > -0.05) continue;
  const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c];
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  if (x0 > x1 || y0 > y1) continue; const A = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-12) continue;
  for (let y = y0; y <= y1; y++) { const yc = y + 0.5; for (let x = x0; x <= x1; x++) { const xc = x + 0.5;
    const l0 = ((bx - xc) * (cy - yc) - (by - yc) * (cx - xc)) / A, l1 = ((cx - xc) * (ay - yc) - (cy - yc) * (ax - xc)) / A, l2 = 1 - l0 - l1;
    if (l0 < 0 || l1 < 0 || l2 < 0) continue; const iwp = l0 * iw[a] + l1 * iw[b] + l2 * iw[c]; const z = -1 / iwp; const p = y * W + x; if (z <= Z[p]) continue;
    Z[p] = z; TID[p] = tg; PID[p] = pi; const pa = l0 * iw[a] / iwp, pb = l1 * iw[b] / iwp, pc = l2 * iw[c] / iwp;
    let nx = 0, ny = 0, nz = 0; for (const [vv, ww] of [[a, pa], [b, pb], [c, pc]]) { if (PN) { nx += ww * PN[3 * vv]; ny += ww * PN[3 * vv + 1]; nz += ww * PN[3 * vv + 2]; } else { nx += ww * NW[3 * wid[vv]]; ny += ww * NW[3 * wid[vv] + 1]; nz += ww * NW[3 * wid[vv] + 2]; } }
    const l = Math.hypot(nx, ny, nz) || 1; NB[3 * p] = nx / l; NB[3 * p + 1] = ny / l; NB[3 * p + 2] = nz / l; } } } }
// view position of pixel center at depth z: x = (ndcx*asp/f)*(-z)
const vp = (x, y, z) => [((x + 0.5) / W * 2 - 1) * asp / f * -z, (1 - (y + 0.5) / H * 2) / f * -z, z];
const ROI = roiS ? roiS.split(',').map(Number) : [0, W, 0, H];
const seeds = []; const SM = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x; if (Z[q] === -Infinity) continue;
  const Pq = vp(x, y, Z[q]); let Nq = [NB[3 * q], NB[3 * q + 1], NB[3 * q + 2]]; if (Nq[2] < 0) Nq = Nq.map(v => -v); // G 缓冲背面翻转（近似）
  const thr = PUSH * (-Pq[2] / 4.95); let kind = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nxp = x + dx, nyp = y + dy; if (nxp < 0 || nyp < 0 || nxp >= W || nyp >= H) { kind = 1; break; } const nn = nyp * W + nxp; if (Z[nn] === -Infinity) { kind = 1; break; }
    const Pn = vp(nxp, nyp, Z[nn]); const dir = vp(nxp, nyp, -1); // 视线方向（过原点）
    const den = dot(Nq, dir); let gap = 0; if (Math.abs(den) > 1e-6) { const t = dot(Nq, Pq) / den; gap = (dir[2] * t) - Pn[2]; }
    const direct = Pq[2] - Pn[2]; const ox = x - dx, oy = y - dy; let dq2 = 0; if (ox >= 0 && oy >= 0 && ox < W && oy < H && Z[oy * W + ox] > -Infinity) dq2 = Math.max(0, Z[oy * W + ox] - Pq[2]);
    if (direct > thr && ((Nq[2] > 0.35 && gap > thr) || direct - dq2 > thr)) { kind = (Nq[2] > 0.35 && gap > thr) ? 2 : 3; break; } }
  if (kind) { SM[q] = kind; if (x >= ROI[0] && x < ROI[1] && y >= ROI[2] && y < ROI[3]) { const [a, b, c, pi] = triV[TID[q]]; seeds.push([x, y, kind, pi, a, b, c, +Z[q].toFixed(5)]); } } }
// image: lambert gray + seeds red (outer = dark red)
const img = Buffer.alloc(W * H * 3); for (let p = 0; p < W * H; p++) { if (Z[p] === -Infinity) { img[3 * p] = 245; img[3 * p + 1] = 240; img[3 * p + 2] = 230; continue; }
  const lv = [-0.45, 0.75, 0.55], ll = Math.hypot(...lv); const nl = (lv[0] * NB[3 * p] + lv[1] * NB[3 * p + 1] + lv[2] * NB[3 * p + 2]) / ll; const base = PID[p] === 1 ? [64, 112, 220] : PID[p] === 0 || PID[p] === 4 ? [250, 220, 200] : [60, 64, 90];
  const s = nl < -0.42 ? 0.55 : nl < 0.10 ? 0.72 : 1; // 卡通分阶（同 shoulder-s3 raster.mjs）
  for (let k = 0; k < 3; k++) img[3 * p + k] = Math.min(255, base[k] * s);
  if (SM[p]) { img[3 * p] = SM[p] === 1 ? 120 : 255; img[3 * p + 1] = SM[p] === 3 ? 200 : 0; img[3 * p + 2] = 0; } }
for (let x = ROI[0]; x < ROI[1]; x++) for (const y of [ROI[2], ROI[3] - 1]) if (y >= 0 && y < H && x < W) { const p = y * W + x; img[3 * p] = 0; img[3 * p + 1] = 160; img[3 * p + 2] = 0; }
for (let y = ROI[2]; y < ROI[3]; y++) for (const x of [ROI[0], ROI[1] - 1]) if (x >= 0 && x < W && y < H) { const p = y * W + x; img[3 * p] = 0; img[3 * p + 1] = 160; img[3 * p + 2] = 0; }
writePNG(outP + '.png', W, H, img);
const byK = [0, 0, 0, 0]; for (const s of seeds) byK[s[2]]++;
fs.writeFileSync(outP + '.json', JSON.stringify({ cam, roi: ROI, nSeeds: seeds.length, byKind: { outer: byK[1], occl: byK[2], d2: byK[3] }, seeds }));
console.log(outP, 'roi seeds', seeds.length, JSON.stringify({ outer: byK[1], occl: byK[2], d2: byK[3] }));
if (process.env.PROF) { for (const y of process.env.PROF.split(',').map(Number)) { let s = `y${y}:`; for (let x = +(process.env.PX0||245); x <= +(process.env.PX1||315); x += +(process.env.PXS||2)) { const p = y * W + x; s += Z[p] === -Infinity ? '   bg' : ((-Z[p] - 0.6) * 1000).toFixed(0).padStart(4) + (SM[p] ? '*' : ' '); } console.log(s); }
  for (const y of process.env.PROF.split(',').map(Number)) { let s = `n${y}:`; for (let x = +(process.env.PX0||245); x <= +(process.env.PX1||315); x += +(process.env.PXS||2)) { const p = y * W + x; s += Z[p] === -Infinity ? '   bg' : (NB[3*p+2]*100).toFixed(0).padStart(4) + (PID[p]===1?'s':PID[p]===0?'k':'o'); } console.log(s); } }
