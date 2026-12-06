import fs from 'node:fs'; import { readGlb } from '../lib/glb.mjs'; import { armSTP } from '../site/jointcorr-shoulder.js';
const g = await readGlb(process.argv[2]); const C = g.json.extras.jointFix.corrS; const P = JSON.parse(fs.readFileSync(process.argv[3]));
for (const p of P) { if (!p.q.leftUpperArm) continue; const o = ['left', 'right'].map(s => armSTP(p.q[C.sides[s].src] || [0,0,0,1], C.sides[s].d0, C.sides[s].side, C.sides[s].r0).map(x => x.toFixed(1)).join('/')); console.log(p.id, o.join('  ')); }
