/* rom.js — Pose Studio「生理限位」（rom-r2，2026-12-06）
 * 判定与夹回全部用 swing-twist（摆动·扭转）分解，不做逐欧拉轴硬夹（见 rom-r1/ROM.md §0.2、DESIGN.md §3）。
 * 纯数学，不依赖 three：四元数一律 {x,y,z,w}（THREE.Quaternion 也能直接传入），返回新对象。
 * 约定：静止 T 字 = 单位四元数；局部轴与世界轴同向：+X 模型左、+Y 上、+Z 前。表值按左侧（或中轴）写；
 *       右侧关节先镜像成左侧等价 q' = (x, −y, −z, w) 再判，结果镜像回去（与 app.js copySide 同一约定）。
 * 所有边界函数（椭圆半轴、可达锥、扭转锚点插值、膝角 smoothstep 联动）都是关节角的连续函数，没有按姿势开关。 */
const D = 180 / Math.PI, R = Math.PI / 180;
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (x, a, b) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
export const TOL = 0.05;          // 越界 < 0.05° 视为在范围内（不回写四元数）
export const TOL_SHOW = 0.1;      // 载入判定 / 红点：越界 > 0.1°（分享码四位小数的往返误差约 0.01°）

/* ---------- 四元数小工具 ---------- */
const Q = (x = 0, y = 0, z = 0, w = 1) => ({ x, y, z, w });
export const qcopy = q => Q(q.x, q.y, q.z, q.w);
const qn = q => { const l = Math.hypot(q.x, q.y, q.z, q.w) || 1; return Q(q.x / l, q.y / l, q.z / l, q.w / l); };
const qm = (a, b) => Q(a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
const qi = q => Q(-q.x, -q.y, -q.z, q.w);
const qaa = (ax, deg) => { const h = deg * R / 2, s = Math.sin(h); return Q(ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)); };
const qdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
export const qangle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(qdot(qn(a), qn(b))))) * D;
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const qrv = (q, v) => { const u = [q.x, q.y, q.z], t = vcross(u, v).map(x => 2 * x), c = vcross(u, t); return [v[0] + q.w * t[0] + c[0], v[1] + q.w * t[1] + c[1], v[2] + q.w * t[2] + c[2]]; };
function qfuv(a, b) {   // 最短旋转 a→b（同 three setFromUnitVectors）
  let r = vdot(a, b) + 1, x, y, z;
  if (r < 1e-9) { r = 0; if (Math.abs(a[0]) > Math.abs(a[2])) { x = -a[1]; y = a[0]; z = 0; } else { x = 0; y = -a[2]; z = a[1]; } }
  else { [x, y, z] = vcross(a, b); }
  return qn(Q(x, y, z, r));
}
export function qslerp(a, b, t) {
  let bx = b.x, by = b.y, bz = b.z, bw = b.w, c = qdot(a, b); if (c < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; c = -c; }
  if (c > 0.99999) return qn(Q(lerp(a.x, bx, t), lerp(a.y, by, t), lerp(a.z, bz, t), lerp(a.w, bw, t)));
  const th = Math.acos(c), s = Math.sin(th), k0 = Math.sin((1 - t) * th) / s, k1 = Math.sin(t * th) / s;
  return Q(a.x * k0 + bx * k1, a.y * k0 + by * k1, a.z * k0 + bz * k1, a.w * k0 + bw * k1);
}
const fromRotvec = v => { const a = vlen(v); return a < 1e-9 ? Q() : qaa([v[0] / a, v[1] / a, v[2] / a], a); };
export function eulerToQ(e) {   // 度，XYZ（同 three setFromEuler 'XYZ'）
  const c1 = Math.cos(e[0] * R / 2), c2 = Math.cos(e[1] * R / 2), c3 = Math.cos(e[2] * R / 2), s1 = Math.sin(e[0] * R / 2), s2 = Math.sin(e[1] * R / 2), s3 = Math.sin(e[2] * R / 2);
  return Q(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
}
export function qToEuler(q) {   // 度，XYZ；两组等价解里取绝对值之和较小者
  q = qn(q); const { x, y, z, w } = q;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - w * z), m13 = 2 * (x * z + w * y), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - w * x), m32 = 2 * (y * z + w * x), m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(cl(m13, -1, 1)); let ex, ez;
  if (Math.abs(m13) < 0.9999999) { ex = Math.atan2(-m23, m33); ez = Math.atan2(-m12, m11); } else { ex = Math.atan2(m32, m22); ez = 0; }
  const a = [ex * D, ey * D, ez * D], b = [wrap(a[0] + 180), (a[1] >= 0 ? 180 : -180) - a[1], wrap(a[2] + 180)];
  const s = e => Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2]);
  return s(b) < s(a) - 1e-9 ? b : a;
}
const mirrorQ = q => Q(q.x, -q.y, -q.z, q.w);
export const sideOf = id => id.startsWith('right') ? 'right' : id.startsWith('left') ? 'left' : 'mid';
export const leftId = id => id.startsWith('right') ? 'left' + id.slice(5) : id;
const sideId = (sd, base) => sd === 'mid' ? base : sd + base;
const EX = [1, 0, 0], EY = [0, 1, 0], EZ = [0, 0, 1], DOWN = [0, -1, 0];

