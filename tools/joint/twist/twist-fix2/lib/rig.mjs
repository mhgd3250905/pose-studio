// shoulder-s4 版 = merge-a5f2 版 + XG 加 corrSF（体检 #13 交叉前屈截面保持，驱动 = corrWeightsS）。
// merge-a5f1 版 = spine-f1 版 + armpit-a5 的 XG corrSA（驱动 = corrWeightsS）。
// spine-f1 版 = seam-shoe 版 + XG 加 corrSL / corrST（脊柱屈伸，site/jointcorr-spine.js corrWeightsSP）。
// twist-fix2 版（= twist-audit 版 + STB 快试 + 后续候选）。twist-audit 版（= spine-twist/lib/rig.mjs + NT2 快试；import 的 src/jointtwist-neck.js = nt2 版，mode 'cap' 逐行同 nt1）
// seam-shoe 版 = merge-s3w2 版 + XG 加 corrHS（腰缝，site/jointcorr.js corrWeights）+ export readAccS。
// merge-s3w2 版 = shoulder-s3 版（S3 XG + 180° 缝展开）+ waist-w2 版的 corrW（site/jointcorr-waist.js，逐字取自 waist-w2/lib/rig.mjs）。
// shoulder-s2 版（+ corrS 多图元肩部修正层，site/jointcorr-shoulder.js）。原：wrist-wb 版（基于 wrist-wa/lib/rig.mjs，加 WAMODE=sep 轴分离与可选分摊比例）。原注释：wrist-wa 版（复制自 offload-next3/lib/rig.mjs，只加 W-A：WA=1 或 opts.wa）。CPU 骨架 + 蒙皮（LBS / DQS / 按顶点混合）+ 辅助骨驱动（腕 = wristfix-r2 同算法；肩/髋 = jointfix 同算法）
// 与 Pose Studio 页面一致：骨骼局部平移 = 静止世界位置差，局部旋转 = 姿势四元数；骨盆平移 = 帧 p。
import * as T from 'three';
import { readGlb, meshData, rig, restPos, acc } from './glb.mjs';
import { corrWeights, corrWeightsE } from '../site/jointcorr.js';
import { corrWeightsK } from '../site/jointcorr-knee.js';
import { corrWeightsA } from '../site/jointcorr-hipabd.js';
import { corrWeightsS } from '../site/jointcorr-shoulder.js';
import { corrWeightsS3, corrWeightsP } from '../site/jointcorr-scap.js';
import { corrWeightsW } from '../site/jointcorr-waist.js';
import { corrWeightsSP } from '../site/jointcorr-spine.js';
import { neckTwistAngle } from '../src/jointtwist-neck.js';
import { spineTwistAngles } from '../src/jointtwist-spine.js';
import { limbTwistAngle } from '../src/jointtwist-limb.js';
export { T };
export const BASE_PARENT = {
  spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftPatella: 'leftShin', leftFoot: 'leftShin',
  rightThigh: 'pelvis', rightShin: 'rightThigh', rightPatella: 'rightShin', rightFoot: 'rightShin',
};
export async function loadModel(file) {
  const g = await readGlb(file); const R = rig(g); const P = meshData(g);
  for (const p of P) p.X = restPos(R, p);
  const restW = Object.fromEntries(R.names.map((n, i) => [n, new T.Vector3(...R.rest[i])]));
  const PARENT = { ...BASE_PARENT };
  for (const n of R.names) { if (/ForearmTwist|WristBend/.test(n)) PARENT[n] = n.startsWith('left') ? 'leftForearm' : 'rightForearm'; }
  const jf = g.json.extras?.jointFix; if (jf) for (const h of jf.helpers) PARENT[h.name] = h.parent;
  const ibm = R.names.map((n, b) => new T.Matrix4().fromArray(Array.from(R.ibm.slice(b * 16, b * 16 + 16))));
  g.json.meshes[0].primitives.forEach((pr, pi) => { if (pr.attributes._DQS != null) P[pi].dqs = acc(g, pr.attributes._DQS).arr; });
  const dqsMask = P.some(p => p.dqs) ? (pi, i) => (P[pi].dqs ? P[pi].dqs[i] : 0) : null;
  // r3c2 修正形状（morph targets，稀疏，绑定空间）：与页面 jointfix.js 同一驱动（site/jointcorr.js）
  let corr = null; if (jf?.corr) { const pr = g.json.meshes[0].primitives[jf.corr.prim]; corr = { cfg: jf.corr, D: pr.targets.slice(jf.corr.offset || 0, (jf.corr.offset || 0) + jf.corr.targets.length).map(t => readAccS(g, t.POSITION)) }; }
  // E1 肘部修正形状：jf.corrE（皮肤图元 prim，morph 下标 offset 起）
  let corrE = null; if (jf?.corrE) { const C = jf.corrE; const pr = g.json.meshes[0].primitives[C.prim]; corrE = { cfg: C, D: pr.targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION)) }; }
  // K1 膝部修正形状：jf.corrK（裤子图元，morph 下标 offset 起）
  let corrK = null; if (jf?.corrK) { const C = jf.corrK; const pr = g.json.meshes[0].primitives[C.prim]; corrK = { cfg: C, D: pr.targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION)) }; }
  // H1 髋外上侧凹陷修正形状：jf.corrA（裤子图元，morph 下标 offset 起）
  let corrA = null; if (jf?.corrA) { const C = jf.corrA; const pr = g.json.meshes[0].primitives[C.prim]; corrA = { cfg: C, D: pr.targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION)) }; }
  // S2 肩部修正层：jf.corrS（多图元 prims[]，同一组 morph 槽在各图元各有数据，下标 offset 起）
  let corrS = null; if (jf?.corrS) { const C = jf.corrS; corrS = { cfg: C, D: Object.fromEntries(C.prims.map(pi => [pi, g.json.meshes[0].primitives[pi].targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION))])) }; }
  // S3：多图元附加组（corrS3 = 上臂方向驱动，同 corrWeightsS；corrP = 肩胛驱动 corrWeightsP）
  const XG = []; for (const [k, fn] of [['corrS3', corrWeightsS3], ['corrP', corrWeightsP], ['corrHS', corrWeights], ['corrSL', corrWeightsSP], ['corrST', corrWeightsSP], ['corrSA', corrWeightsS], ['corrSF', corrWeightsS]]) if (jf?.[k]) { const C = jf[k]; XG.push({ k, fn, cfg: C, D: Object.fromEntries(C.prims.map(pi => [pi, g.json.meshes[0].primitives[pi].targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION))])) }); }
  // W2 腰部修正层：jf.corrW（多图元 prims[]，同 corrS 写法）
  let corrWz = null; if (jf?.corrW) { const C = jf.corrW; corrWz = { cfg: C, D: Object.fromEntries(C.prims.map(pi => [pi, g.json.meshes[0].primitives[pi].targets.slice(C.offset, C.offset + C.targets.length).map(t => readAccS(g, t.POSITION))])) }; }
  // neck-yaw：jf.neckTwist；环境变量 NKTW=share[,fade0] 覆盖（快试，不改 glb）
  let neckTw = jf?.neckTwist || null; if (process.env.NKTW) { const [sh, ns, f0, gn0, gn1, gh0, gh1] = process.env.NKTW.split(',').map(Number); neckTw = sh ? { src: 'head', dst: 'neck', axis: [0, 1, 0], share: sh, neckShare: ns > 0 ? ns : 0, mode: ns < 0 ? 'cap' : undefined, fade0: f0 || 120, gateNeck: gn1 ? [gn0, gn1] : undefined, gateHead: gh1 ? [gh0, gh1] : undefined } : null; }
  // twist-audit nt2：环境变量 NT2=ρ[,upNeck0,upNeck1,upHead0,upHead1]（度）把 neckTwist 换成 mode 'cap2' 快试（不改 glb）；NT2=off 关掉颈代理
  if (process.env.NT2 != null && neckTw) { const v = process.env.NT2.split(',').map(Number); neckTw = process.env.NT2 === 'off' ? null : { ...neckTw, mode: 'cap2', rho: v[0], gateUpNeck: v.length > 2 ? [v[1], v[2]] : undefined, gateUpHead: v.length > 4 ? [v[3], v[4]] : undefined }; }
  // spine-twist：jf.spineTwist；环境变量 STW=sL,sU[,g0,g1] 覆盖（快试，不改 glb；STW=0 关）
  let spineTw = jf?.spineTwist || null; if (process.env.STW != null) { const [a, b, g0, g1, r1, r2] = process.env.STW.split(',').map(Number); spineTw = a || b ? { bones: ['spineLower', 'spineUpper', 'torso'], axis: [0, 1, 0], share: [a, b], gate: g1 ? [g0, g1] : undefined, rho: r2 ? [r1, r2] : undefined } : null; }
  // twist-fix2 tf1：环境变量 STB=b0,b1 把 spineTwist 换成「接收带自身摆角门」gateBand（去掉 gate）快试；STB=off 不变
  if (process.env.STB && process.env.STB !== 'off' && spineTw) { const [b0, b1, d0, d1, fl] = process.env.STB.split(',').map(Number); spineTw = { ...spineTw, gateBand: [b0, b1] }; if (d1) spineTw.gateDonor = [d0, d1, fl]; delete spineTw.gate; }
  // twist-fix2 ft1：前臂旋前 φ 沿「前臂代理 + 扭转链」的份额。glb 节点 extras：xxForearm.twistShare0 = s0、.twistGate = [f0, f1]（屈肘摆角°），xxForearmTwistK.twistShare = s_k；
  //   或环境变量 FTS=s0,s1,…,s(NT−1),f0,f1 快试（s_NT = 1；左右同）。缺省（无 extras）= 原 sepa（s0 = 0、s_k = k/NT）。
  const ftShare = {}; for (const sd of ['left', 'right']) { let NT = 0; while (R.names.includes(sd + 'ForearmTwist' + (NT + 1))) NT++; if (!NT) continue; const nd = n => g.json.nodes.find(x => x.name === n)?.extras || {};
    let o = null; const f = nd(sd + 'Forearm'); const sk = Array.from({ length: NT }, (_, k) => nd(sd + 'ForearmTwist' + (k + 1)).twistShare);
    if (typeof f.twistShare0 === 'number' && sk.every(x => typeof x === 'number')) o = { s0: f.twistShare0, s: sk, gate: f.twistGate };
    if (process.env.FTS) { const e = process.env.FTS.split(',').map(Number); o = { s0: e[0], s: [...e.slice(1, NT), 1], gate: [e[NT], e[NT + 1]] }; }
    ftShare[sd] = o; }
  // twist-fix2 sh1 快试：环境变量 ADAPT='leftShoulder,rightShoulder={"swing":true}'（同 tools/tprof.mjs 语法）改 jf.adapt（不改 glb）
  if (process.env.ADAPT && jf?.adapt) for (const kv of process.env.ADAPT.split(';')) { const [k, js] = kv.split('='); for (const a of k.split(',')) if (jf.adapt[a]) Object.assign(jf.adapt[a], JSON.parse(js)); }
  // twist-fix2 at1：jf.limbTwist（足自转分给小腿代理骨）；环境变量 LTW=share,rho,k0,k1[,f0,f1] 快试（轴 = 足→小腿静止方向，朝上，与滑块 Y 同向），LTW=off 关
  let limbTw = jf?.limbTwist || null; if (process.env.LTW) { if (process.env.LTW === 'off') limbTw = null; else { const [sh, rho, k0, k1, f0, f1] = process.env.LTW.split(',').map(Number);
    const ax = s => { const v = restW[s + 'Shin'].clone().sub(restW[s + 'Foot']).normalize(); return [v.x, v.y, v.z].map(x => +x.toFixed(6)); };
    limbTw = { pairs: ['left', 'right'].map(s => ({ src: s + 'Foot', dst: s + 'Shin', axis: ax(s) })), share: sh, rho, gateKnee: [k0, k1], gateAnkle: f1 ? [f0, f1] : undefined }; } }
  return { g, R, P, restW, PARENT, jf, ibm, file, dqsMask, corr, corrE, corrK, corrA, corrS, XG, corrWz, neckTw, spineTw, limbTw, ftShare };
}
const CTA = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
export function readAccS(g, i) { const a = g.json.accessors[i]; const k = { SCALAR: 1, VEC3: 3 }[a.type]; const out = new Float64Array(a.count * k);
  const rv = (bvI, ct, n, kk, off = 0) => { const v = g.views[bvI]; return new CTA[ct](v.buffer.slice(v.byteOffset + off, v.byteOffset + off + n * kk * CTA[ct].BYTES_PER_ELEMENT)); };
  if (a.bufferView != null) { const A = rv(a.bufferView, a.componentType, a.count, k, a.byteOffset || 0); for (let j = 0; j < out.length; j++) out[j] = A[j]; }
  if (a.sparse) { const s = a.sparse; const I = rv(s.indices.bufferView, s.indices.componentType, s.count, 1, s.indices.byteOffset || 0), V = rv(s.values.bufferView, a.componentType, s.count, k, s.values.byteOffset || 0);
    for (let j = 0; j < s.count; j++) for (let c = 0; c < k; c++) out[I[j] * k + c] = V[j * k + c]; }
  return out; }
