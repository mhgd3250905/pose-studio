import { loadModel } from '../lib/rig.mjs';
for (const f of process.argv.slice(2)) { const M = await loadModel(f); console.log(f.split('/').slice(-3).join('/'), M.P.map(p=>p.pos.n).join(','), M.R.names.length, M.jf? Object.keys(M.jf).join(' '):'-'); }
