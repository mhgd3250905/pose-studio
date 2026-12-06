// 结点之间（off-grid）抽查：f {100,105} × a {30,45,60,75}（单腿 / 两腿）+ 扭转 ψ ±45 × a {60,75} × f {20,60}（单腿）
import fs from 'fs'; import * as T from 'three'; import { faDir } from '../site/jointcorr.js';
const d0 = new T.Vector3(0.00103, -1, 0.00296).normalize();
const qL = (f, a, ps) => { const d = new T.Vector3(...faDir(f, a, 1)).normalize(); return new T.Quaternion().setFromUnitVectors(d0, d).multiply(new T.Quaternion().setFromAxisAngle(d0, ps * Math.PI / 180)).toArray().map(v => +v.toFixed(6)); };
const mir = q => [q[0], -q[1], -q[2], q[3]]; const P = [];
for (const f of [100, 105]) for (const a of [30, 45, 60, 75]) { const q = qL(f, a, 0); P.push({ id: `O1-f${f}-a${a}`, set: 'O', q: { leftThigh: q }, sides: ['left'], L: [f, a, 0] }); P.push({ id: `O2-f${f}-a${a}`, set: 'O', q: { leftThigh: q, rightThigh: mir(q) }, sides: ['left', 'right'], L: [f, a, 0] }); }
for (const ps of [-45, 45]) for (const a of [60, 75]) for (const f of [20, 60]) P.push({ id: `O1-f${f}-a${a}-r${ps}`, set: 'O', q: { leftThigh: qL(f, a, ps) }, sides: ['left'], L: [f, a, ps] });
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
