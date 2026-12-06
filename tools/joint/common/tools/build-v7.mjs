// 生成 coach-v6j.glb（关节优化 r1）：基于 V5 coach-v3r3-wristfix.glb
//  1) 肩、髋各加 N-1 根半跟随辅助骨（xxShoulderBlendK 挂 xxScapula、xxHipBlendK 挂 pelvis，都在关节枢轴上；静止 = 单位）
//     运行时 jointfix.js：Blend_k = slerp(I, q_child, k/N)。过渡带里 (Scapula,UpperArm) / (pelvis,Thigh) 这一对权重
//     按子骨份额 t = c/(b+c) 映射到链 [父, B1..B(N-1), 子] 上相邻两节（一阶等价：小角度时与原蒙皮相同）。
//  2) 过渡带份额 t 做空间平滑（同侧、同部位，按静止位置高斯平均；衣服与皮肤同一函数 → 层叠不穿）。
//  3) 每顶点 DQS 份额 _DQS（0..1）：肩/髋家族权重的平滑函数 × 离枢轴距离衰减；shader 里 LBS 与 DQS 按它混合。
//  4) 静止姿势补三角肌体积：只动肩衔接区（上衣 + 皮肤，同一位移场，沿离上臂轴的径向），法线按局部面法线变化旋转。
// usage: node build-v6j.mjs <out.glb> [params.json]
import fs from 'node:fs';
import { readGlb, writeGlb, meshData, rig, restPos } from './glb.mjs';
import * as T from 'three/build/three.module.js';
const SRC = `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`;
const OUT = process.argv[2];
const PRM = { N: 4, hip: { N: 6, phi1: 20, phi2: 160, round: 10, hFade: [0.0, 0.07], gx: [0.006, 0.045], gy: 0.04 }, smooth: { shoulder: 0.025, hip: 0.03 }, dqs: { shoulder: [0.15, 0.20], hip: [0.22, 0.30], famLo: 0, famHi: 0.15 },
  delt: { amp: 0.009, d0: 0.035, sd: 0.045, upPow: 1.0, cutUnder: -0.25, latBoost: 0.3 }, ...(process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {}) };
const stat = { pairs: {} };
const g = await readGlb(SRC); const R = rig(g); const P = meshData(g); const J = g.json; const sk = J.skins[0];
const names = R.names.slice(); const idx = n => names.indexOf(n); const restW = n => new T.Vector3(...R.rest[idx(n)]);
const sstep = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const N = PRM.N; const NH = PRM.hip.N;
// ---------- 1) 新骨骼 ----------
const HELP = [];
for (const s of ['left', 'right']) {
  for (let k = 1; k < N; k++) HELP.push({ name: s + 'ShoulderBlend' + k, parent: s + 'Scapula', src: s + 'UpperArm', f: k / N, p: restW(s + 'UpperArm') });
  for (let k = 1; k < NH; k++) HELP.push({ name: s + 'HipBlend' + k, parent: 'pelvis', src: s + 'Thigh', f: k / NH, p: restW(s + 'Thigh'), ...(PRM.hip.adapt ? { x: k / NH, ad: s + 'Hip' } : {}) });
}
// r3：裆部辅助骨链 CrotchBlendK（挂 pelvis，枢轴 = 两髋枢轴中点），旋转 = slerp(I, slerp(qL, qR, 0.5), k/NH)
const CROTCH_P = restW('leftThigh').add(restW('rightThigh')).multiplyScalar(0.5);
if (!PRM.hip.bw) for (let k = 1; k <= NH; k++) HELP.push({ name: 'crotchBlend' + k, parent: 'pelvis', src: 'leftThigh', src2: 'rightThigh', f: k / NH, p: CROTCH_P.clone() });
const ibmRef = R.ibm.slice(0, 16), tRef = R.rest[0];
const nOld = names.length; const newIbm = new Float32Array((nOld + HELP.length) * 16); newIbm.set(R.ibm.map(x => x));
for (const h of HELP) {
  const ni = J.nodes.length; J.nodes.push({ name: h.name, translation: h.p.toArray() }); J.scenes[0].nodes.push(ni); sk.joints.push(ni);
  const m = Array.from(ibmRef); m[12] += tRef[0] - h.p.x; m[13] += tRef[1] - h.p.y; m[14] += tRef[2] - h.p.z;
  newIbm.set(m, names.length * 16); names.push(h.name);
}
{ const ibmAcc = J.accessors[sk.inverseBindMatrices]; g.views.push(new Uint8Array(newIbm.buffer)); J.bufferViews.push({ buffer: 0, byteLength: newIbm.byteLength });
  ibmAcc.bufferView = J.bufferViews.length - 1; ibmAcc.byteOffset = 0; ibmAcc.count = names.length; }
