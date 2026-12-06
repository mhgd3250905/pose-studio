// S3 肩部附加修正层 builder（离线；只追加 morph 槽，原 BIN / bufferView 逐字节保留，offset = 输入已有槽数，可与其他只追加槽的 builder 任意顺序重放）
//   mode 'arm'  → extras.jointFix.corrS3（上臂方向 θ×φ×扭转 ψ 驱动，site/jointcorr-scap.js corrWeightsS3）
//   mode 'scap' → extras.jointFix.corrP （肩胛 前伸 p / 上提 e 驱动，corrWeightsP）
// 目标形状（第一性原则，同一公式用于所有结点，不看姿势名）：结点姿势下 参考模型 ref（S1 之前的 k1b，用它自己的权重和驱动）蒙皮位置 X_ref − 当前模型（含已有全部修正层）位置 X，
//   × 区域掩码 m（离本侧肩枢轴的距离渐退 + 可选按 S1 极角/朝下取「躯干壁」），可选 Taubin λ/μ 整形（不缩体积）+ 拉普拉斯平滑；
//   scap 模式可选 slide：把目标里离开静止肋廓面往外/往后的法向分量按 kS 压回（贴肋廓滑），切向保留。
//   世界位移经每顶点蒙皮线性映射（LBS/DQS 混合）求逆 → 绑定空间 morph（皮肤 prim0、上衣 prim1 共用槽，其余图元全零 accessor）。
// usage: node tools/s3-corr.mjs <in.glb> <params.json|json字符串> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T, WA } from '../lib/rig.mjs';
import { topo, sstep } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready; WA.on = true; WA.mode = 'sepa';
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(PJ.trim().startsWith('{') ? PJ : fs.readFileSync(PJ, 'utf8'));
const MODE = C.mode || 'arm'; const KEY = MODE === 'arm' ? 'corrS3' : 'corrP';
const G = C.grid; const R = { prims: [0, 1], rad: [0.26, 0.34], gain: 1, fair: null, sm: 0, lam: 0.5, mbits: 16, slide: null, wall: null, nodeGain: {}, ...(C.R || {}) };
const M = await loadModel(IN); if (M.jf[KEY]) throw Error('输入已有 ' + KEY); if (!M.jf.shoulderS1) throw Error('输入没有 S1 肩部配置');
const MR = await loadModel(R.ref); for (const pi of R.prims) if (MR.P[pi].pos.n !== M.P[pi].pos.n) throw Error('参考模型拓扑不同');
const SG = { left: 1, right: -1 }; const NI = Object.fromEntries(M.R.names.map((n, i) => [n, i]));
const LOW = new Set(M.R.names.map((n, i) => /Forearm|Hand|WristBend|Thigh|Shin|Foot|Patella|pelvis|spineLower|UpperArmTwist/.test(n) ? i : -1).filter(i => i >= 0));
const SIDE = {}; for (const s of ['left', 'right']) { const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize(); SIDE[s] = { sg: SG[s], P0, d0, r0: new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(SG[s], 0, 0)) }; }
// ---- 每顶点掩码：本侧、离肩枢轴 rad 渐退、无前臂/腿权重；可选 wall：按 S1 极角 φ_rest（离上臂静止骨轴）取躯干壁 sstep((φ−w0)/(w1−w0))
const PR = {};
for (const pi of R.prims) { const p = M.P[pi]; const n = p.pos.n; const m = new Float64Array(n), ms = new Float64Array(n), side = new Int8Array(n), nrm = new Float64Array(n * 3), mbk = new Float64Array(n).fill(1);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const s = x >= 0 ? 'left' : 'right'; const S = SIDE[s]; side[i] = S.sg;
    const u = new T.Vector3(x, y, z).sub(S.P0); const r = u.length(); if (r >= R.rad[1]) continue; let low = false; for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] && LOW.has(p.J.arr[4*i+c])) low = true; if (low) continue;
    let f = 1 - sstep((r - R.rad[0]) / (R.rad[1] - R.rad[0]));
    if (R.wall) { const phi = Math.acos(Math.max(-1, Math.min(1, u.dot(S.d0) / Math.max(r, 1e-9)))) * 180 / Math.PI; f *= sstep((phi - R.wall[0]) / (R.wall[1] - R.wall[0])); }
    if (R.wallR) f *= sstep((r - R.wallR[0]) / (R.wallR[1] - R.wallR[0]));
    if (R.med) f *= sstep((S.sg * x - R.med[0]) / (R.med[1] - R.med[0])); // 离中线（颈根）渐退
    if (R.back) { const mb = sstep((-u.z - R.back[0]) / (R.back[1] - R.back[0])), ml = R.low ? sstep((-u.y - R.low[0]) / (R.low[1] - R.low[0])) : 0; f *= Math.max(mb, ml) * (R.top ? 1 - sstep((u.y - R.top[0]) / (R.top[1] - R.top[0])) : 1); mbk[i] = mb; } // 背侧（枢轴后方）∪ 低处（侧胸壁）；排除肩前/肩顶/腋窝前
    m[i] = f;
    if (R.slide) { const phi = Math.acos(Math.max(-1, Math.min(1, u.dot(S.d0) / Math.max(r, 1e-9)))) * 180 / Math.PI; ms[i] = sstep((phi - R.slide.wall[0]) / (R.slide.wall[1] - R.slide.wall[0])) * sstep((r - R.slide.wallR[0]) / (R.slide.wallR[1] - R.slide.wallR[0])); } }
  const tp = topo(p);
  // 静止顶点法线（焊接后一圈面法线和），slide 用
  const ix = tp.ix; const vn = new Float64Array(tp.nw * 3); for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2]; const X = p.X; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; for (const q of [a, b, c]) { const v = tp.Wd[q]; vn[3*v] += nx; vn[3*v+1] += ny; vn[3*v+2] += nz; } }
  for (let v = 0; v < tp.nw; v++) { const l = Math.hypot(vn[3*v], vn[3*v+1], vn[3*v+2]) || 1; vn[3*v] /= l; vn[3*v+1] /= l; vn[3*v+2] /= l; }
  // 图元开放边界（缝线：领口/袖口/腰口等，另一侧是别的图元的同位顶点）上的焊接顶点：整形/平滑时冻结，保持原始目标（两图元同位顶点权重一致 → 目标逐值相同，缝不开）
  const ec = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = tp.Wd[ix[t + e]], b = tp.Wd[ix[t + (e + 1) % 3]]; if (a === b) continue; const k = a < b ? a * 1e6 + b : b * 1e6 + a; ec.set(k, (ec.get(k) || 0) + 1); }
  const bnd = new Uint8Array(tp.nw); for (const [k, c] of ec) if (c === 1) { bnd[Math.floor(k / 1e6)] = 1; bnd[k % 1e6] = 1; }
  PR[pi] = { m, ms, side, tp, vn, bnd, mbk }; }
