// W5（新增）：肘屈 × 旋前旋后 × 屈腕。node tools/wa-poses-w5.mjs <geo.json> <tear.json>
// 与界面同一构造：左肘 leftForearm = Euler(x=旋前旋后 p, y=−屈肘 e, 0,'XYZ')（界面 lim y −150..0），右侧镜像 (x,−y,−z)；手 leftHand = Euler(0,0,屈伸 f)。
// 几何：e 0/45/90/135 × p −90..90 步 30 × f −80/0/80 = 84；图像（降采样）：e 45/90/135 × p −90/0/90 × f −80/0/80 = 27 + REST-W
import fs from 'node:fs';
import * as T from '../../../offload/offload-next3/node_modules/three/build/three.module.js';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [], I = [{ id: 'REST-W', set: 'REST', kind: 'wrist', q: {}, A: {} }];
const mk = (e, p, f) => ({ id: `W5-e${e}-p${p}-f${f}`, set: 'W5', kind: 'wrist', q: { leftForearm: q(p, -e, 0), rightForearm: q(p, e, 0), leftHand: q(0, 0, f), rightHand: q(0, 0, -f) }, A: { elb: e, pron: p, flex: f, dev: 0, htw: 0 } });
for (const e of [0, 45, 90, 135]) for (const p of [-90, -60, -30, 0, 30, 60, 90]) for (const f of [-80, 0, 80]) { const P = mk(e, p, f); G.push(P); if (e && p % 90 === 0) I.push(P); }
G.unshift({ id: 'REST', set: 'REST', kind: 'both', q: {}, A: {} });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); fs.writeFileSync(process.argv[3], JSON.stringify(I)); console.log(G.length, I.length);