// ---------- 静止位置 & 权重读入 ----------
for (const p of P) p.X = restPos(R, p);
const W = P.map(p => { const out = []; for (let i = 0; i < p.pos.n; i++) { const m = new Map(); for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (w > 0) m.set(p.J.arr[4 * i + c], (m.get(p.J.arr[4 * i + c]) || 0) + w); } out.push(m); } return out; });
// ---------- 0) r2：髋区权重沿网格扩散（裤；两腿与骨盆三方交界的裆部、髋前后折缝）----------
//  蒙皮折叠的条件：相邻顶点权重梯度 |∇w| × 两侧骨骼变换差 |ΔT·p| > 1。裆部左右腿与骨盆三方的权重在 1–2 cm 内从一边切到另一边，
//  两腿大幅分开/屈髋时 |ΔT·p| 达数厘米 → 裆部表面自我翻折、互相穿插（锯齿状的「撕裂」）。
//  做法：在「混合区」（≥2 个部位：骨盆系 / 左腿系 / 右腿系 的权重同时 > 2%，再沿网格外扩 dil 圈）里，对 V5 权重做 K 次网格拉普拉斯扩散（只沿表面，
//  不跨越两腿之间的空隙），把过渡带拉宽到数厘米 → 同样的姿势下梯度变小、不翻折。与姿势无关；静止姿势形状不变（权重只影响变形）。
if (PRM.diffuse) for (const [pi, cfgD] of Object.entries(PRM.diffuse)) { const p = P[+pi]; const X = p.X, ix = p.idx.arr, n = p.pos.n, Wm = W[+pi];
  const key = i => Math.round(X[3 * i] * 1e5) + ',' + Math.round(X[3 * i + 1] * 1e5) + ',' + Math.round(X[3 * i + 2] * 1e5); const wm = new Map(), Wd = new Int32Array(n); let nw = 0; const members = [];
  for (let i = 0; i < n; i++) { const k = key(i); let v = wm.get(k); if (v === undefined) { v = nw++; wm.set(k, v); members.push([]); } Wd[i] = v; members[v].push(i); }
  const nb = Array.from({ length: nw }, () => new Set()); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } }
  const grp = nm => /^left(Thigh|Shin|Foot|Patella)/.test(nm) ? 1 : /^right(Thigh|Shin|Foot|Patella)/.test(nm) ? 2 : 0;
  const G = names.map(grp);
  // 混合区种子
  let mk = new Float32Array(nw); for (let v = 0; v < nw; v++) { const m = Wm[members[v][0]]; const gs = [0, 0, 0]; for (const [j, w] of m) gs[G[j]] += w; if (gs.filter(x => x > 0.02).length >= 2) mk[v] = 1; }
  // 外扩 dil 圈（硬），再软化 soft 圈（0..1）
  for (let r = 0; r < cfgD.dil; r++) { const nx = mk.slice(); for (let v = 0; v < nw; v++) if (mk[v] === 1) for (const u of nb[v]) nx[u] = 1; mk = nx; }
  for (let r = 0; r < cfgD.soft; r++) { const nx = mk.slice(); for (let v = 0; v < nw; v++) { if (mk[v] === 1) continue; let s = 0; for (const u of nb[v]) s += mk[u]; nx[v] = Math.max(mk[v], s / nb[v].size * 0.85); } mk = nx; }
  // 只扩散 V5 骨（pelvis / spine* / 左右腿），按骨索引的稠密向量
  const bones = [...new Set(names.map((_, j) => j).filter(j => /^(pelvis|spineLower|spineUpper|left(Thigh|Shin)|right(Thigh|Shin))$/.test(names[j])))];
  const bi = new Map(bones.map((j, k) => [j, k])); const nbn = bones.length; let A = new Float64Array(nw * nbn), B = new Float64Array(nw * nbn); const other = new Float64Array(nw);
  for (let v = 0; v < nw; v++) { for (const [j, w] of Wm[members[v][0]]) { if (bi.has(j)) A[v * nbn + bi.get(j)] += w; else other[v] += w; } }
  for (let it = 0; it < cfgD.K; it++) { for (let v = 0; v < nw; v++) { const a = mk[v] * cfgD.lambda; for (let k = 0; k < nbn; k++) { if (!a) { B[v * nbn + k] = A[v * nbn + k]; continue; } let s = 0; for (const u of nb[v]) s += A[u * nbn + k]; B[v * nbn + k] = A[v * nbn + k] + a * (s / nb[v].size - A[v * nbn + k]); } } const t = A; A = B; B = t; }
  let changed = 0, maxD = 0; for (let v = 0; v < nw; v++) { if (!mk[v]) continue; let tot = 0; for (let k = 0; k < nbn; k++) tot += A[v * nbn + k]; const scale = (1 - other[v]) / (tot || 1);
    for (const i of members[v]) { const m = Wm[i]; const old = new Map(m); for (const j of bones) m.delete(j); for (let k = 0; k < nbn; k++) { const w = A[v * nbn + k] * scale; if (w > 1e-4) m.set(bones[k], w); }
      // 每顶点最多保留 4 个 V5 影响（后面辅助骨映射再拆成相邻两节）
      const L = [...m.entries()].sort((x, y) => y[1] - x[1]); if (L.length > 3) { const keep = L.slice(0, 3), s2 = keep.reduce((q, [, w]) => q + w, 0); m.clear(); for (const [j, w] of keep) m.set(j, w / s2); }
      let d = 0; for (const j of new Set([...old.keys(), ...m.keys()])) d = Math.max(d, Math.abs((old.get(j) || 0) - (m.get(j) || 0))); maxD = Math.max(maxD, d); changed++; } }
  (stat.diffuse ||= {})[pi] = { region: mk.reduce((q, x) => q + (x > 0 ? 1 : 0), 0), changed, maxDw: +maxD.toFixed(3) };
}
const PAIRS = [];
for (const s of ['left', 'right']) {
  PAIRS.push({ key: s + 'Shoulder', kind: 'shoulder', side: s === 'left' ? 1 : -1, par: idx(s + 'Scapula'), ch: idx(s + 'UpperArm'), chain: [idx(s + 'Scapula'), ...Array.from({ length: N - 1 }, (_, k) => idx(s + 'ShoulderBlend' + (k + 1))), idx(s + 'UpperArm')], pivot: restW(s + 'UpperArm'), axis: restW(s + 'Forearm').sub(restW(s + 'UpperArm')).normalize(), fam: [s + 'Scapula', s + 'UpperArm'].map(idx) });
  if (false) PAIRS.push({ key: s + 'Hip', kind: 'hip', side: s === 'left' ? 1 : -1, par: idx('pelvis'), ch: idx(s + 'Thigh'), chain: [idx('pelvis'), ...Array.from({ length: N - 1 }, (_, k) => idx(s + 'HipBlend' + (k + 1))), idx(s + 'Thigh')], pivot: restW(s + 'Thigh'), axis: restW(s + 'Shin').sub(restW(s + 'Thigh')).normalize(), fam: [idx(s + 'Thigh')] });
}
// ---------- 2) 份额 t 的空间平滑（只在同一对、同侧、b>0 且 c>0 的顶点之间） ----------
for (const pr of PAIRS) {
  const sig = PRM.smooth[pr.kind]; const pts = [];
  for (let pi = 0; pi < P.length; pi++) for (let i = 0; i < P[pi].pos.n; i++) { const m = W[pi][i]; const b = m.get(pr.par) || 0, c = m.get(pr.ch) || 0; if (b > 0 && c > 0) { const X = P[pi].X; if (Math.sign(X[3 * i]) !== pr.side) continue; pts.push({ pi, i, x: X[3 * i], y: X[3 * i + 1], z: X[3 * i + 2], t: c / (b + c) }); } }
  let tNew = pts.map(q => q.t);
  if (sig > 0) { // 网格哈希
    const cs = sig * 1.5, H = new Map(), key = (a, b, c) => a + ',' + b + ',' + c;
    pts.forEach((q, k) => { const kk = key(Math.floor(q.x / cs), Math.floor(q.y / cs), Math.floor(q.z / cs)); (H.get(kk) || H.set(kk, []).get(kk)).push(k); });
    tNew = pts.map(q => { const gx = Math.floor(q.x / cs), gy = Math.floor(q.y / cs), gz = Math.floor(q.z / cs); let sw = 0, st = 0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) for (const k of H.get(key(gx + a, gy + b, gz + c)) || []) { const o = pts[k]; const d2 = (o.x - q.x) ** 2 + (o.y - q.y) ** 2 + (o.z - q.z) ** 2; if (d2 > 9 * sig * sig) continue; const w = Math.exp(-d2 / (2 * sig * sig)); sw += w; st += w * o.t; }
      return st / sw; });
  }
  // 边界连续：t 接近 0/1（这一对快要退出过渡带）时平滑份额渐退为 0，避免与带外顶点之间出现台阶
  let maxDt = 0; pts.forEach((q, k) => { const al = sstep(Math.min(q.t, 1 - q.t) / 0.15); const t2 = q.t + (tNew[k] - q.t) * al; maxDt = Math.max(maxDt, Math.abs(t2 - q.t)); q.t2 = t2; });
  // 写回映射
  if (PRM.remap !== false) for (const q of pts) { const m = W[q.pi][q.i]; const b = m.get(pr.par), c = m.get(pr.ch), tot = b + c; m.delete(pr.par); m.delete(pr.ch);
    const Lv = N * q.t2, k = Math.min(N - 1, Math.floor(Lv)), f = Lv - k; const add = (j, w) => { if (w > 1e-5) m.set(j, (m.get(j) || 0) + w); };
    add(pr.chain[k], tot * (1 - f)); add(pr.chain[k + 1], tot * f); }
  stat.pairs[pr.key] = { verts: pts.length, maxDt: +maxDt.toFixed(3) };
}

