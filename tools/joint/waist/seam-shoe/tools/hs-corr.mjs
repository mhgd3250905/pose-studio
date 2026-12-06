// SS-A 腰缝修正 corrHS builder（离线；只追加 morph 槽，原 BIN / bufferView 逐字节保留）
// 根因（audit-a1 #3）：r3c2 髋修正形状 corr（jointFix.corr，prim2 裤子，槽 0–17）在衬衫|裤子腰缝的同位顶点上只有裤侧有位移，
//   衬衫侧同位顶点为 0 → 双屈髋/不对称深屈时腰缝分离（最大 3.2 mm）。
// 修法：新增组 corrHS（prims [1] 衬衫，槽数 = corr 槽数，驱动配置逐字段复制自 corr → 页面/CPU 都用同一 corrWeights，权重与 corr 逐位相同）：
//   对每个衬衫×裤同位缝点（静止位置 float32 逐位相等），衬衫侧增量 = 裤侧 corr 增量（解码后的 float32，原值写入、不做指数量化 → 缝点上逐位一致）。
//   衬衫其余顶点增量 0；其他图元零 accessor。全范围连续（权重本身连续），站姿权重 0 → 站姿不变。
// usage: node tools/hs-corr.mjs <in.glb> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, readAccS } from '../lib/rig.mjs';
import { readGlb } from '../lib/glb.mjs';
import { corrWeights } from '../site/jointcorr.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, OUT, REP] = process.argv.slice(2);
const M = await loadModel(IN); const gI = await readGlb(IN);
if (!M.jf?.corr) throw Error('输入没有 corr'); if (M.jf.corrHS) throw Error('输入已有 corrHS');
const SP = 1, PP = M.jf.corr.prim; // 衬衫 / 裤子
const X1 = M.P[SP].pos.arr, X2 = M.P[PP].pos.arr; const key = (X, i) => `${X[3*i]},${X[3*i+1]},${X[3*i+2]}`;
const m = new Map(); for (let i = 0; i < M.P[SP].pos.n; i++) { const k = key(X1, i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); } // 同位置的所有衬衫顶点（含图元内拆分）
const pairs = []; for (let j = 0; j < M.P[PP].pos.n; j++) { const L = m.get(key(X2, j)); if (L) for (const i of L) pairs.push([i, j]); }
const prs = gI.json.meshes[0].primitives; const off = M.jf.corr.offset || 0, nT = M.jf.corr.targets.length;
const D = []; const st = { pairs: pairs.length, perSlot: [] }; const used = new Set();
for (let k = 0; k < nT; k++) { const Dp = readAccS(gI, prs[PP].targets[off + k].POSITION), Ds = readAccS(gI, prs[SP].targets[off + k].POSITION);
  const d = new Float32Array(M.P[SP].pos.n * 3); let n = 0, mx = 0;
  for (const [i, j] of pairs) { const dx = Dp[3*j], dy = Dp[3*j+1], dz = Dp[3*j+2]; if (!(dx || dy || dz)) continue;
    // 衬衫侧在原 corr 槽上应为 0（核对），新槽写裤侧值
    if (Ds[3*i] || Ds[3*i+1] || Ds[3*i+2]) throw Error(`衬衫 ${i} 在 corr 槽 ${k} 已有增量`);
    if ((d[3*i] || d[3*i+1] || d[3*i+2]) && (d[3*i] !== dx || d[3*i+1] !== dy || d[3*i+2] !== dz)) throw Error(`衬衫 ${i} 槽 ${k}：同位的多个裤顶点增量不同`);
    d[3*i] = dx; d[3*i+1] = dy; d[3*i+2] = dz; n++; used.add(i); mx = Math.max(mx, Math.hypot(dx, dy, dz)); }
  D.push(d); st.perSlot.push({ k, name: M.jf.corr.targets[k].name, n, maxmm: +(mx * 1000).toFixed(3) }); }
st.shirtVerts = used.size;
// ---- 写 glb（同 waist-w2/tools/w2-corr.mjs；值视图不加指数滤波 → 原 float32 逐位写入）
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let bo = binLen; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride) => { const count = raw.byteLength / stride; const enc = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: bo, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); bo += enc.byteLength; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const sparseAcc = (d) => { const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if (d[3*i] || d[3*i+1] || d[3*i+2]) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const a = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) a.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12) } };
  J.accessors.push(a); return J.accessors.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; for (const pr of prims) if (pr.targets.length !== off0) throw Error('各图元 morph 数不同');
const zeroAcc = {}; for (let k = 0; k < prims.length; k++) if (k !== SP) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
const accS = D.map(d => sparseAcc(d));
const names = M.jf.corr.targets.map(t => 'hs_' + t.name);
prims.forEach((pr, k) => { for (let t = 0; t < nT; t++) pr.targets.push(k === SP ? { POSITION: accS[t] } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...names.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...names];
const { prim, offset, version, params, ...drv } = J.extras.jointFix.corr; void prim; void offset; void version; void params;
J.extras.jointFix.corrHS = { ...JSON.parse(JSON.stringify(drv)), version: 'hs1', prims: [SP], offset: off0, from: 'corr', seamVerts: used.size, tool: 'seam-shoe/tools/hs-corr.mjs' };
J.buffers[0].byteLength = bo; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j hs1 waist-seam corr (seam-shoe/tools/hs-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
// 自检：原视图逐字节；新槽读回 = 裤侧值（逐位）；corrWeights(corrHS) ≡ corrWeights(corr)（随机 2000 组双腿姿态）
const g2 = await readGlb(OUT); let bad = 0; gI.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const p2 = g2.json.meshes[0].primitives; let rb = 0; for (let t = 0; t < nT; t++) { const R = readAccS(g2, p2[SP].targets[off0 + t].POSITION), Dp = readAccS(g2, p2[PP].targets[off + t].POSITION); for (const [i, j] of pairs) for (let c = 0; c < 3; c++) if (R[3*i+c] !== Dp[3*j+c]) rb++; for (let i = 0; i < R.length; i++) if (R[i] !== D[t][i]) rb++; }
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648); const rq = () => { const u = [rnd(), rnd(), rnd()]; return [Math.sqrt(1-u[0])*Math.sin(2*Math.PI*u[1]), Math.sqrt(1-u[0])*Math.cos(2*Math.PI*u[1]), Math.sqrt(u[0])*Math.sin(2*Math.PI*u[2]), Math.sqrt(u[0])*Math.cos(2*Math.PI*u[2])]; };
const C0 = g2.json.extras.jointFix.corr, C1 = g2.json.extras.jointFix.corrHS; let wd = 0; for (let s = 0; s < 2000; s++) { const Q = { leftThigh: rq(), rightThigh: rq() }; const a = corrWeights(C0, Q), b2 = corrWeights(C1, Q); a.forEach((x, i) => { if (x !== b2[i]) wd++; }); }
const rep = { ...st, offset: off0, targets: nT, size: fs.statSync(OUT).size, origViewMismatch: bad, readbackMismatch: rb, weightMismatch: wd };
console.log(JSON.stringify({ ...rep, perSlot: undefined })); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
