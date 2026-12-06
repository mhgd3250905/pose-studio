// rom.mjs — Pose Studio「生理限位」原型（rom-r1 第一阶段：只做测量与判定，用于冲突普查；站点未接入）
// 约定：关节局部旋转 q（[x,y,z,w]），静止 T 字 = 单位四元数，局部轴与世界轴同向：+X 模型左、+Y 上、+Z 前。
// 右侧关节先镜像成左侧等价：q' = (x, −y, −z, w)（与 app.js copySide / lim 镜像同一约定），所有表值都按左侧（或中轴）写。
// 测量全部用 swing-twist（摆动·扭转）分解，不用 XYZ 欧拉逐轴夹：欧拉外层 X 在肘/肩/髋上不是绕骨自身轴的转动（见 ROM.md §0.3）。
import * as T from 'three';
export { T };
const D = 180 / Math.PI, R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => { a = ((a + 180) % 360 + 360) % 360 - 180; return a; };
export const AX = { X: new T.Vector3(1, 0, 0), Y: new T.Vector3(0, 1, 0), Z: new T.Vector3(0, 0, 1) };
export const mirrorQ = q => new T.Quaternion(q.x, -q.y, -q.z, q.w);
export const sideOf = id => id.startsWith('right') ? 'right' : id.startsWith('left') ? 'left' : 'mid';
export const leftId = id => id.startsWith('right') ? 'left' + id.slice(5) : id;

// q = swing · twist（twist 绕 b 先作用于骨上，swing 再把骨轴摆走）。返回 τ（度，右手绕 +b）与 swing 旋转向量在另两轴上的分量（度）。
export function swingTwist(q, b) {
  q = q.clone().normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const p = q.x * b.x + q.y * b.y + q.z * b.z;
  let tw = new T.Quaternion(b.x * p, b.y * p, b.z * p, q.w); const l = Math.hypot(tw.x, tw.y, tw.z, tw.w);
  tw = l < 1e-9 ? new T.Quaternion() : tw.set(tw.x / l, tw.y / l, tw.z / l, tw.w / l);
  const tau = wrap(2 * Math.atan2(tw.x * b.x + tw.y * b.y + tw.z * b.z, tw.w) * D);
  const sw = q.clone().multiply(tw.clone().invert()); if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w);
  const s = Math.hypot(sw.x, sw.y, sw.z), ang = 2 * Math.atan2(s, sw.w) * D;
  const v = s < 1e-12 ? new T.Vector3() : new T.Vector3(sw.x / s, sw.y / s, sw.z / s).multiplyScalar(ang);  // 旋转向量（度）
  return { tau, sw: v, swing: sw, twist: tw };
}
// 椭圆象限判定：值 a 用 [负限, 正限] 中对应一侧，b 同理；返回 >1 表示越界（比例）
const ell = (a, [an, ap], b, [bn, bp]) => { const A = a >= 0 ? ap : an, B = b >= 0 ? bp : bn; return Math.hypot(a / Math.max(A, 1e-6), b / Math.max(B, 1e-6)); };

/* ---------------- ROM 表（左侧/中轴；单位度；采用「被动/柔韧成人」上限，主动值见 ROM.md） ----------------
 * spine 类（bone=Y）：sx = 绕 X 摆动（+屈 / −伸），sz = 绕 Z 摆动（+向模型右侧屈 / −向左），tau = 绕 Y 扭转（+向模型左转）。 */
