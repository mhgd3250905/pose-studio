// W2 腰部修正层 corrW builder（离线；叠在已做 W1 衬衫静止网格修形（extras.jointFix.waistW1）的 coach-v6j 上；只追加 morph 槽，原 BIN / bufferView 逐字节保留）
// 根因（waist-w1）：W1 把衬衫腰侧静止网格平滑（最大 8.3 mm），站姿轮廓尖点下降；但弯腰（屈/伸/侧屈/扭转）时，平滑后的网格在脊柱蒙皮下
//   于「中前」等处多出自折（sns 腰组 10 项变差，方向上无一致规律）。现网（W1 之前）在这些姿势下没有这些自折。
// 目标形状（第一性原则）：绑定空间 morph 在蒙皮之前相加，所以 D = X_ref − X_w1（参考 = 同拓扑、未做 W1 的底版静止位置）在任意姿势下
//   以权重 1 叠加都精确还原参考的蒙皮形状（与关节角无关）；法线同样追加 NORMAL 增量 N_ref − N_w1（可关）。
//   权重 = 脊柱旋转量 Θ 的连续分段线性函数（site/jointcorr-waist.js）：Θ ≤ th[0] → 0（站姿 = W1），Θ ≥ th[末] → gain（弯腰 = 现网形状）。
//   即「W1 的平滑量随弯腰连续衰减」，在绑定空间按顶点线性插值，不按姿势开关。
// usage: node tools/w2-corr.mjs <in(W1).glb> <ref.glb> <params.json|json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel } from '../lib/rig.mjs';
import { readGlb, acc } from '../lib/glb.mjs';
import { corrWeightsW, spineTheta } from '../site/jointcorr-waist.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, REF, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const R = { th: [2, 12], sides: { spineLower: { src: 'spineLower', g: 1 }, spineUpper: { src: 'spineUpper', g: 1 }, torso: { src: 'torso', g: 0.25 } }, prims: [1], normals: true, gain: 1, mbits: 12, ...C };
const M = await loadModel(IN), MR = await loadModel(REF);
if (!M.jf?.waistW1) throw Error('输入没有 waistW1'); if (MR.jf?.waistW1) throw Error('参考已做 W1'); if (M.jf.corrW) throw Error('输入已有 corrW');
const gI = await readGlb(IN), gR = await readGlb(REF);
for (const p of M.P) { const q = MR.P[p.pi]; if (q.pos.n !== p.pos.n) throw Error('拓扑不同'); if (R.prims.includes(p.pi)) continue; for (let j = 0; j < p.pos.arr.length; j++) if (p.pos.arr[j] !== q.pos.arr[j]) throw Error(`图元 ${p.pi} 静止位置与参考不同（只允许 W1 图元不同）`); }
const D = {}, DN = {}, st = {};
for (const pi of R.prims) { const a = M.P[pi].pos.arr, b = MR.P[pi].pos.arr; const d = new Float32Array(a.length); let nz = 0, mx = 0;
  for (let i = 0; i < a.length / 3; i++) { const dx = b[3*i]-a[3*i], dy = b[3*i+1]-a[3*i+1], dz = b[3*i+2]-a[3*i+2]; if (dx || dy || dz) { nz++; d[3*i] = dx; d[3*i+1] = dy; d[3*i+2] = dz; mx = Math.max(mx, Math.hypot(dx, dy, dz)); } }
  D[pi] = d; st[pi] = { nz, maxBind: mx };
  if (R.normals) { const prI = gI.json.meshes[0].primitives[pi], prR = gR.json.meshes[0].primitives[pi]; const na = acc(gI, prI.attributes.NORMAL).arr, nb = acc(gR, prR.attributes.NORMAL).arr; const dn = new Float32Array(na.length); let nn = 0;
    for (let j = 0; j < na.length; j++) { dn[j] = nb[j] - na[j]; } for (let i = 0; i < na.length / 3; i++) if (dn[3*i] || dn[3*i+1] || dn[3*i+2]) nn++; DN[pi] = dn; st[pi].nrm = nn; } }
const targets = [{ ti: R.th.length - 1, gain: R.gain, name: 'waistW2_undoW1' }];
// ---- 写 glb（同 shoulder-s2/tools/s2-corr.mjs：原 BIN 逐字节保留；新稀疏 index/value view 经 meshopt 压缩追加）
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, R.mbits, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const sparseAcc = (d) => { const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if (d[3*i] || d[3*i+1] || d[3*i+2]) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const a = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) a.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
  J.accessors.push(a); return { i: J.accessors.length - 1, nz: idx.length }; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; for (const pr of prims) if (pr.targets.length !== off0) throw Error('各图元 morph 数不同');
const zeroAcc = {}; for (let k = 0; k < prims.length; k++) if (!R.prims.includes(k)) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
const accOf = {}; for (const pi of R.prims) { const p = sparseAcc(D[pi]); const nA = R.normals ? sparseAcc(DN[pi]) : null; accOf[pi] = { POSITION: p.i, ...(nA ? { NORMAL: nA.i } : {}) }; st[pi].sparse = p.nz; if (nA) st[pi].sparseN = nA.nz; }
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(R.prims.includes(k) ? { ...accOf[k] } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
J.extras.jointFix.corrW = { version: C.version || 'w2', prims: R.prims, offset: off0, th: R.th, sides: R.sides, targets: targets.map(t => ({ ti: t.ti, gain: t.gain, name: t.name })), normals: !!R.normals, params: R, tool: 'waist-w2/tools/w2-corr.mjs' };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j w2 waist corr (waist-w2/tools/w2-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); let bad = 0; gI.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
// 自检：重读，权重 1 时衬衫静止位置 = 参考（量化后的 float32 残差）
const M2 = await loadModel(OUT); let res = 0; for (const pi of R.prims) { const Dz = M2.corrWz.D[pi][0], a = M2.P[pi].pos.arr, rr = MR.P[pi].pos.arr; for (let j = 0; j < a.length; j++) res = Math.max(res, Math.abs(a[j] + R.gain * Dz[j] - (R.gain === 1 ? rr[j] : a[j] + Dz[j]))); }
const rep = { targets: targets.length, offset: off0, size: fs.statSync(OUT).size, origViewMismatch: bad, prims: st, undoResidualBind: res, selfTest: { stand: corrWeightsW(J.extras.jointFix.corrW, {}), theta15: corrWeightsW(J.extras.jointFix.corrW, { spineLower: [Math.sin(7.5 * Math.PI / 180), 0, 0, Math.cos(7.5 * Math.PI / 180)] }) } };
console.log(JSON.stringify(rep)); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
