// 颈自身扭转 / 颈头混合扭转姿势集 nkyaw3（nt2 验收用）；格式同 neck-yaw poses-*.json
import fs from 'node:fs'; import { eul } from './joints.mjs';
const qa = q => [q.x, q.y, q.z, q.w].map(v => +v.toFixed(6)); const P = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
const inl = (n, h) => Math.abs(n[1]) <= 45 && n[0] <= 40 && n[0] >= -40 && Math.abs(n[2]) <= 35 && Math.abs(h[1]) <= 45 && h[0] <= 15 && h[0] >= -25 && Math.abs(h[2]) <= 10;
const add = (n, h) => { const id = `Y3-n${n.join('_')}-h${h.join('_')}`; const q = {}; if (n.some(v => v)) q.neck = qa(eul(...n)); if (h.some(v => v)) q.head = qa(eul(...h)); P.push({ id, q, A: { inLim: inl(n, h), tag: 'y3' }, set: 'N' }); };
for (const s of [1, -1]) {
  for (const a of [15, 30, 45, 60]) add([0, s * a, 0], [0, 0, 0]);
  for (const h of [-45, -30, -15, 15]) add([0, s * 45, 0], [0, s * h, 0]);
  add([0, s * 30, 0], [0, s * 15, 0]); add([0, s * 30, 0], [0, -s * 15, 0]); add([0, s * 60, 0], [0, -s * 30, 0]);
  for (const n of [[20, s * 45, 0], [-30, s * 45, 0], [0, s * 45, 20], [0, s * 45, -20], [10, s * 45, 0], [0, s * 45, 8]]) add(n, [0, 0, 0]);
  for (const h of [[15, 0, 0], [-20, 0, 0], [0, 0, 10], [0, 0, -10], [8, 0, 0]]) add([0, s * 45, 0], h);
  add([20, s * 45, 0], [15, 0, 0]); add([0, s * 60, 0], [15, 0, 0]);
}
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
