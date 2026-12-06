// S2 肩部修正层 corrS（离线 builder；叠在已做 S1 肩部权重重布（extras.jointFix.shoulderS1）的 coach-v6j 上；只追加 morph 槽，原 BIN 逐字节保留）
// 根因（stand-s2）：S1 为防翻折把肩部过渡份额做成离上臂静止骨轴极角 φ 的全向宽坡（5°→170°）。手臂下垂/内收时：
//   上臂/三角肌顶点（φ<25°）份额 s<1 → 比上臂少转、往 T 姿方向滞后 1–3 cm；侧胸壁（φ≈100°）份额 0.4 → 被带着转、往内上拉 2.8 cm → 腋下凹口、描边碎线。
// 目标形状（第一性原则，同一公式用于所有结点；不看姿势名）：
//   X0 = 该顶点只按父系（躯干/肩胛，非肩链骨）蒙皮的位置（= 侧胸壁「不该跟手臂走」的位置）；X1 = 刚性跟上臂的位置；X = S1 现状。
//   D = fd · [ m_c(φ, down) · (X0 − X) + m_a(φ) · (X1 − X) ]
//     fd   = S1 场自身的渐退（离肩枢轴 rad、颈根 med）→ 只改 S1 改过的那部分，场外严格 0；
//     m_a  = 1 − smoothstep((φ − a0)/(a1 − a0))：上臂外侧/三角肌（离骨轴近）跟手臂；
//     m_c  = smoothstep((φ − c0)/(c1 − c0))，c0/c1 随「朝下程度」down（静止时垂直骨轴分量朝下的余弦）在 cUp ↔ cDn 之间平滑过渡：只还原腋下→侧胸壁，肩顶/胸前/背不动；
//     中间（腋窝穹顶）不动 → 位置线性混合走弦线（向腋窝内收成折缝，不是绕枢轴转 → 不新增雅可比翻折）。
//   再在本侧 S1 场内做 sm 次拉普拉斯平滑，× gain(结点)。
// 结点（上臂方向，r0 坐标系，见 site/jointcorr-shoulder.js）：θ 网格 th（th[0]=0 极点，末结点无形状 = 抬起区权重 0）× φ 网格 ph；
//   结点姿势 = 两臂镜像、最短弧摆动（扭转 ψ = 0）；世界位移经每顶点蒙皮线性映射（LBS/DQS 混合，同 h1-build/s1-corr）求逆 → 绑定空间。
//   皮肤 prim0 与上衣 prim1 共用同一组槽（每槽两个图元都有稀疏数据），其余图元全零 accessor。
// usage: node tools/s2-corr.mjs <in.glb> <params.json|json字符串> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T } from '../lib/rig.mjs';
import { topo, sstep } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { armSTP, corrWeightsS } from '../site/jointcorr-shoulder.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const G = { th: [0, 20, 40, 65], ph: [-135, -45, 45, 135], tw: [60, 120], ...(C.grid || {}) };
const R = { a: [15, 45], cUp: [150, 175], cDn: [70, 100], down: [0.2, 0.7], sm: 4, lam: 0.5, gain: 1, gTh: null, gPh: null, ref: null, aK: 0, full: 0, fair: null, aUp: null, aDown: [-0.5, 0.2], mbits: 12, prims: [0, 1], ...(C.R || {}) };
const M = await loadModel(IN); if (M.jf.corrS) throw Error('输入已有 corrS'); const S1 = M.jf.shoulderS1?.weights; if (!S1) throw Error('输入没有 S1 肩部配置');
const SG = { left: 1, right: -1 }; const NI = Object.fromEntries(M.R.names.map((n, i) => [n, i]));
const LOW = new Set(M.R.names.map((n, i) => /Forearm|Hand|WristBend|Thigh|Shin|Foot|Patella|pelvis|spineLower|UpperArmTwist/.test(n) ? i : -1).filter(i => i >= 0));
const SIDE = {}; for (const s of ['left', 'right']) { const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize();
  SIDE[s] = { sg: SG[s], P0, d0, r0: new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(SG[s], 0, 0)), chain: [1, 2, 3].map(k => NI[s + 'ShoulderBlend' + k]).concat([NI[s + 'UpperArm']]) }; }
