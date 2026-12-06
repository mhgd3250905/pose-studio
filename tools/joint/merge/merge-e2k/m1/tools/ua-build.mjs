// E2 上臂扭转辅助骨（离线）：每侧在 xxUpperArm 下加 N 根 xxUpperArmTwistK（节点为 xxUpperArm 的子节点，translation = 上臂轴 K/N 处相对上臂的平移，无旋转；
//   extras.uaTwist = { k, n, e0, e1 } —— 运行时 g(e) 参数，页面 GLTFLoader 放进 bone.userData）。
// 重布权重（皮肤 prim0、上衣 prim1，只动原来绑在 xxUpperArm 上的那份权重 w_u，其余骨的权重逐字节不动）：
//   t = 顶点静止位置沿上臂轴的参数（0 = 肩枢轴、1 = 肘枢轴），扭转份额 s(t) = smoothstep((t − t0)/(t1 − t0))（连续函数）；
//   s·N = k + f：w_u 按 uint8 整数拆成 (1−f)·w_u → 骨 k（k = 0 即 xxUpperArm 本身）、其余 → 骨 k+1（和恒等于原 w_u，ψ = 0 时蒙皮逐值不变）。
//   需要第二个槽位但 4 个槽都满时，整份给最近的那根骨（报告计数）。
// 写 glb：原 BIN 保留；改动的 JOINTS_0/WEIGHTS_0 view（prim0/1）与新 IBM view 用 meshopt 重新压缩追加到 BIN 末尾；其余 view 解压后逐字节不变（自检）。
// usage: node tools/ua-build.mjs <in.glb> <out.glb> [N=6] [t0=0.1] [t1=0.9] [e0=0] [e1=90] [report.json]
import fs from 'node:fs';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, OUT, N0, T0, T1, E0, E1, REP] = process.argv.slice(2); const N = +(N0 || 6), t0 = +(T0 ?? 0.1), t1 = +(T1 ?? 0.9), e0 = +(E0 ?? 0), e1 = +(E1 ?? 90);
const g = await readGlb(IN); const R = rig(g); const P = meshData(g); for (const p of P) p.X = restPos(R, p);
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.nodes.some(n => /UpperArmTwist/.test(n.name))) throw Error('输入已有 UpperArmTwist');
const sk = J.skins[0]; const nJ0 = sk.joints.length; const NI = Object.fromEntries(R.names.map((n, i) => [n, i]));
const W = s => R.rest[NI[s]];
const ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const newB = {}; const ibmNew = [];
for (const s of ['left', 'right']) { const A = W(s + 'UpperArm'), B = W(s + 'Forearm'); const uaNode = sk.joints[NI[s + 'UpperArm']]; newB[s] = [NI[s + 'UpperArm']];
  for (let k = 1; k <= N; k++) { const loc = [0, 1, 2].map(c => (B[c] - A[c]) * k / N); J.nodes.push({ name: `${s}UpperArmTwist${k}`, translation: loc, extras: { uaTwist: { k, n: N, e0, e1 } } }); const ni = J.nodes.length - 1;
    (J.nodes[uaNode].children ||= []).push(ni); sk.joints.push(ni); newB[s].push(sk.joints.length - 1); const w = [0, 1, 2].map(c => A[c] + loc[c]);
    // IBM 含量化缩放/偏移（KHR_mesh_quantization）：IBM_t = T(w_u − w_t)·IBM_u，使静止时 T(w_t)·IBM_t = T(w_u)·IBM_u
    const Iu = Array.from(R.ibm.slice(NI[s + 'UpperArm'] * 16, NI[s + 'UpperArm'] * 16 + 16)); const m = Iu.slice(); for (let c = 0; c < 4; c++) { for (let r = 0; r < 3; r++) m[4 * c + r] += -loc[r] * Iu[4 * c + 3]; }
    ibmNew.push(m); } }