// ---- 结点
const dirTP = (th, ph, sg) => { const r = Math.PI / 180; return new T.Vector3(sg * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)); };
const armQ = (s, th, ph, ps) => { const S = SIDE[s]; const d = dirTP(th, ph, S.sg).applyQuaternion(S.r0.clone().invert()).normalize(); return new T.Quaternion().setFromUnitVectors(S.d0, d).multiply(new T.Quaternion().setFromAxisAngle(S.d0, S.sg * ps * Math.PI / 180)); };
const scapQ = (s, p, e) => { const sg = SG[s]; const r = Math.PI / 180; const d = new T.Vector3(sg * Math.cos(e * r) * Math.cos(p * r), Math.sin(e * r), Math.cos(e * r) * Math.sin(p * r)); return new T.Quaternion().setFromUnitVectors(new T.Vector3(sg, 0, 0), d); };
const nodes = [];
if (MODE === 'arm') { for (let ti = 0; ti < G.th.length; ti++) for (let pj = 0; pj < G.ph.length; pj++) for (let k = 0; k < G.ps.length; k++) { if (!G.gTh[ti] || !G.gPh[pj] || !G.gPs[k]) continue;
    const g = G.gTh[ti] * G.gPh[pj] * G.gPs[k]; nodes.push({ key: { ti, pj, k }, g, name: `t${G.th[ti]}_p${G.ph[pj]}_s${G.ps[k]}`, pose: () => Object.fromEntries(['left', 'right'].map(s => [s + 'UpperArm', armQ(s, G.th[ti], G.ph[pj], G.ps[k])])) }); } }
