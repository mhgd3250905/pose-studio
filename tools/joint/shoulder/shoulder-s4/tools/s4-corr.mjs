// 体检 #13 肩交叉前屈（S-x0-y-135-z0：θ≈83 水平、φ≈−45 越过中线前方）截面保持修正组 corrSF builder（离线；只追加 morph 槽，原 BIN / bufferView 逐字节保留）
// 驱动 = corrWeightsS（site/jointcorr-shoulder.js，上臂方向 θ×φ 帐篷 × 扭转 ψ 帐篷，连续分段线性；结点网格两端无形状 → 在结点外线性渐退到 0；不看姿势名、无开关）。
// 目标形状（每个有形状的结点，结点姿势 = 由 (θ,φ,ψ=tw0) 反算的上臂四元数，左右镜像同一姿势；含底版全部已有修正层）：
//   ① 截面保持：在上臂近端（沿当前上臂轴 s∈ramp、离轴半径 r∈ramp、静止在枢轴外侧）把表面沿离轴径向外推 h·b(a)，
//      a = 上臂骨局部系里的极角（0 = 上，90 = 前），b(a) = sin²(a − c)：压扁方向 c（贴胸一侧）及其反向不推、与之垂直的上下两侧推得最多（截面被压扁时向两侧鼓 = 面积保持），只外推不内收。
//   ①′ 可选 hf：压扁方向 c 一侧（cos(a−c)>0）再外推 hf·cos²(a−c)（rf 给出时 × max(0, 1 − r/rf)：离轴越近推得越多，已在原半径的不推）。
//   ② 切向松弛：掩码区内按静止边长做切向弹簧松弛（不改法向形状），把肩前褶处压扁的三角形摊开（降 Cr）。
//   ③ 位移场在掩码区内拉普拉斯平滑 sm 次（只平滑位移，不平滑形状），再 × 掩码。
//   焊接网格（图元 0–4）上求，皮肤/衬衫缝同位顶点同值；世界位移经每顶点蒙皮线性映射（LBS/DQS 混合）求逆 → 绑定空间 morph（POSITION only，不写 NORMAL；皮肤 prim0、衬衫 prim1 共用槽）。
// usage: node tools/s4-corr.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, T, WA } from '../lib/rig.mjs'; import { readGlb, meshData } from '../lib/glb.mjs';
import { poseFull, inv3cm, mulcm } from '../lib/skinx.mjs'; import { weld, relaxT } from '../lib/fair.mjs';
import { corrWeightsS, armSTP } from '../site/jointcorr-shoulder.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready; WA.on = true; WA.mode = 'sepa';
const [IN, PJ, OUT, REP] = process.argv.slice(2); const prm = JSON.parse(fs.readFileSync(PJ, 'utf8')); const prm0 = JSON.parse(JSON.stringify(prm));
const M = await loadModel(IN); const gI = await readGlb(IN);
if (!M.jf?.corrS) throw Error('输入没有 corrS'); if (M.jf.corrSF) throw Error('输入已有 corrSF');
const PR = [0, 1]; const CS = M.jf.corrS; const SIDES = JSON.parse(JSON.stringify(CS.sides));
const cfg = { version: 'sf1', prims: PR, th: prm.th, ph: prm.ph, tw: prm.tw, tw0: prm.tw0, sides: SIDES, targets: [] };
for (const k of prm.knots) for (const s of ['left', 'right']) cfg.targets.push({ side: s, ti: k.ti, pj: k.pj, name: `${s}ShSF_t${prm.th[k.ti]}_p${prm.ph[k.pj]}` });
const sst = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); const ramp = (v, a) => sst((v - a[0]) / (a[1] - a[0])) * (1 - sst((v - a[2]) / (a[3] - a[2])));
// (θ, φ, ψ) → 上臂局部四元数（armSTP 的逆：d = r0⁻¹·(side·sinθ sinφ, −cosθ, sinθ cosφ)，q = swing(d0→d) · twist(d0, side·ψ)）
function armQ(C, th, ph, psi) { const r = Math.PI / 180; const v = new T.Vector3(C.side * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r));
  const r0 = new T.Quaternion(...C.r0); v.applyQuaternion(r0.clone().invert()); const d0 = new T.Vector3(...C.d0).normalize();
  const sw = new T.Quaternion().setFromUnitVectors(d0, v.normalize()); const tw = new T.Quaternion().setFromAxisAngle(d0, C.side * psi * r); return sw.multiply(tw); }