// q = swing · twist（twist 绕 b 先作用，swing 再把骨轴摆走）；τ 度（右手绕 +b），sw = swing 的旋转向量（度，与 b 垂直）
export function swingTwist(q, b) {
  q = qn(q); if (q.w < 0) q = Q(-q.x, -q.y, -q.z, -q.w);
  const p = q.x * b[0] + q.y * b[1] + q.z * b[2];
  let tw = Q(b[0] * p, b[1] * p, b[2] * p, q.w); const l = Math.hypot(tw.x, tw.y, tw.z, tw.w);
  tw = l < 1e-9 ? Q() : Q(tw.x / l, tw.y / l, tw.z / l, tw.w / l);
  const tau = wrap(2 * Math.atan2(tw.x * b[0] + tw.y * b[1] + tw.z * b[2], tw.w) * D);
  let sw = qm(q, qi(tw)); if (sw.w < 0) sw = Q(-sw.x, -sw.y, -sw.z, -sw.w);
  const s = Math.hypot(sw.x, sw.y, sw.z), ang = 2 * Math.atan2(s, sw.w) * D;
  const v = s < 1e-12 ? [0, 0, 0] : [sw.x / s * ang, sw.y / s * ang, sw.z / s * ang];
  return { tau, sw: v };
}
const composeST = (sw, b, tau) => qm(fromRotvec(sw), qaa(b, tau));
const ell = (a, an, ap, b, bn, bp) => Math.hypot(a / Math.max(a >= 0 ? ap : an, 1e-6), b / Math.max(b >= 0 ? bp : bn, 1e-6));

/* ---------- ROM 表（ROM.md §2「采用（被动）」列；左侧/中轴；度） ---------- */
export const PROFILES = { guard: '防反折', trainer: '训练者', normal: '严格医学' };
export const forefootLimit = [[-90, 40], [0, 0], [0, 0]];
const SHOULDER = {
  cone: [[170, -90], [160, 180], [125, 150], [90, 140], [50, 175], [35, -150], [70, -90], [90, -50], [150, -60]], center: [90, 45],
  twistAnchors: [[0, 0, 70, 90], [90, 0, 100, 80], [90, 90, 90, 110], [60, -90, 60, 100], [90, 135, 60, 100], [170, 90, 80, 120], [45, 45, 85, 95]],
};
export function makeTable({ prof = 'normal', ham = true, nextBody = null } = {}) {
  const forefoot = { kind: 'box', lim: forefootLimit.map(range => range.slice()) };
  if (prof === 'guard') {
    // Next 03 的编辑范围保留空椅、三角撑和 Air Flare 的侧屈与扭转。前后屈和侧屈仍共用椭圆边界。
    const next3 = nextBody === 'next3';
    // 防反折档（推荐默认）：核心拦住肘/膝反折与侧断、头颈/躯干/腕/踝/髋的绝对反人类角度，其余高张力动作（街舞定格、劈叉、倒立）不误报红点
    return {
      prof, ham: false,
      // Next 03 同向转头的编辑上限。其余两档单段各 45°，本身就合计不超过 90°。
      ...(next3 ? { headNeckRot: 105 } : {}),
      spineLower: next3 ? { kind: 'spine', flex: 50, ext: 30, lat: 30, rot: 30 } : { kind: 'spine', flex: 85, ext: 65, lat: 55, rot: 55 },
      spineUpper: next3 ? { kind: 'spine', flex: 35, ext: 20, lat: 20, rot: 30 } : { kind: 'spine', flex: 65, ext: 55, lat: 45, rot: 55 },
      torso: next3 ? { kind: 'spine', flex: 32, ext: 20, lat: 25, rot: 30 } : { kind: 'spine', flex: 55, ext: 45, lat: 40, rot: 55 },
      neck: { kind: 'spine', flex: 75, ext: 75, lat: 65, rot: 85 },
      head: { kind: 'spine', flex: 55, ext: 60, lat: 45, rot: 75 },
      leftScapula: { kind: 'box', lim: [[-180, 180], [-180, 180], [-180, 180]] },
      leftUpperArm: { kind: 'shoulder', loose: true, twistMax: 170 },
      leftForearm: { kind: 'elbow', flexMin: -10, flex: 170, off: 22, pron: 180, sup: 180 },
      leftHand: { kind: 'wrist', flex: 115, ext: 115, rad: 95, uln: 95 },
      leftThigh: { kind: 'hip', flex: 170, flexKneeStraight: 170, ext: 75, abd: 135, add: 130, ER: 110, IR: 110 },
      leftShin: { kind: 'knee', flexMin: -10, flex: 170, ER90: 65, IR90: 55, rot0: 20, vv0: 12, vv30: 22 },
      leftFoot: { kind: 'ankle', pf: 90, dfKneeStraight: 55, dfKneeBent: 65, abd: 45, add: 50, inv: 65, ev: 55 },
      leftToe: forefoot,
    };
  }
  return {
    prof, ham,
    spineLower: { kind: 'spine', flex: 50, ext: 25, lat: 20, rot: 8 },
    spineUpper: { kind: 'spine', flex: 25, ext: 12, lat: 12, rot: 15 },
    torso: { kind: 'spine', flex: 15, ext: 8, lat: 8, rot: 25 },
    neck: { kind: 'spine', flex: 40, ext: 40, lat: 35, rot: 45 },
    head: { kind: 'spine', flex: 15, ext: 25, lat: 10, rot: 45 },
    leftScapula: { kind: 'box', lim: [[-15, 15], [-25, 20], [-15, 30]] },
    leftUpperArm: { kind: 'shoulder' },
    leftForearm: { kind: 'elbow', flexMin: -5, flex: 155, off: 8, pron: 90, sup: 90 },
    leftHand: { kind: 'wrist', flex: 85, ext: 80, rad: 25, uln: 40 },
    // 训练者档：髋外展 50 → 90（大分腿/托马斯类），其余同普通档；ham = 直膝屈髋上限 110（腘绳肌联动）
    leftThigh: { kind: 'hip', flex: 135, flexKneeStraight: ham ? 110 : 135, ext: 30, abd: prof === 'trainer' ? 90 : 50, add: 30, ER: 50, IR: 45 },
    leftShin: { kind: 'knee', flexMin: -5, flex: 155, ER90: 35, IR90: 20, rot0: 2, vv0: 2, vv30: 8 },
    leftFoot: { kind: 'ankle', pf: 60, dfKneeStraight: 20, dfKneeBent: 30, abd: 15, add: 25, inv: 35, ev: 20 },
    leftToe: forefoot,
  };
}
export const LIMITED = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
// 前脚掌是可选关节。原骨架的姿势继续使用原有列表，缺单侧时仍按单位四元数计算。
const TOES = ['leftToe', 'rightToe'];
const WITH_TOES = [...LIMITED, ...TOES];
const jointsOfPose = P => TOES.some(id => P[id] != null) ? WITH_TOES : LIMITED;
const LIMSET = new Set(WITH_TOES);
export const isLimited = id => LIMSET.has(id);
// 改关节 id 会改变哪些关节的判定（它们的上限读 id 的角度）：拖 id 时这些关节必须保持合规（id 让步）
const DEPS = { leftShin: ['leftThigh', 'leftFoot'], rightShin: ['rightThigh', 'rightFoot'], leftScapula: ['leftUpperArm'], rightScapula: ['rightUpperArm'], leftHand: ['leftForearm'], rightHand: ['rightForearm'] };
export const dependents = id => DEPS[id] || [];

