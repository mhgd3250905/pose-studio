// node tools/ltphi.mjs <share,rho,k0,k1> poses.json...：每姿势左右小腿代理角 φ（度），写 out/chg-at1-<集>.txt（φ ≠ 0 的姿势）
import fs from 'node:fs'; import { limbTwistAngle } from '../src/jointtwist-limb.js';
const [sh, rho, k0, k1] = process.argv[2].split(',').map(Number); const cfg = { share: sh, rho, gateKnee: [k0, k1] }; const pr = { axis: [0, 1, 0] };
for (const pf of process.argv.slice(3)) { const P = JSON.parse(fs.readFileSync(pf, 'utf8')); const ch = []; let mx = 0;
  for (const p of P) { const q = p.q || {}; const a = ['left', 'right'].map(s => limbTwistAngle(cfg, pr, q[s + 'Shin'] || null, q[s + 'Foot'] || null) * 180 / Math.PI);
    if (a.some(v => v !== 0)) { ch.push(p.id); mx = Math.max(mx, ...a.map(Math.abs)); if (process.env.V) console.log(p.id, a.map(v => v.toFixed(3)).join(' ')); } }
  const tag = pf.split('/').pop().replace(/^poses-|\.json$/g, ''); fs.writeFileSync(`out/chg-at1-${tag}.txt`, ch.join(',')); console.log(tag, P.length, 'φ≠0', ch.length, 'max', mx.toFixed(2)); }
