// S3r 运行时参数（离线，只改 glb JSON 块，BIN 逐字节不变；实验用，正式重放走 s3-corr.mjs 的 params.rt）：
//   node tools/s3-rt.mjs <in.glb> '<json>' <out.glb>   json = { S3: { eFade:[e0,e1,kMin] }, P: { armFade:{ th:[t0,t1], k:{p,eNeg,ePos} } } }
import fs from 'node:fs';
const [IN, PJ, OUT] = process.argv.slice(2); const C = JSON.parse(PJ); const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const rest = b.subarray(20 + jl);
const jf = J.extras.jointFix; const SA = jf.corrS3.sides;
if (C.S3) { Object.assign(jf.corrS3, C.S3); for (const s of ['left', 'right']) SA[s].scap = s + 'Scapula'; }
if (C.P) { Object.assign(jf.corrP, C.P); for (const s of ['left', 'right']) jf.corrP.sides[s].arm = { src: SA[s].src, d0: SA[s].d0, r0: SA[s].r0 }; }
const pad4 = x => (4 - (x % 4)) % 4; let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + rest.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, rest])); console.log(JSON.stringify(C));