export function corrWW(M, L) { if (!M.corrWz) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeightsW(M.corrWz.cfg, Q); }
export function corrWS(M, L) { if (!M.corrS) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeightsS(M.corrS.cfg, Q); }
export function corrWA(M, L) { if (!M.corrA) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeightsA(M.corrA.cfg, Q); }
export function corrWK(M, L) { if (!M.corrK) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeightsK(M.corrK.cfg, Q); }
export function corrWE(M, L) { if (!M.corrE) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeightsE(M.corrE.cfg, Q); }
export function corrW(M, L) { if (!M.corr) return null; const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeights(M.corr.cfg, Q); }
export function frameToL(fr) { const L = {}; for (const [k, v] of Object.entries(fr.q)) L[k] = new T.Quaternion(...v).normalize(); return L; }
export function boneWorld(M, L, pelvisPos) {
  const W = {};
  const get = n => { if (W[n]) return W[n]; const p = M.PARENT[n]; const loc = new T.Matrix4();
    const pos = p ? M.restW[n].clone().sub(M.restW[p]) : (pelvisPos ? new T.Vector3(...pelvisPos) : M.restW[n]);
    loc.compose(pos, L[n] || new T.Quaternion(), new T.Vector3(1, 1, 1)); W[n] = p ? get(p).clone().multiply(loc) : loc; return W[n]; };
  for (const n of M.R.names) get(n); return W;
}
// ---------- 辅助骨驱动 ----------
const twistAngle = (q, a) => { let qq = q.clone(); if (qq.w < 0) qq.set(-qq.x, -qq.y, -qq.z, -qq.w); return 2 * Math.atan2(qq.x * a.x + qq.y * a.y + qq.z * a.z, qq.w); };
// W-A（= 页面 wrist-wa/site/wristfix-r3.js）：φ = 前臂局部旋转绕 ah（前臂静止轴去掉肘铰链 y 分量）的扭转；蒙皮里前臂骨换成 W[forearm]·T(ah,−φ)（代理骨），
//   有效手 q_h' = T(ah,φ)·q_h，ForearmTwistK = T(ah,−φ)·T(a,θk/NT)、WristBendK = T(ah,−φ)·slerp(I,sw,k/NB)·T(a,θ)；手骨、前臂骨本身不动。返回 { left: φ, right: φ }。
export const WA = { on: !!process.env.WA, mode: process.env.WAMODE || 'wa', share: process.env.WASHARE || '' };
// W-B 版本可选 mode：
//   'wa'  = W-A 原算法（θ = T(ah,φ)·q_h 绕 a 的扭转，链 T(ah,−φ)·T(a,θk/NT)）
//   'sepa' = 同 sep 但 φ（仍绕 ah 量取，纯屈肘 φ≡0）绕骨轴 a 施加：代理骨 = T(a,−φ)、链 X_k = T(a,−φ(1−k/NT))·R2_k → 代理骨方向 = 真前臂方向，整条链只绕 a 转（W-B 采用）
//   'sep' = 轴分离：前臂扭转 φ 只绕 ah 分摊，手自身扭转 θh 仍绕 a（= r2）：链 X_k = T(ah,−φ(1−k/NT))·R2_k，腕弯骨 = R2（不带 φ），φ=0 时与 r2 逐值相同
export function waShare(M, L, s, phi) { if (!WA.share) return 1; const [e0, e1, s1] = WA.share.split(',').map(Number);   // 分摊比例 = 前臂摆角（屈肘角，连续）的平滑函数
  const a = M.restW[s + 'Hand'].clone().sub(M.restW[s + 'Forearm']).normalize(); const d = a.clone().applyQuaternion(L[s + 'Forearm'] || new T.Quaternion()); const e = Math.acos(Math.max(-1, Math.min(1, d.dot(a)))) * 180 / Math.PI;
  const u = Math.max(0, Math.min(1, (e - e0) / (e1 - e0))); return 1 + (s1 - 1) * u * u * (3 - 2 * u); }
