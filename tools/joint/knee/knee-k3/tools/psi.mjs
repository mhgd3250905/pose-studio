import { T } from '../lib/rig.mjs'; import fs from 'node:fs';
import { kneeEP } from '../site/jointcorr-knee.js';
const P = JSON.parse(fs.readFileSync('out/poses-k3.json')); const a = [0.002, -0.998, -0.062];
const a0 = JSON.parse(fs.readFileSync('build/base-1ec689a1.glb').subarray(20, 20 + fs.readFileSync('build/base-1ec689a1.glb').readUInt32LE(12)).toString()).extras.jointFix.corrK.sides.left.a;
console.log('a', a0); const row = {};
for (const p of P) { if (!p.A.knee || p.A.hip) continue; const [e, ps] = kneeEP(p.q.leftShin, a0); (row[p.A.knee] ||= []).push(`${p.A.rot}:${e.toFixed(1)}/${(-ps).toFixed(1)}`); }
for (const [k, v] of Object.entries(row)) console.log(k, v.join('  '));
