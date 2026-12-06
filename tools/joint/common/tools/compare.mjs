// node compare.mjs out.json label=glb[:mode] ...   mode: lbs | auto(按 _DQS)
import fs from 'node:fs'; import { loadModel } from './rig.mjs'; import { prepare, analyze } from './metrics.mjs';
const [outF, ...vs] = process.argv.slice(2); const poses = JSON.parse(fs.readFileSync(`${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/qa/poses.json`, 'utf8'));
const res = {};
for (const v of vs) { const [label, spec] = v.split('='); const [glb, mode = 'auto'] = spec.split(':'); const M = await loadModel(glb); const S = prepare(M); const mask = mode === 'lbs' ? null : M.dqsMask;
  res[label] = {}; for (const ps of poses) { const { res: r } = analyze(M, S, ps, mask); res[label][ps.id] = r; } }
fs.writeFileSync(outF, JSON.stringify(res));
const labels = Object.keys(res); const sh = (r, k) => { const c = Object.values(r[k].crease); const area = r[k].worst ? r[k].worst.area * 100 : NaN; return `${area.toFixed(0).padStart(3)}% ${c.map(x => `${x.p999.toFixed(0).padStart(3)}/${String(x.n45).padStart(3)}/${String(x.flips).padStart(2)}`).join(' ')}`; };
for (const ps of poses) { console.log(ps.id.padEnd(30), labels.map(l => `[${l}] ` + ['lShoulder', 'rShoulder', 'lHip', 'rHip', 'lElbow', 'lKnee'].map(k => k + ' ' + sh(res[l][ps.id], k)).join(' | ')).join('\n' + ' '.repeat(31))); }