if (sk.joints.length > 255) throw Error('JOINTS_0 是 uint8');
// 权重
const rep = { N, t0, t1, e0, e1, prims: {} }; const BV = [];
for (const pi of [0, 1]) { const pr = J.meshes[0].primitives[pi]; const jv = J.accessors[pr.attributes.JOINTS_0].bufferView, wv = J.accessors[pr.attributes.WEIGHTS_0].bufferView;
  if (J.accessors[pr.attributes.JOINTS_0].componentType !== 5121 || J.accessors[pr.attributes.WEIGHTS_0].componentType !== 5121) throw Error('期望 uint8 JOINTS/WEIGHTS');
  const VJ = new Uint8Array(g.views[jv]), VW = new Uint8Array(g.views[wv]); const p = P[pi]; let chg = 0, full = 0, hist = {};
  for (let i = 0; i < p.pos.n; i++) for (const s of ['left', 'right']) { const ub = NI[s + 'UpperArm']; let c = -1; for (let q = 0; q < 4; q++) if (VW[4*i+q] && VJ[4*i+q] === ub) c = q; if (c < 0) continue;
    const A = W(s + 'UpperArm'), B = W(s + 'Forearm'); const ax = [0, 1, 2].map(k => B[k] - A[k]); const L2 = ax.reduce((a, x) => a + x * x, 0);
    const t = ((p.X[3*i] - A[0]) * ax[0] + (p.X[3*i+1] - A[1]) * ax[1] + (p.X[3*i+2] - A[2]) * ax[2]) / L2; const sv = ss((t - t0) / (t1 - t0)); const x = sv * N; let k = Math.min(N - 1, Math.floor(x)), f = x - k; if (sv >= 1) { k = N - 1; f = 1; }
    const hb = Math.round(sv * 10) / 10; hist[hb] = (hist[hb] || 0) + 1;
    const wu = VW[4*i+c]; let wa = Math.round(wu * (1 - f)), wb = wu - wa; const ba = newB[s][k], bb = newB[s][k + 1];
    if (wa && wb) { let fr = -1; for (let q = 0; q < 4; q++) if (!VW[4*i+q]) { fr = q; break; } if (fr < 0) { full++; if (f < 0.5) { wa = wu; wb = 0; } else { wa = 0; wb = wu; } } else { VJ[4*i+c] = ba; VW[4*i+c] = wa; VJ[4*i+fr] = bb; VW[4*i+fr] = wb; chg++; continue; } }
    if (wa) VJ[4*i+c] = ba; else VJ[4*i+c] = bb; if (VJ[4*i+c] !== ub) chg++; }
  rep.prims[pi] = { changed: chg, noSlot: full, shareHist: hist }; BV.push([jv, VJ], [wv, VW]); }
// 写出
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
for (const [bv, data] of BV) { const e = J.bufferViews[bv].extensions.EXT_meshopt_compression; const enc = MeshoptEncoder.encodeGltfBuffer(data, e.count, e.byteStride, e.mode);
  e.byteOffset = off; e.byteLength = enc.byteLength; parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); } }
// IBM：旧 54 个 + 新 2N 个，新 view
{ const ia = J.accessors[sk.inverseBindMatrices]; const old = new Float32Array(g.views[ia.bufferView].buffer.slice(g.views[ia.bufferView].byteOffset, g.views[ia.bufferView].byteOffset + nJ0 * 64));
  const all = new Float32Array((nJ0 + ibmNew.length) * 16); all.set(old); ibmNew.forEach((m, j) => all.set(m, (nJ0 + j) * 16)); const raw = new Uint8Array(all.buffer);
  const enc = MeshoptEncoder.encodeGltfBuffer(raw, all.length / 16, 64, 'ATTRIBUTES'); let fo = J.buffers[1].byteLength; fo += pad4(fo);
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: 64, mode: 'ATTRIBUTES', count: all.length / 16 } } });
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.buffers[1].byteLength = fo + raw.byteLength; ia.bufferView = J.bufferViews.length - 1; ia.byteOffset = 0; ia.count = all.length / 16; }
J.buffers[0].byteLength = off; J.extras.jointFix.uaTwist = { version: 'e2', n: N, t0, t1, e0, e1, bones: ['left', 'right'].flatMap(s => Array.from({ length: N }, (_, k) => `${s}UpperArmTwist${k + 1}`)), tool: 'elbow-e2/tools/ua-build.mjs' };
J.asset.generator = 'coach-v6j e2 upper-arm twist (elbow-e2/tools/ua-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); const M2 = new Map(BV); let bad = 0; const diffViews = []; g.views.forEach((v, i) => { const ref = M2.get(i) || v; if (Buffer.compare(Buffer.from(ref), Buffer.from(g2.views[i])) !== 0) bad++; if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) diffViews.push(i); });
// 权重和不变（每顶点 uint8 总和逐值相同）
let sumBad = 0; for (const [bv] of BV) { const a = new Uint8Array(g.views[bv]), c = new Uint8Array(g2.views[bv]); if (J.accessors[J.meshes[0].primitives[0].attributes.WEIGHTS_0].bufferView === bv || J.accessors[J.meshes[0].primitives[1].attributes.WEIGHTS_0].bufferView === bv) for (let i = 0; i < a.length; i += 4) if (a[i] + a[i+1] + a[i+2] + a[i+3] !== c[i] + c[i+1] + c[i+2] + c[i+3]) sumBad++; }
rep.verify = { mismatch: bad, changedViews: diffViews, weightSumBad: sumBad, joints: sk.joints.length, size: fs.statSync(OUT).size };
console.log(JSON.stringify(rep));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