export function driveWrist(M, L) {
  const PHI = {};
  for (const s of ['left', 'right']) {
    if (!M.restW[s + 'ForearmTwist1']) continue;
    const a = M.restW[s + 'Hand'].clone().sub(M.restW[s + 'Forearm']).normalize(); let q = (L[s + 'Hand'] || new T.Quaternion()).clone().normalize();
    let NT = 0; while (M.restW[s + 'ForearmTwist' + (NT + 1)]) NT++; let NB = 1; while (M.restW[s + 'WristBend' + NB]) NB++;
    if (WA.on && (WA.mode === 'sep' || WA.mode === 'sepa')) {
      const ah = new T.Vector3(a.x, 0, a.z).normalize(); const qf = (L[s + 'Forearm'] || new T.Quaternion()).clone().normalize(); if (qf.w < 0) qf.set(-qf.x, -qf.y, -qf.z, -qf.w);
      const phi = 2 * Math.atan2(qf.x * ah.x + qf.y * ah.y + qf.z * ah.z, qf.w); const sh = waShare(M, L, s, phi); const pe = phi * sh; const ax = WA.mode === 'sepa' ? a : ah; PHI[s] = { phi: pe, ah: ax };
      const th = twistAngle(q, a); const t = new T.Quaternion().setFromAxisAngle(a, th); const sw = q.clone().multiply(t.clone().invert());
      // ft1：g = 1 − smoothstep(f0, f1, 屈肘摆角)（前臂静止轴 a 经 q_f 后与 a 的夹角）；s0' = g·s0、s_k' = (1−g)·k/NT + g·s_k；代理骨 = T(a, −φ(1 − s0'))；手自身扭转 θ 仍按 k/NT
      const FS = M.ftShare?.[s]; let s0e = 0, ske = null; if (FS) { const u = a.clone().applyQuaternion(qf); const sw = Math.acos(Math.max(-1, Math.min(1, u.dot(a)))) * 180 / Math.PI; const x = Math.min(1, Math.max(0, (sw - FS.gate[0]) / (FS.gate[1] - FS.gate[0]))); const gg = 1 - x * x * (3 - 2 * x);
        s0e = gg * FS.s0; ske = FS.s.map((v, k) => (1 - gg) * (k + 1) / NT + gg * v); PHI[s].phi = pe * (1 - s0e); }
      for (let k = 1; k <= NT; k++) L[s + 'ForearmTwist' + k] = new T.Quaternion().setFromAxisAngle(ax, -pe * (1 - (ske ? ske[k - 1] : k / NT))).multiply(new T.Quaternion().setFromAxisAngle(a, th * k / NT));
      for (let k = 1; k < NB; k++) L[s + 'WristBend' + k] = new T.Quaternion().identity().slerp(sw, k / NB).multiply(t);
      continue;
    }
    let tfi = null; if (WA.on) { const ah = new T.Vector3(a.x, 0, a.z).normalize(); const qf = (L[s + 'Forearm'] || new T.Quaternion()).clone().normalize(); if (qf.w < 0) qf.set(-qf.x, -qf.y, -qf.z, -qf.w);
      const phi = 2 * Math.atan2(qf.x * ah.x + qf.y * ah.y + qf.z * ah.z, qf.w); PHI[s] = { phi, ah }; tfi = new T.Quaternion().setFromAxisAngle(ah, -phi); q = new T.Quaternion().setFromAxisAngle(ah, phi).multiply(q).normalize(); }
    const th = twistAngle(q, a); const t = new T.Quaternion().setFromAxisAngle(a, th); const sw = q.clone().multiply(t.clone().invert());
    for (let k = 1; k <= NT; k++) { const r = new T.Quaternion().setFromAxisAngle(a, th * k / NT); L[s + 'ForearmTwist' + k] = tfi ? tfi.clone().multiply(r) : r; }
    for (let k = 1; k < NB; k++) { const r = new T.Quaternion().identity().slerp(sw, k / NB).multiply(t); L[s + 'WristBend' + k] = tfi ? tfi.clone().multiply(r) : r; }
  }
  L.__waPhi = PHI; return L;
}
// jointfix：每个辅助骨 = 父骨坐标系下 slerp(I, q_src, f)；q_src = 被分摊关节（UpperArm / Thigh）的局部旋转。
// 可选 swing/twist 拆分：twistShare 单独分配（避免糖纸拧）。
// r3a 自适应过渡带（与 site/jointfix.js 同一公式）：摆角 θ = 大腿轴静止方向 d0 与旋转后方向的夹角（不含绕骨轴扭转）；
//   过渡带占权重角宽的比例 β = clamp(c·θ/span, bmin, 1)；第 k 节辅助骨份额 f = clamp((x_k − (1−β))/β, 0, 1)。
//   雅可比：凹侧行列式 = 1 − θ/(β·span) > 0 ⇔ β > θ/span —— 小角度时过渡带收窄贴近大腿（小腹不跟着动），大角度时展开到全角宽（不翻折）。
// 摆动/扭转拆分：q = swing · twist（twist 绕静止骨轴 d0）。链上按 swing^f · twist^f 分摊：摆动走最短弧（角度 = 摆角，比 q 的总转角小），
//   扭转沿极角分摊只产生切向剪切、不压缩 → 凹侧翻折只取决于摆角。
export function swingTwist(q, d0) { const d = new T.Vector3(...d0); const p = q.x * d.x + q.y * d.y + q.z * d.z; const tw = new T.Quaternion(d.x * p, d.y * p, d.z * p, q.w); const l = Math.hypot(tw.x, tw.y, tw.z, tw.w);
  if (l < 1e-8) tw.set(0, 0, 0, 1); else { tw.x /= l; tw.y /= l; tw.z /= l; tw.w /= l; } if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
  const sw = q.clone().multiply(tw.clone().invert()); if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w); return [sw, tw]; }
