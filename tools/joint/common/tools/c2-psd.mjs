// C2 构建：在关键姿势（对称两腿，网格结点）上离线求修正目标，转回绑定空间写成 morph targets（稀疏）+ extras.jointFix.corr 驱动配置
// usage: node tools/c2-psd.mjs <in.glb（未压缩，r3h19 = build/var/raw-h19.glb）> <psd.json> <out.glb>
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, boneWorld, drive, T } from './rig.mjs';
import { readGlb, writeGlb } from './glb.mjs';
import { topo, metrics, sstep } from './c2-lib.mjs';
import { relaxTarget, vnormals } from './c2-target.mjs';
import { faDir } from './c2-corr.mjs';
const [IN, PJ, OUT] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const R = { K: 40, lam: 0.5, r0: 0.4, r1: 0.85, dil: 3, rad: [0.2, 0.28], ytop: [0.95, 0.98], ...(C.R || {}) };
const M = await loadModel(IN); const g = await readGlb(IN); const J = g.json; const PI = 2; const p = M.P[PI]; const tp = topo(p);
const jf = J.extras.jointFix; const d0 = { left: jf.adapt.leftHip.d0, right: jf.adapt.rightHip.d0 };
const piv = ['leftThigh', 'rightThigh'].map(n => M.restW[n].toArray());
const na = C.abd.length; const nodes = C.nodes; // [[fi, ai], ...]
const targets = [], stat = [];
// combo：每结点 单腿左 / 单腿右 / 对称两腿 三次求解；目标 = 左、右单腿形状 + 组合形状（对称 − 左 − 右，权重 = 左权重 × 右权重）
const SIDES = C.mode === 'single' ? [['left', 1], ['right', -1]] : C.mode === 'combo' ? [['left', 1], ['right', -1], ['pair', 0]] : [[null, 0]];
for (const [fi, ai] of nodes) for (const [only, osd] of SIDES) {
  const isPole = C.pole && ai === na - 1; const f = isPole ? 0 : C.flex[fi], a = C.abd[ai];
  // 关键姿势 = 扫描/界面同一欧拉构造：q = Rx(−f)·Rz(side·a)（先外展再屈，方向 = faDir(f, a)）
  const L = {}; for (const [s, sd] of [['left', 1], ['right', -1]]) if (!only || only === 'pair' || only === s) L[s + 'Thigh'] = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -f * Math.PI / 180).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), sd * a * Math.PI / 180));
  const L2 = Object.fromEntries(Object.entries(L).map(([k, q]) => [k, q.clone()]));
  const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [PI] }); const X = out[PI];
  const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const { D: Dw, Y } = relaxTarget(p, tp, X, c, piv, R);
  const m0 = metrics(p, tp, X, c), X2 = X.map((x, i) => x + Dw[i]), m1 = metrics(p, tp, X2, c);
  // 每顶点线性映射 A（绑定空间 → 世界），与 skinAll 同一算法：A = (1−k)·Σ w_b S_b + k·s·R(b0)
  const S = skinMats(M, W); const Sq = S.map(m => { const e = m.elements; const s = Math.hypot(e[0], e[1], e[2]); const r = new T.Matrix4().set(e[0]/s, e[4]/s, e[8]/s, 0, e[1]/s, e[5]/s, e[9]/s, 0, e[2]/s, e[6]/s, e[10]/s, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s }; });
  const NX = vnormals(tp, (() => { const Z = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) Z[3*v+k] = X[3*tp.rep[v]+k]; return Z; })()), NY = vnormals(tp, Y);
  const n = p.pos.n, Db = new Float32Array(n * 3), Nb = new Float32Array(n * 3); const A = new T.Matrix3(), Ai = new T.Matrix3(), tmp = new T.Matrix3();
  for (let i = 0; i < n; i++) { const dx = Dw[3*i], dy = Dw[3*i+1], dz = Dw[3*i+2]; if (Math.hypot(dx, dy, dz) < 1e-6) continue;
    const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sg = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; b[0] += sg*Q.q.x; b[1] += sg*Q.q.y; b[2] += sg*Q.q.z; b[3] += sg*Q.q.w; }
      const l = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l, b[1]/l, b[2]/l, b[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
    A.fromArray(e); Ai.copy(A).invert(); const v = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); Db[3*i] = v.x; Db[3*i+1] = v.y; Db[3*i+2] = v.z;
    const At = tmp.copy(A).transpose(); const wv = tp.Wd[i]; const nx = new T.Vector3(NX[3*wv], NX[3*wv+1], NX[3*wv+2]).applyMatrix3(At).normalize(), ny = new T.Vector3(NY[3*wv], NY[3*wv+1], NY[3*wv+2]).applyMatrix3(At).normalize();
    Nb[3*i] = ny.x - nx.x; Nb[3*i+1] = ny.y - nx.y; Nb[3*i+2] = ny.z - nx.z; }
  // 左右拆分：左份额 aL = smoothstep((x + bw)/(2bw))（静止 x）；对称姿势下两侧之和 = 原修正
  if (only === 'pair') { const tl = targets.find(t => t.side === 'left' && t.fi === fi && t.ai === ai), tr = targets.find(t => t.side === 'right' && t.fi === fi && t.ai === ai);
    const d = new Float32Array(n * 3), nn = new Float32Array(n * 3); const oa = (C.oppAdd && C.oppAddResid) ? 1 - C.oppAdd[0] * sstep((-a - C.oppAdd[1]) / (C.oppAdd[2] - C.oppAdd[1])) : 1; // 对称结点上单腿形状被对侧内收衰减后的份额
    for (let j = 0; j < n * 3; j++) { d[j] = Db[j] - oa * (tl.d[j] + tr.d[j]); nn[j] = Nb[j] - oa * (tl.nn[j] + tr.nn[j]); }
    if (C.pairSplit) for (const [ps, nm] of [['pairL', 'left'], ['pairR', 'right']]) { const d2 = new Float32Array(n * 3), n2 = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const aL = sstep((p.X[3*i] + C.bw) / (2 * C.bw)); const w = ps === 'pairL' ? aL : 1 - aL; for (let cc = 0; cc < 3; cc++) { d2[3*i+cc] = d[3*i+cc] * w; n2[3*i+cc] = nn[3*i+cc] * w; } }
        targets.push({ side: ps, fi, ai, name: `${nm}Pair_f${f}_a${a}`, d: d2, nn: n2 }); }
    else targets.push({ side: 'pair', fi, ai, name: `pairHip_f${f}_a${a}`, d, nn }); }
  else for (const [s, sgn] of [['left', 1], ['right', -1]]) { if (only && only !== s) continue; const d = new Float32Array(n * 3), nn = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = p.X[3*i]; const aL = sstep((x + C.bw) / (2 * C.bw)); const w = (only && !C.splitSingle) ? 1 : s === 'left' ? aL : 1 - aL; for (let cc = 0; cc < 3; cc++) { d[3*i+cc] = Db[3*i+cc] * w; nn[3*i+cc] = Nb[3*i+cc] * w; } }
    targets.push({ side: s, fi: isPole ? 0 : fi, ai, name: `${s}Hip_f${f}_a${a}`, d, nn }); }
  let mx = 0; for (let i = 0; i < Dw.length; i += 3) mx = Math.max(mx, Math.hypot(Dw[i], Dw[i+1], Dw[i+2]));
  stat.push(`${only || 'sym'} f${f} a${a}${isPole ? '(极点)' : ''}: ${m0.isect}/${m0.local}/${m0.fold} → ${m1.isect}/${m1.local}/${m1.fold} maxΔ ${(mx*100).toFixed(1)}cm`);
}
// ---------- 写 glb：所有图元同样数量的 morph target；裤子 = 稀疏（只存非零顶点），其余图元 = 无 bufferView 的全零 accessor ----------
const pushView = (arr) => { g.views.push(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)); J.bufferViews.push({ buffer: 0, byteLength: arr.byteLength }); return J.bufferViews.length - 1; };
const prims = J.meshes[0].primitives; const zeroAcc = {};
for (let k = 0; k < prims.length; k++) if (k !== PI) { const cnt = J.accessors[prims[k].attributes.POSITION].count; J.accessors.push({ componentType: 5126, count: cnt, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
let nzTot = 0;
for (const t of targets) for (const [key, arr] of [['POSITION', t.d], ['NORMAL', t.nn]]) {
  const idx = []; for (let i = 0; i < p.pos.n; i++) if (Math.abs(arr[3*i]) + Math.abs(arr[3*i+1]) + Math.abs(arr[3*i+2]) > (key === 'POSITION' ? 2e-6 : 1e-4)) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = arr[3*i]; V[3*j+1] = arr[3*i+1]; V[3*j+2] = arr[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const acc = { componentType: 5126, count: p.pos.n, type: 'VEC3', ...(key === 'POSITION' ? { min: mn, max: mx } : {}) };
  if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(I), componentType: 5125 }, values: { bufferView: pushView(V) } };
  J.accessors.push(acc); t[key] = J.accessors.length - 1; if (key === 'POSITION') nzTot += idx.length; }
prims.forEach((pr, k) => { pr.targets = targets.map(t => k === PI ? { POSITION: t.POSITION, NORMAL: t.NORMAL } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = targets.map(() => 0); J.meshes[0].extras = { ...(J.meshes[0].extras || {}), targetNames: targets.map(t => t.name) };
jf.corr = { version: 'c2', prim: PI, flex: C.flex, abd: C.abd, pole: !!C.pole, pairMode: C.pairMode || 'avg', ...(C.oppAdd ? { oppAdd: C.oppAdd } : {}), ...(C.pairDiff ? { pairDiff: C.pairDiff } : {}), ...(C.oppAbd ? { oppAbd: C.oppAbd } : {}), sides: { left: { src: 'leftThigh', d0: d0.left, side: 1 }, right: { src: 'rightThigh', d0: d0.right, side: -1 } },
  targets: targets.map(t => ({ side: t.side, fi: t.fi, ai: t.ai, name: t.name })), params: { ...C, R } };
J.asset.generator = 'coach-v6j r3 c2 (tools/c2-psd.mjs) + ' + J.asset.generator;
writeGlb(OUT, J, g.views);
console.log(stat.join('\n')); console.log('targets', targets.length, 'sparse verts (pos, all targets)', nzTot);
