// 躯干残留（st1 门控区）姿势：侧屈/屈伸 + 扭转组合，各带对照（扭转 = 0）
import fs from 'node:fs'; import { eul } from './joints.mjs';
const P = []; const qa = q => [q.x, q.y, q.z, q.w].map(v => +v.toFixed(6));
const add = (id, o, grade) => { const q = {}; for (const [k, e] of Object.entries(o)) q[k] = qa(eul(...e)); P.push({ id, set: 'TW', A: grade, q }); };
for (const [tag, s] of [['', 1], ['m', -1]]) {
  add(`LAT-SL20${tag}`, { spineLower: [0, 0, 20 * s] }, 'ref'); add(`LAT-SL20-Y8${tag}`, { spineLower: [0, 8 * s, 20 * s] }, 'phys');
  add(`LAT-SL20-Y8o${tag}`, { spineLower: [0, -8 * s, 20 * s] }, 'phys');
  add(`LAT-SL10-Y8${tag}`, { spineLower: [0, 8 * s, 10 * s] }, 'phys'); add(`LAT-SL10${tag}`, { spineLower: [0, 0, 10 * s] }, 'ref');
  add(`LAT-ALL${tag}`, { spineLower: [0, 0, 20 * s], spineUpper: [0, 0, 12 * s], torso: [0, 0, 8 * s] }, 'ref');
  add(`LAT-ALL-Y${tag}`, { spineLower: [0, 8 * s, 20 * s], spineUpper: [0, 15 * s, 12 * s], torso: [0, 25 * s, 8 * s] }, 'phys');
  add(`LAT-ALL-Y8L${tag}`, { spineLower: [0, 8 * s, 20 * s], spineUpper: [0, 0, 12 * s], torso: [0, 0, 8 * s] }, 'phys');
  add(`LAT-OLD${tag}`, { spineLower: [0, 0, 25 * s], spineUpper: [0, 0, 20 * s], torso: [0, 0, 20 * s] }, 'ref');
  add(`LAT-OLD-Y${tag}`, { spineLower: [0, 30 * s, 25 * s], spineUpper: [0, 30 * s, 20 * s], torso: [0, 25 * s, 20 * s] }, 'old');
  add(`LAT-OLD-YL${tag}`, { spineLower: [0, 30 * s, 25 * s] }, 'old'); add(`LAT-SL25${tag}`, { spineLower: [0, 0, 25 * s] }, 'ref');
  add(`ROT-SL8${tag}`, { spineLower: [0, 8 * s, 0] }, 'phys');
}
add('FLX-ALL', { spineLower: [50, 0, 0], spineUpper: [25, 0, 0], torso: [15, 0, 0] }, 'ref');
add('FLX-ALL-Y', { spineLower: [50, 8, 0], spineUpper: [25, 15, 0], torso: [15, 25, 0] }, 'phys');
add('FLX-SL50-Y8', { spineLower: [50, 8, 0] }, 'phys'); add('FLX-SL50', { spineLower: [50, 0, 0] }, 'ref');
add('EXT-ALL', { spineLower: [-25, 0, 0], spineUpper: [-12, 0, 0], torso: [-8, 0, 0] }, 'ref');
add('EXT-ALL-Y', { spineLower: [-25, 8, 0], spineUpper: [-12, 15, 0], torso: [-8, 25, 0] }, 'phys');
add('FLX-SL20-Y30', { spineLower: [20, 30, 0] }, 'old'); add('FLX-SL20', { spineLower: [20, 0, 0] }, 'ref');
P.unshift({ id: 'REST', set: 'TW', q: {} });
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
