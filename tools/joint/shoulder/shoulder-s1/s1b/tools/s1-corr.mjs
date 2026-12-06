// S1 步骤 B：肩部修正形状 corrS（离线）。在 (θ 抬起角, φ 平面角) 结点的关键姿势（两臂镜像、上臂无扭转 = 最短弧摆动）上求目标形状，
//   世界位移经每顶点蒙皮线性映射（LBS/DQS 混合）求逆 → 上衣图元 prim1 的稀疏 morph（追加在已有槽位之后，offset 自动），其余图元全零 accessor；
//   驱动配置写 extras.jointFix.corrS（site/jointcorr-shoulder.js corrWeightsS：上臂方向的连续分段线性函数）。
// 目标形状（第一性原则）：
//   (V) 截面补体积：上臂近端（静止在枢轴外侧、离骨轴极角 < ~60°）的上衣顶点，到当前上臂骨轴的垂距 ρ 小于静止垂距 ρ0 时外推回 ρ0（只外推、不内收）。
//   (R) 压扁/翻面松弛：一圈面有符号面积比（badness）低的顶点做拉普拉斯平滑（同膝 K1 relK），rho 退回朝内法向分量（只理顺、不削肉）。
//   (C) 可选接触压扁 cH：手臂内侧 × 躯干侧壁（未实现时为 0）。
//   渐退：位移 × (1 − smoothstep(静止离肩枢轴 rad0→rad1))，只动本侧。
// usage: node tools/s1-corr.mjs <in.glb（已做 s1-build）> <params json|file> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T } from '../lib/rig.mjs';
import { topo, sstep, badness } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { vnormals } from '../lib/c2-target.mjs';
import { armTP } from '../site/jointcorr-shoulder.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const G = { th: [0, 45, 90, 135, 180], ph: [-150, -90, -30, 30, 90, 150], ...(C.grid || {}) };
const R = { rad: [0.15, 0.21], vol: 1, volPhi: [45, 80], volTa: [-0.02, 0.02], relK: 20, r0: 0.4, r1: 0.85, relDil: 3, lam: 0.5, rho: 1, relR: [0.15, 0.2], mbits: 12, ...(C.R || {}) };
const M = await loadModel(IN); if (M.jf.corrS) throw Error('输入已有 corrS'); const PI = 1; const p = M.P[PI]; const tp = topo(p); const n = p.pos.n;
const SG = { left: 1, right: -1 };
const SIDE = {};
for (const s of ['left', 'right']) { const sg = SG[s]; const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize();
  const r0 = new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(sg, 0, 0));
  const rr = new Float64Array(n), ph0 = new Float64Array(n), ta0 = new Float64Array(n), rho0 = new Float64Array(n), inS = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const x = p.X[3*i]; if (x * sg <= 0) continue; const u = new T.Vector3(x, p.X[3*i+1], p.X[3*i+2]).sub(P0); rr[i] = u.length(); if (rr[i] >= R.rad[1]) continue; inS[i] = 1;
    ta0[i] = u.dot(d0); ph0[i] = Math.acos(Math.max(-1, Math.min(1, ta0[i] / (rr[i] || 1)))) * 180 / Math.PI; rho0[i] = u.clone().addScaledVector(d0, -ta0[i]).length(); }
  SIDE[s] = { sg, P0, d0, r0, rr, ph0, ta0, rho0, inS }; }