/* ---------- 骨轴（无损改写用：绕真实骨轴转，肘/腕/膝/踝的世界位置逐值不变）。默认理想轴，页面/测试用模型静止偏移覆盖 ---------- */
const AXES = { upperArm: [1, 0, 0], forearm: [1, 0, 0], thigh: [0, -1, 0], shin: [0, -1, 0] };
export function setBoneAxes(a) { for (const k of Object.keys(AXES)) if (a[k] && vlen(a[k]) > 1e-9) AXES[k] = vnorm(a[k]); }   // 左侧（右侧按镜像共用）

/* ---------- 肩复合体：方向 d + 扭转（可达锥 + 锚点插值） ---------- */
function dirOf(th, ph) { return [Math.sin(th * R) * Math.cos(ph * R), -Math.cos(th * R), Math.sin(th * R) * Math.sin(ph * R)]; }
const HQ = qaa(EZ, -90);
function Nclin(d) { const k = vcross(DOWN, d), th = Math.acos(cl(vdot(DOWN, d), -1, 1)) * D; return vlen(k) < 1e-6 ? (th < 90 ? HQ : qaa(EZ, 90)) : qm(qaa(vnorm(k), th), HQ); }
let _C = null;
function cone() {
  if (_C) return _C;
  const S = SHOULDER, c = dirOf(...S.center), e1 = vnorm([-c[1] * c[0], 1 - c[1] * c[1], -c[1] * c[2]]), e2 = vcross(c, e1);
  const polar = d => { const rho = Math.acos(cl(vdot(c, d), -1, 1)) * D, cd = vdot(c, d), t = [d[0] - c[0] * cd, d[1] - c[1] * cd, d[2] - c[2] * cd]; return { rho, az: Math.atan2(vdot(t, e2), vdot(t, e1)) * D }; };
  const V = S.cone.map(([th, ph]) => polar(dirOf(th, ph))).sort((a, b) => a.az - b.az);
  const Nc0 = Nclin(c), Nc = d => qm(qfuv(c, d), Nc0);
  const A = S.twistAnchors.map(([th, ph, ER, IR]) => { const d = dirOf(th, ph); const o = swingTwist(qm(qi(Nc(d)), Nclin(d)), EX).tau; return { d, lo: -ER + o, hi: IR + o, o }; });
  _C = { c, e1, e2, V, polar, Nc, A }; return _C;
}
function coneBound(az) {
  const { V } = cone(), n = V.length;
  for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % n]; const a0 = a.az; let a1 = b.az; if (i === n - 1) a1 += 360; let x = az; if (x < a0) x += 360; if (x >= a0 && x <= a1) return lerp(a.rho, b.rho, (x - a0) / (a1 - a0)); }
  return V[0].rho;
}
function twistRange(d) { let W = 0, lo = 0, hi = 0, o = 0; for (const a of cone().A) { const g = Math.acos(cl(vdot(a.d, d), -1, 1)) * D, w = 1 / (g * g + 25); W += w; lo += w * a.lo; hi += w * a.hi; o += w * a.o; } return { lo: lo / W, hi: hi / W, o: o / W }; }
function shoulderParts(Qs, S) {   // Qs = q_scap · q_upperArm（左侧等价）
  const C = cone(), d = vnorm(qrv(Qs, EX)), p = C.polar(d), rb = coneBound(p.az), tc = swingTwist(qm(qi(C.Nc(d)), Qs), EX).tau, tr = twistRange(d);
  const th = Math.acos(cl(vdot(d, DOWN), -1, 1)) * D, ph = Math.atan2(d[2], d[0]) * D;
  if (S?.loose) {
    const mx = S.twistMax || 165, lo = tr.o - mx, hi = tr.o + mx;
    return { d, rho: p.rho, az: p.az, rb: 180, tc, lo, hi, o: tr.o, th, ph, swingOver: 0, twistOver: Math.max(0, tc - hi, lo - tc) };
  }
  return { d, rho: p.rho, az: p.az, rb, tc, ...tr, th, ph, swingOver: Math.max(0, p.rho - rb), twistOver: Math.max(0, tc - tr.hi, tr.lo - tc) };
}
function shoulderClamp(Qs, S) {
  const C = cone(), P = shoulderParts(Qs, S); let d = P.d; const items = [];
  if (!S?.loose && P.swingOver > TOL) {
    const c = C.c, cd = vdot(c, d); let t = [d[0] - c[0] * cd, d[1] - c[1] * cd, d[2] - c[2] * cd]; t = vlen(t) < 1e-9 ? C.e1 : vnorm(t);
    const r = P.rb * R; d = vnorm([c[0] * Math.cos(r) + t[0] * Math.sin(r), c[1] * Math.cos(r) + t[1] * Math.sin(r), c[2] * Math.cos(r) + t[2] * Math.sin(r)]);
    items.push({ k: 'reach', over: P.swingOver });
  }
  const tr = twistRange(d), lo = S?.loose ? tr.o - (S.twistMax || 165) : tr.lo, hi = S?.loose ? tr.o + (S.twistMax || 165) : tr.hi;
  const tc = cl(P.tc, lo, hi);
  if (Math.abs(tc - P.tc) > TOL) items.push({ k: P.tc > hi ? 'IR' : 'ER', over: Math.abs(tc - P.tc), lim: P.tc > hi ? hi - tr.o : tr.o - lo });
  if (!items.length) return null;
  return { Q: qm(C.Nc(d), qaa(EX, tc)), items };
}

