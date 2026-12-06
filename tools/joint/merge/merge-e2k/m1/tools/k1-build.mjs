// K1 膝部修正形状构建（离线）：在屈膝结点 e ∈ flex[1..] 的关键姿势（两腿同屈、小腿不扭）上求「目标形状」，世界位移经每顶点蒙皮线性映射 A 求逆转回绑定空间，
//   追加为裤子图元 prim 2 的稀疏 morph target（槽位接在已有髋/肘槽位之后，offset 自动取），其余图元 = 无 bufferView 的全零 accessor；
//   驱动配置写进 extras.jointFix.corrK（权重 = site/jointcorr-knee.js corrWeightsK：屈膝角的分段线性连续函数，不看姿势名、不查表）。
// 目标形状（第一性原则）：
//   (1) 体积：膝近似铰链，两骨共枢轴。LBS 把过渡带顶点线性插值 → 前侧（髌前）与截面塌陷；绕枢轴旋转插值（DQS）保持到铰链轴距离 → 前侧补体积。
//       按「姿势后顶点在内角平分方向 b（指向腘窝）上的坐标 o」平滑过渡：o < −oc 取 DQS，o > +oc 取 LBS（dqsIn 给内侧也掺一部分 DQS）。
//   (1b) 腘窝折缝松弛（可选 relK）：一圈面有符号面积比 < r1 的顶点做拉普拉斯平滑（同髋 c2），rho 把朝内的法向分量退回（只理顺、不削肉）。
//   (2) 接触压扁：小腿肚与大腿后侧相遇处，接触面 = 过枢轴、法向 n = (f − u)/|f − u| 的平分面；本段到平分面的有符号距离 t ≤ ε+H 时单调映射
//       g(t) = ε + H·exp((t−ε)/H − 1)（C1、g ≥ t、永不越面），压缩处沿铰链轴横向补宽 (1/g')^β（≤ bmax）近似保截面；只在内侧（o > 0）按 oc2 平滑生效。
//       段归属：soft=0 用静止高度（膝枢轴上/下），soft>0 用小腿权重 wf（0.5 为界，|wf−0.5|/soft 渐入）。
//   (3) 渐退：位移 × (1 − smoothstep(静止离膝枢轴距离, rad0, rad1))，只动本侧膝区顶点。
// usage: node tools/k1-build.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T } from '../lib/rig.mjs';
import { topo, sstep, badness } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { vnormals } from '../lib/c2-target.mjs';
import { kneeEP } from '../site/jointcorr-knee.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const R = { eps: 0.0015, dqs: 'outer', oc: 0.02, dqsIn: 0, rad: [0.12, 0.17], relK: 0, r0: 0.4, r1: 0.85, relDil: 3, relR: [0.06, 0.10], lam: 0.5, rho: 0, mu: 0, relIn: 0, H: 0, oc2: 0.01, beta: 0.5, bmax: 1.4, kap: 1, soft: 0, sqSm: 0, sqGain: 1, ...(C.R || {}) };
const M = await loadModel(IN); const PI = C.prim ?? 2; const p = M.P[PI]; const tp = topo(p); const n = p.pos.n;
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const SD = { left: 1, right: -1 }; const NM = Object.fromEntries(M.R.names.map((nm, b) => [nm, b]));
const SIDE = {};
for (const s of ['left', 'right']) { const sg = SD[s]; const P1 = M.restW[s + 'Shin']; const sb = NM[s + 'Shin'], tb = NM[s + 'Thigh'];
  const d = new Float64Array(n), rr = new Float64Array(n), inS = new Uint8Array(n), band = new Uint8Array(n), wf = new Float64Array(n);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg <= 0) continue; d[i] = -(y - P1.y); rr[i] = Math.hypot(x - P1.x, y - P1.y, z - P1.z); if (rr[i] < R.rad[1]) inS[i] = 1;
    let hf = 0, hu = 0; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (!w) continue; const j = p.J.arr[4*i+c]; if (j === sb) hf += w; if (j === tb) hu += w; } wf[i] = hf; if (hf > 0 && hu > 0 && rr[i] < R.rad[1]) band[i] = 1; }
  SIDE[s] = { d, rr, inS, band, wf }; }
