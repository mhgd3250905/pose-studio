// 姿势蒙皮：位置 + 页面法线（lib/skinx.mjs）。usage: WA=1 WAMODE=sepa node tools/posen.mjs <glb> <pose.json> <out-prefix> → .bin / .nbin
import fs from 'node:fs'; import { loadModel, T } from '../lib/rig.mjs'; import { poseFull } from '../lib/skinx.mjs';
const [F0, PF, OP] = process.argv.slice(2); const M = await loadModel(F0);
let P = JSON.parse(fs.readFileSync(PF, 'utf8')); if (P.frames) P = P.frames[0];
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v).normalize();
const r = poseFull(M, L, P.p || [0, 0.9633286653284275, 0.0082285]); fs.writeFileSync(OP + '.bin', Buffer.from(r.F.buffer)); fs.writeFileSync(OP + '.nbin', Buffer.from(r.PN.buffer)); console.log(OP, 'ok');