// ---------- r3-B) 髋/裆按关节重新布线：权重 = 关节极坐标的连续场（同心环），裆部三角布 + 裆部辅助骨链 ----------
//  第一性原理：子骨绕枢轴转 θ、过渡带内份额 s 沿极角 φ 变化时，蒙皮映射的雅可比行列式 = 1 − θ·|∂s/∂φ|（凹侧）。
//  不翻折 ⇔ 过渡带的角宽 Φ > θ（与半径无关；径向变化、绕骨轴的扭转都不影响行列式）。V5/r1 的髋过渡带只有 1–2 cm（角宽约 10–20°），
//  屈髋 >20° 就必然翻折。所以：份额 s 只按「离大腿轴的极角」线性分布，角宽 phi2−phi1 ≈ 140°；用 NH 节链（每节 θ/NH）离散。
//  裆部：左右两条链在中线相遇时改由裆部链接管（旋转 = 两腿平均，枢轴 = 两髋中点），三角布区域按 m（离中线距离）在 腿链 / 裆链 之间过渡；
//  屈髋时这个过渡方向（左右）与运动方向（前后上下）正交 → 只有剪切、不压缩，不会翻折。
{ const H = PRM.hip, d2r = Math.PI / 180, ph1 = H.phi1 * d2r, ph2 = H.phi2 * d2r, rd = H.round * d2r;
  const ramp = (phi, p2 = ph2) => { // 1（phi≤ph1）→ 0（phi≥ph2），线性主段 + 两端 rd 宽的二次圆角（C1 连续，最大斜率 = 线性斜率）
    const ph2 = p2; const L = ph2 - ph1; let x = (ph2 - phi) / L; const r = rd / L; if (x <= 0) return 0; if (x >= 1) return 1;
    // b2 修正：b1 的中段漏了 /(1−r) 归一，φ = phi1+round 处有 r≈0.07 的台阶（大腿外侧髋下 16 cm、裆底那一圈翻折的根因）
    const k = 1 / (1 - r); if (x < r) return k * x * x / (2 * r); if (x > 1 - r) { const y = 1 - x; return 1 - k * y * y / (2 * r); } return k * (x - r / 2); };
  // 归一：上面在 [0,1] 上不严格到 1，按两端值线性校正
  const rampN = ramp;
  const SIDES = ['left', 'right'].map(s => ({ s, sign: s === 'left' ? 1 : -1, piv: restW(s + 'Thigh'), ax: restW(s + 'Shin').sub(restW(s + 'Thigh')).normalize(),
    chain: [idx('pelvis'), ...Array.from({ length: NH - 1 }, (_, k) => idx(s + 'HipBlend' + (k + 1))), idx(s + 'Thigh')] }));
  const CR = H.bw ? null : { piv: CROTCH_P, ax: SIDES[0].ax.clone().add(SIDES[1].ax).normalize(), chain: [idx('pelvis'), ...Array.from({ length: NH }, (_, k) => idx('crotchBlend' + (k + 1)))] };
  // r3h phi2R：过渡带上端角 phi2 随离枢轴距离 r 收拢（近枢轴保持全角宽；远处小腹早点归骨盆）。
  //   第一性原理：极坐标下蒙皮映射 (r,φ)→(r, φ+θ·s(r,φ)) 的雅可比行列式 = 1 + θ·∂s/∂φ，与 ∂s/∂r 无关 —— s 沿半径怎么变都只产生剪切；
  //   只要每个半径上的角宽 phi2(r)−phi1 仍大于常见转角，就不翻折；而小腹的可见位移 ∝ r·s·θ，远处收拢最划算。
  const p2Of = r => H.phi2R ? ph2 + (H.phi2R[0] * d2r - ph2) * sstep((r - H.phi2R[1]) / (H.phi2R[2] - H.phi2R[1])) : ph2;
  const sOf = (v, J) => { const u = v.clone().sub(J.piv); const r = u.length(); const phi = Math.acos(Math.max(-1, Math.min(1, u.dot(J.ax) / r))); return rampN(phi, p2Of(r)); };
  const thighs = new Set([idx('leftThigh'), idx('rightThigh')]); const legLow = new Set(['leftShin', 'rightShin', 'leftPatella', 'rightPatella', 'leftFoot', 'rightFoot'].map(idx));
  // 裆部最低点（中线上裤子最低处）
  let apexY = 9; { const p = P[2]; for (let i = 0; i < p.pos.n; i++) if (Math.abs(p.X[3 * i]) < 0.004) apexY = Math.min(apexY, p.X[3 * i + 1]); }
  const hs = { verts: 0, crotchVerts: 0, dropped: 0, maxInf: 0, apexY: +apexY.toFixed(4) };
  for (let pi = 0; pi < P.length; pi++) { const X = P[pi].X;
    for (let i = 0; i < P[pi].pos.n; i++) { const m = W[pi][i]; let th = 0, low = 0; for (const [j, w] of m) { if (thighs.has(j)) th += w; if (legLow.has(j)) low += w; }
      if (low > 0) continue; // 膝以下（含膝过渡带）不动
      const v = new T.Vector3(X[3 * i], X[3 * i + 1], X[3 * i + 2]);
      const S = SIDES[v.x >= 0 ? 0 : 1];
      // 场的适用范围：髋枢轴附近（离枢轴 < 0.45 m）且 V5 有大腿权重，或在髋枢轴高度以下 hFade 内
      const yRel = v.y - S.piv.y; let fadeUp = 1 - sstep((yRel - H.hFade[0]) / (H.hFade[1] - H.hFade[0]));
      // r3h：上沿按离髋枢轴的距离衰减（径向变化 → 只产生切向剪切，雅可比行列式不变），只对枢轴以上（yRel>0）生效
      if (H.fadeR) { const r = v.distanceTo(S.piv); fadeUp = 1 - sstep(yRel / H.fadeR[2]) * sstep((r - H.fadeR[0]) / (H.fadeR[1] - H.fadeR[0])); }
      if (fadeUp <= 0 && th <= 0) continue; if (v.distanceTo(S.piv) > 0.45) continue;
      if (H.bw) { // r3-b3 裆部：两条腿链按离中线距离线性混合（左份额 a 沿 x 平滑过渡，宽 2·bw）。
        //  第一性原理：混合带的梯度方向是 x；屈髋（前后）、单腿动作产生的是沿 y/z 的位移差 → 纯剪切、行列式不变；外展时两腿位移差沿 ±x 向外 → 拉伸，不压缩。
        //  不再用「两腿平均旋转 + 中点枢轴」的裆部链（不对称姿势下它和腿链之间是压缩型跳变）。
        //  裆底以下两腿是两块分开的表面，混合带沿大腿内侧往下要渐退为纯本侧（渐退方向 = y，与外展位移差方向 x 正交 → 剪切）
        const pure = v.x >= 0 ? 1 : 0, gB = 1 - sstep((apexY + (H.gy0 || 0) - v.y) / H.gy);
        // r3h：裆底以上混合带随高度加宽（两腿外展时两条链在中线的位移差 Δ 指向中线 = 压缩，行列式 1 − Δ/(2·bw)；加宽 bw 让它保持 >0）
        const bwY = H.bwHi ? H.bw + (H.bwHi[0] - H.bw) * sstep((v.y - apexY - H.bwHi[1]) / (H.bwHi[2] - H.bwHi[1])) : H.bw;
        const a = pure + (sstep((v.x + bwY) / (2 * bwY)) - pure) * gB;
        // r3h：中线骨盆约束（耻骨前/骶骨中线随骨盆，折缝留在外侧腹股沟）
        const mc = H.mid ? 1 - H.mid.amt * (1 - sstep(Math.abs(v.x) / H.mid.w)) * sstep((v.y - apexY - H.mid.y0) / H.mid.gy) : 1;
        const sA = sOf(v, SIDES[0]) * fadeUp * mc, sB = sOf(v, SIDES[1]) * fadeUp * mc;
        const par = new Map(); let pt = 0; for (const [j, w] of m) if (!thighs.has(j) && !String(names[j]).includes('HipBlend')) { par.set(j, w); pt += w; }
        if (pt <= 1e-6) { par.clear(); par.set(idx('pelvis'), 1); pt = 1; }
        const out = new Map(); const add = (j, w) => { if (w > 1e-5) out.set(j, (out.get(j) || 0) + w); };
        const addChain = (chain, tot, s) => { if (tot <= 0) return; const Lv = (chain.length - 1) * s, k = Math.min(chain.length - 2, Math.floor(Lv)), f = Lv - k;
          const put = (j, w) => { if (j === chain[0]) { for (const [pj, pw] of par) add(pj, w * pw / pt); } else add(j, w); };
          put(chain[k], tot * (1 - f)); put(chain[k + 1], tot * f); };
        addChain(SIDES[0].chain, a, (th > 0.999 && yRel < -0.2) ? 1 : sA); addChain(SIDES[1].chain, 1 - a, (th > 0.999 && yRel < -0.2) ? 1 : sB);
        if (a > 0 && a < 1) hs.crotchVerts++; W[pi][i] = out; hs.verts++; continue; }
      let sL = sOf(v, S) * fadeUp, sC = sOf(v, CR) * fadeUp;
      // V5 本来就全属大腿的顶点（大腿中下段）保持 1
      if (th > 0.999 && yRel < -0.2) { sL = 1; }
      const gm = (1 - sstep((Math.abs(v.x) - H.gx[0]) / (H.gx[1] - H.gx[0]))) * (1 - sstep((apexY - v.y) / H.gy));
      // 父系（非大腿部分）的原有分布保留（骨盆 / 脊柱）
      const par = new Map(); let pt = 0; for (const [j, w] of m) if (!thighs.has(j) && !String(names[j]).includes('HipBlend')) { par.set(j, w); pt += w; }
      if (pt <= 1e-6) { par.clear(); par.set(idx('pelvis'), 1); pt = 1; }
      const out = new Map(); const add = (j, w) => { if (w > 1e-5) out.set(j, (out.get(j) || 0) + w); };
      const addChain = (chain, tot, s) => { const Lv = (chain.length - 1) * s, k = Math.min(chain.length - 2, Math.floor(Lv)), f = Lv - k;
        const put = (j, w) => { if (j === chain[0] && chain[0] === idx('pelvis')) { for (const [pj, pw] of par) add(pj, w * pw / pt); } else add(j, w); };
        put(chain[k], tot * (1 - f)); put(chain[k + 1], tot * f); };
      addChain(S.chain, 1 - gm, sL); if (gm > 0) { addChain(CR.chain, gm, sC); hs.crotchVerts++; }
      W[pi][i] = out; hs.verts++; } }
  stat.hip = hs; }
