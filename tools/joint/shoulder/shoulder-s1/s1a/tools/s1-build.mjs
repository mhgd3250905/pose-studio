// S1 肩部权重重布 + 驱动配置（离线 builder 步骤 A；可叠加：只改皮肤 prim0、上衣 prim1 的 JOINTS_0/WEIGHTS_0/_DQS 三个 view 与 extras.jointFix 肩部配置；
//   不加骨、不改骨序 → 与 E2 上臂扭转骨（ua-build，追加骨 + 只拆 xxUpperArm 那份权重）可按「先 S1 后 ua」叠加）。
// 第一性原理（同髋 r3-B）：子骨绕枢轴转 θ、过渡份额 s 沿极角 φ（离上臂静止骨轴的夹角，枢轴 = UpperArm）变化时，凹侧雅可比行列式 = 1 − θ·|∂s/∂φ|，
//   不翻折 ⇔ 过渡带角宽 Φ > θ（与半径无关；s 沿半径变化只产生剪切）。现网肩带 φ≈20°→100°（Φ≈80°），前屈/下垂/过顶 θ 90–170° 必翻折。
//   新场：s(φ) = C1 坡（φ ≤ phi1 → 1，φ ≥ phi2 → 0，两端 round 圆角）；按离枢轴距离 r 渐退回原份额 s0（rad[0]→rad[1]，径向 → 只剪切）。
//   链 = [父系(原分布保留), ShoulderBlend1..3, UpperArm]，Lv = 4s 线性插在相邻两节之间；带前臂/手/腿骨权重的顶点不动。
//   DQS：场内顶点 _DQS = max(原值, 渐退权重)（链上各节共枢轴，DQS 保持到枢轴距离；带边界 s→0/1 时只剩单骨，LBS = DQS，连续）。
// usage: node tools/s1-build.mjs <in.glb> <params.json|json字符串> <out.glb> [report.json]
import fs from 'node:fs';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const WP = { phi1: 15, phi2: 150, round: 15, rad: [0.14, 0.22], med: [0.07, 0.11], prims: [0, 1], ...(C.w || {}) };
const g = await readGlb(IN); const R = rig(g); const P = meshData(g); for (const p of P) p.X = restPos(R, p);
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const jf = J.extras.jointFix; if (jf.adapt?.leftShoulder) throw Error('输入已有 S1 肩部配置');
const NI = Object.fromEntries(R.names.map((n, i) => [n, i])); const W = n => R.rest[NI[n]];
const ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }; const d2r = Math.PI / 180;
const ramp = (phi, P2 = WP.phi2) => { const p1 = WP.phi1 * d2r, p2 = P2 * d2r, L = p2 - p1, r = Math.min(0.49, WP.round * d2r / L); let x = (p2 - phi) / L; if (x <= 0) return 0; if (x >= 1) return 1; const k = 1 / (1 - r);
  if (x < r) return k * x * x / (2 * r); if (x > 1 - r) { const y = 1 - x; return 1 - k * y * y / (2 * r); } return k * (x - r / 2); };
const SIDES = ['left', 'right'].map(s => { const A = W(s + 'UpperArm'), B = W(s + 'Forearm'); const ax = [0, 1, 2].map(k => B[k] - A[k]); const l = Math.hypot(...ax);
  return { s, sg: s === 'left' ? 1 : -1, A, ax: ax.map(v => v / l), chain: [null, ...[1, 2, 3].map(k => NI[s + 'ShoulderBlend' + k]), NI[s + 'UpperArm']] }; });
