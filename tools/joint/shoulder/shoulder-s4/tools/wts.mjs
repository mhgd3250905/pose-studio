// corrSF 权重：node tools/wts.mjs <glb> <poses.json>... → 每集合非零权重姿势与最大权重
import fs from 'node:fs'; import { readGlb } from '../lib/glb.mjs'; import { corrWeightsS } from '../site/jointcorr-shoulder.js';
const [g, ...pfs] = process.argv.slice(2); const C = (await readGlb(g)).json.extras.jointFix.corrSF;
for (const pf of pfs) { const P = (j => Array.isArray(j) ? j : [{ id: 'STAND', ...j }])(JSON.parse(fs.readFileSync(pf, 'utf8'))); const nz = []; for (const p of P) { const w = corrWeightsS(C, p.q || {}); const m = Math.max(...w); if (m > 0) nz.push(`${p.id}:${w.map(x => x.toFixed(3)).join('/')}`); }
  console.log(pf.split('/').pop(), P.length, '非零', nz.length, nz.join(' ')); }