const spineK = (S, sx, sz) => Math.abs(sz) / S.lat > Math.abs(sx) / (sx >= 0 ? S.flex : S.ext) ? 'lat' : sx >= 0 ? 'flex' : 'ext';
// 与 jointtwist-neck 的蒙皮分摊一致，累加两段局部绕 Y 的有符号扭转。
// 不加欧拉 Y，也不把低头/侧倾带来的朝向变化算成扭转。只投影正在编辑的一段。
function spineTwist(S, tau, ctx, T) {
  const local = cl(tau, -S.rot, S.rot);
  if (ctx.peerTau != null) {
    const total = local + ctx.peerTau;
    if (Math.abs(total) > T.headNeckRot)
      return { k: 'headNeckRot', lim: T.headNeckRot, target: Math.sign(total) * T.headNeckRot - ctx.peerTau };
  }
  return { k: 'rot', lim: S.rot, target: local };
}
/* ---------- 单关节测量（左侧等价 q；ctx = 联动用的邻关节量） ---------- */
function measureL(lid, q, ctx, T) {
  const S = T[lid];
  switch (S.kind) {
    case 'spine': { const { tau, sw } = swingTwist(q, EY), sx = sw[0], sz = sw[2], e = ell(sx, S.ext, S.flex, sz, S.lat, S.lat);
      const os = e > 1 ? Math.hypot(sx, sz) * (1 - 1 / e) : 0, { k, target } = spineTwist(S, tau, ctx, T);
      return { v: { flex: sx, lat: sz, rot: tau }, items: [{ k: spineK(S, sx, sz), over: os }, { k, over: Math.abs(tau - target) }] }; }
    case 'box': { const a = qToEuler(q); return { v: { e: a }, items: a.map((v, i) => ({ k: 'box' + i, over: Math.max(0, S.lim[i][0] - v, v - S.lim[i][1]) })) }; }
    case 'shoulder': { const P = shoulderParts(qm(ctx.scap || Q(), q), S); return { v: { th: P.th, ph: P.ph, rot: P.tc - P.o, ER: P.o - P.lo, IR: P.hi - P.o }, items: [{ k: 'reach', over: P.swingOver }, { k: P.tc > P.hi ? 'IR' : 'ER', over: P.twistOver }] }; }
    case 'elbow': { const { tau, sw } = swingTwist(q, EX), flex = -sw[1], off = sw[2], tot = wrap(tau + (ctx.handTau || 0));
      return { v: { flex, off, pron: tau, pronTotal: tot }, items: [{ k: flex < S.flexMin ? 'hyper' : 'flex', over: Math.max(0, S.flexMin - flex, flex - S.flex) }, { k: 'off', over: Math.max(0, Math.abs(off) - S.off) }, { k: tot > 0 ? 'pron' : 'sup', over: Math.max(0, tot - S.pron, -S.sup - tot) }] }; }
    case 'wrist': { const { tau, sw } = swingTwist(q, EX), ext = sw[2], uln = sw[1], e = ell(ext, S.flex, S.ext, uln, S.rad, S.uln);
      return { v: { ext, uln, twist: tau }, items: [{ k: Math.abs(ext) / (ext >= 0 ? S.ext : S.flex) >= Math.abs(uln) / (uln >= 0 ? S.uln : S.rad) ? (ext >= 0 ? 'wext' : 'wflex') : (uln >= 0 ? 'uln' : 'rad'), over: e > 1 ? Math.hypot(ext, uln) * (1 - 1 / e) : 0 }] }; }
    case 'hip': { const { tau, sw } = swingTwist(q, EY), flex = -sw[0], abd = sw[2], fmax = lerp(S.flexKneeStraight, S.flex, smooth(ctx.kneeFlex ?? 90, 0, 90)), e = ell(flex, S.ext, fmax, abd, S.add, S.abd);
      return { v: { flex, abd, rot: tau, flexMax: fmax }, items: [{ k: Math.abs(flex) / (flex >= 0 ? fmax : S.ext) >= Math.abs(abd) / (abd >= 0 ? S.abd : S.add) ? (flex >= 0 ? 'hflex' : 'hext') : (abd >= 0 ? 'abd' : 'add'), over: e > 1 ? Math.hypot(flex, abd) * (1 - 1 / e) : 0 }, { k: tau >= 0 ? 'hER' : 'hIR', over: Math.max(0, tau - S.ER, -S.IR - tau) }] }; }
    case 'knee': { const { tau, sw } = swingTwist(q, EY), flex = sw[0], vv = sw[2], s = smooth(flex, 0, 90), ER = S.rot0 + (S.ER90 - S.rot0) * s, IR = S.rot0 + (S.IR90 - S.rot0) * s, VV = S.vv0 + (S.vv30 - S.vv0) * smooth(flex, 0, 30);
      return { v: { flex, valgus: vv, rot: tau, ER, IR, VV }, items: [{ k: flex < S.flexMin ? 'khyper' : 'kflex', over: Math.max(0, S.flexMin - flex, flex - S.flex) }, { k: 'krot', over: Math.max(0, tau - ER, -IR - tau) }, { k: 'kvv', over: Math.max(0, Math.abs(vv) - VV) }] }; }
    case 'ankle': { const { tau, sw } = swingTwist(q, EZ), pf = sw[0], abd = sw[1], df = lerp(S.dfKneeStraight, S.dfKneeBent, smooth(ctx.kneeFlex ?? 0, 0, 60)), e = ell(pf, df, S.pf, abd, S.add, S.abd);
      return { v: { pf, abd, ev: tau, dfMax: df }, items: [{ k: Math.abs(pf) / (pf >= 0 ? S.pf : df) >= Math.abs(abd) / (abd >= 0 ? S.abd : S.add) ? (pf >= 0 ? 'pf' : 'df') : (abd >= 0 ? 'fabd' : 'fadd'), over: e > 1 ? Math.hypot(pf, abd) * (1 - 1 / e) : 0 }, { k: tau >= 0 ? 'ev' : 'inv', over: Math.max(0, tau - S.ev, -S.inv - tau) }] }; }
  }
  return null;
}
export const ITEM_NAME = { flex: '前屈', ext: '后伸', lat: '侧屈', rot: '扭转', headNeckRot: '头颈合计扭转', box0: '旋转', box1: '前伸/后缩', box2: '上提/下沉', reach: '抬臂方向', IR: '内旋', ER: '外旋',
  hyper: '过伸', off: '侧弯（出铰链平面）', pron: '旋前', sup: '旋后', wext: '背伸', wflex: '掌屈', uln: '尺偏', rad: '桡偏',
  hflex: '屈髋', hext: '后伸', abd: '外展', add: '内收', hER: '外旋', hIR: '内旋', kflex: '屈曲', khyper: '反折', krot: '旋转', kvv: '内外翻', pf: '跖屈', df: '背屈', fabd: '外展', fadd: '内收', ev: '外翻', inv: '内翻' };