// ---------- 3) DQS 份额 ----------
const fam = {}; for (const pr of PAIRS) { const ids = new Set(pr.fam); for (let k = 1; k < N; k++) ids.add(idx(pr.key.replace(/Shoulder|Hip/, '') + (pr.kind === 'shoulder' ? 'ShoulderBlend' : 'HipBlend') + k)); fam[pr.key] = ids; }
const DQS = P.map(p => new Float32Array(p.pos.n)); let nDq = 0;
for (let pi = 0; pi < P.length; pi++) for (let i = 0; i < P[pi].pos.n; i++) { const m = W[pi][i]; if (m.size < 2) continue; const X = P[pi].X; const v = new T.Vector3(X[3 * i], X[3 * i + 1], X[3 * i + 2]); let k = 0;
  for (const pr of PAIRS) { let fw = 0; for (const [j, w] of m) if (fam[pr.key].has(j)) fw += w; if (fw <= 0) continue; const [r0, r1] = PRM.dqs[pr.kind]; const d = v.distanceTo(pr.pivot);
    let kk = sstep((fw - PRM.dqs.famLo) / (PRM.dqs.famHi - PRM.dqs.famLo)) * (1 - sstep((d - r0) / (r1 - r0)));
    if (pr.kind === 'hip' && PRM.dqs.medial) { // 裆部（两腿之间、髋枢轴以下的内侧）DQS 渐退：大开胯时两侧过渡带体积叠在一起会翻折出黑块
      const rel = v.clone().sub(pr.pivot); const x = rel.dot(pr.axis); const rad = rel.addScaledVector(pr.axis, -x).normalize(); const med = new T.Vector3(-pr.side, 0, 0);
      const [c0, c1, mx] = PRM.dqs.medial; kk *= 1 - mx * sstep((rad.dot(med) - c0) / (c1 - c0)) * (1 - sstep((Math.abs(v.x) - 0.045) / 0.03)); }
    k = Math.max(k, kk); }
  DQS[pi][i] = k; if (k > 0) nDq++; }
