// 把 writeGlb 写出的未压缩 glb 重新做 EXT_meshopt_compression（与原 v3r3 同样的 mode/stride），体积回到 ~2 MB
// usage: node compress.mjs in.glb out.glb（c2 版：支持稀疏 accessor 的 bufferView）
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
  else { const acc = J.accessors.find(a => a.bufferView === i);
    if (acc) { stride = acc.type === 'MAT4' ? 64 : acc.componentType === 5126 ? (acc.type === 'SCALAR' ? 4 : acc.type === 'VEC3' ? 12 : 16) : 4; }
    else { const sa = J.accessors.find(a => a.sparse && (a.sparse.indices.bufferView === i || a.sparse.values.bufferView === i)); if (!sa) throw Error('view ' + i + ' 无引用');
      stride = sa.sparse.indices.bufferView === i ? 4 : (sa.type === 'VEC3' ? 12 : 4); } // c2：稀疏 morph（索引 uint32 / 值 float32 VEC3）
    mode = 'ATTRIBUTES'; }
  const count = raw.byteLength / stride; if (!Number.isInteger(count)) throw Error('stride mismatch view ' + i);
  // c2：稀疏 morph 值（float32 VEC3）用 EXPONENTIAL 滤波（有损：位置 MBITS 位、法线 NBITS 位尾数，每分量单独指数）再压缩
  const sv = J.accessors.find(a => a.sparse && a.sparse.values.bufferView === i); let filter = null, src = raw;
  if (sv && process.env.NOFILT !== '1') { filter = 'EXPONENTIAL'; const f32 = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)); src = MeshoptEncoder.encodeFilterExp(f32, count, stride, sv.min ? +(process.env.MBITS || 13) : +(process.env.NBITS || 10), 'Separate'); }
  const enc = mode === 'TRIANGLES' ? MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'TRIANGLES') : MeshoptEncoder.encodeGltfBuffer(src, count, stride, mode);
  const e = { buffer: 0, byteOffset: co, byteLength: enc.byteLength, byteStride: stride, mode, count, ...(filter ? { filter } : {}) };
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
const g2 = await readGlb(OUT); let bad = 0, lossy = 0, maxErr = 0; g.views.forEach((v, i) => { const w = g2.views[i]; const sv = J.accessors.find(a => a.sparse && a.sparse.values.bufferView === i);
  if (sv && process.env.NOFILT !== '1') { lossy++; const a = new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)), b = new Float32Array(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength)); for (let k = 0; k < a.length; k++) maxErr = Math.max(maxErr, Math.abs(a[k] - b[k])); return; }
  if (v.byteLength !== w.byteLength || Buffer.compare(Buffer.from(v), Buffer.from(w)) !== 0) bad++; });
console.log('lossy views', lossy, 'max abs err', maxErr);
console.log('out', fs.statSync(OUT).size, 'bytes; views', g.views.length, 'mismatch', bad);
