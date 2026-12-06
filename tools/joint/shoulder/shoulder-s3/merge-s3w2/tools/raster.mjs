// CPU 卡通两阶着色栅格（只用于找暗斑，非页面像素）：node tools/raster.mjs <glb> <tag> [views=sideR,backR,back,top]
//   开哥交叉姿势；位置 = rig skinAll（同页面 morph 驱动）；法线 = 底法线 + Σ w·ΔN（所有带 NORMAL 的修正槽，按页面同一权重函数）经每顶点 LBS/DQS 线性映射，逐像素插值后归一化；
//   光 = toon-r6 uLight 视空间 (-0.45,0.75,0.55)，nl < 0.10 为暗阶。相机 = shots.mjs 同式（yaw/pitch/dist/tgt，fov 35）。输出 qa/raster/<tag>-<view>.png
import fs from 'node:fs'; import { loadModel, skinAll, skinMats, T, WA } from '../lib/rig.mjs'; import { acc } from '../lib/glb.mjs'; import { writePNG } from '../lib/png.mjs';
import { corrWeights, corrWeightsE } from '../site/jointcorr.js'; import { corrWeightsK } from '../site/jointcorr-knee.js'; import { corrWeightsA } from '../site/jointcorr-hipabd.js'; import { corrWeightsS } from '../site/jointcorr-shoulder.js'; import { corrWeightsS3, corrWeightsP } from '../site/jointcorr-scap.js';
WA.on = true; WA.mode = 'sepa';
const [F, TAG, VA] = process.argv.slice(2); const M = await loadModel(F); const g = M.g; const PRIMS = [0, 1, 2]; const COL = { 0: [250, 220, 200], 1: [64, 112, 220], 2: [40, 44, 64] };
const code = JSON.parse(fs.readFileSync(process.env.POSE || `${process.env.PS_JOINT}/audit-a1/out/pose-crossarm-raw.json`, 'utf8').trim().split('\n').pop()); const PEL = [0, 0.9633286653284275, 0.0082285];
const L = {}; for (const [k, v] of Object.entries(code.q)) L[k] = new T.Quaternion(...v).normalize(); const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w];
const readS = ai => { const a = g.json.accessors[ai]; const o = new Float64Array(a.count * 3); if (a.bufferView != null) o.set(acc(g, ai).arr); if (a.sparse) { const s = a.sparse; const iv = g.views[s.indices.bufferView], vv = g.views[s.values.bufferView];
  const I = new Uint32Array(iv.buffer.slice(iv.byteOffset, iv.byteOffset + 4 * s.count)), V = new Float32Array(vv.buffer.slice(vv.byteOffset, vv.byteOffset + 12 * s.count)); for (let j = 0; j < s.count; j++) for (let c = 0; c < 3; c++) o[3 * I[j] + c] += V[3 * j + c]; } return o; };
const jf = M.jf; const GR = [['corr', corrWeights], ['corrE', corrWeightsE], ['corrK', corrWeightsK], ['corrA', corrWeightsA], ['corrS', corrWeightsS], ['corrS3', corrWeightsS3], ['corrP', corrWeightsP]];
const A = skinAll(M, L, PEL, { mask: M.dqsMask, prims: PRIMS }); const S = skinMats(M, A.W, null);
const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
const NW = {}; let nsl = 0;
for (const pi of PRIMS) { const p = M.P[pi]; const pr = g.json.meshes[0].primitives[pi]; const NB = Float64Array.from(acc(g, pr.attributes.NORMAL).arr);
  for (const [k, fn] of GR) { const C = jf[k]; if (!C) continue; const ps = C.prims || [C.prim]; if (!ps.includes(pi)) continue; const w = fn(C, Q); w.forEach((wk, j) => { if (!wk) return; const t = pr.targets[(C.offset || 0) + j]; if (t?.NORMAL == null || process.env.NONORM || (process.env.NOGRP || '').split(',').includes(k)) return; nsl++; const D = readS(t.NORMAL); for (let q = 0; q < NB.length; q++) NB[q] += wk * D[q]; }); }
  const n = p.pos.n, o = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(pi, i) : 0; if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const q = Sq[p.J.arr[4*i+cc]]; sc = q.s; if (!ref) ref = q.q; const sg = (ref.x*q.q.x+ref.y*q.q.y+ref.z*q.q.z+ref.w*q.q.w) < 0 ? -w : w; b[0] += sg*q.q.x; b[1] += sg*q.q.y; b[2] += sg*q.q.z; b[3] += sg*q.q.w; }
      const l2 = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l2, b[1]/l2, b[2]/l2, b[3]/l2)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]]; for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
    const v = new T.Vector3(NB[3*i], NB[3*i+1], NB[3*i+2]).applyMatrix3(new T.Matrix3().fromArray(e)).normalize(); o[3*i] = v.x; o[3*i+1] = v.y; o[3*i+2] = v.z; }
  NW[pi] = o; }
