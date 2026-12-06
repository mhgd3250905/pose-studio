// 统计 corrSL/corrST 各槽非零项的 |D| 分布（决定稀疏阈值）
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const bins = [0.05, 0.15, 0.3, 0.5, 1, 2, 5, 1e9]; 
for (const X of M.XG.filter(x => x.k === 'corrSL' || x.k === 'corrST')) { const h = {}; let tot = 0;
  for (const pi of X.cfg.prims) for (const d of X.D[pi]) for (let i = 0; i < d.length / 3; i++) { const m = Math.hypot(d[3*i], d[3*i+1], d[3*i+2]) * 1000; if (!m) continue; tot++; const b = bins.find(b => m < b); h[pi + ':<' + b] = (h[pi + ':<' + b] || 0) + 1; }
  console.log(X.k, 'slots', X.cfg.targets.length, 'entries', tot, JSON.stringify(h)); }
