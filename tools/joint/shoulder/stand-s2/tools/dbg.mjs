import fs from 'node:fs'; import { writePNG } from '../lib/png.mjs';
const [f, out] = process.argv.slice(2); const m = fs.readFileSync(f); const NX = 3600, NY = 3280, S = 8; const w = NX / S, h = NY / S; const rgb = Buffer.alloc(w * h * 3);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) c += m[((NY - 1 - (y * S + j)) * NX) + x * S + i]; const v = 255 - Math.round(c / (S * S) * 255); rgb.fill(v, (y * w + x) * 3, (y * w + x) * 3 + 3); }
writePNG(out, w, h, rgb);
