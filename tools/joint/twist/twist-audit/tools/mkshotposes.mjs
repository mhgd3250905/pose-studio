import fs from 'node:fs'; import { eul } from './joints.mjs';
const qa = q => [q.x, q.y, q.z, q.w].map(v => +v.toFixed(6)); const P = [];
const add = (id, o) => { const q = {}; for (const [k, e] of Object.entries(o)) q[k] = qa(eul(...e)); P.push({ id, q }); };
add('n30', { neck: [0, 30, 0] }); add('n45', { neck: [0, 45, 0] }); add('n60', { neck: [0, 60, 0] }); add('n-45', { neck: [0, -45, 0] }); add('n45h-15', { neck: [0, 45, 0], head: [0, -15, 0] });
add('h45-same', { head: [0, 45, 0] }); add('n45-nod15-same', { neck: [0, 45, 0], head: [15, 0, 0] }); add('n45h45-same', { neck: [0, 45, 0], head: [0, 45, 0] });
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