stat.dqsVerts = nDq;
// ---------- 量化写回权重 ----------
let maxInf = 0, dropped = 0, merged = 0;
const FALLBACK = n => { let m; if ((m = /^(left|right)HipBlend(\d+)$/.exec(n))) return +m[2] > 1 ? idx(m[1] + 'HipBlend' + (+m[2] - 1)) : idx('pelvis');
  if ((m = /^(left|right)Thigh$/.exec(n))) return idx(m[1] + 'HipBlend' + (NH - 1)); if ((m = /^crotchBlend(\d+)$/.exec(n))) return +m[1] > 1 ? idx('crotchBlend' + (+m[1] - 1)) : idx('pelvis');
  const par = { spineUpper: 'spineLower', spineLower: 'pelvis', torso: 'spineUpper' }[n]; return par ? idx(par) : null; };
for (let pi = 0; pi < P.length; pi++) { const prim = J.meshes[0].primitives[pi]; const jA = J.accessors[prim.attributes.JOINTS_0], wA = J.accessors[prim.attributes.WEIGHTS_0];
  const jv = g.views[jA.bufferView], wv = g.views[wA.bufferView], js = J.bufferViews[jA.bufferView].byteStride || 4, ws = J.bufferViews[wA.bufferView].byteStride || 4;
  for (let i = 0; i < P[pi].pos.n; i++) { let L = [...W[pi][i].entries()].filter(([, w]) => w > 1e-4).sort((x, y) => y[1] - x[1]);
    // b3：超过 4 个影响时，把最小的那个并进运动学上最近的骨（链上前一节 / 父骨），而不是直接丢掉再归一（丢掉会在相邻顶点间造成权重台阶）
    if (PRM.mergeInf !== false) while (L.length > 4) { const [j, w] = L.pop(); let fb = FALLBACK(names[j]); let tgt = L.find(([q]) => q === fb); if (!tgt && fb != null) { L.push([fb, 0]); tgt = L[L.length - 1]; } if (!tgt) tgt = L[0]; tgt[1] += w; L.sort((x, y) => y[1] - x[1]); merged++; }
    if (L.length > 4) { dropped++; if (process.env.DBG && dropped % 40 === 1) { const X = P[pi].X; console.error([0,1,2].map(c=>X[3*i+c].toFixed(3)).join(','), L.map(([j,w])=>names[j]+':'+w.toFixed(3)).join(' ')); } L = L.slice(0, 4); } maxInf = Math.max(maxInf, L.length);
    const sum = L.reduce((q, [, w]) => q + w, 0); const q = L.map(([, w]) => Math.round(w / sum * 255)); q[0] += 255 - q.reduce((x, y) => x + y, 0);
    for (let c = 0; c < 4; c++) { jv[i * js + c] = c < L.length ? L[c][0] : 0; wv[i * ws + c] = c < L.length ? q[c] : 0; } } }
