import fs from 'node:fs'; import { loadModel } from '../lib/rig.mjs';
const [glb, ...tags] = process.argv.slice(2); const M = await loadModel(glb); const rd = t => new Float32Array(fs.readFileSync(`out/${t}.bin`).buffer.slice(0));
const F = tags.map(rd); const NI = Object.fromEntries(M.R.names.map((n, i) => [n, i])); const chain = [NI.leftShoulderBlend1, NI.leftShoulderBlend2, NI.leftShoulderBlend3, NI.leftUpperArm];
const UA = M.restW.leftUpperArm, d0 = M.restW.leftForearm.clone().sub(UA).normalize();
const pi = +(process.env.PI || 1); const p = M.P[pi]; let base = 0; for (let k = 0; k < pi; k++) base += M.P[k].pos.n;
const rows = [];
for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (!(x > 0.11 && x < 0.26 && y > 1.18 && y < 1.42 && Math.abs(z) < 0.02)) continue;
  let s = 0, wt = 0; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; const k = chain.indexOf(p.J.arr[4*i+c]); if (k >= 0) s += w * (k + 1) / 4; wt += w; }
  const u = [x - UA.x, y - UA.y, z - UA.z]; const r = Math.hypot(...u); const phi = Math.acos((u[0]*d0.x+u[1]*d0.y+u[2]*d0.z)/r)*180/Math.PI;
  const j = 3 * (base + i); rows.push([x, y, z, r, phi, s / wt, ...F.map(f => [f[j], f[j+1]])]); }
rows.sort((a, b) => b[1] - a[1]); let last = 9;
for (const r of rows) { if (last - r[1] < 0.008) continue; last = r[1]; console.log(r.slice(0, 6).map(v => v.toFixed(3)).join(' '), '|', r.slice(6).map(([a, b]) => `${a.toFixed(3)},${b.toFixed(3)}`).join('  ')); }