// ---- 每顶点：S1 场渐退 fd、极角 φ、朝下程度、目标掩码 m_a/m_c；X0/X1 用的替换权重
const PR = {}; const alt = { 0: {}, 1: {} }; const DN = {}, PHI = {};
for (const pi of R.prims) { const p = M.P[pi]; const n = p.pos.n; const fd = new Float64Array(n), ma = new Float64Array(n), mc = new Float64Array(n), side = new Int8Array(n); const dn = DN[pi] = new Float64Array(n), ph_ = PHI[pi] = new Float64Array(n);
  const J0 = Float64Array.from(p.J.arr), W0 = Float64Array.from(p.W.arr), J1 = Float64Array.from(p.J.arr), W1 = Float64Array.from(p.W.arr); let nAct = 0;
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const s = x >= 0 ? 'left' : 'right'; const S = SIDE[s];
    const u = new T.Vector3(x, y, z).sub(S.P0); const r = u.length(); if (r >= S1.rad[1] || r < 1e-6) continue;
    let low = false, chainW = 0; const par = []; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (!w) continue; const j = p.J.arr[4*i+c]; if (LOW.has(j)) low = true; if (S.chain.includes(j)) chainW += w; else par.push([j, w]); } if (low) continue;
    const f = (1 - sstep((r - S1.rad[0]) / (S1.rad[1] - S1.rad[0]))) * sstep((S.sg * x - S1.med[0]) / (S1.med[1] - S1.med[0])); if (f <= 0) continue;
    const ta = u.dot(S.d0); const phi = Math.acos(Math.max(-1, Math.min(1, ta / r))) * 180 / Math.PI; const pe = u.clone().addScaledVector(S.d0, -ta); const down = pe.length() > 1e-6 ? -pe.y / pe.length() : 0;
    const kd = sstep((down - R.down[0]) / (R.down[1] - R.down[0])); const c0 = R.cUp[0] + (R.cDn[0] - R.cUp[0]) * kd, c1 = R.cUp[1] + (R.cDn[1] - R.cUp[1]) * kd;
    fd[i] = f; dn[i] = down; ph_[i] = phi; const ka = R.aUp ? sstep((down - R.aDown[0]) / (R.aDown[1] - R.aDown[0])) : 1; const a0 = R.aUp ? R.aUp[0] + (R.a[0] - R.aUp[0]) * ka : R.a[0], a1 = R.aUp ? R.aUp[1] + (R.a[1] - R.aUp[1]) * ka : R.a[1]; ma[i] = 1 - sstep((phi - a0) / (a1 - a0)); mc[i] = sstep((phi - c0) / (c1 - c0)); side[i] = S.sg; nAct++;
    // X0：只按父系；X1：刚性上臂
    const pt = par.reduce((a, e) => a + e[1], 0); for (let c = 0; c < 4; c++) { J0[4*i+c] = 0; W0[4*i+c] = 0; J1[4*i+c] = 0; W1[4*i+c] = 0; }
    if (pt > 1e-6) par.forEach(([j, w], c) => { J0[4*i+c] = j; W0[4*i+c] = w / pt; }); else { J0[4*i] = NI[s + 'Scapula']; W0[4*i] = 1; }
    J1[4*i] = NI[s + 'UpperArm']; W1[4*i] = 1; }
  PR[pi] = { fd, ma, mc, side, tp: topo(p), nAct }; alt[0][pi] = { J: J0, W: W0 }; alt[1][pi] = { J: J1, W: W1 }; }