stat.maxInf = maxInf; stat.dropped = dropped; stat.merged = merged;
// ---------- 4) 三角肌体积（静止位置位移） ----------
const D = PRM.delt; const ibm0 = new T.Matrix4().fromArray(Array.from(R.ibm.slice(0, 16))); const toQ = new T.Matrix4().makeTranslation(...R.rest[0]).multiply(ibm0).invert();
const dstat = { moved: 0, maxMM: 0 };
const deltDisp = (v, pr) => { // 返回位移向量
  const rel = v.clone().sub(pr.pivot); const x = rel.dot(pr.axis); const rad = rel.clone().addScaledVector(pr.axis, -x); const r = rad.length(); if (r < 1e-6) return null; rad.divideScalar(r);
  // 轴向：高斯（中心 d0，宽 sd），向躯干一侧（x<0）更快衰减
  const ax = Math.exp(-((x - D.d0) ** 2) / (2 * (x < D.d0 ? D.sd * 0.6 : D.sd) ** 2));
  // 周向：上方（+Y）与外侧最多，腋下（-Y）为 0
  const up = rad.y; const lat = Math.abs(rad.z) < 2 ? 1 : 1; const ang = sstep((up - D.cutUnder) / (1 - D.cutUnder)) ** D.upPow;
  const a = D.amp * ax * ang * (1 + D.latBoost * (1 - Math.abs(rad.z)) * 0); if (a < 1e-5) return null;
  if (r > 0.11) return null;
  return rad.multiplyScalar(a * (1 - sstep((r - 0.08) / 0.03)));
};
const posNew = P.map(p => Float64Array.from(p.X));
for (const pi of [0, 1]) { const p = P[pi];
  for (let i = 0; i < p.pos.n; i++) { const v = new T.Vector3(p.X[3 * i], p.X[3 * i + 1], p.X[3 * i + 2]); const pr = PAIRS.find(q => q.kind === 'shoulder' && Math.sign(v.x) === q.side); if (!pr) continue; const d = deltDisp(v, pr); if (!d) continue;
    posNew[pi][3 * i] += d.x; posNew[pi][3 * i + 1] += d.y; posNew[pi][3 * i + 2] += d.z; dstat.moved++; dstat.maxMM = Math.max(dstat.maxMM, d.length() * 1000); } }