// 结点方向（r0 坐标系里 θ、φ）→ 上臂局部旋转（最短弧，无扭转）
const dirTP = (th, ph, sg) => { const r = Math.PI / 180; return new T.Vector3(sg * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)); };
const nodeQ = (s, th, ph) => { const S = SIDE[s]; const d = dirTP(th, ph, S.sg).applyQuaternion(S.r0.clone().invert()); return new T.Quaternion().setFromUnitVectors(S.d0, d.normalize()); };
const nodes = []; const nt = G.th.length;
for (let ti = 0; ti < nt; ti++) { if (ti === 0 || ti === nt - 1) nodes.push({ ti, th: G.th[ti], ph: 90 }); else for (let pj = 0; pj < G.ph.length; pj++) { if (G.th[ti] === 90 && G.ph[pj] === 90) continue; nodes.push({ ti, pj, th: G.th[ti], ph: G.ph[pj] }); } }
const targets = [], stat = [];
for (const nd of nodes) {
  const mk = () => ({ leftUpperArm: nodeQ('left', nd.th, nd.ph), rightUpperArm: nodeQ('right', nd.th, nd.ph) });
  // 自检：驱动量到的 (θ, φ) = 结点值
  const chk = ['left', 'right'].map(s => armTP(mk()[s + 'UpperArm'].toArray(), SIDE[s].d0.toArray(), SIDE[s].sg, SIDE[s].r0.toArray()).map(v => +v.toFixed(2)));
  const { out, W } = skinAll(M, mk(), [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [PI] }); const X = out[PI];
  const S = skinMats(M, W, null); const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const Dw = new Float64Array(n * 3); const info = { chk };
  for (const s of ['left', 'right']) { const SS = SIDE[s]; const P = new T.Vector3().setFromMatrixPosition(W[s + 'UpperArm']); const a = new T.Vector3().setFromMatrixPosition(W[s + 'Forearm']).sub(P).normalize();
    const Y = new Float64Array(tp.nw * 3), Y0 = new Float64Array(tp.nw * 3), act = new Uint8Array(tp.nw);
    for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; if (!SS.inS[i]) continue; act[v] = 1; for (let k = 0; k < 3; k++) Y0[3*v+k] = Y[3*v+k] = X[3*i+k]; }
    let nV = 0; if (R.vol) for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; const wv = sstep((SS.ta0[i] - R.volTa[0]) / (R.volTa[1] - R.volTa[0])) * (1 - sstep((SS.ph0[i] - R.volPhi[0]) / (R.volPhi[1] - R.volPhi[0]))); if (wv <= 0) continue;
      const e = new T.Vector3(Y[3*v] - P.x, Y[3*v+1] - P.y, Y[3*v+2] - P.z); const t = e.dot(a); e.addScaledVector(a, -t); const rho = e.length(); if (rho < 1e-5 || rho >= SS.rho0[i]) continue;
      e.multiplyScalar(R.vol * wv * (SS.rho0[i] - rho) / rho); Y[3*v] += e.x; Y[3*v+1] += e.y; Y[3*v+2] += e.z; nV++; }
    let nRel = 0; if (R.relK) { const Xo = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const v = tp.Wd[i]; for (let k = 0; k < 3; k++) Xo[3*i+k] = act[v] ? Y[3*v+k] : X[3*i+k]; }
      const bd = badness(p, tp, Xo); let w = new Float64Array(tp.nw);
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; w[v] = (1 - sstep((bd[v] - R.r0) / (R.r1 - R.r0))) * (1 - sstep((SS.rr[i] - R.relR[0]) / (R.relR[1] - R.relR[0]))); if (w[v] > 0.01) nRel++; }
      for (let r = 0; r < R.relDil; r++) { const nx = w.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let m = w[v], s2 = 0; for (const u2 of tp.nb[v]) { m = Math.max(m, w[u2]); s2 += w[u2]; } nx[v] = 0.5 * m + 0.5 * s2 / tp.nb[v].length; } w = nx; }
      const Yb = Y.slice(); for (let it = 0; it < R.relK; it++) { const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { const sv = w[v]; if (!(sv > 0) || !act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Y[3*u2]; ay += Y[3*u2+1]; az += Y[3*u2+2]; } const mm = tp.nb[v].length, l = R.lam * sv;
          Z[3*v] += l * (ax / mm - Y[3*v]); Z[3*v+1] += l * (ay / mm - Y[3*v+1]); Z[3*v+2] += l * (az / mm - Y[3*v+2]); } Y.set(Z); }
      if (R.rho) { const Nv = vnormals(tp, Y); for (let v = 0; v < tp.nw; v++) { if (!(w[v] > 0) || !act[v]) continue; const dx = Y[3*v]-Yb[3*v], dy = Y[3*v+1]-Yb[3*v+1], dz = Y[3*v+2]-Yb[3*v+2]; const dn = dx*Nv[3*v] + dy*Nv[3*v+1] + dz*Nv[3*v+2];
          if (dn < 0) for (let k = 0; k < 3; k++) Y[3*v+k] -= R.rho * dn * Nv[3*v+k]; } } }
    let mx = 0, nz = 0; for (let i = 0; i < n; i++) { if (!SS.inS[i]) continue; const v = tp.Wd[i]; const fo = 1 - sstep((SS.rr[i] - R.rad[0]) / (R.rad[1] - R.rad[0]));
      for (let k = 0; k < 3; k++) Dw[3*i+k] = fo * (Y[3*v+k] - Y0[3*v+k]); const l = Math.hypot(Dw[3*i], Dw[3*i+1], Dw[3*i+2]); if (l > 1e-6) nz++; mx = Math.max(mx, l); }
    info[s] = { vol: nV, relax: nRel, maxCm: +(mx * 100).toFixed(2), nz }; }
  const Db = { left: new Float32Array(n * 3), right: new Float32Array(n * 3) }; const A = new T.Matrix3(), Ai = new T.Matrix3();
  for (let i = 0; i < n; i++) { const dx = Dw[3*i], dy = Dw[3*i+1], dz = Dw[3*i+2]; if (Math.hypot(dx, dy, dz) < 1e-7) continue;
    const el = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; el[0] += w*m[0]; el[1] += w*m[1]; el[2] += w*m[2]; el[3] += w*m[4]; el[4] += w*m[5]; el[5] += w*m[6]; el[6] += w*m[8]; el[7] += w*m[9]; el[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let bq = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sg = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; bq[0] += sg*Q.q.x; bq[1] += sg*Q.q.y; bq[2] += sg*Q.q.z; bq[3] += sg*Q.q.w; }
      const l = Math.hypot(...bq); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(bq[0]/l, bq[1]/l, bq[2]/l, bq[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) el[j] = (1 - k) * el[j] + k * sc * rr[j]; }
    A.fromArray(el); Ai.copy(A).invert(); const v = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); const s = p.X[3*i] > 0 ? 'left' : 'right'; Db[s][3*i] = v.x; Db[s][3*i+1] = v.y; Db[s][3*i+2] = v.z; }
  for (const s of ['left', 'right']) targets.push({ side: s, ti: nd.ti, ...(nd.pj != null ? { pj: nd.pj } : {}), name: `${s}Shoulder_t${nd.th}${nd.pj != null ? '_p' + nd.ph : ''}`, d: Db[s] });
  stat.push(`t${nd.th} p${nd.pj != null ? nd.ph : '-'}: ` + JSON.stringify(info));
}
console.log(stat.join('\n'));
// ---------- 写 glb（同 k1-build：原 BIN 逐字节保留，新 morph 稀疏 view meshopt 压缩追加）----------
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
const rv = v => v.toArray().map(x => +x.toFixed(6));
J.extras.jointFix.corrS = { version: 's1', prim: PI, offset: off0, th: G.th, ph: G.ph, sides: Object.fromEntries(['left', 'right'].map(s => [s, { src: s + 'UpperArm', d0: rv(SIDE[s].d0), side: SIDE[s].sg, r0: rv(SIDE[s].r0) }])),
  targets: targets.map(t => ({ side: t.side, ti: t.ti, ...(t.pj != null ? { pj: t.pj } : {}), name: t.name })), params: { G, R } };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j s1 shoulder corr (shoulder-s1/tools/s1-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad })); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
