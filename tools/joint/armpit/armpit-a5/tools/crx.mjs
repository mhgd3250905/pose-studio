// 站姿整形后三角形压缩/翻转诊断（衬衫 prim1，对整形前姿势位置）：node tools/crx.mjs <before.bin> <after.bin> → 面积比 <0.25 数、法线翻转（点积<0）数、按 1 cm 格聚类
import fs from 'node:fs'; import { readGlb, meshData } from '../lib/glb.mjs';
const [a, b, rf] = process.argv.slice(2); const RS = rf ? new Float32Array(fs.readFileSync(rf).buffer.slice(0)) : null; let crN = 0, flN = 0; const crS = [0, 0]; const g = await readGlb('build/base.glb'); const P = meshData(g);
const A = new Float32Array(fs.readFileSync(a).buffer.slice(0)), B = new Float32Array(fs.readFileSync(b).buffer.slice(0));
let off = 0; const cl = {}; let nc = 0, nf = 0, n4 = 0;
for (const p of P) { if (p.pi === 1) { const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { const v = [off + I[t], off + I[t+1], off + I[t+2]];
  const fnm = X => { const u = [0,1,2].map(k => X[3*v[1]+k] - X[3*v[0]+k]), w = [0,1,2].map(k => X[3*v[2]+k] - X[3*v[0]+k]); return [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]]; };
  const fa = fnm(A), fb = fnm(B); const la = Math.hypot(...fa), lb = Math.hypot(...fb); if (!la) continue; const r = lb / la, d = (fa[0]*fb[0] + fa[1]*fb[1] + fa[2]*fb[2]) / (la * lb || 1);
  if (r < 0.25 || d < 0) { if (r < 0.25) nc++; if (d < 0) nf++; const k = [0,1,2].map(c => Math.round(A[3*v[0]+c] * 100)).join(','); cl[k] = (cl[k] || 0) + 1; } if (r < 0.4) n4++;
  if (RS) { const fr = fnm(RS); const lr = Math.hypot(...fr); if (lr && lb / lr < 0.25 && la / lr >= 0.25) { crN++; crS[A[3*v[0]] > 0 ? 0 : 1]++; } } } } off += p.pos.n; }
console.log('新增Cr L/R', crS.join('/'), '压缩<0.25', nc, '<0.4', n4, '翻转', nf, '聚类(cm)', JSON.stringify(Object.entries(cl).sort((x, y) => y[1] - x[1]).slice(0, 10)));
