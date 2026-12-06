// 区域顶点位移对比：node tools/disp.mjs <topo.glb> refTag tag...   区域按静止位置（左侧 x>0 与右侧镜像合并报告）
import fs from 'node:fs'; import { loadModel } from '../lib/rig.mjs';
const [topo, ref, ...tags] = process.argv.slice(2); const M = await loadModel(topo);
const UA = M.restW.leftUpperArm; const rd = t => new Float32Array(fs.readFileSync(`out/${t}.bin`).buffer.slice(0));
const REG = { shoulderTop: (x, y, z, pi) => pi <= 1 && Math.abs(x) > 0.08 && Math.abs(x) < UA.x + 0.06 && y > UA.y - 0.03,
  armpit: (x, y, z, pi) => pi <= 1 && Math.abs(Math.abs(x) - UA.x) < 0.06 && y < UA.y - 0.04 && y > UA.y - 0.14,
  sideChest: (x, y, z, pi) => pi <= 1 && Math.abs(x) > 0.10 && Math.abs(x) < UA.x - 0.01 && y < UA.y - 0.06 && y > 1.15,
  sideTorso: (x, y, z, pi) => (pi === 1 || pi === 2) && Math.abs(x) > 0.10 && y >= 0.93 && y <= 1.23 && Math.abs(x) < 0.2,
  waistband: (x, y, z, pi) => (pi === 1 || pi === 2) && y >= 0.96 && y <= 1.05 && Math.abs(x) < 0.2,
  upperArm: (x, y, z, pi) => pi <= 1 && Math.abs(x) > UA.x + 0.06 && Math.abs(x) < 0.42 && y > 1.25 };
const R = rd(ref); const res = {};
for (const t of tags) { const F = rd(t); const r = {}; for (const [k, f] of Object.entries(REG)) { let n = 0, s = 0, mx = 0, at = null; let base = 0;
    for (const p of M.P) { for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (!f(x, y, z, p.pi)) continue; const j = 3 * (base + i); const d = Math.hypot(F[j]-R[j], F[j+1]-R[j+1], F[j+2]-R[j+2]); n++; s += d; if (d > mx) { mx = d; at = [p.pi, i, +x.toFixed(3), +y.toFixed(3), +z.toFixed(3)]; } } base += p.pos.n; }
    r[k] = { n, mean_mm: +(s / n * 1000).toFixed(2), max_mm: +(mx * 1000).toFixed(1), at }; } res[t] = r; }
console.log(JSON.stringify(res, null, 0).replace(/\},"/g, '},\n"'));
