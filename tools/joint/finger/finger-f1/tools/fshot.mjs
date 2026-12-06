// CPU 光栅出图（正交，平面 Lambert；背面=洋红，便于看翻面/穿透），只用于体检截图，不是页面像素。
// node tools/fshot.mjs <glb> <poses.json> <ids,逗号> <out-dir> [views] [side L|R|LR] [half m] [glb2 → 左右拼 base|cand]
// 视角：palm(掌心) back(手背) thumb(拇指侧) pinky(小指侧) tip(指尖朝向) front(模型正面) side(本侧) 3q
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
import { writePNG } from '../lib/png.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, ids, od, vs = 'palm,back,thumb,tip', sd = 'L', hs = '0.11', mf2] = process.argv.slice(2);
const poses = Object.fromEntries(JSON.parse(fs.readFileSync(pf, 'utf8')).map(p => [p.id, p]));
const Ms = [await loadModel(mf)]; if (mf2) Ms.push(await loadModel(mf2));
const PR = [0, 1, 2, 3, 4, 5, 6, 7]; const COL = { 0: [236, 200, 176], 1: [70, 110, 210], 2: [50, 54, 74], 3: [230, 230, 230], 4: [246, 214, 190], 5: [90, 90, 90], 6: [90, 90, 90], 7: [90, 90, 90] };
const half = +hs, RES = half / 260, N = 520; fs.mkdirSync(od, { recursive: true });
function render(M, P, s, view) {
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v).normalize();
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633286653284275, 0.0082285], { mask: M.dqsMask, prims: PR });
  const hb = s === 'L' ? 'leftHand' : 'rightHand'; const Hm = W[hb]; const R3 = new T.Matrix4().extractRotation(Hm);
  const sg = s === 'L' ? 1 : -1; const c = new T.Vector3(sg * 0.065, -0.005, 0.0).applyMatrix4(R3).add(new T.Vector3().setFromMatrixPosition(Hm));
  // 手局部轴（静止：+x 指向指尖(左)，-y 掌心朝下（T 字掌心朝下），z 前=拇指侧）
  const ax = v => new T.Vector3(...v).applyMatrix4(R3).normalize();
  const D = { palm: ax([0, -1, 0]), back: ax([0, 1, 0]), thumb: ax([0, 0, 1]), pinky: ax([0, 0, -1]), tip: ax([sg, 0, 0]), front: new T.Vector3(0, 0, 1), side: new T.Vector3(sg, 0, 0), '3q': new T.Vector3(sg * 0.7, 0.3, 0.65).normalize(), top: new T.Vector3(0, 1, 0) }[view];
  const dir = D.clone(); // 相机在 c + dir 方向看向 c
  let up = Math.abs(dir.y) > 0.9 ? new T.Vector3(0, 0, -1) : new T.Vector3(0, 1, 0); if (['palm', 'back'].includes(view)) up = ax([0, 0, 1]); if (view === 'tip') up = ax([0, 1, 0]);
  const u = up.clone().cross(dir).normalize(), w = dir.clone().cross(u).normalize();
  const zb = new Float64Array(N * N).fill(-Infinity), img = Buffer.alloc(N * N * 3, 245); const Lt = dir.clone().multiplyScalar(0.8).add(w.clone().multiplyScalar(0.5)).add(u.clone().multiplyScalar(-0.3)).normalize();
  for (const pi of PR) { const X = out[pi]; const I = M.P[pi].idx.arr; const n = X.length / 3; const sx = new Float64Array(n), sy = new Float64Array(n), sz = new Float64Array(n);
    for (let i = 0; i < n; i++) { const x = X[3 * i] - c.x, y = X[3 * i + 1] - c.y, z = X[3 * i + 2] - c.z; sx[i] = (x * u.x + y * u.y + z * u.z + half) / RES; sy[i] = (half - (x * w.x + y * w.y + z * w.z)) / RES; sz[i] = x * dir.x + y * dir.y + z * dir.z; }
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], cc = I[t + 2]; const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[cc]))), x1 = Math.min(N - 1, Math.ceil(Math.max(sx[a], sx[b], sx[cc]))); if (x0 > x1) continue;
      const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[cc]))), y1 = Math.min(N - 1, Math.ceil(Math.max(sy[a], sy[b], sy[cc]))); if (y0 > y1) continue;
      const A2 = (sx[b] - sx[a]) * (sy[cc] - sy[a]) - (sy[b] - sy[a]) * (sx[cc] - sx[a]); if (Math.abs(A2) < 1e-12) continue;
      const e1 = [X[3 * b] - X[3 * a], X[3 * b + 1] - X[3 * a + 1], X[3 * b + 2] - X[3 * a + 2]], e2 = [X[3 * cc] - X[3 * a], X[3 * cc + 1] - X[3 * a + 1], X[3 * cc + 2] - X[3 * a + 2]];
      const nn = new T.Vector3(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]).normalize(); const front = nn.dot(dir) > 0;
      const sh = Math.max(0, nn.dot(Lt)); const col = front ? COL[pi].map(v => Math.round(v * (0.42 + 0.58 * sh))) : [220, 0, 200];
      const sgn = A2 > 0 ? 1 : -1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5;
        const w0 = sgn * ((sx[cc] - sx[b]) * (py - sy[b]) - (sy[cc] - sy[b]) * (px - sx[b])), w1 = sgn * ((sx[a] - sx[cc]) * (py - sy[cc]) - (sy[a] - sy[cc]) * (px - sx[cc])), w2 = sgn * ((sx[b] - sx[a]) * (py - sy[a]) - (sy[b] - sy[a]) * (px - sx[a]));
        if (w0 < 0 || w1 < 0 || w2 < 0) continue; const z = (w0 * sz[a] + w1 * sz[b] + w2 * sz[cc]) / (w0 + w1 + w2); const k = y * N + x; if (z > zb[k]) { zb[k] = z; img[3 * k] = col[0]; img[3 * k + 1] = col[1]; img[3 * k + 2] = col[2]; } } } }
  // 轮廓线：深度跳变 > 6 mm 描黑
  const o = Buffer.from(img); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const k = y * N + x; const z = zb[k]; for (const d of [1, N]) { const z2 = zb[k + d]; if ((z === -Infinity) !== (z2 === -Infinity) || (isFinite(z) && isFinite(z2) && Math.abs(z - z2) > 0.006)) { o[3 * k] = o[3 * k + 1] = o[3 * k + 2] = 20; } } }
  return o; }
const files = [];
for (const id of ids.split(',')) { const P = poses[id]; if (!P) { console.log('no pose', id); continue; }
  for (const s of sd === 'LR' ? ['L', 'R'] : [sd]) { const views = vs.split(','); const cols = views.length, rows = Ms.length; const Wd = N * cols, Hd = N * rows; const big = Buffer.alloc(Wd * Hd * 3, 255);
    Ms.forEach((M, mi) => views.forEach((v, vi) => { const im = render(M, P, s, v); for (let y = 0; y < N; y++) im.copy(big, ((mi * N + y) * Wd + vi * N) * 3, y * N * 3, (y + 1) * N * 3); }));
    const f = `${od}/${id}-${s}.png`; writePNG(f, Wd, Hd, big); files.push(f); } }
console.log(files.join('\n'));