const getL = (P, id) => { const q = P[id] ? qn(P[id]) : Q(); return sideOf(id) === 'right' ? mirrorQ(q) : q; };
function ctxOf(id, P, T) {
  const sd = sideOf(id), lid = leftId(id), c = {};
  if (lid === 'leftUpperArm') c.scap = getL(P, sideId(sd, 'Scapula'));
  else if (lid === 'leftThigh' || lid === 'leftFoot') c.kneeFlex = swingTwist(getL(P, sideId(sd, 'Shin')), EY).sw[0];
  else if (lid === 'leftForearm') c.handTau = swingTwist(getL(P, sideId(sd, 'Hand')), EX).tau;
  else if (lid === 'leftHand') c.foreTau = swingTwist(getL(P, sideId(sd, 'Forearm')), EX).tau;
  else if (T.headNeckRot != null && (id === 'neck' || id === 'head')) {
    const peer = id === 'neck' ? 'head' : 'neck', max = T[peer].rot;
    // 旧姿势主动执行全身夹回时，先按邻段自身边界预估，避免把本段推到反方向。
    c.peerTau = cl(swingTwist(getL(P, peer), EY).tau, -max, max);
  }
  return c;
}
/** 判定一个关节（P = {id: 四元数}，缺省 = 单位）。返回 { worst, items:[{k, over}], v } */
export function measureJoint(id, P, T) {
  if (!LIMSET.has(id)) return null;
  const m = measureL(leftId(id), getL(P, id), ctxOf(id, P, T), T); m.worst = Math.max(0, ...m.items.map(i => i.over)); return m;
}
export function checkPose(P, T) { const out = {}; for (const id of jointsOfPose(P)) out[id] = measureJoint(id, P, T); return out; }
export function poseOver(P, T, tol = TOL_SHOW) { const r = []; for (const id of jointsOfPose(P)) { const m = measureJoint(id, P, T); if (m.worst > tol) r.push({ id, worst: m.worst, items: m.items.filter(i => i.over > tol) }); } return r; }