else { for (let i = 0; i < G.pg.length; i++) if (G.gP[i]) nodes.push({ key: { pi: i }, g: G.gP[i], name: `p${G.pg[i]}`, pose: () => Object.fromEntries(['left', 'right'].map(s => [s + 'Scapula', scapQ(s, G.pg[i], 0)])) });
  for (let j = 0; j < G.eg.length; j++) if (G.gE[j]) nodes.push({ key: { ei: j }, g: G.gE[j], name: `e${G.eg[j]}`, pose: () => Object.fromEntries(['left', 'right'].map(s => [s + 'Scapula', scapQ(s, 0, G.eg[j])])) });
  for (const [i, j, g] of (G.cross || [])) nodes.push({ key: { pi: i, ei: j }, g, cross: true, name: `p${G.pg[i]}e${G.eg[j]}`, pose: () => Object.fromEntries(['left', 'right'].map(s => [s + 'Scapula', scapQ(s, G.pg[i], G.eg[j])])) }); }
const PEL = [0, 0.9633286653284275, 0.0082285];
const targets = [], stat = []; const NODE_D = {};
for (const nd of nodes) { const g = R.gain * nd.g * (R.nodeGain[nd.name] ?? 1);
  // cross 结点（p×e 乘积项，必须排在单轴结点之后）：先把该结点处权重为 1 的单轴结点（p = pg[pi]、e = eg[ei]）的绑定空间位移加到当前模型上，目标 = ref − (当前 + 单轴)
  const swap = []; if (nd.cross) for (const nm of [`p${G.pg[nd.key.pi]}`, `e${G.eg[nd.key.ei]}`]) { const Dn = NODE_D[nm]; if (!Dn) continue; for (const pi of R.prims) { const pp = M.P[pi]; const a = Float64Array.from(pp.pos.arr); for (let j = 0; j < a.length; j++) a[j] += Dn[pi][j]; swap.push([pp, pp.pos.arr]); pp.pos.arr = a; } }
  const opt = { mask: M.dqsMask, prims: R.prims }; const A = skinAll(M, nd.pose(), PEL, opt), B = skinAll(MR, nd.pose(), PEL, { mask: MR.dqsMask, prims: R.prims });
  // cross 结点（p×e 乘积项）：目标 = ref − 当前 − 已有单轴结点的贡献（单轴结点在该姿势的权重 × 其世界位移，近似按同一线性映射叠加）
  const S = skinMats(M, A.W, null); const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const D = {}, DN = {}; const st = { node: nd.name, gain: g };
  for (const pi of R.prims) { const p = M.P[pi]; const n = p.pos.n; const Q = PR[pi]; const tp = Q.tp; const X = A.out[pi], X0 = B.out[pi];
    const P = new Float64Array(tp.nw * 3), act = new Float64Array(tp.nw);
    for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; if (!Q.m[i]) continue; act[v] = Q.m[i]; for (let k = 0; k < 3; k++) P[3*v+k] = Q.m[i] * (X0[3*i+k] - X[3*i+k]); }
    // slide（scap 模式）：目标位置 Y = X + P 相对静止位置的位移 u，在「躯干坐标」里取静止法线分量：外推（u·n > 0）部分 × (1−kS)，切向保留
    if (R.slide) { const kS = R.slide.k; for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; const n3 = [Q.vn[3*v], Q.vn[3*v+1], Q.vn[3*v+2]];
        const u = [0, 1, 2].map(k => X[3*i+k] + P[3*v+k] - p.X[3*i+k]); const un = u[0]*n3[0] + u[1]*n3[1] + u[2]*n3[2]; if (un <= 0) continue; for (let k = 0; k < 3; k++) P[3*v+k] -= act[v] * Q.ms[i] * kS * un * n3[k]; } }
    for (const F of (R.fair ? (Array.isArray(R.fair) ? R.fair : [R.fair]) : [])) { const Y = new Float64Array(tp.nw * 3);
      for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; for (let k = 0; k < 3; k++) Y[3*v+k] = X[3*i+k] + P[3*v+k]; }
      for (let it = 0; it < 2 * F.k; it++) { const lam = it % 2 ? F.mu : F.lam; const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { const a = lam * act[v] * (R.freezeSeam === false ? 1 : 1 - Q.bnd[v]); if (!a) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += Y[3*u]; ay += Y[3*u+1]; az += Y[3*u+2]; m++; } if (!m) continue;
          Z[3*v] += a * (ax / m - Y[3*v]); Z[3*v+1] += a * (ay / m - Y[3*v+1]); Z[3*v+2] += a * (az / m - Y[3*v+2]); } Y.set(Z); }
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; for (let k = 0; k < 3; k++) P[3*v+k] = Y[3*v+k] - X[3*i+k]; } }
    for (let it = 0; it < R.sm; it++) { const Z = P.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v] || (R.freezeSeam !== false && Q.bnd[v])) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += P[3*u]; ay += P[3*u+1]; az += P[3*u+2]; m++; } if (!m) continue;
        Z[3*v] += R.lam * (ax / m - P[3*v]); Z[3*v+1] += R.lam * (ay / m - P[3*v+1]); Z[3*v+2] += R.lam * (az / m - P[3*v+2]); } P.set(Z); }
    const Db = new Float32Array(n * 3), Nb = R.normals && (!R.nprims || R.nprims.includes(pi)) ? new Float32Array(n * 3) : null; let mx = 0, nz = 0, nn = 0;
    // 每顶点蒙皮线性映射（LBS/DQS 混合）的逆
    const linAi = i => { const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
      const k = M.dqsMask ? M.dqsMask(pi, i) : 0;
      if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const q = Sq[p.J.arr[4*i+cc]]; sc = q.s; if (!ref) ref = q.q; const sgn = (ref.x*q.q.x+ref.y*q.q.y+ref.z*q.q.z+ref.w*q.q.w) < 0 ? -w : w; b[0] += sgn*q.q.x; b[1] += sgn*q.q.y; b[2] += sgn*q.q.z; b[3] += sgn*q.q.w; }
        const l2 = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l2, b[1]/l2, b[2]/l2, b[3]/l2)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
        for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
      return new T.Matrix3().fromArray(e).invert(); };
    for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (!act[v]) continue; const dx = g * P[3*v], dy = g * P[3*v+1], dz = g * P[3*v+2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-6) continue; mx = Math.max(mx, l); nz++;
      const w3 = new T.Vector3(dx, dy, dz).applyMatrix3(linAi(i)); Db[3*i] = w3.x; Db[3*i+1] = w3.y; Db[3*i+2] = w3.z; }
    // 法线增量（页面着色用；CPU 扫描只看位置）：目标面 Y = X + g·P 与当前面 X 的焊接顶点法线（一圈面积加权）之差，经同一线性映射的逆回绑定空间：
    //   ΔN_b = normalize(A⁻¹·n_Y) − normalize(A⁻¹·n_X)。只算位移区及其一圈。
    if (Nb) { const ix = tp.ix; const Y = new Float64Array(tp.nw * 3), Xw = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; for (let k = 0; k < 3; k++) { Xw[3*v+k] = X[3*i+k]; Y[3*v+k] = X[3*i+k] + (act[v] ? g * P[3*v+k] : 0); } }
      const near = new Uint8Array(tp.nw); for (let v = 0; v < tp.nw; v++) if (act[v]) { near[v] = 1; for (const u of tp.nb[v]) near[u] = 1; }
      const vnorm = Z => { const N = new Float64Array(tp.nw * 3); for (let t = 0; t < ix.length; t += 3) { const a = tp.Wd[ix[t]], b2 = tp.Wd[ix[t+1]], c = tp.Wd[ix[t+2]]; if (!near[a] && !near[b2] && !near[c]) continue;
          const ux = Z[3*b2]-Z[3*a], uy = Z[3*b2+1]-Z[3*a+1], uz = Z[3*b2+2]-Z[3*a+2], vx = Z[3*c]-Z[3*a], vy = Z[3*c+1]-Z[3*a+1], vz = Z[3*c+2]-Z[3*a+2]; const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz2 = ux*vy-uy*vx; for (const q of [a, b2, c]) { N[3*q] += nx; N[3*q+1] += ny; N[3*q+2] += nz2; } }
        for (let v = 0; v < tp.nw; v++) { const l = Math.hypot(N[3*v], N[3*v+1], N[3*v+2]) || 1; N[3*v] /= l; N[3*v+1] /= l; N[3*v+2] /= l; } return N; };
      const NX = vnorm(Xw), NY = vnorm(Y);
      // 可选 R.nsm：对世界空间法线差场 NY−NX 做拉普拉斯平滑（去掉逐顶点噪声，卡通阈值着色对噪声敏感），NY = NX + 平滑后的差
      if (R.nsm) { const Dn = new Float64Array(tp.nw * 3); for (let j = 0; j < Dn.length; j++) Dn[j] = NY[j] - NX[j];
        for (let it = 0; it < R.nsm; it++) { const Z = Dn.slice(); for (let v = 0; v < tp.nw; v++) { if (!near[v]) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += Dn[3*u]; ay += Dn[3*u+1]; az += Dn[3*u+2]; m++; } if (!m) continue; Z[3*v] += 0.5 * (ax / m - Dn[3*v]); Z[3*v+1] += 0.5 * (ay / m - Dn[3*v+1]); Z[3*v+2] += 0.5 * (az / m - Dn[3*v+2]); } Dn.set(Z); }
        for (let j = 0; j < Dn.length; j++) NY[j] = NX[j] + Dn[j]; }
      for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (!near[v]) continue; if (Math.hypot(NY[3*v]-NX[3*v], NY[3*v+1]-NX[3*v+1], NY[3*v+2]-NX[3*v+2]) < 1e-4) continue; const Ai = linAi(i);
        const a = new T.Vector3(NX[3*v], NX[3*v+1], NX[3*v+2]).applyMatrix3(Ai).normalize(), b2 = new T.Vector3(NY[3*v], NY[3*v+1], NY[3*v+2]).applyMatrix3(Ai).normalize();
        // S3r：R.nmask = 'back' 时法线增量 × 背侧渐退因子 mb（不给侧胸「低处」写法线，只留位置）；R.nclamp 限幅 |ΔN|
        let fx = b2.x - a.x, fy = b2.y - a.y, fz = b2.z - a.z; if (R.nmask === 'back') { const k2 = Q.mbk[i]; fx *= k2; fy *= k2; fz *= k2; } const l2 = Math.hypot(fx, fy, fz); if (R.nclamp && l2 > R.nclamp) { const f2 = R.nclamp / l2; fx *= f2; fy *= f2; fz *= f2; }
        Nb[3*i] = fx; Nb[3*i+1] = fy; Nb[3*i+2] = fz; nn++; } }
    // S3r R.nmode = 'bind'：法线增量改为从修正后位置重算——绑定空间（= morph 所在空间）位置 Xb 与 Xb + Db 的焊接顶点法线之差，只取光滑分量：
    //   差场在位移区及其一圈上拉普拉斯平滑 R.nsm 次，再按 |ΔN| ≤ R.nclamp 限幅（缺省不限）；不经姿势空间、不依赖蒙皮映射。
    if (Nb && R.nmode === 'bind') { Nb.fill(0); nn = 0; const ix = tp.ix; const Xb = new Float64Array(tp.nw * 3), Yb = new Float64Array(tp.nw * 3);
      for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; for (let k = 0; k < 3; k++) { Xb[3*v+k] = p.pos.arr[3*i+k]; Yb[3*v+k] = p.pos.arr[3*i+k] + Db[3*i+k]; } }
      const near = new Uint8Array(tp.nw); for (let v = 0; v < tp.nw; v++) if (act[v]) { near[v] = 1; for (const u of tp.nb[v]) near[u] = 1; }
      for (let r2 = 0; r2 < (R.nring ?? 1); r2++) { const nx2 = near.slice(); for (let v = 0; v < tp.nw; v++) if (near[v]) for (const u of tp.nb[v]) nx2[u] = 1; near.set(nx2); }
      const vnorm = Z => { const N = new Float64Array(tp.nw * 3); for (let t = 0; t < ix.length; t += 3) { const a = tp.Wd[ix[t]], b2 = tp.Wd[ix[t+1]], c = tp.Wd[ix[t+2]]; if (!near[a] && !near[b2] && !near[c]) continue;
          const ux = Z[3*b2]-Z[3*a], uy = Z[3*b2+1]-Z[3*a+1], uz = Z[3*b2+2]-Z[3*a+2], vx = Z[3*c]-Z[3*a], vy = Z[3*c+1]-Z[3*a+1], vz = Z[3*c+2]-Z[3*a+2]; const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz2 = ux*vy-uy*vx; for (const q of [a, b2, c]) { N[3*q] += nx; N[3*q+1] += ny; N[3*q+2] += nz2; } }
        for (let v = 0; v < tp.nw; v++) { const l = Math.hypot(N[3*v], N[3*v+1], N[3*v+2]) || 1; N[3*v] /= l; N[3*v+1] /= l; N[3*v+2] /= l; } return N; };
      const NX = vnorm(Xb), NY = vnorm(Yb); const Dn = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) if (near[v]) for (let k = 0; k < 3; k++) Dn[3*v+k] = NY[3*v+k] - NX[3*v+k];
      for (let it = 0; it < (R.nsm || 0); it++) { const Z = Dn.slice(); for (let v = 0; v < tp.nw; v++) { if (!near[v]) continue; let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += Dn[3*u]; ay += Dn[3*u+1]; az += Dn[3*u+2]; m++; } if (!m) continue; Z[3*v] += 0.5 * (ax / m - Dn[3*v]); Z[3*v+1] += 0.5 * (ay / m - Dn[3*v+1]); Z[3*v+2] += 0.5 * (az / m - Dn[3*v+2]); } Dn.set(Z); }
      for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (!near[v]) continue; let dx = Dn[3*v], dy = Dn[3*v+1], dz = Dn[3*v+2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-4) continue; if (R.nclamp && l > R.nclamp) { const f = R.nclamp / l; dx *= f; dy *= f; dz *= f; } Nb[3*i] = dx; Nb[3*i+1] = dy; Nb[3*i+2] = dz; nn++; } }
    D[pi] = Db; if (Nb) DN[pi] = Nb; st['p' + pi] = { nz, nn, maxMm: +(mx * 1000).toFixed(1) }; }
  for (const [pp, a0] of swap.reverse()) pp.pos.arr = a0; NODE_D[nd.name] = D;
  for (const s of ['left', 'right']) { const Ds = {}, DNs = {}; for (const pi of R.prims) { const Db = D[pi].slice(), Nb = DN[pi] ? DN[pi].slice() : null; const Q = PR[pi]; for (let i = 0; i < Q.side.length; i++) if (Q.side[i] !== SG[s]) { Db[3*i] = Db[3*i+1] = Db[3*i+2] = 0; if (Nb) Nb[3*i] = Nb[3*i+1] = Nb[3*i+2] = 0; } Ds[pi] = Db; if (Nb) DNs[pi] = Nb; }
    targets.push({ side: s, ...nd.key, name: `${s}ShS3${MODE === 'arm' ? 'a' : 'p'}_${nd.name}`, D: Ds, DN: DNs }); }
  stat.push(st); }
