// 膝姿势：屈膝 f（Shin Euler x，+ = 屈）× 小腿旋转 r（Shin Euler y；左 +r、右 −r → r>0 两侧都是外旋，脚尖朝外）× 屈髋 h（Thigh Euler x = −h）
// 注意：界面膝「旋转」限位 ±10°，这里扫 ±30 超出界面范围。
import fs from 'node:fs'; import * as T from 'three';
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const G = [{ id: 'REST', set: 'REST', q: {}, A: {} }];
for (const h of [0, 90]) for (const f of [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150]) for (const r of [-30, -15, 0, 15, 30])
  G.push({ id: `K-h${h}-k${f}-r${r}`, set: 'K' + h, q: { leftThigh: q(-h, 0, 0), rightThigh: q(-h, 0, 0), leftShin: q(f, r, 0), rightShin: q(f, -r, 0) }, A: { hip: h, knee: f, rot: r } });
fs.writeFileSync(process.argv[2], JSON.stringify(G)); console.log(G.length);