/* ---------- 单关节夹回（投影到边界；在范围内返回 null = 不回写） ---------- */
// mode：'active' = 用户正在改这个关节（联动按邻关节当前值，这个关节让步）；'pose' = 全身夹回（前臂旋前合计超限时不动前臂 τ，由随后夹的手收回）
function clampL(lid, q, ctx, T, mode) {
  const S = T[lid], items = [];
  switch (S.kind) {
    case 'spine': { let { tau, sw } = swingTwist(q, EY); const e = ell(sw[0], S.ext, S.flex, sw[2], S.lat, S.lat);
      if (e > 1 + 1e-9) { const os = Math.hypot(sw[0], sw[2]) * (1 - 1 / e); if (os > TOL) { const k = spineK(S, sw[0], sw[2]); items.push({ k, over: os, lim: k === 'flex' ? S.flex : k === 'ext' ? S.ext : S.lat }); sw = [sw[0] / e, 0, sw[2] / e]; } }
      const { k, target, lim } = spineTwist(S, tau, ctx, T);
      if (Math.abs(target - tau) > TOL) { items.push({ k, over: Math.abs(target - tau), lim }); tau = target; }
      return items.length ? { q: composeST([sw[0], 0, sw[2]], EY, tau), items } : null; }
    case 'box': { const a = qToEuler(q), b = a.map((v, i) => cl(v, S.lim[i][0], S.lim[i][1]));
      a.forEach((v, i) => { if (Math.abs(b[i] - v) > TOL) items.push({ k: 'box' + i, over: Math.abs(b[i] - v), lim: b[i] }); });
      return items.length ? { q: eulerToQ(b), items } : null; }
    case 'shoulder': { const sc = ctx.scap || Q(), r = shoulderClamp(qm(sc, q), S); return r ? { q: qm(qi(sc), r.Q), items: r.items } : null; }
    case 'elbow': { let { tau, sw } = swingTwist(q, EX); let flex = -sw[1], off = sw[2];
      const f2 = cl(flex, S.flexMin, S.flex); if (Math.abs(f2 - flex) > TOL) { items.push({ k: flex < S.flexMin ? 'hyper' : 'flex', over: Math.abs(f2 - flex), lim: flex < S.flexMin ? -S.flexMin : S.flex }); flex = f2; }
      const o2 = cl(off, -S.off, S.off); if (Math.abs(o2 - off) > TOL) { items.push({ k: 'off', over: Math.abs(o2 - off), lim: S.off }); off = o2; }
      // 旋前/旋后只限合计（前臂 τ 沿 6 节扭转链从肘到腕分摊，手 τ 加在腕端；肘端恒为 0）：正在改前臂 → 前臂让步；全身夹回 → 不动前臂 τ，由手的 τ 收回合计
      const tot = wrap(tau + (ctx.handTau || 0)), t2 = mode === 'active' ? cl(tot, -S.sup, S.pron) : tot;
      if (Math.abs(t2 - tot) > TOL) { items.push({ k: tot > 0 ? 'pron' : 'sup', over: Math.abs(t2 - tot), lim: tot > 0 ? S.pron : S.sup }); tau += t2 - tot; }
      return items.length ? { q: composeST([0, -flex, off], EX, tau), items } : null; }
    case 'wrist': { let { tau, sw } = swingTwist(q, EX); let ext = sw[2], uln = sw[1]; const e = ell(ext, S.flex, S.ext, uln, S.rad, S.uln);
      if (e > 1 + 1e-9) { const o = Math.hypot(ext, uln) * (1 - 1 / e); if (o > TOL) { const k = Math.abs(ext) / (ext >= 0 ? S.ext : S.flex) >= Math.abs(uln) / (uln >= 0 ? S.uln : S.rad) ? (ext >= 0 ? 'wext' : 'wflex') : (uln >= 0 ? 'uln' : 'rad'); items.push({ k, over: o }); ext /= e; uln /= e; } }
      const tot = wrap(tau + (ctx.foreTau || 0)), t2 = cl(tot, -T.leftForearm.sup, T.leftForearm.pron);
      if (Math.abs(t2 - tot) > TOL) { items.push({ k: tot > 0 ? 'pron' : 'sup', over: Math.abs(t2 - tot), lim: tot > 0 ? T.leftForearm.pron : T.leftForearm.sup }); tau += t2 - tot; }
      return items.length ? { q: composeST([0, uln, ext], EX, tau), items } : null; }
    case 'hip': { let { tau, sw } = swingTwist(q, EY); let flex = -sw[0], abd = sw[2]; const fmax = lerp(S.flexKneeStraight, S.flex, smooth(ctx.kneeFlex ?? 90, 0, 90)), e = ell(flex, S.ext, fmax, abd, S.add, S.abd);
      if (e > 1 + 1e-9) { const o = Math.hypot(flex, abd) * (1 - 1 / e); if (o > TOL) { const fl = Math.abs(flex) / (flex >= 0 ? fmax : S.ext) >= Math.abs(abd) / (abd >= 0 ? S.abd : S.add); items.push({ k: fl ? (flex >= 0 ? 'hflex' : 'hext') : (abd >= 0 ? 'abd' : 'add'), over: o, lim: fl ? (flex >= 0 ? fmax : S.ext) : (abd >= 0 ? S.abd : S.add) }); flex /= e; abd /= e; } }
      const t2 = cl(tau, -S.IR, S.ER); if (Math.abs(t2 - tau) > TOL) { items.push({ k: tau > 0 ? 'hER' : 'hIR', over: Math.abs(t2 - tau), lim: tau > 0 ? S.ER : S.IR }); tau = t2; }
      return items.length ? { q: composeST([-flex, 0, abd], EY, tau), items } : null; }
    case 'knee': { let { tau, sw } = swingTwist(q, EY); let flex = sw[0], vv = sw[2];
      const f2 = cl(flex, S.flexMin, S.flex); if (Math.abs(f2 - flex) > TOL) { items.push({ k: flex < S.flexMin ? 'khyper' : 'kflex', over: Math.abs(f2 - flex), lim: flex < S.flexMin ? -S.flexMin : S.flex }); flex = f2; }
      const s = smooth(flex, 0, 90), ER = S.rot0 + (S.ER90 - S.rot0) * s, IR = S.rot0 + (S.IR90 - S.rot0) * s, VV = S.vv0 + (S.vv30 - S.vv0) * smooth(flex, 0, 30);
      const v2 = cl(vv, -VV, VV); if (Math.abs(v2 - vv) > TOL) { items.push({ k: 'kvv', over: Math.abs(v2 - vv), lim: VV }); vv = v2; }
      const t2 = cl(tau, -IR, ER); if (Math.abs(t2 - tau) > TOL) { items.push({ k: 'krot', over: Math.abs(t2 - tau), lim: tau > 0 ? ER : IR }); tau = t2; }
      return items.length ? { q: composeST([flex, 0, vv], EY, tau), items } : null; }
    case 'ankle': { let { tau, sw } = swingTwist(q, EZ); let pf = sw[0], abd = sw[1]; const df = lerp(S.dfKneeStraight, S.dfKneeBent, smooth(ctx.kneeFlex ?? 0, 0, 60)), e = ell(pf, df, S.pf, abd, S.add, S.abd);
      if (e > 1 + 1e-9) { const o = Math.hypot(pf, abd) * (1 - 1 / e); if (o > TOL) { const fl = Math.abs(pf) / (pf >= 0 ? S.pf : df) >= Math.abs(abd) / (abd >= 0 ? S.abd : S.add); items.push({ k: fl ? (pf >= 0 ? 'pf' : 'df') : (abd >= 0 ? 'fabd' : 'fadd'), over: o, lim: fl ? (pf >= 0 ? S.pf : df) : (abd >= 0 ? S.abd : S.add) }); pf /= e; abd /= e; } }
      const t2 = cl(tau, -S.inv, S.ev); if (Math.abs(t2 - tau) > TOL) { items.push({ k: tau > 0 ? 'ev' : 'inv', over: Math.abs(t2 - tau), lim: tau > 0 ? S.ev : S.inv }); tau = t2; }
      return items.length ? { q: composeST([pf, abd, 0], EZ, tau), items } : null; }
  }
  return null;
}
/** 夹一个关节（其余关节当常量）。范围内返回 null；否则 { q（实际侧的新四元数）, items } */
export function clampJoint(id, P, T, mode = 'active') {
  if (!LIMSET.has(id)) return null;
  const r = clampL(leftId(id), getL(P, id), ctxOf(id, P, T), T, mode); if (!r) return null;
  r.q = qn(r.q); if (sideOf(id) === 'right') r.q = mirrorQ(r.q); return r;
}
const worstOf = (id, P, T) => measureJoint(id, P, T).worst;
/** 关节 id 取 q 时是否合规：自身 + 依赖它的关节（不比 base 更差） */
export function validWith(id, q, P, T, base) {
  const P2 = { ...P, [id]: q }; if (worstOf(id, P2, T) > Math.max(TOL, base?.[id] ?? 0) + 1e-6) return false;
  for (const d of dependents(id)) if (worstOf(d, P2, T) > Math.max(TOL, base?.[d] ?? 0) + 1e-6) return false;
  return true;
}
const baseOf = (id, P, T) => { const b = { [id]: worstOf(id, P, T) }; for (const d of dependents(id)) b[d] = worstOf(d, P, T); return b; };
/** 用户正在改关节 id（P[id] 已是新值）：先投影自身，再保证依赖关节不变差（沿 prev→新值 二分，id 让步）。
 *  返回 { q, items, changed, fixDeps:[依赖关节需另夹] } */
