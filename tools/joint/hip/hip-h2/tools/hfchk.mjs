// corrHF 自检：缝点（衬衫同位的裤子顶点）上全部槽 delta 最大值；站姿/静止权重；node tools/hfchk.mjs <glb>
import { loadModel } from '../lib/rig.mjs'; import { corrWeights } from '../site/jointcorr.js';
const M = await loadModel(process.argv[2]); const X = M.XG.find(x => x.k === 'corrHF'); const p1 = M.P[1], p2 = M.P[2]; const m = new Map(); for (let i = 0; i < p1.pos.n; i++) m.set(`${Math.round(p1.X[3*i]*1e5)},${Math.round(p1.X[3*i+1]*1e5)},${Math.round(p1.X[3*i+2]*1e5)}`, i);
let mx = 0, ns = 0, ymax = 0; for (let j = 0; j < p2.pos.n; j++) { if (!m.has(`${Math.round(p2.X[3*j]*1e5)},${Math.round(p2.X[3*j+1]*1e5)},${Math.round(p2.X[3*j+2]*1e5)}`)) continue; ns++; for (const D of X.D[2]) mx = Math.max(mx, Math.abs(D[3*j]), Math.abs(D[3*j+1]), Math.abs(D[3*j+2])); }
for (const D of X.D[2]) for (let j = 0; j < p2.pos.n; j++) if (D[3*j] || D[3*j+1] || D[3*j+2]) ymax = Math.max(ymax, p2.X[3*j+1]);
console.log('缝点', ns, '个，corrHF 缝点 delta 最大', mx, '；有位移顶点静止 y 最大', ymax.toFixed(4), '；站姿权重', corrWeights(X.cfg, {}).reduce((a, b) => a + Math.abs(b), 0), '；槽', X.cfg.targets.length, 'offset', X.cfg.offset);
