// 诊断用 CPU 光栅（仅自查）：node tools/rq.mjs <out.png> <poses.json> <id> <view x,y,z> <dist> <glb>...  —— 各模型并排，看向左髋枢轴；裤子棕、衬衫蓝、翻面红
import fs from 'fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { writePNG } from '../lib/png.mjs';
WA.on = true; WA.mode = 'sepa';
const [OUT, PF, ID, VW, DIST, ...G] = process.argv.slice(2); const o = JSON.parse(fs.readFileSync(PF)).find(p => p.id === ID); const Wd = 420, Ht = 420; const all = Buffer.alloc(Wd * G.length * Ht * 3);
for (let gi = 0; gi < G.length; gi++) { const M = await loadModel(G[gi]); const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, o.p || [0, 0.9633, 0.0082], { mask: M.dqsMask }); const piv = new T.Vector3().setFromMatrixPosition(W[process.env.SIDE === 'right' ? 'rightThigh' : 'leftThigh']);
  const d = new T.Vector3(...VW.split(',').map(Number)).normalize(); const eye = piv.clone().addScaledVector(d, +DIST); const cam = new T.PerspectiveCamera(30, 1, 0.01, 100); cam.position.copy(eye); cam.lookAt(piv); cam.updateMatrixWorld(); const VM = cam.matrixWorldInverse;
  const f = (Ht / 2) / Math.tan(15 * Math.PI / 180); const zb = new Float64Array(Wd * Ht).fill(Infinity), img = new Float32Array(Wd * Ht * 3); const col = { 0: [0.98, 0.8, 0.6], 1: [0.35, 0.5, 0.9], 2: [0.6, 0.5, 0.3], 3: [0.9, 0.9, 0.9], 4: [0.98, 0.8, 0.6] };
  const Ld = new T.Vector3(0.3, 0.5, 0.8).normalize(); const v = new T.Vector3(); const pr = (x, y, z) => { v.set(x, y, z).applyMatrix4(VM); return [Wd / 2 + f * v.x / -v.z, Ht / 2 - f * v.y / -v.z, -v.z]; };
  for (const pi of [0, 1, 2, 3, 4]) { const Y = out[pi], I = M.P[pi].idx.arr; const n = Y.length / 3; const S = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const s = pr(Y[3*i], Y[3*i+1], Y[3*i+2]); S[3*i] = s[0]; S[3*i+1] = s[1]; S[3*i+2] = s[2]; }
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; const A = new T.Vector3(Y[3*a], Y[3*a+1], Y[3*a+2]), B = new T.Vector3(Y[3*b], Y[3*b+1], Y[3*b+2]), C = new T.Vector3(Y[3*c], Y[3*c+1], Y[3*c+2]);
      const nn = B.clone().sub(A).cross(C.clone().sub(A)).normalize().transformDirection(VM); const back = nn.z < 0; const sh = 0.25 + 0.75 * Math.max(0, nn.dot(Ld) * (back ? -1 : 1)); const cc = back ? [0.9, 0.1, 0.1] : col[pi];
      const xs = [S[3*a], S[3*b], S[3*c]], ys = [S[3*a+1], S[3*b+1], S[3*c+1]], zs = [S[3*a+2], S[3*b+2], S[3*c+2]];
      const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(Wd - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(Ht - 1, Math.ceil(Math.max(...ys)));
      const dd = (ys[1]-ys[2])*(xs[0]-xs[2]) + (xs[2]-xs[1])*(ys[0]-ys[2]); if (Math.abs(dd) < 1e-12) continue;
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) { const gx = px + 0.5, gy = py + 0.5; const l0 = ((ys[1]-ys[2])*(gx-xs[2]) + (xs[2]-xs[1])*(gy-ys[2])) / dd, l1 = ((ys[2]-ys[0])*(gx-xs[2]) + (xs[0]-xs[2])*(gy-ys[2])) / dd, l2 = 1 - l0 - l1;
        if (l0 < 0 || l1 < 0 || l2 < 0) continue; const z = l0*zs[0] + l1*zs[1] + l2*zs[2]; const k = py * Wd + px; if (z >= zb[k]) continue; zb[k] = z; img[3*k] = cc[0]*sh; img[3*k+1] = cc[1]*sh; img[3*k+2] = cc[2]*sh; } } }
  for (let py = 0; py < Ht; py++) for (let px = 0; px < Wd; px++) { const k = py * Wd + px; let c = isFinite(zb[k]) ? [img[3*k], img[3*k+1], img[3*k+2]] : [0.92, 0.9, 0.85];
    if (px > 0 && py > 0 && px < Wd - 1 && py < Ht - 1) { const z = q => isFinite(zb[q]) ? zb[q] : 1e3; const g = Math.max(Math.abs(z(k+1) - z(k-1)), Math.abs(z(k+Wd) - z(k-Wd))); if (g > 0.03) c = [0.05, 0.05, 0.05]; }
    const kk = (py * Wd * G.length + gi * Wd + px) * 3; for (let j = 0; j < 3; j++) all[kk + j] = Math.max(0, Math.min(255, Math.round(c[j] * 255))); } }
writePNG(OUT, Wd * G.length, Ht, all);