// 折缝集中（r3a crease）：转角 θ 超过过渡带角宽（θ > k·span）时，雅可比必为负（必翻折）。与其让整条宽过渡带都轻微翻折（大片三角形互穿），
//   不如让过渡带大部分保持斜率 κ = k·span/θ（不翻折），把多出的 (1−κ)·θ 集中到 x_c 处一节（真实人体的腹股沟折缝）。θ ≤ k·span 时 κ=1，与线性分摊完全相同。
//   θ 取 q 的总转角（链上按 slerp(I,q,f) 分摊，绕同一轴）。
export function creaseF(x, q, a) { const th = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI; const kap = Math.min(1, a.k * a.span / Math.max(th, 1e-6));
  return kap * x + (1 - kap) * (x >= a.xc ? 1 : 0); }
export function adaptBeta(a, q) { if (a.bmin >= 1) return 1; if (!q) return a.bmin; const d0 = new T.Vector3(...a.d0); const d1 = d0.clone().applyQuaternion(q); const th = Math.acos(Math.max(-1, Math.min(1, d0.dot(d1)))) * 180 / Math.PI;
  return Math.min(1, Math.max(a.bmin, a.c * th / a.span)); }
// S3 180° 缝（= site/jointfix.js 同式）：adapt.unwrap = [LIM, SEEK] 时，若给了状态对象 M.jfState（模拟页面逐帧），被分摊旋转 q 沿上一帧连续展开
//   （取与上一帧同半球的 ±q，总转角 α' 可过 180°；α' > LIM 或一步 > SEEK° 回主值 w≥0），辅助骨 = 绕同轴 f·α'。无状态（扫描、分享码一次性求值）时取主值，与 s2 逐位相同。
export function powQ(q, f) { const v = Math.hypot(q.x, q.y, q.z); if (v < 1e-12) return new T.Quaternion(); const a = 2 * Math.atan2(v, q.w) * f, s = Math.sin(a / 2) / v; return new T.Quaternion(q.x * s, q.y * s, q.z * s, Math.cos(a / 2)); }
function unwrapQ(M, a, q0) { const st = M.jfState; const q = q0.clone().normalize(); const P = st && st[a.src];
  if (P) { if (q.dot(P) < 0) q.set(-q.x, -q.y, -q.z, -q.w); const step = 2 * Math.acos(Math.min(1, Math.abs(q.dot(P)))) * 180 / Math.PI, al = 2 * Math.acos(Math.max(-1, Math.min(1, q.w))) * 180 / Math.PI;
    if (step > a.unwrap[1] || al > a.unwrap[0]) { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); } }
  else if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  if (st) st[a.src] = q.clone(); return q; }
