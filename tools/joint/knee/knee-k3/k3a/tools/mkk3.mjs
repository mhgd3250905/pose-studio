// K3 深屈姿势表：屈髋 h × 屈膝 f（150–180）× 小腿扭转 r（同 mkknee：左 +r、右 −r，r>0 外旋）
import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const h of [0, 90]) for (const f of [150, 155, 160, 165, 170, 172.5, 175, 177.5, 180]) for (const r of [-30, -22.5, -15, 0, 15, 30])
  G.push({ id: `K-h${h}-k${f}-r${r}`, set: 'K' + h, q: { leftThigh: q(-h, 0, 0), rightThigh: q(-h, 0, 0), leftShin: q(f, r, 0), rightShin: q(f, -r, 0) }, A: { hip: h, knee: f, rot: r } });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); console.log(G.length);
