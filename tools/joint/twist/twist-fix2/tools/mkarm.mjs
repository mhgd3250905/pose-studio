// 前臂旋前验收姿势集：node tools/mkarm.mjs <full.json> <ds.json>（左臂组合 + 右臂镜像；set W = 腕/肘四区）
import fs from 'node:fs'; import { T } from '../lib/rig.mjs';
const D = Math.PI / 180; const eul = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * D, y * D, z * D, 'XYZ'));
const AXF = new T.Vector3(0.9972, -0.0573, 0.0705).normalize(); const swTw = (sw, tw) => sw.clone().multiply(new T.Quaternion().setFromAxisAngle(AXF, tw * D));
const qa = q => [q.x, q.y, q.z, q.w].map(v => +v.toFixed(6)); const MIR = q => [q[0], -q[1], -q[2], q[3]];
const F = [], DS = []; const add = (id, qf, qh, ds) => { const q = { leftForearm: qa(qf) }; q.rightForearm = MIR(q.leftForearm); if (qh) { q.leftHand = qa(qh); q.rightHand = MIR(q.leftHand); } const P = { id, set: 'W', A: 'arm', q }; F.push(P); if (ds) DS.push(P); };
for (const p of [-90, -60, -30, 30, 60, 90]) for (const f of [0, 15, 30, 45, 90, 130]) for (const [hn, h] of [['', null], ['-hz60', eul(0, 0, 60)], ['-hz-60', eul(0, 0, -60)], ['-hx25', eul(25, 0, 0)], ['-hy40', eul(0, 40, 0)]]) {
  const ds = (Math.abs(p) === 90 || p === 60) && (f === 0 || f === 30 || f === 90) && (hn === '' || hn === '-hz60'); add(`W-f${f}-p${p}${hn}`, swTw(eul(0, -f, 0), p), h, ds); }
const REST = { id: 'REST', set: 'W', q: {} }; fs.writeFileSync(process.argv[2], JSON.stringify([REST, ...F])); fs.writeFileSync(process.argv[3], JSON.stringify([REST, ...DS])); console.log(F.length, DS.length);