export function driveJoint(M, L) {
  if (!M.jf) return L;
  const AD = {}; if (M.jf.adapt) for (const [k, a] of Object.entries(M.jf.adapt)) AD[k] = adaptBeta(a, L[a.src]);
  const UQ = {}; if (M.jf.adapt) for (const a of Object.values(M.jf.adapt)) if (a.unwrap) UQ[a.src] = unwrapQ(M, a, L[a.src] || new T.Quaternion());
  for (const h of M.jf.helpers) {
    const q = (L[h.src] || new T.Quaternion()).clone().normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    if (h.ad && AD[h.ad] != null) { const a = M.jf.adapt[h.ad]; const b = AD[h.ad]; const f = a.crease ? creaseF(h.x, q, a) : b >= 1 ? h.f : Math.min(1, Math.max(0, (h.x - (1 - b)) / b));
      const uq = a.unwrap && UQ[a.src]; if (uq && uq.w < 0 && !a.swing) { L[h.name] = powQ(uq, f); continue; }
      if (a.swing) { const [sw, tw] = swingTwist(q, a.d0); L[h.name] = new T.Quaternion().identity().slerp(sw, f).multiply(new T.Quaternion().identity().slerp(tw, f)); }
      else L[h.name] = new T.Quaternion().identity().slerp(q, f); continue; }
    if (h.src2) { const q2 = (L[h.src2] || new T.Quaternion()).clone().normalize(); if (q.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q.slerp(q2, 0.5); }
    L[h.name] = new T.Quaternion().identity().slerp(q, h.f);
  }
  return L;
}
export function drive(M, L) { driveWrist(M, L); driveJoint(M, L); return L; }
export function skinMats(M, W, PHI) { return M.R.names.map((n, b) => { const P = PHI && /^(left|right)Forearm$/.test(n) ? PHI[n.slice(0, -7)] : null;
  return P ? W[n].clone().multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromAxisAngle(P.ah, -P.phi))).multiply(M.ibm[b]) : W[n].clone().multiply(M.ibm[b]); }); }
