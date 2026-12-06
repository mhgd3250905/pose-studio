// node tools/stphi.mjs <b0,b1> poses.json... ：每姿势 st1 φ 与 tf1（gateBand）φ（度），列出变化的姿势；写 out/chg-tf1-<集>.txt
import fs from 'node:fs'; import { spineTwistAngles } from '../src/jointtwist-spine.js';
const st1 = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).spineTwist; const [b0, b1, d0, d1, fl] = process.argv[3].split(",").map(Number); const tf = { ...st1, gateBand: [b0, b1] }; if (d1) tf.gateDonor = [d0, d1, fl]; delete tf.gate;
for (const pf of process.argv.slice(4)) { const P = JSON.parse(fs.readFileSync(pf, 'utf8')); const ch = [];
  for (const p of P) { const Q = {}; for (const b of st1.bones) Q[b] = p.q?.[b] || null; const a = spineTwistAngles(st1, Q).map(v => v * 180 / Math.PI), c = spineTwistAngles(tf, Q).map(v => v * 180 / Math.PI);
    if (Math.abs(a[0] - c[0]) > 1e-9 || Math.abs(a[1] - c[1]) > 1e-9) ch.push(`${p.id} [${a.map(v => v.toFixed(2))}]→[${c.map(v => v.toFixed(2))}]`); }
  const tag = pf.split('/').pop().replace(/^poses-|\.json$/g, ''); fs.writeFileSync(`out/chg-${process.env.TAG || "tf1"}-${tag}.txt`, ch.map(s => s.split(' ')[0]).join(',')); console.log(tag, P.length, '变化', ch.length); if (process.env.V) console.log(ch.join('\n')); }