export const ROM = {
  spineLower: { kind: 'spine', flex: 50, ext: 25, lat: 20, rot: 8 },
  spineUpper: { kind: 'spine', flex: 25, ext: 12, lat: 12, rot: 15 },
  torso:      { kind: 'spine', flex: 15, ext: 8,  lat: 8,  rot: 25 },
  neck:       { kind: 'spine', flex: 40, ext: 40, lat: 35, rot: 45 },
  head:       { kind: 'spine', flex: 15, ext: 25, lat: 10, rot: 45 },
  // 肩胛（与肩同一枢轴，见 ROM.md §2.6）：小范围欧拉盒（左侧）：X 旋转、Y +后缩/−前伸、Z +上提/−下沉（按骨方向；皮肤方向见 §2.6 问题）
  leftScapula: { kind: 'box', lim: [[-15, 15], [-25, 20], [-15, 30]] },
  // 肩复合体（肩胛·上臂 合成后的方向 d 与扭转 ψ）：可达锥多边形（θ=离下垂轴角，φ=0 外展面/90 前屈面/−90 后伸面/±180 内收面），ψ +内旋
  leftUpperArm: { kind: 'shoulder',
    cone: [[170, -90], [160, 180], [125, 150], [90, 140], [50, 175], [35, -150], [70, -90], [90, -50], [150, -60]],
    center: [90, 45],
    // 扭转锚点 [θ, φ, 外旋上限, 内旋上限]（临床「平面抬高中性」= 自然下垂屈肘向前后沿单一平面抬起）；其余方向按角距平方反比插值（连续）
    twistAnchors: [[0, 0, 70, 90], [90, 0, 100, 80], [90, 90, 90, 110], [60, -90, 60, 100], [90, 135, 60, 100], [170, 90, 80, 120], [45, 45, 85, 95]] },
  // 肘（bone=X）：flex = −绕Y摆动（屈肘为正）；off = 绕Z摆动（出铰链平面）；pron = τ（+旋前），与手的 τ 相加后判前臂总旋前/旋后
  leftForearm: { kind: 'elbow', flex: [-5, 155], off: 8, pron: 90, sup: 90 },
  // 腕（bone=X）：ext = +绕Z（背伸）、flex = −绕Z（掌屈）；uln = +绕Y（尺偏）、rad = −绕Y（桡偏）；τ 计入前臂旋前旋后
  leftHand: { kind: 'wrist', flex: 85, ext: 80, rad: 25, uln: 40 },
  // 髋（bone=Y 向下）：flex = −绕X、ext = +绕X；abd = +绕Z、add = −绕Z；τ = +外旋
  leftThigh: { kind: 'hip', flex: 135, flexKneeStraight: 110, ext: 30, abd: 50, add: 30, ER: 50, IR: 45 },
  // 膝（bone=Y）：flex = +绕X；valgus = +绕Z（左）；τ = +外旋（脚尖向外）。旋转与内外翻随屈膝角连续放开
  leftShin: { kind: 'knee', flex: 155, hyper: 5, ER90: 35, IR90: 20, rot0: 2, vv0: 2, vv30: 8 },
  // 踝（bone=Z 足前方向）：pf = +绕X（跖屈）、df = −绕X（背屈，随屈膝放开）；abd = +绕Y（足尖外展）；τ 绕 Z：+外翻、−内翻
  leftFoot: { kind: 'ankle', pf: 60, dfKneeStraight: 20, dfKneeBent: 30, abd: 15, add: 25, inv: 35, ev: 20 },
};
// 当前站点（app.js JOINTS.lim）欧拉盒，用于对比
export const OLD_LIM = {
  spineLower: [[-30, 50], [-30, 30], [-25, 25]], spineUpper: [[-20, 35], [-30, 30], [-20, 20]], torso: [[-20, 30], [-25, 25], [-20, 20]],
  neck: [[-45, 50], [-60, 60], [-35, 35]], head: [[-30, 30], [-30, 30], [-20, 20]],
  leftScapula: [[-15, 15], [-25, 20], [-15, 30]], leftUpperArm: [[-90, 90], [-135, 50], [-100, 100]], leftForearm: [[-90, 90], [-150, 0], [-10, 10]], leftHand: [[-25, 25], [-35, 30], [-75, 75]],
  leftThigh: [[-125, 30], [-40, 45], [-30, 50]], leftShin: [[0, 150], [-10, 10], [-5, 5]], leftFoot: [[-25, 50], [-30, 30], [-25, 25]],
};