// DQS 准备：每骨 skin 矩阵 = [s·R | t]，s 全骨一致（量化缩放）
function dq(S) {
  const m = S.elements; const s = Math.hypot(m[0], m[1], m[2]);
  const R3 = new T.Matrix4().set(m[0] / s, m[4] / s, m[8] / s, 0, m[1] / s, m[5] / s, m[9] / s, 0, m[2] / s, m[6] / s, m[10] / s, 0, 0, 0, 0, 1);
  const q = new T.Quaternion().setFromRotationMatrix(R3); const t = [m[12], m[13], m[14]];
  // dual = 0.5 * (t,0) * q
  const d = [0.5 * (t[0] * q.w + t[1] * q.z - t[2] * q.y), 0.5 * (-t[0] * q.z + t[1] * q.w + t[2] * q.x), 0.5 * (t[0] * q.y - t[1] * q.x + t[2] * q.w), -0.5 * (t[0] * q.x + t[1] * q.y + t[2] * q.z)];
  return { q: [q.x, q.y, q.z, q.w], d, s };
}
// mask(pi, i) → 0..1 DQS 份额（null = 纯 LBS）
export function skinAll(M, L, pelvisPos, opts = {}) {
  // 修正形状：Σ w_k·D_k 加到绑定空间位置（= three morphTargetsRelative）；髋 corr（裤子）与肘 corrE（皮肤）各自一组
  const saved = [];
  for (const [C, w] of [[M.corr, M.corr ? corrW(M, L) : null], [M.corrE, M.corrE ? corrWE(M, L) : null], [M.corrK, M.corrK ? corrWK(M, L) : null], [M.corrA, M.corrA ? corrWA(M, L) : null]]) { if (!C || !w.some(x => x)) continue; const p = M.P[C.cfg.prim]; const base = p.pos.arr;
    const arr = Float64Array.from(base); w.forEach((wk, k) => { if (!wk) return; const D = C.D[k]; for (let j = 0; j < arr.length; j++) arr[j] += wk * D[j]; }); saved.push([p, base]); p.pos.arr = arr; }
  if (M.corrS && !opts.noCorrS) { const w = corrWS(M, L); if (w.some(x => x)) for (const pi of M.corrS.cfg.prims) { const p = M.P[pi]; const base = p.pos.arr; const arr = Float64Array.from(base);
      w.forEach((wk, k) => { if (!wk) return; const D = M.corrS.D[pi][k]; for (let j = 0; j < arr.length; j++) arr[j] += wk * D[j]; }); saved.push([p, base]); p.pos.arr = arr; } }
  for (const X of (M.XG || [])) { if (opts['no' + X.k]) continue; const Q = {}; for (const [k, q] of Object.entries(L)) if (q && q.isQuaternion) Q[k] = [q.x, q.y, q.z, q.w]; const w = X.fn(X.cfg, Q); if (!w.some(x => x)) continue;
    for (const pi of X.cfg.prims) { const p = M.P[pi]; const base = p.pos.arr; const arr = Float64Array.from(base); w.forEach((wk, k) => { if (!wk) return; const D = X.D[pi][k]; for (let j = 0; j < arr.length; j++) arr[j] += wk * D[j]; }); saved.push([p, base]); p.pos.arr = arr; } }
  for (const [Z, w] of [[M.corrWz, M.corrWz && !opts.noCorrW ? corrWW(M, L) : null]]) { if (!Z || !w || !w.some(x => x)) continue; for (const pi of Z.cfg.prims) { const p = M.P[pi]; const base = p.pos.arr; const arr = Float64Array.from(base);
      w.forEach((wk, k) => { if (!wk) return; const D = Z.D[pi][k]; for (let j = 0; j < arr.length; j++) arr[j] += wk * D[j]; }); saved.push([p, base]); p.pos.arr = arr; } }
  try { return skinAll0(M, L, pelvisPos, opts); } finally { for (const [p, base] of saved.reverse()) p.pos.arr = base; }
}
function skinAll0(M, L, pelvisPos, { mask = null, prims = null } = {}) {
  drive(M, L); const PHI = L.__waPhi; delete L.__waPhi; const W = boneWorld(M, L, pelvisPos); const S = skinMats(M, W, WA.on ? PHI : null);
  // neck-yaw：颈代理骨（= site/jointfix.js neckTwist）：S[neck] = W[neck]·R(a, φ)·ibm；φ = 0 时不碰（逐位同底版）
  const NT = M.neckTw; if (NT) { const qa = q => q ? [q.x, q.y, q.z, q.w] : null; const ph = neckTwistAngle(NT, qa(L[NT.src]), qa(L[NT.dst])); if (ph !== 0) { const b = M.R.names.indexOf(NT.dst); S[b] = W[NT.dst].clone().multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromAxisAngle(new T.Vector3(...NT.axis), ph))).multiply(M.ibm[b]); } }
  // spine-twist：腰椎/胸椎下段代理骨（= site/jointfix.js spineTwist）：S[b] = W[b]·R(a, φ_b)·ibm；φ = 0 时不碰（逐位同底版）
  const ST = M.spineTw; if (ST) { const qa = q => q ? [q.x, q.y, q.z, q.w] : null; const Q = {}; for (const b of ST.bones) Q[b] = qa(L[b]); const ph = spineTwistAngles(ST, Q);
    ph.forEach((f, k) => { if (f === 0) return; const nm = ST.bones[k], b = M.R.names.indexOf(nm); S[b] = W[nm].clone().multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromAxisAngle(new T.Vector3(...ST.axis), f))).multiply(M.ibm[b]); }); }
  // twist-fix2 at1：小腿代理骨（= site/jointfix.js limbTwist）：S[shin] = W[shin]·R(a, φ)·ibm；φ = 0 时不碰（逐位同底版）
  const LT = M.limbTw; if (LT) { const qa = q => q ? [q.x, q.y, q.z, q.w] : null; for (const pr of LT.pairs) { const ph = limbTwistAngle(LT, pr, qa(L[pr.dst]), qa(L[pr.src])); M.__ltPhi = M.__ltPhi || {}; M.__ltPhi[pr.dst] = ph; if (ph === 0) continue;
      const b = M.R.names.indexOf(pr.dst); S[b] = W[pr.dst].clone().multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromAxisAngle(new T.Vector3(...pr.axis), ph))).multiply(M.ibm[b]); } }
  const D = mask ? S.map(dq) : null;
  const out = {};
  for (const p of M.P) {
    if (prims && !prims.includes(p.pi)) continue;
    const n = p.pos.n, o = new Float64Array(n * 3), v = new T.Vector3(), a = new T.Vector3();
    for (let i = 0; i < n; i++) {
      const x = p.pos.arr[3 * i], y = p.pos.arr[3 * i + 1], z = p.pos.arr[3 * i + 2]; a.set(0, 0, 0);
      for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (!w) continue; v.set(x, y, z).applyMatrix4(S[p.J.arr[4 * i + c]]); a.addScaledVector(v, w); }
      const k = mask ? mask(p.pi, i) : 0;
      if (k > 0) {
        let b0 = [0, 0, 0, 0], be = [0, 0, 0, 0], ref = null, sc = 1;
        for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (!w) continue; const Q = D[p.J.arr[4 * i + c]]; sc = Q.s;
          if (!ref) ref = Q.q; const sg = (ref[0] * Q.q[0] + ref[1] * Q.q[1] + ref[2] * Q.q[2] + ref[3] * Q.q[3]) < 0 ? -w : w;
          for (let e = 0; e < 4; e++) { b0[e] += sg * Q.q[e]; be[e] += sg * Q.d[e]; } }
        const nl = Math.hypot(...b0); b0 = b0.map(e => e / nl); be = be.map(e => e / nl);
        const px = x * sc, py = y * sc, pz = z * sc; const [qx, qy, qz, qw] = b0;
        // rotate
        const r = new T.Vector3(px, py, pz).applyQuaternion(new T.Quaternion(qx, qy, qz, qw));
        // translation = 2*(w0*ve - we*v0 + v0 x ve)
        const [ex, ey, ez, ew] = be;
        const tx = 2 * (qw * ex - ew * qx + (qy * ez - qz * ey)), ty = 2 * (qw * ey - ew * qy + (qz * ex - qx * ez)), tz = 2 * (qw * ez - ew * qz + (qx * ey - qy * ex));
        r.x += tx; r.y += ty; r.z += tz;
        a.lerp(r, k);
      }
      o[3 * i] = a.x; o[3 * i + 1] = a.y; o[3 * i + 2] = a.z;
    }
    out[p.pi] = o;
  }
  return { out, W, S };
}
export function loadFrame(file, f = 0) { const d = JSON.parse(require_fs().readFileSync(file, 'utf8')); return d.frames[f]; }
import fs from 'node:fs';
function require_fs() { return fs; }