const targets = [], stat = [];
const nodesF = C.flex.slice(1).map((e, k) => [k + 1, e]); const rotN = C.rot ? C.rot.map((v, j) => [j, v]) : [[null, 0]];
const SGK = { left: -1, right: 1 }; // 扭转取号：两侧外旋（脚尖朝外，= mkknee 的 r > 0）为正
const AX = s => M.restW[s + 'Foot'].clone().sub(M.restW[s + 'Shin']).normalize().toArray();
// 关键姿势：界面同一欧拉构造 q = Euler(x, y, 0)，迭代求 x、y 使 corrWeightsK 量到的 (e, ψ) 恰为结点值 → 结点上权重精确为 1
function nodeQ(s, e, r) { let x = e, y = SGK[s] * -r; for (let it = 0; it < 30; it++) { const [e1, p1] = kneeEP(qE(x, y, 0).toArray(), AX(s)); x += e - e1; y -= SGK[s] * (r - SGK[s] * p1) * 0.9; } return qE(x, y, 0); }
const posed = (L, mask) => skinAll(M, L, [0, 0.9633, 0.0082], { mask, prims: [PI] });
const RB = { ...R };
for (const [fi, e] of nodesF) for (const [rj, rv] of rotN) {
  for (const k of Object.keys(R)) delete R[k]; Object.assign(R, RB, C.nodeR?.[e] || {}, C.nodeR?.[`${e},${rv}`] || {});
  const QL = nodeQ('left', e, rv), QR = nodeQ('right', e, rv); const mk = () => ({ leftShin: QL.clone(), rightShin: QR.clone() });   // r=0 ≈ tools/mkknee.mjs 的 K-h0-k{e}-r0
  const L = mk(); const { out, W } = posed(L, M.dqsMask); const X = out[PI];
  const md = (pi, i) => (pi === PI && (SIDE.left.band[i] || SIDE.right.band[i])) ? 1 : (M.dqsMask ? M.dqsMask(pi, i) : 0); const Xd = posed(mk(), md).out[PI];
  const S = skinMats(M, W, null); const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const Dw = new Float64Array(n * 3); const info = {};
  for (const s of ['left', 'right']) { const SS = SIDE[s]; const pos = nm => new T.Vector3().setFromMatrixPosition(W[s + nm]);
    const P = pos('Shin'), u = pos('Thigh').sub(P).normalize(), f = pos('Foot').sub(P).normalize(); const nn = f.clone().sub(u).normalize(), b = u.clone().add(f).normalize();
    const Y = new Float64Array(tp.nw * 3), Y0 = new Float64Array(tp.nw * 3), act = new Uint8Array(tp.nw), side = new Int8Array(tp.nw);
    for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; if (!SS.inS[i]) continue; act[v] = 1; side[v] = SS.d[i] < 0 ? -1 : 1;
      let a = 0; if (R.dqs === 'all') a = 1; else if (R.dqs === 'outer') { const o = (X[3*i]-P.x)*b.x + (X[3*i+1]-P.y)*b.y + (X[3*i+2]-P.z)*b.z; a = 1 - sstep((o + R.oc) / (2 * R.oc)); a += (1 - a) * (R.dqsIn || 0); }
      for (let k = 0; k < 3; k++) { Y0[3*v+k] = X[3*i+k]; Y[3*v+k] = X[3*i+k] + a * (Xd[3*i+k] - X[3*i+k]); } }
    const sOf = v => (Y[3*v]-P.x)*nn.x + (Y[3*v+1]-P.y)*nn.y + (Y[3*v+2]-P.z)*nn.z;
    let nRel = 0; if (R.relK) { const Xo = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const v = tp.Wd[i]; for (let k = 0; k < 3; k++) Xo[3*i+k] = act[v] ? Y[3*v+k] : X[3*i+k]; }
      const bd = badness(p, tp, Xo); let w = new Float64Array(tp.nw);
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; w[v] = (1 - sstep((bd[v] - R.r0) / (R.r1 - R.r0))) * (1 - sstep((SS.rr[i] - R.relR[0]) / (R.relR[1] - R.relR[0]))); if (R.relIn) { const o = (Y[3*v]-P.x)*b.x + (Y[3*v+1]-P.y)*b.y + (Y[3*v+2]-P.z)*b.z; w[v] *= sstep((o + R.relIn) / (2 * R.relIn)); } if (w[v] > 0.01) nRel++; }
      for (let r = 0; r < R.relDil; r++) { const nx = w.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let m = w[v], s2 = 0; for (const u2 of tp.nb[v]) { m = Math.max(m, w[u2]); s2 += w[u2]; } nx[v] = 0.5 * m + 0.5 * s2 / tp.nb[v].length; } w = nx; }
      const Yb = Y.slice(); for (let it = 0; it < R.relK; it++) { const Z = Y.slice(); const lam = (R.mu && it % 2) ? R.mu : R.lam; for (let v = 0; v < tp.nw; v++) { const sv = w[v]; if (!(sv > 0) || !act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Y[3*u2]; ay += Y[3*u2+1]; az += Y[3*u2+2]; } const mm = tp.nb[v].length, a = lam * sv;
          Z[3*v] += a * (ax / mm - Y[3*v]); Z[3*v+1] += a * (ay / mm - Y[3*v+1]); Z[3*v+2] += a * (az / mm - Y[3*v+2]); } Y.set(Z); }
      if (R.rho) { const Nv = vnormals(tp, Y); for (let v = 0; v < tp.nw; v++) { if (!(w[v] > 0) || !act[v]) continue; const dx = Y[3*v]-Yb[3*v], dy = Y[3*v+1]-Yb[3*v+1], dz = Y[3*v+2]-Yb[3*v+2]; const dn = dx*Nv[3*v] + dy*Nv[3*v+1] + dz*Nv[3*v+2];
          if (dn < 0) for (let k = 0; k < 3; k++) Y[3*v+k] -= R.rho * dn * Nv[3*v+k]; } } }
    const Ysq = Y.slice(); let nSq = 0; if (R.H) { const hx = u.clone().cross(f).normalize();
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const sg2 = R.soft ? Math.sign(SS.wf[tp.rep[v]] - 0.5) || 1 : side[v]; const st = R.soft ? Math.min(1, Math.abs(SS.wf[tp.rep[v]] - 0.5) / R.soft) : 1; const t = sg2 * sOf(v); if (t >= R.eps + R.H) continue; const o = (Y[3*v]-P.x)*b.x + (Y[3*v+1]-P.y)*b.y + (Y[3*v+2]-P.z)*b.z; const wi = sstep((o + R.oc2) / (2 * R.oc2)); if (!wi) continue;
        const ex = Math.exp(Math.min(0, (t - R.eps) / R.H - 1)); const g = R.eps + R.H * ex; const kk = R.kap * st * wi; const dt = kk * (g - t) * sg2; const kh = 1 + kk * (Math.min(R.bmax, Math.pow(1 / ex, R.beta)) - 1); const lh = (Y[3*v]-P.x)*hx.x + (Y[3*v+1]-P.y)*hx.y + (Y[3*v+2]-P.z)*hx.z;
        Y[3*v] += dt * nn.x + (kh - 1) * lh * hx.x; Y[3*v+1] += dt * nn.y + (kh - 1) * lh * hx.y; Y[3*v+2] += dt * nn.z + (kh - 1) * lh * hx.z; nSq++; } }
    if (R.H && R.sqSm) { const D0 = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) D0[3*v+k] = Y[3*v+k] - Ysq[3*v+k]; let Dd = D0;
      for (let it = 0; it < R.sqSm; it++) { const Z = Dd.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Dd[3*u2]; ay += Dd[3*u2+1]; az += Dd[3*u2+2]; } const mm = tp.nb[v].length;
          Z[3*v] = 0.5 * Dd[3*v] + 0.5 * ax / mm; Z[3*v+1] = 0.5 * Dd[3*v+1] + 0.5 * ay / mm; Z[3*v+2] = 0.5 * Dd[3*v+2] + 0.5 * az / mm; } Dd = Z; }
      for (let v = 0; v < tp.nw; v++) if (act[v]) for (let k = 0; k < 3; k++) Y[3*v+k] = Ysq[3*v+k] + R.sqGain * Dd[3*v+k]; }
    let mx = 0, nz = 0; for (let i = 0; i < n; i++) { if (!SS.inS[i]) continue; const v = tp.Wd[i]; const fo = 1 - sstep((SS.rr[i] - R.rad[0]) / (R.rad[1] - R.rad[0]));
      for (let k = 0; k < 3; k++) Dw[3*i+k] = fo * (Y[3*v+k] - Y0[3*v+k]); const l = Math.hypot(Dw[3*i], Dw[3*i+1], Dw[3*i+2]); if (l > 1e-6) nz++; mx = Math.max(mx, l); }
    info[s] = { relax: nRel, squash: nSq, maxCm: +(mx * 100).toFixed(2), nz }; }
  const Db = { left: new Float32Array(n * 3), right: new Float32Array(n * 3) }; const A = new T.Matrix3(), Ai = new T.Matrix3();
  for (let i = 0; i < n; i++) { const dx = Dw[3*i], dy = Dw[3*i+1], dz = Dw[3*i+2]; if (Math.hypot(dx, dy, dz) < 1e-7) continue;
    const el = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; el[0] += w*m[0]; el[1] += w*m[1]; el[2] += w*m[2]; el[3] += w*m[4]; el[4] += w*m[5]; el[5] += w*m[6]; el[6] += w*m[8]; el[7] += w*m[9]; el[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let bq = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sg = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; bq[0] += sg*Q.q.x; bq[1] += sg*Q.q.y; bq[2] += sg*Q.q.z; bq[3] += sg*Q.q.w; }
      const l = Math.hypot(...bq); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(bq[0]/l, bq[1]/l, bq[2]/l, bq[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) el[j] = (1 - k) * el[j] + k * sc * rr[j]; }
    A.fromArray(el); Ai.copy(A).invert(); const v = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); const s = p.X[3*i] > 0 ? 'left' : 'right'; Db[s][3*i] = v.x; Db[s][3*i+1] = v.y; Db[s][3*i+2] = v.z; }
  for (const s of ['left', 'right']) targets.push({ side: s, fi, ...(rj != null ? { rj } : {}), name: `${s}Knee_f${e}${rj != null ? '_r' + rv : ''}`, d: Db[s] });
  stat.push(`f${e}${rj != null ? ' r' + rv : ''}: ` + JSON.stringify(info));
}
console.log(stat.join('\n'));
// ---------- 写 glb：原 BIN 逐字节保留，新 morph 的稀疏索引/值 view 用 meshopt 压缩追加到 BIN 末尾（值用 EXPONENTIAL 滤波）----------
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.extras.jointFix.corrK) throw Error('输入模型已有 corrK');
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
// 本图元（裤子）已有的髋（及合并后的肘）morph 槽位保持不变；新槽位追加在末尾（offset = 原槽位数）；其余图元的新槽位 = 新的全零 accessor
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(k === PI ? { POSITION: t.acc } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
const a0 = s => M.restW[s + 'Foot'].clone().sub(M.restW[s + 'Shin']).normalize().toArray().map(x => +x.toFixed(6));
J.extras.jointFix.corrK = { version: 'k1', prim: PI, offset: off0, flex: C.flex, ...(C.rot ? { rot: C.rot } : {}), sides: { left: { src: 'leftShin', a: a0('left'), sg: -1 }, right: { src: 'rightShin', a: a0('right'), sg: 1 } },
  targets: targets.map(t => ({ side: t.side, fi: t.fi, ...(t.rj != null ? { rj: t.rj } : {}), name: t.name })), params: { ...C, R } };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j k1 knee corr (knee-k1/tools/k1-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
// 校验：原 view 解压后逐字节相同
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
