// 把 writeGlb 写出的未压缩 glb 重新做 EXT_meshopt_compression（与原 v3r3 同样的 mode/stride），体积回到 ~2 MB
// usage: node compress.mjs in.glb out.glb
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { readGlb } from './glb.mjs';
await MeshoptEncoder.ready;
const [IN, OUT] = process.argv.slice(2);
const g = await readGlb(IN); const J = structuredClone(g.json);
const SRC = (await readGlb(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`)).json;
const comp = [], fb = []; let co = 0, fo = 0; const pad4 = n => (4 - (n % 4)) % 4;
J.bufferViews = J.bufferViews.map((bv, i) => {
  const raw = g.views[i]; const o = SRC.bufferViews[i]?.extensions?.EXT_meshopt_compression;
  let mode, stride;
  if (o && SRC.bufferViews[i].byteLength === raw.byteLength) { mode = o.mode; stride = o.byteStride; }
  else { const acc = J.accessors.find(a => a.bufferView === i); stride = acc.type === 'MAT4' ? 64 : acc.componentType === 5126 ? (acc.type === 'SCALAR' ? 4 : acc.type === 'VEC3' ? 12 : 16) : 4; mode = 'ATTRIBUTES'; }
  const count = raw.byteLength / stride; if (!Number.isInteger(count)) throw Error('stride mismatch view ' + i);
  const enc = mode === 'TRIANGLES' ? MeshoptEncoder.encodeGltfBuffer(raw, count, stride, 'TRIANGLES') : MeshoptEncoder.encodeGltfBuffer(raw, count, stride, mode);
  const e = { buffer: 0, byteOffset: co, byteLength: enc.byteLength, byteStride: stride, mode, count };
  comp.push(enc); co += enc.byteLength; const p = pad4(co); if (p) { comp.push(new Uint8Array(p)); co += p; }
  const nb = { buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }; if (bv.byteStride) nb.byteStride = bv.byteStride; if (bv.target) nb.target = bv.target;
  fo += raw.byteLength + pad4(raw.byteLength); return nb;
});
J.buffers = [{ byteLength: co }, { byteLength: fo, extensions: { EXT_meshopt_compression: { fallback: true } } }];
J.extensionsUsed = [...new Set([...(J.extensionsUsed || []), 'EXT_meshopt_compression'])]; J.extensionsRequired = [...new Set([...(J.extensionsRequired || []), 'EXT_meshopt_compression'])];
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]);
const bin = Buffer.concat(comp.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(bin.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, bin]));
// 校验：解压后逐字节相同
const g2 = await readGlb(OUT); let bad = 0; g.views.forEach((v, i) => { const w = g2.views[i]; if (v.byteLength !== w.byteLength || Buffer.compare(Buffer.from(v), Buffer.from(w)) !== 0) bad++; });
console.log('out', fs.statSync(OUT).size, 'bytes; views', g.views.length, 'mismatch', bad);
