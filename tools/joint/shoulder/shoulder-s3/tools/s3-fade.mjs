// S3 肩 180° 缝（离线，只改 glb JSON 块，BIN 逐字节不变）：extras.jointFix.adapt.{left,right}Shoulder.unwrap = [LIM, SEEK]
// 运行时（site/jointfix.js update；CPU lib/rig.mjs driveJoint 在给了 M.jfState 时同式）：被分摊的上臂局部旋转 q 沿上一帧连续展开——取与上一帧所用 ±q 同半球者，
//   总转角 α' 可过 180°，辅助骨 = 绕同一轴转 f·α'（不再在 α = 180° 处翻半球）；α' > LIM 或相邻两次驱动一步 > SEEK° 时回主值 w≥0（同 wristfix-r3：LIM 270、SEEK 90）。
//   主值分支（含所有无状态求值：分享码导入首帧、CPU 扫描）与 s2 逐位相同。
// usage: node tools/s3-fade.mjs <in.glb> <LIM> <SEEK> <out.glb>
import fs from 'node:fs';
const [IN, LIM, SEEK, OUT] = process.argv.slice(2); const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const rest = b.subarray(20 + jl);
const ad = J.extras?.jointFix?.adapt; if (!ad?.leftShoulder || !ad?.rightShoulder) throw Error('输入没有 adapt.left/rightShoulder');
for (const k of ['leftShoulder', 'rightShoulder']) ad[k].unwrap = [+LIM, +SEEK];
J.asset.generator = `coach-v6j s3 shoulder unwrap [${LIM},${SEEK}] (shoulder-s3/tools/s3-fade.mjs) + ` + J.asset.generator;
const pad4 = x => (4 - (x % 4)) % 4; let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + rest.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, rest])); console.log(JSON.stringify({ unwrap: [+LIM, +SEEK], size: fs.statSync(OUT).size }));
