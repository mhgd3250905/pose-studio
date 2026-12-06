// node tools/mkposes.mjs out.json "e1,e2" "p1,p2" "f1,..."  —— 与 W5 同一构造
import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const [o, E, Pp, F] = process.argv.slice(2); const G = [{ id: 'REST', set: 'REST', kind: 'both', q: {}, A: {} }];
for (const e of E.split(',').map(Number)) for (const p of Pp.split(',').map(Number)) for (const f of (F || '0').split(',').map(Number))
  G.push({ id: `X-e${e}-p${p}-f${f}`, set: 'X', kind: 'wrist', q: { leftForearm: q(p, -e, 0), rightForearm: q(p, e, 0), leftHand: q(0, 0, f), rightHand: q(0, 0, -f) }, A: { elb: e, pron: p, flex: f } });
fs.writeFileSync(o, JSON.stringify(G)); console.log(G.length);