const PEL = [0, 0.9633286653284275, 0.0082285];
const P = meshData(gI); const nAll = M.P.reduce((a, p) => a + p.pos.n, 0);
const D = { 0: [], 1: [] }; const rep = { knots: [] };
for (const kn of prm.knots) { const th = prm.th[kn.ti], ph = prm.ph[kn.pj]; const kp = { ...prm.shape, ...(kn.shape || {}) };
  const L = {}; for (const s of ['left', 'right']) L[SIDES[s].src] = armQ(SIDES[s], th, ph, prm.tw0);
  const chk = ['left', 'right'].map(s => armSTP(L[SIDES[s].src].toArray(), SIDES[s].d0, SIDES[s].side, SIDES[s].r0).map(x => +x.toFixed(3)));
  const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = q.toArray(); const wK = corrWeightsS(cfg, Q);
  const r0 = poseFull(M, L, PEL, { needE: true, prims: PR }); const F = r0.F;
  const Wl = weld(P, F); const { U, wid, nb, tris } = Wl; const X = new Float64Array(U * 3), XR = new Float64Array(U * 3); const uPi = new Int8Array(U), uI = new Int32Array(U);
  for (let u = 0; u < U; u++) { const gi = Wl.rep[u]; let pi = 0; while (pi + 1 < Wl.off.length && Wl.off[pi + 1] <= gi) pi++; const li = gi - Wl.off[pi]; uPi[u] = pi; uI[u] = li; for (let c = 0; c < 3; c++) { X[3*u+c] = F[3*gi+c]; XR[3*u+c] = M.P[pi].X[3*li+c]; } }
  // 骨世界矩阵（与 poseFull 同一驱动）：重算一次取上臂/前臂位置与旋转
  const { skinAll } = await import('../lib/rig.mjs'); const L2 = {}; for (const [k, q] of Object.entries(L)) L2[k] = q.clone(); const W = skinAll(M, L2, PEL, { mask: M.dqsMask, prims: [5] }).W;
  const mask = new Float64Array(U), disp = new Float64Array(U * 3); const LOWB = new Set(M.R.names.map((n, i) => /Forearm|Hand|WristBend|Thigh|Shin|Foot|Patella|pelvis|spineLower/.test(n) ? i : -1).filter(i => i >= 0));
  const st = {};
  for (const s of ['left', 'right']) { const sg = SIDES[s].side; const A = new T.Vector3().setFromMatrixPosition(W[s + 'UpperArm']), B = new T.Vector3().setFromMatrixPosition(W[s + 'Forearm']); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize();
    const Rinv = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(W[s + 'UpperArm'])).invert(); const P0 = M.restW[s + 'UpperArm'];
    let nm = 0, mx = 0;
    for (let u = 0; u < U; u++) { if (sg * XR[3*u] <= 0) continue; const pi = uPi[u], li = uI[u]; if (pi > 1) continue; let low = false; const p = M.P[pi]; for (let c = 0; c < 4; c++) if (p.W.arr[4*li+c] && LOWB.has(p.J.arr[4*li+c])) low = true; if (low) continue;
      const y = new T.Vector3(X[3*u], X[3*u+1], X[3*u+2]).sub(A); const sp = y.dot(ax) / l; const rv = y.clone().addScaledVector(ax, -y.dot(ax) * 1); const r = rv.length();
      const m = ramp(sp, kp.s) * (1 - sst((r - kp.r[0]) / (kp.r[1] - kp.r[0]))) * sst((sg * (XR[3*u] - P0.x) - kp.lat[0]) / (kp.lat[1] - kp.lat[0]));
      if (!(m > 0)) continue; mask[u] = Math.max(mask[u], m); nm++;
      const el = rv.clone().applyQuaternion(Rinv); const a = Math.atan2(el.z, el.y) * 180 / Math.PI; const b = Math.sin((a - kp.c) * Math.PI / 180) ** 2;
      const cf = Math.max(0, Math.cos((a - kp.c) * Math.PI / 180)); const h = (kp.h * b + (kp.hf || 0) * cf * cf * (kp.rf ? Math.max(0, 1 - r / kp.rf) : 1)) * m; if (h > 0 && r > 1e-6) { const e = rv.clone().multiplyScalar(1 / r); disp[3*u] += h * e.x; disp[3*u+1] += h * e.y; disp[3*u+2] += h * e.z; mx = Math.max(mx, h); } }
    st[s] = { maskVerts: nm, maxPushMm: +(mx * 1000).toFixed(2) }; }
  let Y = new Float64Array(U * 3); for (let j = 0; j < Y.length; j++) Y[j] = X[j] + disp[j];
  // ② 切向松弛（静止边长）
  if (kp.relax) { const Wr = Float64Array.from(mask, v => v * kp.relax[2]); Y = relaxT(Y, XR, Wr, nb, tris, U, kp.relax[0], kp.relax[1]); }
  // ③ 位移平滑 × 掩码；外推只外不内（径向分量不小于 0 由 ① 保证；松弛为切向）
  let Dw = new Float64Array(U * 3); for (let j = 0; j < Dw.length; j++) Dw[j] = Y[j] - X[j];
  for (let it = 0; it < (kp.sm || 0); it++) { const D2 = Float64Array.from(Dw); for (let u = 0; u < U; u++) { if (!(mask[u] > 0)) continue; const N = nb[u]; if (!N.length) continue; let x = 0, y = 0, z = 0; for (const v of N) { x += Dw[3*v]; y += Dw[3*v+1]; z += Dw[3*v+2]; } D2[3*u] = 0.5 * Dw[3*u] + 0.5 * x / N.length; D2[3*u+1] = 0.5 * Dw[3*u+1] + 0.5 * y / N.length; D2[3*u+2] = 0.5 * Dw[3*u+2] + 0.5 * z / N.length; } Dw = D2; }
  for (let u = 0; u < U; u++) { const m = mask[u]; for (let c = 0; c < 3; c++) Dw[3*u+c] *= (m > 0 ? 1 : 0); }
  // → 绑定空间（按图元，除以结点权重）
  const slotL = cfg.targets.findIndex(t => t.side === 'left' && t.ti === kn.ti && t.pj === kn.pj), slotR = cfg.targets.findIndex(t => t.side === 'right' && t.ti === kn.ti && t.pj === kn.pj);
  let dmax = 0, nv = 0;
  for (const pi of PR) { const nn = M.P[pi].pos.n, o = r0.off[pi]; const dl = new Float32Array(nn * 3), dr = new Float32Array(nn * 3);
    for (let i = 0; i < nn; i++) { const u = wid[o + i]; const dw = [Dw[3*u], Dw[3*u+1], Dw[3*u+2]]; const d = Math.hypot(...dw); if (d < (prm.thr || 1e-5)) continue; nv++; dmax = Math.max(dmax, d);
      const left = M.P[pi].X[3*i] >= 0; const w = wK[left ? slotL : slotR]; const Ei = inv3cm(Array.from(r0.E[pi].subarray(9*i, 9*i+9))); const db = mulcm(Ei, dw); const T3 = left ? dl : dr; for (let c = 0; c < 3; c++) T3[3*i+c] = db[c] / w; }
    D[pi][slotL] = dl; D[pi][slotR] = dr; }
  rep.knots.push({ th, ph, psi: prm.tw0, armSTP: chk, wKnot: [wK[slotL], wK[slotR]], side: st, dispVerts: nv, dmaxMm: +(dmax * 1000).toFixed(3), F2: null });
  kn._F2 = { F, Dw, wid, n: Wl.n, L }; }
