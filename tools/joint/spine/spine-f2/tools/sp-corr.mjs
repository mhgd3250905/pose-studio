// f1j：+ groups[].guard（结点目标后做衬衫在裤外守护，lib/spguard.mjs）、groups[].hipFade（写入 cfg.hipFade，并把这些骨加进 cfg.sides 让页面 corrUpdate 读入 Q；见 site/jointcorr-spine.js）；两键缺省时与 f1h 逐字节相同。
// F1 脊柱屈伸修正层 corrSL（腰，spineLower 驱动，衬衫 prim1 + 裤 prim2）/ corrST（胸，torso 驱动，衬衫 prim1）builder
// （离线；只追加 morph 槽，原 BIN / bufferView 逐字节保留；可重放：输入 + 参数 → 输出逐字节确定）
// 根因（spine-f1 诊断 tools/wdiff2.mjs）：v6j 相对 V5（同拓扑）改了两条带的蒙皮权重——
//   腰带 y 0.85–1.0（衬衫下摆 + 裤腰）：spineLower → pelvis/髋辅助骨（为髋屈伸做的过渡带），弯腰时前腹布料被压在 pelvis 与 spineLower 之间自折；
//   胸带 y 1.15–1.30（衬衫）：spineUpper → torso/肩胛/肩辅助骨（S1 肩权重场），胸椎屈伸时中胸区自相交（V5 为 0）。
// 目标（第一性原则）：同姿势下「V5 权重作用在 v6j 当前绑定位置（含该姿势已激活的 corrW 等 morph）」的蒙皮形状 y5；
//   绑定空间增量 D 满足 skin_v6j(x_m + D) = y5（lib/sptarget.mjs 定点迭代，含 DQS 混合，残差 ~0）。
//   只有驱动骨转动时（corrSL：spineLower；corrST：torso）该带顶点的 v6j/V5 差只取决于这根骨的局部旋转 → 结点上精确。
//   每个结点可设增益 g（目标 = 现形状 + g·(y5 − 现形状) 的绑定空间线性近似 g·D），用于后伸/大前屈处 V5 自身翻折更多的结点。
//   部分结点（params groups[].relax.nodes）再做姿势空间压缩区松弛（lib/sprelax.mjs：拉普拉斯 + 面积恢复外鼓 + 互穿推开；衬衫+裤焊接合成网格，缝不开），
//   用于 V5 份额会把相交换成压扁三角形（Cr）的大前屈结点：褶内布料向外鼓而不是压扁（不缩体积的展平）。
//   法线增量：姿势空间顶点法线差分（目标网格 − 现网格）加到 A6·n 上，再经 A6⁻¹ 回绑定空间（A = 按顶点 LBS 线性部分）。
// 槽：每组 ANOVA 结点（见 site/jointcorr-spine.js）：xy 槽 = T(x,y,0)，xz 槽 = T(x,0,z) − T(x,0,0)。
// usage: node tools/sp-corr.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, T } from '../lib/rig.mjs';
import { readGlb, acc } from '../lib/glb.mjs';
import { loadPair, solveD, diffMask } from '../lib/sptarget.mjs';
import { combo } from '../lib/sprelax.mjs';
import { nodeTarget } from '../lib/spnode.mjs';
import { vnormals } from '../lib/c2-target.mjs';
import { corrWeightsSP } from '../site/jointcorr-spine.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const V5F = C.v5 || `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`;
const P = await loadPair(IN, V5F); const M = P.M6; const gI = await readGlb(IN);
for (const G of C.groups) if (M.jf[G.key]) throw Error('输入已有 ' + G.key);
const qE = (ex, ey, ez) => { const [a, b, c] = [ex, ey, ez].map(v => v * Math.PI / 360); const c1 = Math.cos(a), c2 = Math.cos(b), c3 = Math.cos(c), s1 = Math.sin(a), s2 = Math.sin(b), s3 = Math.sin(c);
  return new T.Quaternion(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3); };
