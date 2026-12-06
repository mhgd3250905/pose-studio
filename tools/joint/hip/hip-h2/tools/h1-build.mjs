// H1 髋外上侧凹陷修正形状构建（离线 builder 步骤，可叠加在任何已有髋 corr 的 coach-v6j 上；追加 morph 槽位，原 BIN 逐字节保留）
// 根因：r3 髋过渡带按离大腿轴极角做 20°→160° 宽坡（防翻折），凹侧（外展时 = 大腿外上侧）离髋 6–20 cm 的材料只拿到部分旋转份额 s<1，
//   绕髋枢轴「落后」θ·(1−s) → 在大腿局部坐标里向骨轴转近 → 外轮廓沉进静止大腿外形（凹陷，外展 90° 时约 3–4.5 cm）。
// 目标形状（第一性原则：大腿肉不会因为髋外展而变细；凹侧被挤的肉向外鼓，不向里塌）：
//   在关键姿势上把每个裤子顶点变到大腿刚体局部坐标 l = W_thigh⁻¹·y，取柱坐标 (t 沿静止骨轴 d0, ρ, θ)；
//   ρ_ref(t, θ) = 静止网格本侧大腿同一 (t, θ) 的外轮廓半径（双线性查表）；外推量 Δρ = max(0, ρ_ref − ρ)（只往外、不削肉、不改 t → 不改变沿轴顺序，不引入翻折）。
//   × 渐入/渐退（全是连续函数）：姿势后 t 从 t1 到 t2 渐入（髋缝/腰线附近不推）；静止材料沿骨轴坐标 t0 从 mt0 到 mt1 渐入（躯干侧材料不推）；静止离枢轴 rad0→rad1 渐退；本侧（静止 x 同号，离中线 0.5→2 cm 渐入）；
//     方位：ρ̂ 的外侧分量（大腿局部 x·side）从 lat0 到 lat1 渐入（只补外侧半圈，前侧腹股沟/裆部不推）；ρ̂ 与凹侧方向 u（= −d0 去掉 d1 分量，再转回大腿局部）夹角余弦从 cos0 到 cos1 渐入。外推场沿网格拉普拉斯平滑 sm 次后 ×gain，限幅 dmax。
//   世界位移经每顶点蒙皮线性映射 A 求逆转回绑定空间（同 c2-psd / k1-build：LBS 与 DQS 份额混合）。
// 结点：abd 网格非首、非极点结点 × flex 非首末结点 × rot 非首末结点（无 rot 时 ×1），加极点 × rot；左右各一套（单腿姿势，对侧腿静止）。
// usage: node tools/h1-build.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T } from '../lib/rig.mjs';
import { topo, sstep, badness } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { faDir } from '../site/jointcorr.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const R = { t1: 0.03, t2: 0.07, rad: [0.22, 0.30], mid: [0.005, 0.02], mt: null, relK: 0, relB: [0.4, 0.85], relDil: 2, lat: null, cos: [-0.2, 0.3], dmax: 0.05, sm: 6, lam: 0.5, gain: 1, dt: 0.01, nth: 60, ...(C.R || {}) };
const M = await loadModel(IN); const PI = C.prim ?? 2; const p = M.P[PI]; const tp = topo(p); const n = p.pos.n;
const SD = { left: 1, right: -1 }; const D0 = {}; for (const s of ['left', 'right']) D0[s] = M.corr?.cfg?.sides?.[s]?.d0 || [SD[s] * 0.00103, -1, 0.00296];
// ---- 静止外轮廓表 ρ_ref(t, θ)（每侧，本侧材料）
const TAB = {};
for (const s of ['left', 'right']) { const sg = SD[s]; const c0 = M.restW[s + 'Thigh']; const d0 = new T.Vector3(...D0[s]).normalize(); const e1 = new T.Vector3(0, 0, 1).cross(d0).normalize(), e2 = d0.clone().cross(e1);
  const nt = Math.round(0.40 / R.dt) + 1, t0 = -0.05; const tab = new Float64Array(nt * R.nth).fill(-1);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg < R.mid[0]) continue; const l = new T.Vector3(x - c0.x, y - c0.y, z - c0.z); if (l.length() > 0.45) continue;
    const t = l.dot(d0); const r1 = l.dot(e1), r2 = l.dot(e2); const rho = Math.hypot(r1, r2); const th = Math.atan2(r2, r1);
    const bt = Math.round((t - t0) / R.dt); if (bt < 0 || bt >= nt) continue; const bh = ((Math.round((th + Math.PI) / (2 * Math.PI) * R.nth) % R.nth) + R.nth) % R.nth; const k = bt * R.nth + bh; if (rho > tab[k]) tab[k] = rho; }
  // 空格补：反复取已填邻格平均
  for (let it = 0; it < 20; it++) { let miss = 0; const nx = tab.slice(); for (let bt = 0; bt < nt; bt++) for (let bh = 0; bh < R.nth; bh++) { const k = bt * R.nth + bh; if (tab[k] >= 0) continue; miss++; let a = 0, c = 0;
      for (const [u, v] of [[bt - 1, bh], [bt + 1, bh], [bt, bh - 1], [bt, bh + 1]]) { if (u < 0 || u >= nt) continue; const kk = u * R.nth + ((v + R.nth) % R.nth); if (tab[kk] >= 0) { a += tab[kk]; c++; } } if (c) nx[k] = a / c; } tab.set(nx); if (!miss) break; }
  const look = (t, th) => { const ft = Math.min(nt - 1.001, Math.max(0, (t - t0) / R.dt)), fh = (th + Math.PI) / (2 * Math.PI) * R.nth; const it = Math.floor(ft), ih = Math.floor(fh); const at = ft - it, ah = fh - ih;
    const g = (u, v) => tab[u * R.nth + (((v % R.nth) + R.nth) % R.nth)]; return (1 - at) * ((1 - ah) * g(it, ih) + ah * g(it, ih + 1)) + at * ((1 - ah) * g(it + 1, ih) + ah * g(it + 1, ih + 1)); };
  TAB[s] = { c0, d0, e1, e2, look }; }
