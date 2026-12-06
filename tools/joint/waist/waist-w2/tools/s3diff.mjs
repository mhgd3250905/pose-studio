// 两种顺序下 S3 槽数值差（衬衫/皮肤）：node tools/s3diff.mjs <a.glb> <b.glb>（两者都含 corrS3）
import { readGlb } from '../lib/glb.mjs';
const [A, B] = process.argv.slice(2); const a = await readGlb(A), b = await readGlb(B);
const dense = (g, ai) => { const x = g.json.accessors[ai]; const out = new Float32Array(x.count * 3); if (x.sparse) { const iv = g.views[x.sparse.indices.bufferView], vv = g.views[x.sparse.values.bufferView]; const I = new Uint32Array(iv.buffer, iv.byteOffset, x.sparse.count), V = new Float32Array(vv.buffer, vv.byteOffset, x.sparse.count * 3); I.forEach((i, j) => { out[3*i] = V[3*j]; out[3*i+1] = V[3*j+1]; out[3*i+2] = V[3*j+2]; }); } return out; };
const ca = a.json.extras.jointFix.corrS3, cb = b.json.extras.jointFix.corrS3;
for (const pi of ca.prims) { let n = 0, mx = 0; const vs = new Set(); for (let t = 0; t < ca.targets.length; t++) { const da = dense(a, a.json.meshes[0].primitives[pi].targets[ca.offset + t].POSITION), db = dense(b, b.json.meshes[0].primitives[pi].targets[cb.offset + t].POSITION);
  for (let i = 0; i < da.length / 3; i++) { const d = Math.hypot(da[3*i]-db[3*i], da[3*i+1]-db[3*i+1], da[3*i+2]-db[3*i+2]); if (d > 1e-5) { vs.add(i); } mx = Math.max(mx, d); } }
  console.log(`prim${pi}: S3 槽差 >0.01mm 的顶点 ${vs.size}，最大 ${(mx*1000).toFixed(2)} mm(绑定)`); }
