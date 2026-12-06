// node tools/phidiff.mjs <poses.json> [rho] → 输出 φ(nt1) ≠ φ(nt2) 的姿势 id（逗号分隔，供 nkscan ONLY=）与统计；其余姿势颈代理矩阵逐位相同 → 蒙皮逐位相同
import fs from 'node:fs'; import { neckTwistAngle } from '../nt2/src/jointtwist-neck.js';
const P = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const rho = +(process.argv[3] || 15);
const cfg1 = JSON.parse(fs.readFileSync(new URL('../../neck-yaw/nt1/params.json', import.meta.url))).neckTwist; const [n0, n1, h0, h1] = (process.argv[4] || '').split(',').map(Number); const cfg2 = { ...cfg1, mode: 'cap2', rho, gateUpNeck: process.argv[4] ? [n0, n1] : undefined, gateUpHead: process.argv[4] ? [h0, h1] : undefined };
const ch = []; let same = 0; for (const p of P) { if (p.id === 'REST') continue; const a = neckTwistAngle(cfg1, p.q.head, p.q.neck), b = neckTwistAngle(cfg2, p.q.head, p.q.neck); if (a !== b) ch.push(`${p.id}:${(a * 57.2958).toFixed(1)}→${(b * 57.2958).toFixed(1)}`); else same++; }
console.error(`${process.argv[2]}: 变 ${ch.length}，φ 相同 ${same}`); console.error(ch.join(' ')); console.log(ch.map(s => s.split(':')[0]).join(','));