// ---------- 肩：方向的解剖坐标 ----------
const DOWN = new T.Vector3(0, -1, 0);
export function shoulderAngles(Q) {   // Q = q_scap · q_upperArm（左侧等价，躯干/胸廓坐标）
  const d = AX.X.clone().applyQuaternion(Q).normalize();
  const th = Math.acos(clamp(d.dot(DOWN), -1, 1)) * D;
  const ph = Math.atan2(d.z, d.x) * D;
  // 中性参照 N(d)：自然下垂（T 字绕 +Z 转 −90°，屈肘向前）后沿单一平面抬到 d；ψ = N⁻¹Q 绕 +X 的扭转（+内旋）
  const H = new T.Quaternion().setFromAxisAngle(AX.Z, -90 * R);
  const k = new T.Vector3().crossVectors(DOWN, d); let N;
  if (k.length() < 1e-6) N = th < 90 ? H.clone() : new T.Quaternion().setFromAxisAngle(AX.Z, 90 * R);
  else N = new T.Quaternion().setFromAxisAngle(k.normalize(), th * R).multiply(H);
  const rel = N.clone().invert().multiply(Q); const psi = swingTwist(rel, AX.X).tau;
  return { d, th, ph, psi };
}
function dirOf(th, ph) { return new T.Vector3(Math.sin(th * R) * Math.cos(ph * R), -Math.cos(th * R), Math.sin(th * R) * Math.sin(ph * R)); }
// 可达锥：以 c 为极点的极坐标 (az, ρ)；边界 ρb(az) 由多边形顶点按 az 周期线性插值
function polar(c, d, e1, e2) { const rho = Math.acos(clamp(c.dot(d), -1, 1)) * D; const t = d.clone().addScaledVector(c, -c.dot(d)); const az = Math.atan2(t.dot(e2), t.dot(e1)) * D; return { rho, az }; }
let _cone = null;
function cone(S) {
  if (_cone) return _cone;
  const c = dirOf(...S.center), e1 = new T.Vector3(0, 1, 0).addScaledVector(c, -c.y).normalize(), e2 = new T.Vector3().crossVectors(c, e1);
  const V = S.cone.map(([th, ph]) => polar(c, dirOf(th, ph), e1, e2)).sort((a, b) => a.az - b.az);
  _cone = { c, e1, e2, V }; return _cone;
}
export function coneBound(S, az) {
  const { V } = cone(S); const n = V.length;
  for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % n]; let a0 = a.az, a1 = b.az; if (i === n - 1) a1 += 360; let x = az; if (x < a0) x += 360;
    if (x >= a0 && x <= a1) return lerp(a.rho, b.rho, (x - a0) / (a1 - a0)); }
  return V[0].rho;
}
// 扭转参照：以锥中心 c 的「平面抬高中性」N(c) 为起点、沿最短大圆摆到 d：Nc(d) = Rmin(c→d)·N(c)。在可达区内处处连续（奇点 −c 在胸腔里，不可达）。
function Nclin(d) { const H = new T.Quaternion().setFromAxisAngle(AX.Z, -90 * R); const k = new T.Vector3().crossVectors(DOWN, d); const th = Math.acos(clamp(d.dot(DOWN), -1, 1));
  return k.length() < 1e-6 ? H : new T.Quaternion().setFromAxisAngle(k.normalize(), th).multiply(H); }
function Nc(S, d) { const { c } = cone(S); return new T.Quaternion().setFromUnitVectors(c, d).multiply(Nclin(c)); }
let _anch = null;
function anchors(S) {   // 临床锚点（θ, φ, 外旋上限, 内旋上限；按「平面抬高中性」量）→ 换算到 Nc 参照
  if (_anch) return _anch;
  _anch = S.twistAnchors.map(([th, ph, ER, IR]) => { const d = dirOf(th, ph); const o = swingTwist(Nc(S, d).invert().multiply(Nclin(d)), AX.X).tau; return { d, lo: -ER + o, hi: IR + o, o, th, ph }; });
  return _anch;
}
export function shoulderCheck(Q, S = ROM.leftUpperArm) {
  const A = shoulderAngles(Q); const { c, e1, e2 } = cone(S); const p = polar(c, A.d, e1, e2); const rb = coneBound(S, p.az);
  const swingOver = Math.max(0, p.rho - rb);
  const tc = swingTwist(Nc(S, A.d).invert().multiply(Q), AX.X).tau;   // Nc 参照下的扭转（+内旋）
  let W = 0, lo = 0, hi = 0, o = 0; for (const a of anchors(S)) { const ang = Math.acos(clamp(a.d.dot(A.d), -1, 1)) * D; const w = 1 / (ang * ang + 25); W += w; lo += w * a.lo; hi += w * a.hi; o += w * a.o; }
  lo /= W; hi /= W; o /= W;
  const twistOver = Math.max(0, tc - hi, lo - tc);
  return { ...A, rho: p.rho, rb, swingOver, tc, lo, hi, rotClin: tc - o, ER: o - lo, IR: hi - o, twistOver, over: Math.max(swingOver, twistOver) };
}