const LOW = new Set(R.names.map((n, i) => /Forearm|Hand|WristBend|Thigh|Shin|Foot|Patella|pelvis|spineLower|UpperArmTwist/.test(n) ? i : -1).filter(i => i >= 0));
const rep = { WP, prims: {} }; const BV = [];
for (const pi of WP.prims) { const pr = J.meshes[0].primitives[pi]; const jv = J.accessors[pr.attributes.JOINTS_0].bufferView, wv = J.accessors[pr.attributes.WEIGHTS_0].bufferView, dv = J.accessors[pr.attributes._DQS].bufferView;
  const VJ = new Uint8Array(g.views[jv]).slice(), VW = new Uint8Array(g.views[wv]).slice(); const DQ = new Float32Array(new Uint8Array(g.views[dv]).slice().buffer); const p = P[pi];
  let chg = 0, merged = 0, maxDs = 0, dqUp = 0;
  for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const S = SIDES[x >= 0 ? 0 : 1];
    const u = [x - S.A[0], y - S.A[1], z - S.A[2]]; const r = Math.hypot(...u); if (r >= WP.rad[1] || r < 1e-6) continue;
    const m = new Map(); let low = false; for (let c = 0; c < 4; c++) { const w = VW[4*i+c]; if (!w) continue; const j = VJ[4*i+c]; if (LOW.has(j)) low = true; m.set(j, (m.get(j) || 0) + w / 255); } if (low) continue;
    const chainSet = new Set(S.chain.slice(1)); let s0 = 0, par = new Map(), pt = 0; for (const [j, w] of m) { const k = S.chain.indexOf(j); if (k > 0) s0 += w * k / 4; else { par.set(j, w); pt += w; } }
    // 另一侧肩链的骨（极少数中线顶点）当作父系保留
    const phi = Math.acos(Math.max(-1, Math.min(1, (u[0] * S.ax[0] + u[1] * S.ax[1] + u[2] * S.ax[2]) / r)));
    const fd = (1 - ss((r - WP.rad[0]) / (WP.rad[1] - WP.rad[0]))) * ss((S.sg * x - WP.med[0]) / (WP.med[1] - WP.med[0])); /* 径向渐退 × 内侧（颈根）渐退 */ const ta = (u[0] * S.ax[0] + u[1] * S.ax[1] + u[2] * S.ax[2]); /* 方向相关角宽：下方（腋下→侧胸壁）是真实接触面，角宽只到侧壁 phi2lo；前/后/上方用 phi2。down = 垂直骨轴分量的朝下程度（连续）→ phi2 平滑过渡 */
    let P2 = WP.phi2; if (WP.phi2lo != null) { const pe = [u[0] - ta * S.ax[0], u[1] - ta * S.ax[1], u[2] - ta * S.ax[2]]; const pl = Math.hypot(...pe) || 1; const down = -pe[1] / pl; P2 = WP.phi2 + (WP.phi2lo - WP.phi2) * ss((down - WP.down[0]) / (WP.down[1] - WP.down[0])); }
    const sF = WP.axial ? Math.max(ramp(phi, P2), ss((ta - WP.axial[0]) / (WP.axial[1] - WP.axial[0]))) : ramp(phi, P2); /* 上臂段保护：沿骨轴坐标 t（臂上 ≈ 径向 → 只剪切）超过 axial 后 s → 1 */ const s = fd * sF + (1 - fd) * s0;
    if (Math.abs(s - s0) < 1e-4 && fd < 1e-4) continue;
    if (pt <= 1e-6) { if (s < 1 - 1e-6) { par.set(NI[S.s + 'Scapula'], 1); pt = 1; } }
    const out = new Map(); const add = (j, w) => { if (w > 1e-6) out.set(j, (out.get(j) || 0) + w); };
    const put = (k, w) => { if (k === 0) { for (const [pj, pw] of par) add(pj, w * pw / pt); } else add(S.chain[k], w); };
    const Lv = 4 * s, k = Math.min(3, Math.floor(Lv)), f = Lv - k; put(k, 1 - f); put(k + 1, f);
    let Lw = [...out.entries()].sort((a, c) => c[1] - a[1]); while (Lw.length > 4) { const [, w] = Lw.pop(); const t = Lw.find(([j]) => !chainSet.has(j)) || Lw[0]; t[1] += w; merged++; Lw.sort((a, c) => c[1] - a[1]); }
    // uint8 量化，和 = 255（最大余数）
    const raw = Lw.map(([, w]) => w * 255); const fl = raw.map(Math.floor); let rem = 255 - fl.reduce((a, c) => a + c, 0); const ord = raw.map((v, q) => [v - fl[q], q]).sort((a, c) => c[0] - a[0]); for (let q = 0; q < rem; q++) fl[ord[q % ord.length][1]]++;
    const nJ = [0, 0, 0, 0], nW = [0, 0, 0, 0]; Lw.forEach(([j], q) => { nJ[q] = j; nW[q] = fl[q]; });
    const om = new Map(), nm = new Map(); for (let c = 0; c < 4; c++) { if (VW[4*i+c]) om.set(VJ[4*i+c], (om.get(VJ[4*i+c]) || 0) + VW[4*i+c]); if (nW[c]) nm.set(nJ[c], (nm.get(nJ[c]) || 0) + nW[c]); }
    let diff = om.size !== nm.size; for (const [j, w] of nm) if (om.get(j) !== w) diff = true;   // 只换槽位顺序不算改动（保留原字节）
    if (diff) { for (let c = 0; c < 4; c++) { VJ[4*i+c] = nJ[c]; VW[4*i+c] = nW[c]; } chg++; maxDs = Math.max(maxDs, Math.abs(s - s0)); }
    const dn = Math.max(DQ[i], fd); if (diff && s > 1e-3 && dn > DQ[i] + 1e-7) { DQ[i] = dn; dqUp++; } }
  rep.prims[pi] = { changed: chg, merged, maxDs: +maxDs.toFixed(3), dqsUp: dqUp }; BV.push([jv, VJ], [wv, VW], [dv, new Uint8Array(DQ.buffer)]); }
// 驱动配置
const DR = { span: 135, bmin: 1, c: 1, swing: false, swTh: true, crease: 0, k: 0.9, xc: 0.5, tb: 1, ...(C.drive || {}) };
for (const S of SIDES) { jf.adapt[S.s + 'Shoulder'] = { src: S.s + 'UpperArm', d0: S.ax.map(v => +v.toFixed(5)), ...DR }; for (const h of jf.helpers) if (h.name.startsWith(S.s + 'ShoulderBlend')) { h.x = h.f; h.ad = S.s + 'Shoulder'; } }
jf.shoulderS1 = { version: 's1', weights: WP, tool: 'shoulder-s1/tools/s1-build.mjs' };
// 写出
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
for (const [bv, data] of BV) { const e = J.bufferViews[bv].extensions.EXT_meshopt_compression; const enc = MeshoptEncoder.encodeGltfBuffer(data, e.count, e.byteStride, e.mode);
  e.byteOffset = off; e.byteLength = enc.byteLength; parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); } }
J.buffers[0].byteLength = off; J.asset.generator = 'coach-v6j s1 shoulder (shoulder-s1/tools/s1-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); const M2 = new Map(BV); let bad = 0; g.views.forEach((v, i) => { const ref = M2.get(i) || v; if (Buffer.compare(Buffer.from(ref), Buffer.from(g2.views[i])) !== 0) bad++; });
rep.verify = { mismatch: bad, size: fs.statSync(OUT).size }; rep.drive = DR; console.log(JSON.stringify(rep)); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
