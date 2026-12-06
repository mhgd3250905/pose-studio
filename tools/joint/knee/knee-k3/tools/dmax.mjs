// corrKX 每槽最大位移（mm）与非零顶点数
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const X = M.XG.find(x => x.k === 'corrKX');
X.cfg.targets.forEach((t, k) => { const d = X.D[2][k]; let mx = 0, nz = 0; for (let i = 0; i < d.length / 3; i++) { const l = Math.hypot(d[3*i], d[3*i+1], d[3*i+2]); if (l > 0) nz++; mx = Math.max(mx, l); } console.log(t.name, 'max', (mx * 1000).toFixed(3), 'mm nz', nz); });
