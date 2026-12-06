// 列出姿势的上臂 (θ, φ, ψ)：node tools/angles.mjs <glb> <poses.json...>
import fs from 'node:fs'; import { loadModel, T } from '../lib/rig.mjs'; import { armSTP } from '../site/jointcorr-shoulder.js';
const [glb, ...files] = process.argv.slice(2); const M = await loadModel(glb); const SD = { left: 1, right: -1 }; const I = {};
for (const s of ['left', 'right']) { const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize(); I[s] = { d0: d0.toArray(), r0: new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(SD[s], 0, 0)).toArray() }; }
const out = {};
for (const f of files) { let L = JSON.parse(fs.readFileSync(f, 'utf8')); if (!Array.isArray(L)) L = [{ id: f.split('/').pop(), ...L }];
  for (const p of L) { const P = p.frames ? p.frames[0] : p; if (!P.q) continue; out[p.id] = {}; for (const s of ['left', 'right']) { const q = P.q[s + 'UpperArm']; if (q) out[p.id][s] = armSTP(q, I[s].d0, SD[s], I[s].r0).map(v => +v.toFixed(1)); } } }
console.log(JSON.stringify({ I, out }));
