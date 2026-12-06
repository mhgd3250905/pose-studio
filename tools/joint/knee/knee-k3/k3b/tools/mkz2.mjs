import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const a of [170, 175, 180]) for (const b of [-30, 0, 30]) for (const g of [-10, -5, 5, 10]) G.push({ id: `KZ-k${a}-r${b}-z${g}`, set: 'KZ', q: { leftShin: q(a, b, g), rightShin: q(a, -b, -g) }, A: { knee: a, rot: b, z: g } });
for (const a of [170, 175, 180]) for (const b of [-45, 45]) G.push({ id: `KZ-k${a}-r${b}-z0`, set: 'KZ', q: { leftShin: q(a, b, 0), rightShin: q(a, -b, 0) }, A: { knee: a, rot: b, z: 0 } });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); console.log(G.length);
