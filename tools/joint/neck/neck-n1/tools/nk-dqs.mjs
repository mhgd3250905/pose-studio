// neck-n1 颈部 DQS 混合比（随颈转角连续）builder：只追加一个顶点属性 _DQSNK（皮肤 prim0、衬衫 prim1），原 BIN / bufferView 逐字节保留
// 成因：肩部 S1 的按顶点 DQS 份额（_DQS 0.2–1）延伸进颈根环（颈权重 0.3–0.9 的顶点）。转头 + 侧歪时这些顶点按 DQS 走、相邻纯 LBS 顶点按 LBS 走，颈侧/颈后根部折进去（局部自相交）。
// 修法：页面每帧 dqsW_i = _DQS_i · (1 − c_i · s)，c_i = min(1, k · 颈(+头)权重_i)（只在 _DQS_i > 0 的顶点非 0），s = smoothstep(θ_neck / a1)，θ_neck = 颈骨局部旋转总角。
//   颈不动（θ = 0）→ s = 0 → dqsW 与底版逐位相同：所有不转颈的姿势（站姿/肩/髋/膝…）顶点不变。连续、不看姿势名、无开关。
// usage: node tools/nk-dqs.mjs <in.glb> <params.json> <out.glb>   params = { k, a1, prims:[0,1] }
import fs from 'node:fs';
import { loadModel } from '../lib/rig.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT] = process.argv.slice(2); const prm = JSON.parse(fs.readFileSync(PJ, 'utf8')); const PR = prm.prims || [0, 1];
const M = await loadModel(IN); if (M.jf.dqsNeck) throw Error('输入已有 dqsNeck');
const nm = M.R.names, iN = nm.indexOf('neck'), iH = nm.indexOf('head');
const Cv = {}; const st = {};
for (const pi of PR) { const p = M.P[pi]; const c = new Float32Array(p.pos.n); let n = 0, mx = 0;
  for (let i = 0; i < p.pos.n; i++) { if (!(p.dqs && p.dqs[i] > 0)) continue; let wn = 0; for (let q = 0; q < 4; q++) { const j = p.J.arr[4*i+q]; if (j === iN || j === iH) wn += p.W.arr[4*i+q]; }
    if (!(wn > 0)) continue; c[i] = Math.min(1, prm.k * wn); n++; mx = Math.max(mx, c[i]); }
  Cv[pi] = c; st[pi] = { verts: n, cmax: mx }; }
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let bo = binLen; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride) => { const count = raw.byteLength / stride; const enc = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: bo, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); bo += enc.byteLength; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e }, target: 34962 }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
for (const pi of PR) { const c = Cv[pi]; J.accessors.push({ bufferView: pushView(new Uint8Array(c.buffer), 4), componentType: 5126, count: c.length, type: 'SCALAR' }); J.meshes[0].primitives[pi].attributes._DQSNK = J.accessors.length - 1; }
const d0 = prm.d0 || [0, 1, 0]; // 颈骨局部 Y = 转头滑块的扭转轴
J.extras.jointFix.dqsNeck = { version: 'n1', attr: '_DQSNK', src: 'neck', mode: prm.mode || 'total', d0, a0: prm.a0 || 0, a1: prm.a1, prims: PR, params: prm, tool: 'neck-n1/tools/nk-dqs.mjs' };
J.buffers[0].byteLength = bo; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j n1 neck dqs ratio (neck-n1/tools/nk-dqs.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const M2 = await loadModel(OUT); let bad = 0; for (const pi of PR) { const a = M2.P[pi].dqsNk; for (let i = 0; i < a.length; i++) if (a[i] !== Cv[pi][i]) bad++; }
console.log(JSON.stringify({ perPrim: st, size: fs.statSync(OUT).size, readbackMismatch: bad }));