// ---- 写 glb（同 armpit-a5 sa-corr.mjs：值视图 float32，meshopt ATTRIBUTES）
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
const NS = cfg.targets.length; const zeroAcc = {}; for (let k = 0; k < prims.length; k++) if (!PR.includes(k)) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
const acP = {}; for (const pi of PR) acP[pi] = Array.from({ length: NS }, (_, t) => sparseAcc(D[pi][t]));
prims.forEach((pr, k) => { for (let t = 0; t < NS; t++) pr.targets.push({ POSITION: PR.includes(k) ? acP[k][t] : zeroAcc[k] }); });
const names = cfg.targets.map(t => t.name);
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...names.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...names];
J.extras.jointFix.corrSF = { ...cfg, offset: off0, params: prm0, tool: 'shoulder-s4/tools/s4-corr.mjs' };
J.buffers[0].byteLength = bo; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j sf1 shoulder cross-flex section corr (shoulder-s4/tools/s4-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
// 自检：原视图逐字节；结点姿势新模型位置 = 目标（F + Dw）
const g2 = await readGlb(OUT); let bad = 0; gI.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const M2 = await loadModel(OUT); let ep = 0;
for (const kn of prm.knots) { const { F, Dw, wid, n, L } = kn._F2; const L2 = {}; for (const [k, q] of Object.entries(L)) L2[k] = q.clone(); const r2 = poseFull(M2, L2, PEL);
  for (let i = 0; i < n; i++) { const u = wid[i]; for (let c = 0; c < 3; c++) ep = Math.max(ep, Math.abs(r2.F[3*i+c] - (F[3*i+c] + Dw[3*u+c]))); } delete kn._F2; }
Object.assign(rep, { offset: off0, slots: NS, size: fs.statSync(OUT).size, origViewMismatch: bad, knotPosErrMm: +(ep * 1000).toFixed(5) });
console.log(JSON.stringify(rep)); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
