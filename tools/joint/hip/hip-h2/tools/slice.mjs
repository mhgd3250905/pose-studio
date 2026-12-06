// 矢状切片（仅自查）：node tools/slice.mjs <out.png> <poses> <id> <x0> <glb>...  —— 平面 x = x0 截裤子(棕)/衬衫(蓝) 的线段，翻面(Fl 口径)红；每模型一格，y-z 平面，1 px = 1 mm，中心 = 左髋枢轴
import fs from 'fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { writePNG } from '../lib/png.mjs';
WA.on = true; WA.mode = 'sepa';
const [OUT, PF, ID, X0, ...G] = process.argv.slice(2); const x0 = +X0; const o = JSON.parse(fs.readFileSync(PF)).find(p => p.id === ID); const S = 400; const img = Buffer.alloc(S * G.length * S * 3, 235);
const fn = (X, ix, t) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; };
for (let gi = 0; gi < G.length; gi++) { const M = await loadModel(G[gi]); const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, o.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] });
  const Sm = M.R.names.map((nm, b) => W[nm].clone().multiply(M.ibm[b])); const c = new T.Vector3().setFromMatrixPosition(W.leftThigh); const vv = new T.Vector3();
  const put = (z, y, col) => { const px = Math.round(S / 2 + (z - c.z) * 1000 * 0.9), py = Math.round(S / 2 - (y - c.y) * 1000 * 0.9); for (const [dx, dy] of [[0,0],[1,0],[0,1]]) { const X = px + dx, Y = py + dy; if (X < 0 || Y < 0 || X >= S || Y >= S) continue; const k = (Y * S * G.length + gi * S + X) * 3; img[k] = col[0]; img[k+1] = col[1]; img[k+2] = col[2]; } };
  for (const pi of [1, 2]) { const p = M.P[pi], ix = p.idx.arr, X = out[pi]; for (let t = 0; t < ix.length; t += 3) { const vs = [ix[t], ix[t+1], ix[t+2]]; const d = vs.map(a => X[3*a] - x0); if ((d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] < 0 && d[1] < 0 && d[2] < 0)) continue;
    const rn = fn(p.X, ix, t); const a0 = vs[0]; let nx = 0, ny = 0, nz = 0; for (let q = 0; q < 4; q++) { const w = p.W.arr[4*a0+q]; if (!w) continue; vv.set(...rn).transformDirection(Sm[p.J.arr[4*a0+q]]); nx += w*vv.x; ny += w*vv.y; nz += w*vv.z; } const f = fn(X, ix, t); const flip = nx*f[0]+ny*f[1]+nz*f[2] < 0;
    const pts = []; for (let e = 0; e < 3; e++) { const a = vs[e], b = vs[(e+1)%3], da = d[e], db = d[(e+1)%3]; if ((da > 0) === (db > 0)) continue; const k = da / (da - db); pts.push([X[3*a+1] + k*(X[3*b+1]-X[3*a+1]), X[3*a+2] + k*(X[3*b+2]-X[3*a+2])]); }
    if (pts.length < 2) continue; const col = flip ? [220, 20, 20] : pi === 1 ? [40, 70, 200] : [120, 90, 40]; for (let s = 0; s <= 12; s++) { const u = s / 12; put(pts[0][1] + u * (pts[1][1] - pts[0][1]), pts[0][0] + u * (pts[1][0] - pts[0][0]), col); } } }
  put(c.z, c.y, [0, 160, 0]); }
writePNG(OUT, S * G.length, S, img);