// 写 POSITION，并按面法线变化旋转 NORMAL
const faceN = (X, ix, k) => { const a = ix[k], b = ix[k + 1], c = ix[k + 2]; const u = new T.Vector3(X[3 * b] - X[3 * a], X[3 * b + 1] - X[3 * a + 1], X[3 * b + 2] - X[3 * a + 2]), w = new T.Vector3(X[3 * c] - X[3 * a], X[3 * c + 1] - X[3 * a + 1], X[3 * c + 2] - X[3 * a + 2]); return u.cross(w); };
for (const pi of [0, 1]) { const p = P[pi]; const prim = J.meshes[0].primitives[pi]; const ix = p.idx.arr;
  const moved = new Uint8Array(p.pos.n); for (let i = 0; i < p.pos.n; i++) if (posNew[pi][3 * i] !== p.X[3 * i] || posNew[pi][3 * i + 1] !== p.X[3 * i + 1] || posNew[pi][3 * i + 2] !== p.X[3 * i + 2]) moved[i] = 1;
  const touch = new Uint8Array(p.pos.n); for (let k = 0; k < ix.length; k += 3) if (moved[ix[k]] || moved[ix[k + 1]] || moved[ix[k + 2]]) { touch[ix[k]] = touch[ix[k + 1]] = touch[ix[k + 2]] = 1; }
  const N0 = new Map(), N1 = new Map(); for (let k = 0; k < ix.length; k += 3) { if (!(touch[ix[k]] || touch[ix[k + 1]] || touch[ix[k + 2]])) continue; const f0 = faceN(p.X, ix, k), f1 = faceN(posNew[pi], ix, k); for (let e = 0; e < 3; e++) { const v = ix[k + e]; if (!touch[v]) continue; (N0.get(v) || N0.set(v, new T.Vector3()).get(v)).add(f0); (N1.get(v) || N1.set(v, new T.Vector3()).get(v)).add(f1); } }
  const pa = J.accessors[prim.attributes.POSITION], pv = g.views[pa.bufferView], pst = J.bufferViews[pa.bufferView].byteStride || 8, pdv = new DataView(pv.buffer, pv.byteOffset, pv.byteLength);
  const na = J.accessors[prim.attributes.NORMAL], nv = g.views[na.bufferView], nst = J.bufferViews[na.bufferView].byteStride || 8, ndv = new DataView(nv.buffer, nv.byteOffset, nv.byteLength);
  const q = new T.Quaternion();
  for (let i = 0; i < p.pos.n; i++) { if (!touch[i]) continue;
    if (moved[i]) { const Q = new T.Vector3(posNew[pi][3 * i], posNew[pi][3 * i + 1], posNew[pi][3 * i + 2]).applyMatrix4(toQ); for (let c = 0; c < 3; c++) pdv.setInt16((pa.byteOffset || 0) + i * pst + 2 * c, Math.max(-32767, Math.min(32767, Math.round(Q.getComponent(c) * 32767))), true); }
    const a = N0.get(i), b = N1.get(i); if (!a || !b || a.length() < 1e-14 || b.length() < 1e-14) continue; q.setFromUnitVectors(a.normalize(), b.normalize());
    const o = (na.byteOffset || 0) + i * nst; const n = new T.Vector3(ndv.getInt16(o, true) / 32767, ndv.getInt16(o + 2, true) / 32767, ndv.getInt16(o + 4, true) / 32767).applyQuaternion(q).normalize();
    for (let c = 0; c < 3; c++) ndv.setInt16(o + 2 * c, Math.round(n.getComponent(c) * 32767), true); }
}
stat.deltoid = { moved: dstat.moved, maxMM: +dstat.maxMM.toFixed(2) };
// ---------- _DQS 属性 ----------
for (let pi = 0; pi < P.length; pi++) { const arr = DQS[pi]; g.views.push(new Uint8Array(arr.buffer)); J.bufferViews.push({ buffer: 0, byteLength: arr.byteLength, target: 34962 });
  J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: arr.length, type: 'SCALAR' }); J.meshes[0].primitives[pi].attributes._DQS = J.accessors.length - 1; }