// ---- 结点
const na = C.abd.length, nf = C.flex.length, nr = C.rot ? C.rot.length : 0;
const nodes = []; for (let ai = 1; ai < na; ai++) { const pole = C.pole && ai === na - 1;
  const fis = pole ? [null] : [...Array(nf).keys()].slice(1, nf - 1); const rjs = C.rot ? [...Array(nr).keys()].slice(1, nr - 1) : [null];
  for (const fi of fis) for (const rj of rjs) nodes.push({ ai, fi, rj, pole }); }
const qL = (f, a, ps, d0v) => { const d0 = new T.Vector3(...d0v).normalize(); const d = new T.Vector3(...faDir(f, a, 1)).normalize(); return new T.Quaternion().setFromUnitVectors(d0, d).multiply(new T.Quaternion().setFromAxisAngle(d0, ps * Math.PI / 180)); };
const targets = [], stat = [];
for (const nd of nodes) for (const s of ['left', 'right']) { const sg = SD[s]; const f = nd.pole ? 0 : C.flex[nd.fi], a = C.abd[nd.ai], ps = nd.rj != null ? C.rot[nd.rj] : 0;
  let q = qL(f, a, ps, D0.left); if (s === 'right') q = new T.Quaternion(q.x, -q.y, -q.z, q.w);
  const L = { [s + 'Thigh']: q }; const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [PI] }); const X = out[PI];
  const TB = TAB[s]; const Wi = W[s + 'Thigh'].clone().invert(); const qT = new T.Quaternion().setFromRotationMatrix(W[s + 'Thigh']); const qP = new T.Quaternion().setFromRotationMatrix(W.pelvis);
  const qrel = qP.clone().invert().multiply(qT); const d1p = TB.d0.clone().applyQuaternion(qrel); const up = TB.d0.clone().negate(); up.addScaledVector(d1p, -up.dot(d1p)); up.normalize(); const ul = up.clone().applyQuaternion(qrel.clone().invert());
  // 每焊接顶点外推量（大腿局部）
  const P = new Float64Array(tp.nw * 3); let nz = 0, mx = 0;
  for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const ws = sstep((x * sg - R.mid[0]) / (R.mid[1] - R.mid[0])); if (!ws) continue;
    const r0 = Math.hypot(x - TB.c0.x, y - TB.c0.y, z - TB.c0.z); const wr = 1 - sstep((r0 - R.rad[0]) / (R.rad[1] - R.rad[0])); if (!wr) continue;
    const l = new T.Vector3(X[3*i], X[3*i+1], X[3*i+2]).applyMatrix4(Wi); const t = l.dot(TB.d0); let wt = sstep((t - R.t1) / (R.t2 - R.t1)); if (!wt) continue;
    if (R.mt) { const t0 = (x - TB.c0.x) * TB.d0.x + (y - TB.c0.y) * TB.d0.y + (z - TB.c0.z) * TB.d0.z; wt *= sstep((t0 - R.mt[0]) / (R.mt[1] - R.mt[0])); if (!wt) continue; } // 材料渐入：静止在髋枢轴以上（躯干侧、腰线）的材料不推
    const r1 = l.dot(TB.e1), r2 = l.dot(TB.e2); const rho = Math.hypot(r1, r2); if (rho < 1e-4) continue; const rh = TB.e1.clone().multiplyScalar(r1 / rho).addScaledVector(TB.e2, r2 / rho);
    let wc = sstep((rh.dot(ul) - R.cos[0]) / (R.cos[1] - R.cos[0])); if (!wc) continue;
    if (R.lat) { wc *= sstep((rh.x * sg - R.lat[0]) / (R.lat[1] - R.lat[0])); if (!wc) continue; } // 只补外侧半圈（大腿局部 ρ̂ 的外侧分量从 lat0 到 lat1 渐入）：屈髋时的前侧腹股沟（贴肚子）不推
    const def = TB.look(t, Math.atan2(r2, r1)) - rho; if (def <= 0) continue; const m = Math.min(R.dmax, def) * ws * wr * wt * wc;
    P[3*v] = rh.x * m; P[3*v+1] = rh.y * m; P[3*v+2] = rh.z * m; }
  // 拉普拉斯平滑（只在本侧髋区内扩散）
  for (let it = 0; it < R.sm; it++) { const Z = P.slice(); for (let v = 0; v < tp.nw; v++) { let ax = 0, ay = 0, az = 0; const nb = tp.nb[v]; for (const u of nb) { ax += P[3*u]; ay += P[3*u+1]; az += P[3*u+2]; } const k = nb.length; if (!k) continue;
      Z[3*v] += R.lam * (ax / k - P[3*v]); Z[3*v+1] += R.lam * (ay / k - P[3*v+1]); Z[3*v+2] += R.lam * (az / k - P[3*v+2]); } P.set(Z); }
  // 平滑后再乘本侧与半径渐退（保证区外严格 0）
  const Dw = new Float64Array(n * 3); const Rq = qT;
  for (let i = 0; i < n; i++) { const v = tp.Wd[i]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const ws = sstep((x * sg - R.mid[0]) / (R.mid[1] - R.mid[0])); const r0 = Math.hypot(x - TB.c0.x, y - TB.c0.y, z - TB.c0.z); const wr = 1 - sstep((r0 - R.rad[0]) / (R.rad[1] - R.rad[0]));
    const g = ws * wr * R.gain; if (!g) continue; const d = new T.Vector3(P[3*v], P[3*v+1], P[3*v+2]).multiplyScalar(g); if (d.length() < 1e-6) continue; d.applyQuaternion(Rq); Dw[3*i] = d.x; Dw[3*i+1] = d.y; Dw[3*i+2] = d.z; nz++; mx = Math.max(mx, d.length()); }
  // 可选折缝松弛（relK > 0）：外推后一圈面有符号面积比（相对静止）< relB 的顶点，在外推区（外推 > 0.5 mm 的焊接顶点向外 relDil 圈）内做拉普拉斯平滑（只理顺折缝，区外不动）
  if (R.relK > 0) { const Y = new Float64Array(n * 3); for (let i = 0; i < 3 * n; i++) Y[i] = X[i] + Dw[i]; const bd = badness(p, tp, Y);
    let zone = new Float64Array(tp.nw); for (let i = 0; i < n; i++) if (Math.hypot(Dw[3*i], Dw[3*i+1], Dw[3*i+2]) > 5e-4) zone[tp.Wd[i]] = 1;
    for (let r = 0; r < R.relDil; r++) { const nx = zone.slice(); for (let v = 0; v < tp.nw; v++) if (!zone[v]) for (const u of tp.nb[v]) if (zone[u]) { nx[v] = 1; break; } zone = nx; }
    const wv = new Float64Array(tp.nw); let nb_ = 0; for (let v = 0; v < tp.nw; v++) { wv[v] = zone[v] * (1 - sstep((bd[v] - R.relB[0]) / (R.relB[1] - R.relB[0]))); if (wv[v] > 0) nb_++; }
    for (let r = 0; r < 2; r++) { const nx = wv.slice(); for (let v = 0; v < tp.nw; v++) { if (!zone[v]) continue; let m = wv[v], a = 0; for (const u of tp.nb[v]) { m = Math.max(m, wv[u]); a += wv[u]; } nx[v] = 0.5 * m + 0.5 * a / (tp.nb[v].length || 1); } wv.set(nx); }
    const Z = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Z[3*v+k] = Y[3*tp.rep[v]+k];
    for (let it = 0; it < R.relK; it++) { const Z2 = Z.slice(); for (let v = 0; v < tp.nw; v++) { const a = R.lam * wv[v]; if (!a) continue; let ax = 0, ay = 0, az = 0; for (const u of tp.nb[v]) { ax += Z[3*u]; ay += Z[3*u+1]; az += Z[3*u+2]; } const m = tp.nb[v].length;
      Z2[3*v] += a * (ax / m - Z[3*v]); Z2[3*v+1] += a * (ay / m - Z[3*v+1]); Z2[3*v+2] += a * (az / m - Z[3*v+2]); } Z.set(Z2); }
    for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (!zone[v]) continue; for (let k = 0; k < 3; k++) Dw[3*i+k] = Z[3*v+k] - X[3*i+k]; } stat.push(`  relax: bad ${nb_}`); }
  // 世界 → 绑定空间（同 c2-psd：A = (1−k)·Σ w_b S_b + k·s·R(b0)）
  const S = skinMats(M, W); const Sq = S.map(m => { const e = m.elements; const sc = Math.hypot(e[0], e[1], e[2]); const r = new T.Matrix4().set(e[0]/sc, e[4]/sc, e[8]/sc, 0, e[1]/sc, e[5]/sc, e[9]/sc, 0, e[2]/sc, e[6]/sc, e[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const Db = new Float32Array(n * 3); const A = new T.Matrix3(), Ai = new T.Matrix3();
  for (let i = 0; i < n; i++) { const dx = Dw[3*i], dy = Dw[3*i+1], dz = Dw[3*i+2]; if (!dx && !dy && !dz) continue;
    const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sgn = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; b[0] += sgn*Q.q.x; b[1] += sgn*Q.q.y; b[2] += sgn*Q.q.z; b[3] += sgn*Q.q.w; }
      const l = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l, b[1]/l, b[2]/l, b[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
    A.fromArray(e); Ai.copy(A).invert(); const v = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); Db[3*i] = v.x; Db[3*i+1] = v.y; Db[3*i+2] = v.z; }
  const nm = `${s}HipAbd_${nd.pole ? 'pole' : 'f' + f}_a${a}${nd.rj != null ? '_r' + ps : ''}`;
  targets.push({ side: s, ai: nd.ai, ...(nd.pole ? {} : { fi: nd.fi }), ...(nd.rj != null ? { rj: nd.rj } : {}), name: nm, d: Db });
  stat.push(`${nm}: verts ${nz} max ${(mx * 1000).toFixed(1)} mm`); }
console.log(stat.join('\n'));
// ---------- 写 glb（同 k2-build：原 BIN 逐字节保留，新 morph 的稀疏索引/值 view 用 meshopt 压缩追加到 BIN 末尾）----------
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.extras.jointFix.corrA) throw Error('输入模型已有 corrA');
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, C.mbits || 12, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; const zeroAcc = {};
for (let k = 0; k < prims.length; k++) if (k !== PI) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
let nzTot = 0;
for (const t of targets) { const idx = []; for (let i = 0; i < n; i++) if (Math.abs(t.d[3*i]) + Math.abs(t.d[3*i+1]) + Math.abs(t.d[3*i+2]) > 2e-6) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = t.d[3*i]; V[3*j+1] = t.d[3*i+1]; V[3*j+2] = t.d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const acc = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
  J.accessors.push(acc); t.acc = J.accessors.length - 1; nzTot += idx.length; }
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(k === PI ? { POSITION: t.acc } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
J.extras.jointFix.corrA = { version: C.version || 'h1', prim: PI, offset: off0, abd: C.abd, pole: !!C.pole, flex: C.flex, ...(C.rot ? { rot: C.rot } : {}),
  sides: { left: { src: 'leftThigh', d0: D0.left, side: 1, sg: 1 }, right: { src: 'rightThigh', d0: D0.right, side: -1, sg: -1 } },
  targets: targets.map(t => ({ side: t.side, ai: t.ai, ...(t.fi != null ? { fi: t.fi } : {}), ...(t.rj != null ? { rj: t.rj } : {}), name: t.name })), params: { ...C, R } };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j h1 hip-abd corr (hip-h1/tools/h1-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
