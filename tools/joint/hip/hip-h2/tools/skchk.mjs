import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); for (const pi of [0,1,2,3]) { const p = M.P[pi]; let c = 0, cb = 0; for (let i = 0; i < p.pos.n; i++) { const y = p.X[3*i+1]; if (y > 0.5 && y < 0.95) c++; if (y > 0.95 && y < 1.1) cb++; } console.log(pi, p.name, p.pos.n, 'y.5-.95', c, 'y.95-1.1', cb); }