console.log(stat.map(s => JSON.stringify(s)).join('\n'));
// ---- 写 glb（同 shoulder-s2/tools/s2-corr.mjs）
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
const mkAcc = (d, thr) => { const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if (Math.abs(d[3*i]) + Math.abs(d[3*i+1]) + Math.abs(d[3*i+2]) > thr) idx.push(i);
    const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
    const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
    const acc = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
    if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
    J.accessors.push(acc); nzTot += idx.length; return J.accessors.length - 1; };
for (const t of targets) { t.acc = {}; t.nacc = {}; for (const pi of R.prims) { t.acc[pi] = mkAcc(t.D[pi], R.pthr ?? 2e-6); if (t.DN[pi]) t.nacc[pi] = mkAcc(t.DN[pi], R.nthr ?? 3e-4); } }
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(R.prims.includes(k) ? { POSITION: t.acc[k], ...(t.nacc[k] != null ? { NORMAL: t.nacc[k] } : {}) } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
const sides = MODE === 'arm' ? Object.fromEntries(['left', 'right'].map(s => [s, { src: s + 'UpperArm', d0: SIDE[s].d0.toArray().map(v => +v.toFixed(6)), r0: SIDE[s].r0.toArray().map(v => +v.toFixed(6)), side: SG[s] }])) : Object.fromEntries(['left', 'right'].map(s => [s, { src: s + 'Scapula', side: SG[s] }]));
const tmeta = targets.map(t => { const o = { side: t.side }; for (const k of ['ti', 'pj', 'k', 'pi', 'ei']) if (t[k] != null) o[k] = t[k]; o.name = t.name; return o; });
// S3r params.rt：运行时连续渐退参数（site/jointcorr-scap.js ③④）。arm：rt.eFade → cfg.eFade + sides[s].scap；scap：rt.armFade → cfg.armFade + sides[s].arm = 上臂 {src,d0,r0}
if (C.rt?.eFade && MODE === 'arm') for (const s of ['left', 'right']) sides[s].scap = s + 'Scapula';
if (C.rt?.armFade && MODE === 'scap') for (const s of ['left', 'right']) sides[s].arm = { src: s + 'UpperArm', d0: SIDE[s].d0.toArray().map(v => +v.toFixed(6)), r0: SIDE[s].r0.toArray().map(v => +v.toFixed(6)) };
J.extras.jointFix[KEY] = { version: C.version || 's3', prims: R.prims, offset: off0, ...(MODE === 'arm' ? { th: G.th, ph: G.ph, ps: G.ps } : { pg: G.pg, eg: G.eg }), ...(C.rt || {}), sides, targets: tmeta, params: { grid: G, R, ...(C.rt ? { rt: C.rt } : {}) }, tool: 'shoulder-s3/tools/s3-corr.mjs' };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = `coach-v6j s3 ${KEY} (shoulder-s3/tools/s3-corr.mjs) + ` + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { key: KEY, targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ key: KEY, targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