const PEL = [0, 0.9633, 0.0082];
// 法线：v6j / V5 按顶点 LBS 线性部分
const linA = (Mx, S, p, i) => { const m = new Array(9).fill(0); for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (!w) continue; const e = S[p.J.arr[4 * i + c]].elements; m[0] += w * e[0]; m[1] += w * e[1]; m[2] += w * e[2]; m[3] += w * e[4]; m[4] += w * e[5]; m[5] += w * e[6]; m[6] += w * e[8]; m[7] += w * e[9]; m[8] += w * e[10]; } return new T.Matrix3().fromArray(m); };
const nrmArr = {}; for (const pi of [1, 2]) { const pr = gI.json.meshes[0].primitives[pi]; nrmArr[pi] = acc(gI, pr.attributes.NORMAL).arr; }
const { boneWorld } = await import('../lib/rig.mjs');
const report = { groups: {} }; const NEW = []; // { key, prims, cfg, slots:[{name, D:{pi:Float32Array}, N:{pi:Float32Array}}] }
for (const G of C.groups) {
  const masks = {}; for (const pi of G.prims) masks[pi] = diffMask(P, pi, x => x[1] > G.ymask[0] && x[1] < G.ymask[1]);
  const CB = combo(M, G.prims); const RX = G.relax ? JSON.parse(fs.readFileSync(G.relax.params, 'utf8')) : null;
  const node = (x, y, z) => { // 结点目标 T：nodeTarget（g·V5 份额 [+ 压缩区松弛]）→ 绑定空间 D；法线 = 姿势空间顶点法线差分（目标网格 − 现网格，焊接合成网格上算）经 A6⁻¹ 回绑定空间
    if (!x && !y && !z) return null; const key = `${x},${y},${z}`; const L = { [G.src]: qE(x, y, z) };
    const g = (G.gain && G.gain[key] != null) ? G.gain[key] : (G.gainDefault ?? 1); const rx = RX && G.relax.nodes.includes(key) ? { c: G.relax.c, cr: G.relax.cr, ...RX } : null;
    if (!g && !rx) return { D: Object.fromEntries(G.prims.map(pi => [pi, new Float64Array(M.P[pi].pos.n * 3)])), N: Object.fromEntries(G.prims.map(pi => [pi, new Float64Array(M.P[pi].pos.n * 3)])), g, res: 0, rx: false };
    const r = nodeTarget(P, CB, L, PEL, masks, g, rx, G.guard ? { ...G.guard } : undefined); // f1j：G.guard 衬衫在裤外守护（lib/spguard.mjs）
    const W = boneWorld(M, { [G.src]: qE(x, y, z) }, PEL); const S = M.R.names.map((n, b) => W[n].clone().multiply(M.ibm[b]));
    const wpos = (A) => { const Y = new Float64Array(CB.tp.nw * 3); for (let v = 0; v < CB.tp.nw; v++) { const i = CB.tp.rep[v]; let pi = G.prims[0]; for (const q of G.prims) if (i >= CB.off[q]) pi = q; const li = i - CB.off[pi]; for (let k = 0; k < 3; k++) Y[3*v+k] = A[pi][3*li+k]; } return Y; };
    const Nt = vnormals(CB.tp, wpos(r.target)), Nc = vnormals(CB.tp, wpos(r.cur0));
    const D = {}, N = {}; const v = new T.Vector3(), u = new T.Vector3();
    for (const pi of G.prims) { const n = M.P[pi].pos.n; D[pi] = new Float64Array(n * 3); N[pi] = new Float64Array(n * 3); const p6 = M.P[pi], na = nrmArr[pi];
      for (const i of r.masks[pi]) { for (let c = 0; c < 3; c++) D[pi][3*i+c] = r.D[pi][3*i+c]; const w = CB.tp.Wd[CB.off[pi] + i];
        const A6 = linA(M, S, p6, i); v.set(na[3*i], na[3*i+1], na[3*i+2]).applyMatrix3(A6).normalize(); v.x += Nt[3*w] - Nc[3*w]; v.y += Nt[3*w+1] - Nc[3*w+1]; v.z += Nt[3*w+2] - Nc[3*w+2];
        v.applyMatrix3(A6.clone().invert()).normalize(); N[pi][3*i] = v.x - na[3*i]; N[pi][3*i+1] = v.y - na[3*i+1]; N[pi][3*i+2] = v.z - na[3*i+2]; } }
    return { D, N, g, res: r.res, rx: !!rx, st: r.st }; };
  const targets = [], slots = []; const cache = new Map(); const get = (x, y, z) => { const k = `${x},${y},${z}`; if (!cache.has(k)) cache.set(k, node(x, y, z)); return cache.get(k); };
  G.xs.forEach((x, i) => G.ys.forEach((y, j) => { if (!x && !y) return; const t = get(x, y, 0); targets.push({ kind: 'xy', i, j, name: `${G.key}_x${x}_y${y}` }); slots.push({ D: t.D, N: t.N, g: t.g, res: t.res, rx: t.rx }); }));
  G.xs.forEach((x, i) => G.zs.forEach((z, j) => { if (!z) return; const t = get(x, 0, z), t0 = get(x, 0, 0); const D = {}, N = {};
    for (const pi of G.prims) { D[pi] = Float64Array.from(t.D[pi]); N[pi] = Float64Array.from(t.N[pi]); if (t0) for (let k = 0; k < D[pi].length; k++) { D[pi][k] -= t0.D[pi][k]; N[pi][k] -= t0.N[pi][k]; } }
    targets.push({ kind: 'xz', i, j, name: `${G.key}_x${x}_z${z}` }); slots.push({ D, N, g: t.g, res: t.res, rx: t.rx }); }));
  if (G.corners) G.xs.forEach((x, i) => G.ys.forEach((y, j) => { if (!y) return; G.zs.forEach((z, k) => { if (!z) return; const key = `${x},${y},${z}`; if (!G.corners.includes(key) && !G.corners.includes('*')) return;
    const tc = get(x, y, z), ty0 = get(x, y, 0), tz0 = get(x, 0, z), t0 = get(x, 0, 0); const D = {}, N = {};
    for (const pi of G.prims) { const n = M.P[pi].pos.n * 3; D[pi] = new Float64Array(n); N[pi] = new Float64Array(n); for (let q = 0; q < n; q++) { D[pi][q] = (tc ? tc.D[pi][q] : 0) - (ty0 ? ty0.D[pi][q] : 0) - (tz0 ? tz0.D[pi][q] : 0) + (t0 ? t0.D[pi][q] : 0); N[pi][q] = (tc ? tc.N[pi][q] : 0) - (ty0 ? ty0.N[pi][q] : 0) - (tz0 ? tz0.N[pi][q] : 0) + (t0 ? t0.N[pi][q] : 0); } }
    targets.push({ kind: 'xyz', i, j, k, name: `${G.key}_x${x}_y${y}_z${z}` }); slots.push({ D, N, g: tc ? tc.g : 0, res: tc ? tc.res : 0, rx: tc ? tc.rx : false }); }); }));
  // 层级加密结点（G.refine：[{at:[x,y,z], hx:[l,c,r], hy, hz}]）：槽 = T(结点) − 当前所有槽在该结点的插值（加密帽互不重叠于彼此结点）
  if (G.refine) { const coarse = targets.length; for (const Rf of G.refine) { const [x, y, z] = Rf.at; const t = get(x, y, z); const w = corrWeightsSP({ src: G.src, xs: G.xs, ys: G.ys, zs: G.zs, targets: targets.slice(0, coarse) }, { [G.src]: qE(x, y, z).toArray() });
    const D = {}, N = {}; for (const pi of G.prims) { const n = M.P[pi].pos.n * 3; D[pi] = Float64Array.from(t.D[pi]); N[pi] = Float64Array.from(t.N[pi]); w.forEach((wk, k) => { if (!wk) return; for (let q = 0; q < n; q++) { D[pi][q] -= wk * slots[k].D[pi][q]; N[pi][q] -= wk * slots[k].N[pi][q]; } }); }
    targets.push({ kind: 'hat', hx: Rf.hx, hy: Rf.hy, hz: Rf.hz, name: `${G.key}_f_x${x}_y${y}_z${z}` }); slots.push({ D, N, g: t.g, res: t.res, rx: t.rx }); } }
  // f2：groups[].seamFade = { with: 2, d: [d0, d1] }（可选）：本组各图元顶点 D 乘 s = smoothstep((dist − d0)/(d1 − d0))，dist = 静止（绑定）位置到「与图元 with 共焊接（位置 1e-5 取整相同）的本图元顶点」的最近欧氏距离——
  //   缝点 s=0（不动）、离缝 ≥d1 全量；对所有槽同一逐顶点系数 → 插值仍是关节角的连续函数，且是距离的连续函数，不看姿势。缺省时与 f1k 逐字节相同。
  if (G.seamFade) { const SF = G.seamFade; const key = (X, i) => `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; const Xw = M.P[SF.with].X; const ks = new Set(); for (let i = 0; i < M.P[SF.with].pos.n; i++) ks.add(key(Xw, i));
    const ssF = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }; report.groups[G.key] = { seamFade: {} };
    for (const pi of G.prims) { const X = M.P[pi].X, n = M.P[pi].pos.n; const seam = []; for (let i = 0; i < n; i++) if (ks.has(key(X, i))) seam.push(i);
      const sc = new Float64Array(n); let nfade = 0; for (let i = 0; i < n; i++) { let dm = Infinity; for (const j of seam) { const d = Math.hypot(X[3*i]-X[3*j], X[3*i+1]-X[3*j+1], X[3*i+2]-X[3*j+2]); if (d < dm) dm = d; } sc[i] = ssF((dm - SF.d[0]) / (SF.d[1] - SF.d[0])); if (sc[i] < 1) nfade++; }
      for (const s of slots) { const d = s.D[pi], nn = s.N[pi]; for (let i = 0; i < n; i++) if (sc[i] < 1) for (let k = 0; k < 3; k++) { d[3*i+k] *= sc[i]; nn[3*i+k] *= sc[i]; } }
      report.groups[G.key].seamFade[pi] = { seamVerts: seam.length, faded: nfade }; } }
  // 稀疏化（<0.01 mm 置 0）→ float32
  const thr = C.thr ?? 1e-5; let nz = {}; for (const s of slots) for (const pi of G.prims) { const d = s.D[pi], nn = s.N[pi], f = new Float32Array(d.length), fn = new Float32Array(d.length); let c = 0;
    for (let i = 0; i < d.length / 3; i++) { if (Math.hypot(d[3*i], d[3*i+1], d[3*i+2]) < thr) continue; c++; for (let k = 0; k < 3; k++) { f[3*i+k] = d[3*i+k]; fn[3*i+k] = nn[3*i+k]; } } s.D[pi] = f; s.N[pi] = fn; nz[pi] = Math.max(nz[pi] || 0, c); }
  // 去掉全零槽（增益 0 的结点）：不占 morph 数
  for (let k = slots.length - 1; k >= 0; k--) if (G.prims.every(pi => slots[k].D[pi].every(v => v === 0))) { slots.splice(k, 1); targets.splice(k, 1); }
  const cfg = { version: C.version || 'f1', relax: G.relax ? { nodes: G.relax.nodes, params: RX } : undefined, prims: G.prims, src: G.src, sides: { [G.src]: { src: G.src }, ...(G.hipFade ? Object.fromEntries(G.hipFade.bones.map(n => [n, { src: n }])) : {}) }, ...(G.hipFade ? { hipFade: G.hipFade } : {}), xs: G.xs, ys: G.ys, zs: G.zs, fade: G.fade, targets: targets.map(t => ({ ...t })), normals: C.normals !== false, ymask: G.ymask, tool: 'spine-f1/tools/sp-corr.mjs' };
  report.groups[G.key] = { ...(report.groups[G.key] || {}), slots: slots.length, mask: Object.fromEntries(G.prims.map(pi => [pi, masks[pi].length])), maxNZ: nz, maxResMM: +(Math.max(...slots.map(s => s.res)) * 1000).toFixed(4), gains: slots.map((s, k) => [targets[k].name, s.g, s.rx]),
    maxDmm: +(Math.max(...slots.map(s => Math.max(...G.prims.map(pi => { let m = 0; const d = s.D[pi]; for (let i = 0; i < d.length; i += 3) m = Math.max(m, Math.hypot(d[i], d[i+1], d[i+2])); return m; })))) * 1000).toFixed(2) };
  report.groups[G.key].slotStats = slots.map((s, k) => { let mx = 0, ss2 = 0, nn = 0; for (const pi of G.prims) { const d = s.D[pi]; for (let i = 0; i < d.length; i += 3) { const h = Math.hypot(d[i], d[i+1], d[i+2]); if (h) { nn++; ss2 += h * h; mx = Math.max(mx, h); } } } return [targets[k].name, +(mx * 1000).toFixed(2), +(Math.sqrt(ss2 / Math.max(1, nn)) * 1000).toFixed(2), nn]; }); // f2：只写报告
  NEW.push({ key: G.key, prims: G.prims, cfg, slots, names: targets.map(t => t.name) });
}
// ---- 写 glb（同 waist-w2/tools/w2-corr.mjs：原 BIN 逐字节保留；新稀疏 index/value view 经 meshopt 压缩追加，值视图指数滤波 mbits）
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo); const MB = C.mbits || 14;
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, MB, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const sparseAcc = (d, idxFrom) => { const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if ((idxFrom || d)[3*i] || (idxFrom || d)[3*i+1] || (idxFrom || d)[3*i+2]) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const a = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) a.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
  J.accessors.push(a); return J.accessors.length - 1; };
const prims = J.meshes[0].primitives;
const zeroAcc = {}; const zeroOf = k => zeroAcc[k] ?? (J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }), zeroAcc[k] = J.accessors.length - 1);
for (const G of NEW) { const off0 = prims[0].targets.length; for (const pr of prims) if (pr.targets.length !== off0) throw Error('各图元 morph 数不同');
  const accs = G.slots.map(s => Object.fromEntries(G.prims.map(pi => [pi, C.normals === false ? { POSITION: sparseAcc(s.D[pi]) } : { POSITION: sparseAcc(s.D[pi]), NORMAL: sparseAcc(s.N[pi], s.D[pi]) }])));
  prims.forEach((pr, k) => { G.slots.forEach((s, t) => pr.targets.push(G.prims.includes(k) ? { ...accs[t][k] } : { POSITION: zeroOf(k) })); });
  J.meshes[0].weights = [...(J.meshes[0].weights || []), ...G.names.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...G.names];
  J.extras.jointFix[G.key] = { ...G.cfg, offset: off0 }; report.groups[G.key].offset = off0; }
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j f1 spine corr (spine-f1/tools/sp-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); let bad = 0; gI.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
report.size = fs.statSync(OUT).size; report.origViewMismatch = bad;
report.selfTest = Object.fromEntries(NEW.map(G => [G.key, { stand: corrWeightsSP(J.extras.jointFix[G.key], {}).every(w => w === 0) }]));
console.log(JSON.stringify({ ...report, groups: Object.fromEntries(Object.entries(report.groups).map(([k, v]) => [k, { ...v, gains: undefined }])) })); if (REP) fs.writeFileSync(REP, JSON.stringify(report, null, 1));
