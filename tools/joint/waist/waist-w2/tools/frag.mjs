// 描边碎线计数：ROI 内深色像素（描边色）连通域，按大小分：碎线 = 不接触 ROI 边、面积 < AMAX 的连通域
import { readPNG } from '../lib/pngdec.mjs';
const AMAX = 600; const ROI = { stand: { pitR: [140, 270, 270, 440], pitL: [430, 560, 270, 440], waistL: [430, 520, 470, 620], waistR: [180, 270, 470, 620] },
  stand25: { waistL25: [190, 300, 470, 640], waistR25: [430, 520, 470, 640] }, noise: { pitHang: [140, 260, 270, 430], shoulderUp: [460, 620, 190, 360], torsoSide: [400, 480, 330, 600] } };
const files = process.argv.slice(2); const res = {};
for (const f of files) { const I = readPNG(f); const kind = f.includes('stand-y-25') ? 'stand25' : f.includes('stand') ? 'stand' : 'noise'; if (!f.match(/y0|y25|y-25/)) continue; const r = {};
  for (const [k, [x0, x1, y0, y1]] of Object.entries(ROI[kind])) { const W = x1 - x0, H = y1 - y0; const dark = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = ((y + y0) * I.w + x + x0) * I.bpp; const R = I.px[o], G = I.px[o + 1], B = I.px[o + 2]; const L = 0.3 * R + 0.59 * G + 0.11 * B; dark[y * W + x] = L < 75 ? 1 : 0; }
    const lab = new Int32Array(W * H).fill(-1); let frag = 0, fragPx = 0, total = 0;
    for (let s = 0; s < W * H; s++) { if (!dark[s] || lab[s] >= 0) continue; const st = [s]; lab[s] = s; let n = 0, edge = false; while (st.length) { const q = st.pop(); n++; const x = q % W, y = (q / W) | 0; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const t = ny * W + nx; if (dark[t] && lab[t] < 0) { lab[t] = s; st.push(t); } } }
      total += n; if (!edge && n < AMAX && n >= 4) { frag++; fragPx += n; } }
    r[k] = { frag, fragPx, darkPx: total }; }
  res[f.split('/').pop().replace('.png', '')] = r; }
for (const [k, v] of Object.entries(res)) console.log(k.padEnd(22), Object.entries(v).map(([a, b]) => `${a} 碎${b.frag}/${b.fragPx}px 深${b.darkPx}`).join(' | '));
