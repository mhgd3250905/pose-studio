// 结点姿势（β 网格）：欧拉 y = ±β（左 +、右 −），迭代 x 使 kneeEP e 恰为结点值；node tools/mkknot.mjs out.json e1,e2.. b1,b2..
import fs from 'node:fs'; import * as T from 'three'; import { kneeEP } from '../site/jointcorr-knee.js';
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const A = { left: [0.002094, -0.998097, -0.061632], right: [-0.002094, -0.998097, -0.061632] }, SGB = { left: 1, right: -1 };
const nq = (s, e, b) => { const y = SGB[s] * b; let x = e; for (let it = 0; it < 40; it++) x += e - kneeEP(qE(x, y, 0).toArray(), A[s])[0]; return qE(x, y, 0).toArray().map(v => +v.toFixed(7)); };
const [of, es, bs] = process.argv.slice(2); const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const e of es.split(',').map(Number)) for (const b of bs.split(',').map(Number)) G.push({ id: `KN-e${e}-b${b}`, set: 'KN', q: { leftShin: nq('left', e, b), rightShin: nq('right', e, b) }, A: { knee: e, beta: b } });
fs.writeFileSync(of, JSON.stringify(G)); console.log(G.length);