const withW = k => ({ ...M, corrS: null, P: M.P.map(p => alt[k][p.pi] ? { ...p, J: { ...p.J, arr: alt[k][p.pi].J }, W: { ...p.W, arr: alt[k][p.pi].W } } : p) });
const M0 = withW(0), M1 = withW(1);
// 可选参考模型 R.ref（S1 之前的同拓扑模型，如 k1b 94547d22）：目标 = 参考模型自身权重 + 自身驱动在该姿势下的位置（站姿外观 = 旧版），再可选叠 aK·m_a·(刚性上臂 − 参考)
const MR = R.ref ? await loadModel(R.ref) : null; if (MR) for (const pi of R.prims) if (MR.P[pi].pos.n !== M.P[pi].pos.n) throw Error('参考模型拓扑不同');
// ---- 结点
const dirTP = (th, ph, sg) => { const r = Math.PI / 180; return new T.Vector3(sg * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)); };
const nodeQ = (s, th, ph) => { const S = SIDE[s]; const d = dirTP(th, ph, S.sg).applyQuaternion(S.r0.clone().invert()); return new T.Quaternion().setFromUnitVectors(S.d0, d.normalize()).multiply(new T.Quaternion().setFromAxisAngle(S.d0, S.sg * (G.tw0 || 0) * Math.PI / 180)); };
const nt = G.th.length; const nodes = []; for (let ti = 0; ti < nt - 1; ti++) { if (R.gTh && !R.gTh[ti]) continue; if (ti === 0 && G.th[0] === 0) nodes.push({ ti, th: 0, ph: 90 }); else for (let pj = 0; pj < G.ph.length; pj++) { if (R.gPh && !R.gPh[pj]) continue; nodes.push({ ti, pj, th: G.th[ti], ph: G.ph[pj] }); } }
const gainOf = nd => R.gain * (R.gTh ? R.gTh[nd.ti] : 1) * (nd.pj != null && R.gPh ? R.gPh[nd.pj] : 1);
const targets = [], stat = [];
for (const nd of nodes) { const g = gainOf(nd); const mk = () => ({ leftUpperArm: nodeQ('left', nd.th, nd.ph), rightUpperArm: nodeQ('right', nd.th, nd.ph) });
  const chk = ['left', 'right'].map(s => armSTP(mk()[s + 'UpperArm'].toArray(), SIDE[s].d0.toArray(), SIDE[s].sg, SIDE[s].r0.toArray()).map(v => +v.toFixed(1)));
  const opt = { mask: M.dqsMask, prims: R.prims };
  const A = skinAll(M, mk(), [0, 0.9633, 0.0082], opt), B0 = skinAll(MR || M0, mk(), [0, 0.9633, 0.0082], opt), B1 = skinAll(M1, mk(), [0, 0.9633, 0.0082], opt);
  const S = skinMats(M, A.W, null); const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const D = {}; const st = { node: `${nd.ti}/${nd.pj ?? '-'} th${nd.th} ph${nd.ph}`, chk, gain: g };
  for (const pi of R.prims) { const p = M.P[pi]; const n = p.pos.n; const Q = PR[pi]; const X = A.out[pi], X0 = B0.out[pi], X1 = B1.out[pi]; const tp = Q.tp;
    const P = new Float64Array(tp.nw * 3), act = new Uint8Array(tp.nw);
    for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; if (!Q.fd[i] && !(R.full && MR && Math.hypot(X0[3*i]-X[3*i], X0[3*i+1]-X[3*i+1], X0[3*i+2]-X[3*i+2]) > 1e-5)) continue; act[v] = 1; for (let k = 0; k < 3; k++) P[3*v+k] = MR ? (R.full ? 1 : Q.fd[i]) * ((X0[3*i+k] - X[3*i+k]) + R.aK * Q.ma[i] * (X1[3*i+k] - X0[3*i+k])) : Q.fd[i] * (Q.mc[i] * (X0[3*i+k] - X[3*i+k]) + Q.ma[i] * (X1[3*i+k] - X[3*i+k])); }
    // 可选目标整形 fair：在目标位置上做 Taubin（λ/μ）平滑，区域 = S1 场 × 朝下（腋下→侧胸壁）× 极角带，去掉折缝附近的小台阶（不缩体积）；D 再加上整形量
    for (const F of (R.fair ? (Array.isArray(R.fair) ? R.fair : [R.fair]) : [])) { const Y = new Float64Array(tp.nw * 3), wv = new Float64Array(tp.nw);
      for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; for (let k = 0; k < 3; k++) Y[3*v+k] = X[3*i+k] + P[3*v+k]; if (!Q.fd[i]) continue;
        wv[v] = Q.fd[i] * sstep((DN[pi][i] - F.down[0]) / (F.down[1] - F.down[0])) * sstep((PHI[pi][i] - F.phi[0]) / (F.phi[1] - F.phi[0])) * (1 - sstep((PHI[pi][i] - F.phi[2]) / (F.phi[3] - F.phi[2]))); }
      for (let it = 0; it < 2 * F.k; it++) { const lam = it % 2 ? F.mu : F.lam; const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { const a = lam * wv[v]; if (!a) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; m++; } if (!m) continue;
          Z[3*v] += a * (ax / m - Y[3*v]); Z[3*v+1] += a * (ay / m - Y[3*v+1]); Z[3*v+2] += a * (az / m - Y[3*v+2]); } Y.set(Z); }
      for (let v = 0; v < tp.nw; v++) { if (!wv[v]) continue; act[v] = 1; const i = tp.rep[v]; for (let k = 0; k < 3; k++) P[3*v+k] = Y[3*v+k] - X[3*i+k]; } }
    for (let it = 0; it < R.sm; it++) { const Z = P.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += P[3*u]; ay += P[3*u+1]; az += P[3*u+2]; m++; } if (!m) continue;
        Z[3*v] += R.lam * (ax / m - P[3*v]); Z[3*v+1] += R.lam * (ay / m - P[3*v+1]); Z[3*v+2] += R.lam * (az / m - P[3*v+2]); } P.set(Z); }
    const Db = new Float32Array(n * 3); const Am = new T.Matrix3(), Ai = new T.Matrix3(); let mx = 0, nz = 0;
    for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (!act[v]) continue; const dx = g * P[3*v], dy = g * P[3*v+1], dz = g * P[3*v+2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-6) continue; mx = Math.max(mx, l); nz++;
      const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
      const k = M.dqsMask ? M.dqsMask(pi, i) : 0;
      if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const q = Sq[p.J.arr[4*i+cc]]; sc = q.s; if (!ref) ref = q.q; const sgn = (ref.x*q.q.x+ref.y*q.q.y+ref.z*q.q.z+ref.w*q.q.w) < 0 ? -w : w; b[0] += sgn*q.q.x; b[1] += sgn*q.q.y; b[2] += sgn*q.q.z; b[3] += sgn*q.q.w; }
        const l2 = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l2, b[1]/l2, b[2]/l2, b[3]/l2)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
        for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
      Am.fromArray(e); Ai.copy(Am).invert(); const w3 = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); Db[3*i] = w3.x; Db[3*i+1] = w3.y; Db[3*i+2] = w3.z; }
    D[pi] = Db; st['p' + pi] = { nz, maxMm: +(mx * 1000).toFixed(1) }; }
  // 左右分槽：每侧一组形状（另一侧顶点置 0）
  for (const s of ['left', 'right']) { const Ds = {}; for (const pi of R.prims) { const Db = D[pi].slice(); const Q = PR[pi]; for (let i = 0; i < Q.side.length; i++) if ((M.P[pi].X[3*i] >= 0 ? 1 : -1) !== SG[s]) { Db[3*i] = Db[3*i+1] = Db[3*i+2] = 0; } Ds[pi] = Db; }
    targets.push({ side: s, ti: nd.ti, ...(nd.pj != null ? { pj: nd.pj } : {}), name: `${s}ShS2_t${nd.th}${nd.pj != null ? '_p' + nd.ph : ''}`, D: Ds }); }
  stat.push(st); }
