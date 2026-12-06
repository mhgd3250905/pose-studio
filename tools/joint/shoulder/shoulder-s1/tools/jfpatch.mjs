// 只改 extras.jointFix 的肩部驱动（BIN 不动）：node tools/jfpatch.mjs <in.glb> <out.glb> '<adapt json>'
//   肩辅助骨加 x = f、ad = xxShoulder；adapt.xxShoulder = { src, d0（上臂静止骨轴）, span, bmin, c, swing, swTh, crease, k, xc, tb }
import fs from 'node:fs';
const [IN, OUT, PJ] = process.argv.slice(2); const A = JSON.parse(PJ);
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const rest = b.subarray(20 + jl);
const jf = J.extras.jointFix; const nodes = J.nodes; const wpos = nm => { // 世界静止位置（无旋转，平移累加）
  const par = {}; nodes.forEach((n, i) => (n.children || []).forEach(c => par[c] = i)); let i = nodes.findIndex(n => n.name === nm); const p = [0, 0, 0]; while (i != null && i >= 0) { const t = nodes[i].translation || [0, 0, 0]; for (let k = 0; k < 3; k++) p[k] += t[k]; i = par[i]; } return p; };
for (const s of ['left', 'right']) { const a = wpos(s + 'UpperArm'), f = wpos(s + 'Forearm'); const d = f.map((v, k) => v - a[k]); const l = Math.hypot(...d); const d0 = d.map(v => +(v / l).toFixed(5));
  jf.adapt[s + 'Shoulder'] = { src: s + 'UpperArm', d0, span: 90, bmin: 1, c: 1, swing: true, swTh: true, crease: 0, k: 0.9, xc: 0.5, tb: 1, ...A };
  for (const h of jf.helpers) if (h.name.startsWith(s + 'ShoulderBlend')) { h.x = h.f; h.ad = s + 'Shoulder'; } }
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
const h = Buffer.alloc(20); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(20 + js.length + rest.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16);
fs.writeFileSync(OUT, Buffer.concat([h, js, rest])); console.log(JSON.stringify(jf.adapt.leftShoulder));