export function clampActive(id, P, T, prev) {
  if (!LIMSET.has(id)) return { q: P[id], items: [], changed: false };
  const r = clampJoint(id, P, T, 'active'); let q = r ? r.q : qcopy(P[id] || Q()); const items = r ? r.items : []; let changed = !!r;
  const deps = dependents(id); if (!deps.length) return { q, items, changed };
  const Pp = prev ? { ...P, [id]: prev } : null, base = Pp ? baseOf(id, Pp, T) : null;
  const depOK = qq => { const P2 = { ...P, [id]: qq }; return deps.every(d => worstOf(d, P2, T) <= Math.max(TOL, base?.[d] ?? 0) + 1e-6); };
  if (depOK(q)) return { q, items, changed };
  if (!prev || !validWith(id, prev, P, T, base)) return { q, items, changed, fixDeps: deps };
  let lo = 0, hi = 1; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2, qq = qslerp(prev, q, m); if (validWith(id, qq, P, T, base)) lo = m; else hi = m; }
  const qq = qslerp(prev, q, lo); const P2 = { ...P, [id]: qq };
  const why = deps.map(d => measureJoint(d, { ...P, [id]: q }, T)).flatMap(m => m.items.filter(i => i.over > TOL)).map(i => ({ ...i, dep: true }));
  return { q: qq, items: items.concat(why.length ? why : [{ k: 'dep', over: 0 }]), changed: true, P2 };
}
/** 滑杆第 i 轴（欧拉 XYZ，度）在另两轴固定时的可用范围 [lo, hi]（含当前值所在的连通段） */
export function axisRange(id, e, i, P, T) {
  if (!LIMSET.has(id)) return [-180, 180];
  const base = baseOf(id, { ...P, [id]: eulerToQ(e) }, T);
  const ok = v => { const ee = e.slice(); ee[i] = v; return validWith(id, eulerToQ(ee), P, T, base); };
  const cur = e[i]; if (!ok(cur)) return [cur, cur];
  const edge = dir => { const ST = 3; let good = cur, v = cur; while (true) { const n = v + dir * ST; if (dir > 0 ? n > 180 : n < -180) { const lim = dir > 0 ? 180 : -180; return ok(lim) ? lim : bis(good, lim); } if (!ok(n)) return bis(good, n); good = v = n; } };
  const bis = (g, b) => { for (let k = 0; k < 9; k++) { const m = (g + b) / 2; if (ok(m)) g = m; else b = m; } return g; };
  return [edge(-1), edge(1)];
}

/* ---------- 无损改写：保持肘/腕/膝/踝世界位置与手脚世界朝向，在扭转链之间重新分配（DESIGN.md §4.2/4.3） ----------
 * 手臂：q_上臂·R(u上臂, a)，R(u上臂, −a)·q_前臂·R(u前臂, b)，R(u前臂, −b)·q_手（a 同时消掉肘出平面——它就是肱骨扭转）
 * 腿：  q_大腿·R(u大腿, a)，R(u大腿, −a)·q_小腿·R(u小腿, b)，R(u小腿, −b)·q_脚 */
