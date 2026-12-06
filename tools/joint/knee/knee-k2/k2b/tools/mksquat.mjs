// 深蹲组：屈髋 h ∈ {90,110,130} × 屈膝 f ∈ {90,105,120,135,150,165}（165 只为 >150 覆盖检查），两腿同姿、小腿不扭；加扭转子集 150/165 × r ∈ {−30,−15,15,30}（屈髋 90）
import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const h of [90, 110, 130]) for (const f of [90, 105, 120, 135, 150, 165]) G.push({ id: `S-h${h}-k${f}-r0`, set: 'S', q: { leftThigh: q(-h, 0, 0), rightThigh: q(-h, 0, 0), leftShin: q(f, 0, 0), rightShin: q(f, 0, 0) }, A: { hip: h, knee: f, rot: 0 } });
for (const f of [150, 165]) for (const r of [-30, -15, 15, 30]) G.push({ id: `S-h90-k${f}-r${r}`, set: 'SR', q: { leftThigh: q(-90, 0, 0), rightThigh: q(-90, 0, 0), leftShin: q(f, r, 0), rightShin: q(f, -r, 0) }, A: { hip: 90, knee: f, rot: r } });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); console.log(G.length);
