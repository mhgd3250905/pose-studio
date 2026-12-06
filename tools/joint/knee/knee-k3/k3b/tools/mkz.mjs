// 鲁棒性姿势：小腿欧拉 (α, β, γ)，γ = 绕小腿 z（内外翻/侧摆，界面限位外）；左 (α,β,γ)、右 (α,−β,−γ)
import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const a of [165, 170, 175, 180, 185]) for (const b of [-30, 0, 30]) for (const g of [-30, -15, 15, 30])
  G.push({ id: `KZ-k${a}-r${b}-z${g}`, set: 'KZ', q: { leftShin: q(a, b, g), rightShin: q(a, -b, -g) }, A: { knee: a, rot: b, z: g } });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); console.log(G.length);
