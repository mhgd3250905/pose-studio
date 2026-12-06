// 原型：指定姿势上精确求解 D 并统计残差、|D|
import { loadPair, solveD, diffMask } from '../lib/sptarget.mjs';
import { T } from '../lib/rig.mjs';
import fs from 'node:fs';
const P = await loadPair('site/model/coach-v6j.glb', `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
const poses = JSON.parse(fs.readFileSync('../audit-a1/out/poses-audit.json','utf8'));
const g1 = { 1: diffMask(P, 1, x => x[1] < 1.12), 2: diffMask(P, 2, x => x[1] < 1.12) }, g2 = { 1: diffMask(P, 1, x => x[1] > 1.1 && x[1] < 1.39) };
console.log('mask g1', g1[1].length, g1[2].length, 'g2', g2[1].length);
for (const id of (process.argv[2]||'SL-x25-y0-z0,SL-x25-y30-z0,ST-x35-y30-z20').split(',')) { const p = poses.find(q => q.id === id); const L = {}; for (const [k,v] of Object.entries(p.q)) L[k] = new T.Quaternion(...v);
  const t0 = Date.now(); const m = { 1: [...g1[1], ...g2[1]], 2: g1[2] }; const r = solveD(P, L, [0,0.9633,0.0082], m);
  let mx = 0; for (const pi in r.D) for (let j = 0; j < r.D[pi].length; j += 3) mx = Math.max(mx, Math.hypot(r.D[pi][j], r.D[pi][j+1], r.D[pi][j+2]));
  console.log(id, 'res mm', (r.res*1000).toFixed(3), 'maxD mm', (mx*1000).toFixed(1), (Date.now()-t0)+'ms'); }