J.asset.generator = 'coach-v6j r3 (tools/build-v7.mjs) from ' + J.asset.generator;
J.extras = { ...(J.extras || {}), jointFix: { version: PRM.hip.adapt ? 'r3a' : 'r3', segments: N, hipSegments: NH, helpers: HELP.map(h => ({ name: h.name, parent: h.parent, src: h.src, ...(h.src2 ? { src2: h.src2 } : {}), f: h.f, ...(h.ad ? { x: h.x, ad: h.ad } : {}) })),
  ...(PRM.hip.adapt ? { adapt: Object.fromEntries(['left', 'right'].map(s => [s + 'Hip', { src: s + 'Thigh', d0: restW(s + 'Shin').sub(restW(s + 'Thigh')).normalize().toArray().map(v => +v.toFixed(5)), span: PRM.hip.phi2 - PRM.hip.phi1, bmin: PRM.hip.adapt.bmin ?? 1, c: PRM.hip.adapt.c ?? 1, swing: !!PRM.hip.adapt.swing, ...(PRM.hip.adapt.crease ? { crease: 1, k: PRM.hip.adapt.k, xc: PRM.hip.adapt.xc } : {}) }])) } : {}), dqsAttr: '_DQS', driver: 'jointfix.js', params: PRM } };
writeGlb(OUT, J, g.views);
console.log(JSON.stringify(stat), 'joints', names.length);
