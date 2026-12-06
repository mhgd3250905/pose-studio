// 髋外展 × 伸展 × 内外旋 扫描姿势（h1）：q = swing(d0→d(f,a)) · twist(d0, ψ)；右腿 = 左腿镜像（x=0 平面：q → (x,−y,−z,w)）
// A：左单腿 a {30,50,70,85} × f {−30,−10,15,45,75} × ψ {−90,−60,−30,0,30,60} = 120；A90：a 90 × ψ 6 = 6
// B：两腿对称（侧劈/中劈）a {60,75,90} × f {−15,0,30} × ψ {−60,0,60} = 27（a 90 时 f 无意义，只留 f 0 → 21）
// + 开哥两份分享码。共 ~149。
import fs from 'fs'; import * as T from 'three'; import { faDir } from '../site/jointcorr.js';
const d0 = new T.Vector3(0.00103, -1, 0.00296).normalize();
const qL = (f, a, psi) => { const d = new T.Vector3(...faDir(f, a, 1)).normalize(); const sw = new T.Quaternion().setFromUnitVectors(d0, d); const tw = new T.Quaternion().setFromAxisAngle(d0, psi * Math.PI / 180); return sw.multiply(tw).toArray().map(v => +v.toFixed(6)); };
const mir = q => [q[0], -q[1], -q[2], q[3]];
const P = [];
for (const a of [30, 50, 70, 85]) for (const f of [-30, -10, 15, 45, 75]) for (const ps of [-90, -60, -30, 0, 30, 60]) P.push({ id: `A-f${f}-a${a}-r${ps}`, set: 'A', q: { leftThigh: qL(f, a, ps) }, sides: ['left'], L: [f, a, ps] });
for (const ps of [-90, -60, -30, 0, 30, 60]) P.push({ id: `A-f0-a90-r${ps}`, set: 'A', q: { leftThigh: qL(0, 90, ps) }, sides: ['left'], L: [0, 90, ps] });
for (const a of [60, 75, 90]) for (const f of (a === 90 ? [0] : [-15, 0, 30])) for (const ps of [-60, 0, 60]) { const q = qL(f, a, ps); P.push({ id: `B-f${f}-a${a}-r${ps}`, set: 'B', q: { leftThigh: q, rightThigh: mir(q) }, sides: ['left', 'right'], L: [f, a, ps] }); }
for (const k of ['kaige-airchair', 'kaige-tear']) { const o = JSON.parse(fs.readFileSync(`out/${k}.json`)); P.push({ id: k, set: 'U', q: o.q, p: o.p, sides: ['left', 'right'] }); }
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
