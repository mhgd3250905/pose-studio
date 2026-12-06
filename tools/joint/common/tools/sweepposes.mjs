// 系统扫描姿势表：node sweepposes.mjs <out.json>
// 髋：屈髋 0–150°（步 15）× 外展/内收 -30…90°（步 15）；H1 单腿（另一腿静止）、H2 两腿对称、H3 两腿独立组合（屈 0/45/90/135 × 展 -30/15/60 两两组合）
// 肩：上臂抬放 -85…150°（绕 z）× 水平前后 -60…90°（绕 y）；S1 单臂、S2 两臂对称
import fs from 'node:fs';
import * as T from 'three/build/three.module.js';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const P = []; const FL = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150], AB = [-30, -15, 0, 15, 30, 45, 60, 75, 90];
for (const f of FL) for (const a of AB) P.push({ id: `H1-f${f}-a${a}`, set: 'H1', q: { leftThigh: q(-f, 0, a) }, regions: ['hipL', 'hipR'], L: [f, a] });
for (const f of FL) for (const a of AB) P.push({ id: `H2-f${f}-a${a}`, set: 'H2', q: { leftThigh: q(-f, 0, a), rightThigh: q(-f, 0, -a) }, regions: ['hipL', 'hipR'], L: [f, a], R: [f, a] });
const F3 = [0, 45, 90, 135], A3 = [-30, 15, 60];
for (const f of F3) for (const a of A3) for (const g of F3) for (const b of A3) P.push({ id: `H3-L${f}_${a}-R${g}_${b}`, set: 'H3', q: { leftThigh: q(-f, 0, a), rightThigh: q(-g, 0, -b) }, regions: ['hipL', 'hipR'], L: [f, a], R: [g, b] });
const EL = [-85, -60, -30, 0, 30, 60, 90, 120, 150], SW = [-60, -30, 0, 30, 60, 90];
for (const e of EL) for (const s of SW) P.push({ id: `S1-e${e}-s${s}`, set: 'S1', q: { leftUpperArm: q(0, -s, e) }, regions: ['shL', 'shR'], L: [e, s] });
for (const e of EL) for (const s of SW) P.push({ id: `S2-e${e}-s${s}`, set: 'S2', q: { leftUpperArm: q(0, -s, e), rightUpperArm: q(0, s, -e) }, regions: ['shL', 'shR'], L: [e, s] });
fs.writeFileSync(process.argv[2], JSON.stringify(P)); console.log(P.length);
