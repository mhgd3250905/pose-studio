// 腿部扭转验收姿势集：node tools/mkleg.mjs <out-full.json> <out-ds.json>（左腿组合 + 右腿镜像同组合；set LG = 膝/踝四区）
import fs from 'node:fs'; import { T } from '../lib/rig.mjs';
const D = Math.PI / 180; const eul = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * D, y * D, z * D, 'XYZ'));
const qa = q => [q.x, q.y, q.z, q.w].map(v => +v.toFixed(6)); const MIR = q => [q[0], -q[1], -q[2], q[3]];
const F = [], DS = []; const add = (id, sh, ft, ds) => { const q = {}; if (sh) { q.leftShin = qa(eul(...sh)); q.rightShin = MIR(q.leftShin); } q.leftFoot = qa(eul(...ft)); q.rightFoot = MIR(q.leftFoot); const P = { id, set: 'LG', A: 'leg', q }; F.push(P); if (ds) DS.push(P); };
for (const fy of [-30, -25, -15, 15, 25, 30]) for (const k of [0, 20, 35, 60, 90]) for (const fx of [-20, 0, 40]) for (const fz of [0, 20]) {
  const ds = (Math.abs(fy) === 25 || fy === 15) && (k === 0 || k === 35 || k === 90) && fz === 0; add(`LG-k${k}-fx${fx}-fy${fy}-fz${fz}`, k ? [k, 0, 0] : null, [fx, fy, fz], ds); }
for (const fy of [-25, 25]) for (const sy of [-10, 10]) for (const k of [0, 30]) add(`LG-k${k}-sy${sy}-fy${fy}`, [k, sy, 0], [0, fy, 0], true);
const REST = { id: 'REST', set: 'LG', q: {} }; fs.writeFileSync(process.argv[2], JSON.stringify([REST, ...F])); fs.writeFileSync(process.argv[3], JSON.stringify([REST, ...DS])); console.log(F.length, DS.length);
