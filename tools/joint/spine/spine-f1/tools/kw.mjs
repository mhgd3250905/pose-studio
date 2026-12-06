import fs from 'node:fs'; import { corrWeightsSP, eulerXYZ } from '../site/jointcorr-spine.js'; import { readGlb } from '../lib/glb.mjs';
const g = await readGlb(process.argv[2]); const C = g.json.extras.jointFix.corrSL; const P = JSON.parse(fs.readFileSync(process.argv[3]));
for (const p of P) { if (!p.q || !p.q.spineLower) continue; const w = corrWeightsSP(C, p.q); const e = eulerXYZ(p.q.spineLower);
  const leg = Object.entries(p.q).filter(([k]) => /UpperLeg|Thigh/i.test(k)).map(([k, q]) => k + ':' + (2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180 / Math.PI).toFixed(0));
  console.log(p.id, e.map(x => x.toFixed(1)).join(','), leg.join(' '), C.targets.map((t, i) => w[i] > 1e-3 ? t.name + '=' + w[i].toFixed(2) : '').filter(Boolean).join(' ')); }