// ---------- 单关节测量（左侧等价 q） ----------
export function measure(id, q, ctx = {}) {
  const S = ROM[leftId(id)]; if (!S) return null;
  if (S.kind === 'spine') {
    const { tau, sw } = swingTwist(q, AX.Y); const sx = sw.x, sz = sw.z;
    const e = ell(sx, [S.ext, S.flex], sz, [S.lat, S.lat]);
    const over = { swingDeg: e > 1 ? Math.hypot(sx, sz) * (1 - 1 / e) : 0, twistDeg: Math.max(0, Math.abs(tau) - S.rot) };
    return { flex: sx, lat: sz, rot: tau, ratio: e, over, worst: Math.max(over.swingDeg, over.twistDeg) };
  }
  if (S.kind === 'box') {
    const e = new T.Euler().setFromQuaternion(q, 'XYZ'); const a = [e.x * D, e.y * D, e.z * D];
    const o = a.map((v, i) => Math.max(0, S.lim[i][0] - v, v - S.lim[i][1]));
    return { euler: a, over: { boxDeg: Math.max(...o) }, worst: Math.max(...o) };
  }
  if (S.kind === 'elbow') {
    const { tau, sw } = swingTwist(q, AX.X); const flex = -sw.y, off = sw.z;
    const o1 = Math.max(0, S.flex[0] - flex, flex - S.flex[1]), o2 = Math.max(0, Math.abs(off) - S.off);
    return { flex, off, pron: tau, over: { flexDeg: o1, offPlaneDeg: o2 }, worst: Math.max(o1, o2) };
  }
  if (S.kind === 'wrist') {
    const { tau, sw } = swingTwist(q, AX.X); const ext = sw.z, uln = sw.y;
    const e = ell(ext, [S.flex, S.ext], uln, [S.rad, S.uln]);
    const o = e > 1 ? Math.hypot(ext, uln) * (1 - 1 / e) : 0;
    return { ext, uln, twist: tau, ratio: e, over: { swingDeg: o }, worst: o };
  }
  if (S.kind === 'hip') {
    const { tau, sw } = swingTwist(q, AX.Y); const flex = -sw.x, abd = sw.z;
    const kf = ctx.kneeFlex ?? 90; const fmax = lerp(S.flexKneeStraight, S.flex, smooth(kf, 0, 90));
    const e = ell(flex, [S.ext, fmax], abd, [S.add, S.abd]);
    const o1 = e > 1 ? Math.hypot(flex, abd) * (1 - 1 / e) : 0, o2 = Math.max(0, tau - S.ER, -S.IR - tau);
    // 只看单轴（不含绳肌耦合）时的越界，用来区分「腘绳肌耦合」造成的夹回
    const e0 = ell(flex, [S.ext, S.flex], abd, [S.add, S.abd]); const o1n = e0 > 1 ? Math.hypot(flex, abd) * (1 - 1 / e0) : 0;
    return { flex, abd, rot: tau, kneeFlex: kf, flexMax: fmax, ratio: e, over: { swingDeg: o1, swingNoCouplingDeg: o1n, twistDeg: o2 }, worst: Math.max(o1, o2) };
  }
  if (S.kind === 'knee') {
    const { tau, sw } = swingTwist(q, AX.Y); const flex = sw.x, vv = sw.z;
    const s = smooth(flex, 0, 90), ER = S.rot0 + (S.ER90 - S.rot0) * s, IR = S.rot0 + (S.IR90 - S.rot0) * s;
    const VV = S.vv0 + (S.vv30 - S.vv0) * smooth(flex, 0, 30);
    const o1 = Math.max(0, -S.hyper - flex, flex - S.flex), o2 = Math.max(0, tau - ER, -IR - tau), o3 = Math.max(0, Math.abs(vv) - VV);
    return { flex, valgus: vv, rot: tau, ER, IR, VV, over: { flexDeg: o1, rotDeg: o2, varValDeg: o3 }, worst: Math.max(o1, o2, o3) };
  }
  if (S.kind === 'ankle') {
    const { tau, sw } = swingTwist(q, AX.Z); const pf = sw.x, abd = sw.y;
    const kf = ctx.kneeFlex ?? 0; const df = lerp(S.dfKneeStraight, S.dfKneeBent, smooth(kf, 0, 60));
    const e = ell(pf, [df, S.pf], abd, [S.add, S.abd]); const o1 = e > 1 ? Math.hypot(pf, abd) * (1 - 1 / e) : 0;
    const o2 = Math.max(0, tau - S.ev, -S.inv - tau);
    return { pf, abd, ev: tau, dfMax: df, ratio: e, over: { swingDeg: o1, invEvDeg: o2 }, worst: Math.max(o1, o2) };
  }
  return null;
}