console.log(stat.map(s => JSON.stringify(s)).join('\n'));
// ---- 写 glb（原 BIN 逐字节保留；新稀疏 index/value view 经 meshopt 压缩追加到 BIN 末尾）
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, R.mbits, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; const zeroAcc = {};
for (let k = 0; k < prims.length; k++) if (!R.prims.includes(k)) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
let nzTot = 0;
for (const t of targets) { t.acc = {}; for (const pi of R.prims) { const d = t.D[pi]; const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if (Math.abs(d[3*i]) + Math.abs(d[3*i+1]) + Math.abs(d[3*i+2]) > 2e-6) idx.push(i);
    const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
    const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
    const acc = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
    if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
    J.accessors.push(acc); t.acc[pi] = J.accessors.length - 1; nzTot += idx.length; } }
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(R.prims.includes(k) ? { POSITION: t.acc[k] } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
J.extras.jointFix.corrS = { version: C.version || 's2', prims: R.prims, offset: off0, th: G.th, ph: G.ph, ...(G.tw ? { tw: G.tw } : {}), ...(G.tw0 ? { tw0: G.tw0 } : {}),
  sides: Object.fromEntries(['left', 'right'].map(s => [s, { src: s + 'UpperArm', d0: SIDE[s].d0.toArray().map(v => +v.toFixed(6)), r0: SIDE[s].r0.toArray().map(v => +v.toFixed(6)), side: SG[s] }])),
  targets: targets.map(t => ({ side: t.side, ti: t.ti, ...(t.pj != null ? { pj: t.pj } : {}), name: t.name })), params: { grid: G, R }, tool: 'shoulder-s2/tools/s2-corr.mjs' };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j s2 shoulder corr (shoulder-s2/tools/s2-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
// 自检：结点处驱动权重（本侧该结点 = 1×g(0)）
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, act: Object.fromEntries(R.prims.map(pi => [pi, PR[pi].nAct])), stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad, act: rep.act }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
