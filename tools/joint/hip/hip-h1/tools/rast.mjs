// 诊断用 CPU 光栅化（仅自查，不交付）：node tools/rast.mjs <glb> <pose.json> <out.rgb> [zoom cx cy] ；HL=dumpjson 高亮顶点；VIEW=x,y,z 自定机位方向（看向左髋）
import fs from 'fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const o = JSON.parse(fs.readFileSync(process.argv[3]));
const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, o.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
const rp = new T.Vector3(0, 0.9633286653284275, 0.0082285); const piv = new T.Vector3().setFromMatrixPosition(W.leftThigh).add(rp);
let eye = new T.Vector3(...o.c.p), tgt = new T.Vector3(...o.c.t); const zoom = +(process.argv[5] || 1), ocx = +(process.argv[6] || 0), ocy = +(process.argv[7] || 0);
if (process.env.VIEW) { const d = new T.Vector3(...process.env.VIEW.split(",").map(Number)).normalize(); if (process.env.VLOC) d.applyQuaternion(new T.Quaternion().setFromRotationMatrix(W.pelvis)); tgt = piv.clone(); eye = piv.clone().addScaledVector(d, 1.2); }
const cam = new T.PerspectiveCamera(o.c.f || 32, 1, 0.01, 100); cam.position.copy(eye); if (process.env.VLOC) cam.up.set(0,1,0).applyQuaternion(new T.Quaternion().setFromRotationMatrix(W.pelvis)); cam.lookAt(tgt); cam.updateMatrixWorld(); const VM = cam.matrixWorldInverse;
const Wd = 640, Ht = 640, f = (Ht / 2) / Math.tan(((o.c.f || 32) / 2) * Math.PI / 180) * zoom;
const zb = new Float64Array(Wd * Ht).fill(Infinity), img = new Float32Array(Wd * Ht * 3);
const col = { 0: [0.98, 0.8, 0.6], 1: [0.3, 0.45, 0.9], 2: [0.5, 0.45, 0.28], 3: [0.9, 0.9, 0.9], 4: [0.98, 0.8, 0.6] };
const hl = new Set(); if (process.env.HL) for (const [pi, i] of JSON.parse(fs.readFileSync(process.env.HL))) hl.add(pi * 1e6 + i);
const Ld = new T.Vector3(0.3, 0.5, 0.8).normalize(); const v = new T.Vector3();
const pr = (pt) => { v.copy(pt).applyMatrix4(VM); return [Wd / 2 + f * v.x / -v.z - ocx * f, Ht / 2 - f * v.y / -v.z + ocy * f, -v.z]; };
for (const pi of [0, 1, 2, 3, 4]) { const Y = out[pi], I = M.P[pi].idx.arr; const n = Y.length / 3; const S = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { const s = pr(new T.Vector3(Y[3*i], Y[3*i+1], Y[3*i+2]).add(rp)); S[3*i] = s[0]; S[3*i+1] = s[1]; S[3*i+2] = s[2]; }
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2];
    const e1 = [S[3*b]-S[3*a], S[3*b+1]-S[3*a+1]], e2 = [S[3*c]-S[3*a], S[3*c+1]-S[3*a+1]];
    const A = new T.Vector3(Y[3*a], Y[3*a+1], Y[3*a+2]), B = new T.Vector3(Y[3*b], Y[3*b+1], Y[3*b+2]), C = new T.Vector3(Y[3*c], Y[3*c+1], Y[3*c+2]);
    const nn = B.clone().sub(A).cross(C.clone().sub(A)).normalize().transformDirection(VM); const sh = 0.3 + 0.7 * Math.abs(nn.dot(Ld));
    const h = hl.has(pi * 1e6 + a) || hl.has(pi * 1e6 + b) || hl.has(pi * 1e6 + c); const cc = h ? [1, 0.15, 0.15] : col[pi];
    const xs = [S[3*a], S[3*b], S[3*c]], ys = [S[3*a+1], S[3*b+1], S[3*c+1]], zs = [S[3*a+2], S[3*b+2], S[3*c+2]];
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(Wd - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(Ht - 1, Math.ceil(Math.max(...ys)));
    const d = (ys[1]-ys[2])*(xs[0]-xs[2]) + (xs[2]-xs[1])*(ys[0]-ys[2]); if (Math.abs(d) < 1e-12) continue;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) { const gx = px + 0.5, gy = py + 0.5;
      const l0 = ((ys[1]-ys[2])*(gx-xs[2]) + (xs[2]-xs[1])*(gy-ys[2])) / d, l1 = ((ys[2]-ys[0])*(gx-xs[2]) + (xs[0]-xs[2])*(gy-ys[2])) / d, l2 = 1 - l0 - l1;
      if (l0 < 0 || l1 < 0 || l2 < 0) continue; const z = l0*zs[0] + l1*zs[1] + l2*zs[2]; const k = py * Wd + px; if (z >= zb[k]) continue; zb[k] = z; img[3*k] = cc[0]*sh; img[3*k+1] = cc[1]*sh; img[3*k+2] = cc[2]*sh; } } }
const buf = Buffer.alloc(Wd * Ht * 3);
for (let py = 0; py < Ht; py++) for (let px = 0; px < Wd; px++) { const k = py * Wd + px; let c = isFinite(zb[k]) ? [img[3*k], img[3*k+1], img[3*k+2]] : [0.92, 0.9, 0.85];
  if (px > 0 && py > 0 && px < Wd - 1 && py < Ht - 1) { const z = q => isFinite(zb[q]) ? zb[q] : 1e3; const g = Math.max(Math.abs(z(k+1) - z(k-1)), Math.abs(z(k+Wd) - z(k-Wd))); if (g > 0.03) c = [0.05, 0.05, 0.05]; }
  for (let j = 0; j < 3; j++) buf[3*k+j] = Math.max(0, Math.min(255, Math.round(c[j] * 255))); }
const pp = pr(piv); fs.writeFileSync(process.argv[4], buf); console.log('pivot screen', pp.map(x => x.toFixed(0)).join(','));
