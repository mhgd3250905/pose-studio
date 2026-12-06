import fs from 'node:fs'; import { T } from '../lib/rig.mjs';
const B = JSON.parse(fs.readFileSync('out/scan-base2.json')), C = JSON.parse(fs.readFileSync('out/scan-k2-a30.json'));
const sc = g => g.L + g.F + 0.25 * g.Fl + 0.5 * g.Cr; const R = [];
for (const [k, r] of Object.entries(B)) { if (k === 'REST' || r.A.h.some(v => v)) continue; const { x, y, z } = r.A;
  const q = new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')); const d = new T.Vector3(0, 1, 0).applyQuaternion(q);
  const p = q.y; const tl = Math.hypot(p, q.w); const tw = 2 * Math.atan2(p, q.w) * 180 / Math.PI; const sw = Math.acos(Math.min(1, d.y)) * 180 / Math.PI;
  R.push([x, y, z, +(Math.asin(d.x) * 180 / Math.PI).toFixed(0), +(Math.asin(d.z) * 180 / Math.PI).toFixed(0), +sw.toFixed(0), +tw.toFixed(0), Math.round(sc(C[k].Nk) - sc(r.Nk))]); }
R.sort((a, b) => a[7] - b[7]); console.log('x y z | lat fwd swing twist | Δ'); for (const r of R) console.log(r.join(' '));