// ---------- 整个姿势（局部四元数表）→ 每个关节的判定 ----------
export const JOINT_IDS = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
export function checkPose(Q) {   // Q: {id: T.Quaternion}（缺省 = 单位）
  const g = id => { const q = (Q[id] || new T.Quaternion()).clone().normalize(); return sideOf(id) === 'right' ? mirrorQ(q) : q; };
  const out = {};
  for (const id of JOINT_IDS) {
    const sd = sideOf(id);
    if (/UpperArm/.test(id)) { const S = shoulderCheck(g(sd + 'Scapula').multiply(g(id))); out[id] = { th: S.th, ph: S.ph, rot: S.rotClin, rho: S.rho, rb: S.rb, ER: S.ER, IR: S.IR, over: { swingDeg: S.swingOver, twistDeg: S.twistOver }, worst: S.over }; continue; }
    const ctx = {};
    if (/Thigh|Foot/.test(id)) ctx.kneeFlex = swingTwist(g(sd + 'Shin'), AX.Y).sw.x;
    out[id] = measure(id, g(id), ctx);
    if (/Forearm/.test(id)) {   // 前臂总旋前/旋后 = 前臂 τ + 手 τ（wristfix 把手的绕骨扭转沿前臂扭转链分摊）
      const th = swingTwist(g(sd + 'Hand'), AX.X).tau; const tot = wrap(out[id].pron + th); const S = ROM.leftForearm;
      out[id].pronTotal = tot; out[id].over.pronSupDeg = Math.max(0, tot - S.pron, -S.sup - tot); out[id].worst = Math.max(out[id].worst, out[id].over.pronSupDeg);
    }
  }
  return out;
}
// 旧欧拉盒越界（当前站点 applyLimit 的语义）
export function oldBoxOver(id, q) {
  const L0 = OLD_LIM[leftId(id)]; if (!L0) return 0;
  const L = sideOf(id) === 'right' ? L0.map((r, i) => i === 0 ? r : [-r[1], -r[0]]) : L0;
  const e = new T.Euler().setFromQuaternion(q, 'XYZ'); const a = [e.x * D, e.y * D, e.z * D];
  // 两组等价解取越界较小者（与 app.js decompose 一致）
  const b2 = [wrap(a[0] + 180), (a[1] >= 0 ? 180 : -180) - a[1], wrap(a[2] + 180)];
  const ov = v => v.reduce((t, x, i) => t + Math.max(0, L[i][0] - x, x - L[i][1]), 0);
  const best = ov(a) <= ov(b2) ? a : b2; return { euler: best, over: best.map((x, i) => Math.max(0, L[i][0] - x, x - L[i][1])) };
}