const VIEWS = { sideR: [-90, 0, 1.3, [0, 1.25, 0]], backR: [200, 0, 1.1, [-0.12, 1.28, 0]], back: [180, 0, 1.5, [0, 1.25, 0]], top: [180, 70, 1.3, [0, 1.3, 0]], sideRf: [-60, 0, 1.2, [-0.1, 1.25, 0]] };
const W = 280, H = 350; fs.mkdirSync('qa/raster', { recursive: true });
for (const vn of (VA || 'sideR,backR,back,top').split(',')) { const [yaw, pit, dist, tg] = VIEWS[vn]; const r = yaw * Math.PI / 180, e = pit * Math.PI / 180; const tgt = new T.Vector3(...tg);
  const eye = tgt.clone().add(new T.Vector3(Math.sin(r) * Math.cos(e), Math.sin(e), Math.cos(r) * Math.cos(e)).multiplyScalar(dist)); const cam = new T.PerspectiveCamera(35, W / H, 0.05, 50); cam.position.copy(eye); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const Lv = new T.Vector3(-0.45, 0.75, 0.55).normalize().transformDirection(cam.matrixWorld); const pm = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const zb = new Float64Array(W * H).fill(Infinity), img = Buffer.alloc(W * H * 3, 240); const v = new T.Vector3();
  for (const pi of PRIMS) { const p = M.P[pi], X = A.out[pi], N = NW[pi], ix = p.idx.arr; const n = p.pos.n; const sx = new Float64Array(n), sy = new Float64Array(n), sz = new Float64Array(n);
    for (let i = 0; i < n; i++) { v.set(X[3*i], X[3*i+1], X[3*i+2]).applyMatrix4(pm); sx[i] = (v.x + 1) / 2 * W; sy[i] = (1 - v.y) / 2 * H; sz[i] = v.z; }
    for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2]; const ar = (sx[b]-sx[a])*(sy[c]-sy[a]) - (sx[c]-sx[a])*(sy[b]-sy[a]); if (Math.abs(ar) < 1e-12) continue;
      const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c]))), x1 = Math.min(W - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c]))), y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c]))), y1 = Math.min(H - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5; const w0 = ((sx[b]-px)*(sy[c]-py) - (sx[c]-px)*(sy[b]-py)) / ar, w1 = ((sx[c]-px)*(sy[a]-py) - (sx[a]-px)*(sy[c]-py)) / ar, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * sz[a] + w1 * sz[b] + w2 * sz[c]; const k = y * W + x; if (z >= zb[k]) continue; zb[k] = z;
        let nx = w0*N[3*a] + w1*N[3*b] + w2*N[3*c], ny = w0*N[3*a+1] + w1*N[3*b+1] + w2*N[3*c+1], nz = w0*N[3*a+2] + w1*N[3*b+2] + w2*N[3*c+2]; const l = Math.hypot(nx, ny, nz) || 1; const nl = (nx * Lv.x + ny * Lv.y + nz * Lv.z) / l;
        const f = nl < -0.42 ? 0.55 : nl < 0.10 ? 0.72 : 1; const C = COL[pi]; img[3*k] = C[0] * f; img[3*k+1] = C[1] * f; img[3*k+2] = C[2] * f; } } }
  writePNG(`qa/raster/${TAG}-${vn}.png`, W, H, img); }
console.log(TAG, 'normal slots', nsl);