const LIMB = { arm: ['UpperArm', 'Forearm', 'Hand', 'upperArm', 'forearm'], leg: ['Thigh', 'Shin', 'Foot', 'thigh', 'shin'] };
function applyLimbOp(L, a, b, kind) {   // L：左侧等价 {u, m, e}
  const [, , , ka, kb] = LIMB[kind], ua = AXES[ka], ub = AXES[kb];
  const u = qm(L.u, qaa(ua, a)), m = qm(qm(qaa(ua, -a), L.m), qaa(ub, b)), e = qm(qaa(ub, -b), L.e);
  return { u, m, e };
}
// 评分 = 改写后再把这条肢体夹回范围时「看得见的变化」：上臂/大腿、前臂/小腿骨轴方向偏转 + 手/脚整体朝向偏转（度），
// 外加很小的扭转挪动量（同样看不出差别时挪得越少越好）。只挪扭转不夹时变化恒为 0（无损）。
const LIMB_AX = { arm: ['upperArm', 'forearm', [1, 0, 0]], leg: ['thigh', 'shin', [0, 0, 1]] };
function limbClampDev(sd, kind, L0, L, P, T) {
  const [nu, nm, ne] = LIMB[kind], ids = [sd + nu, sd + nm, sd + ne], mir = q => sd === 'right' ? mirrorQ(q) : q;
  let P2 = { ...P, [ids[0]]: mir(L.u), [ids[1]]: mir(L.m), [ids[2]]: mir(L.e) };
  const order = kind === 'arm' ? [ids[0], ids[1], ids[2]] : [ids[1], ids[0], ids[2]];
  for (let k = 0; k < 2; k++) for (const id of order) { const r = clampJoint(id, P2, T, 'pose'); if (r) P2 = { ...P2, [id]: r.q }; }
  const C = { u: getL(P2, ids[0]), m: getL(P2, ids[1]), e: getL(P2, ids[2]) };
  const root = kind === 'arm' ? getL(P, sd + 'Scapula') : Q(), [ka, kb, ef] = LIMB_AX[kind];
  const W = X => { const wu = qm(root, X.u), wm = qm(wu, X.m), we = qm(wm, X.e); return { du: qrv(wu, AXES[ka]), dm: qrv(wm, AXES[kb]), we }; };
  const A = W(L0), B = W(C), da = (x, y) => Math.acos(cl(vdot(vnorm(x), vnorm(y)), -1, 1)) * D;
  return { dev: da(A.du, B.du) + da(A.dm, B.dm) + qangle(A.we, B.we), P2 };
}
/** 对一条肢体做无损改写（选使随后夹回的可见变化最小的扭转分配）；不需要或不能改善就返回 null */
export function repairLimb(sd, kind, P, T) {
  const [nu, nm, ne] = LIMB[kind], ids = [sd + nu, sd + nm, sd + ne], L0 = { u: getL(P, ids[0]), m: getL(P, ids[1]), e: getL(P, ids[2]) };
  if (!ids.some(id => worstOf(id, P, T) > TOL)) return null;
  const f = (a, b) => limbClampDev(sd, kind, L0, applyLimbOp(L0, a, b, kind), P, T).dev + 0.002 * (Math.abs(a) + Math.abs(b));
  const s0 = f(0, 0); let best = [0, 0], bs = s0;
  for (let a = -180; a < 180; a += 20) for (let b = -180; b < 180; b += 20) { const s = f(a, b); if (s < bs) { bs = s; best = [a, b]; } }
  for (const [st, rg] of [[5, 20], [1, 5], [0.2, 1]]) { const [a0, b0] = best; for (let a = a0 - rg; a <= a0 + rg + 1e-9; a += st) for (let b = b0 - rg; b <= b0 + rg + 1e-9; b += st) { const s = f(a, b); if (s < bs) { bs = s; best = [a, b]; } } }
  if (bs > s0 - 0.05) return null;
  const L = applyLimbOp(L0, best[0], best[1], kind), mir = q => qn(sd === 'right' ? mirrorQ(q) : q);
  return { [ids[0]]: mir(L.u), [ids[1]]: mir(L.m), [ids[2]]: mir(L.e), a: best[0], b: best[1], dev0: s0, dev: bs };
}
export function repairPose(P, T) {
  let P2 = { ...P }; const done = [];
  for (const sd of ['left', 'right']) for (const kind of ['arm', 'leg']) { const r = repairLimb(sd, kind, P2, T); if (r) { const { a, b, dev0, dev, ...qs } = r; P2 = { ...P2, ...qs }; done.push({ sd, kind, a, b, dev0, dev }); } }
  return { P: P2, done };
}
const POSE_ORDER = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'leftShin', 'leftThigh', 'leftFoot', 'rightShin', 'rightThigh', 'rightFoot', ...TOES];
/** 全身夹回：先无损改写，再按顺序逐关节夹（联动关节让步：先膝，后髋/踝；先前臂，后手）。返回 { P, items:[{id, k, over}], repaired } */
export function clampPose(P, T, { repair = true } = {}) {
  const before = poseOver(P, T, TOL);
  let P2 = { ...P }, repaired = [];
  if (repair) { const r = repairPose(P2, T); P2 = r.P; repaired = r.done; }
  const mid = poseOver(P2, T, TOL);
  for (let pass = 0; pass < 2; pass++) for (const id of POSE_ORDER) { const r = clampJoint(id, P2, T, 'pose'); if (r) P2[id] = r.q; }
  const changed = jointsOfPose(P).filter(id => qangle(P2[id] || Q(), P[id] || Q()) > 1e-4);
  return { P: P2, before, mid, after: poseOver(P2, T, TOL), changed, repaired };
}
