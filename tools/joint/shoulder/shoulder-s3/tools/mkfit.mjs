import fs from 'node:fs'; import { T } from '../lib/rig.mjs';
const V = `${process.env.PS_JOINT}`; const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const qE = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
const fit = J(V + '/qa/jobs-final-c15.json').filter(j => j.pose || j.base).map(j => { const base = j.base ? J(V + '/wrist-wb/site/anim/' + j.base + '-v3r3.json') : null; const q = { ...(base ? base.frames[0].q : {}) }; for (const [k, v] of Object.entries(j.pose?.q || {})) q[k] = v; for (const [k, v] of Object.entries(j.pose?.e || {})) q[k] = qE(v); return { id: 'S-' + j.id, set: 'S', q, p: j.pose?.p || (base ? base.frames[0].p : [0, 0.96, 0]), A: { tags: [j.id] } }; });
fs.writeFileSync('out/poses-fit.json', JSON.stringify([{ id: 'REST', set: 'REST', q: {} }, ...fit.filter(f => /overhead|lateral|stand/.test(f.id))])); console.log(fit.map(f => f.id).join(' '));
