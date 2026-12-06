// 多版本轮廓叠加裁剪：node tools/ovl.mjs out.png x0 x1 y0 y1 scale(每像素米) tag:color ...（读 out/<tag>-y0.mask）
import fs from 'node:fs'; import { writePNG } from '../lib/png.mjs';
const [out, a, b, c, d, sc, ...L] = process.argv.slice(2); const [x0, x1, y0, y1, s] = [a, b, c, d, sc].map(Number); const NX = 3600, NY = 3280, RES = 0.00025, X0 = -0.45, Y0 = 0.80;
const w = Math.round((x1 - x0) / s), h = Math.round((y1 - y0) / s); const rgb = Buffer.alloc(w * h * 3, 255);
const COL = { r: [220, 30, 30], g: [20, 160, 40], b: [30, 60, 230], k: [0, 0, 0], o: [240, 140, 0], m: [200, 0, 200] };
for (const [k, e] of L.entries()) { const [tag, col] = e.split(':'); const m = fs.readFileSync(`out/${tag}.mask`); const C = COL[col];
  const get = (x, y) => { const i = Math.floor((x - X0) / RES), j = Math.floor((y - Y0) / RES); return i >= 0 && i < NX && j >= 0 && j < NY ? m[j * NX + i] : 0; };
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) { const x = x0 + (px + 0.5) * s, y = y1 - (py + 0.5) * s; const v = get(x, y);
    if (k === 0 && v) { const o = (py * w + px) * 3; rgb[o] = rgb[o + 1] = rgb[o + 2] = 225; }
    const e1 = get(x + s, y) !== v || get(x, y + s) !== v; if (e1) { const o = (py * w + px) * 3; rgb[o] = C[0]; rgb[o + 1] = C[1]; rgb[o + 2] = C[2]; } } }
writePNG(out, w, h, rgb);
