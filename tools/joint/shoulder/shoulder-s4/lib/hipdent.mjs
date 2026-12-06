// 髋外上侧凹陷指标（h1）：在姿势后大腿轴 d1 与「凹侧方向」u（= −d0 去掉 d1 分量，指向躯干一侧，即外展/屈伸时角度闭合的一侧）张成的平面里取轮廓。
//   扇区：u 绕 d1 转 γ ∈ {−30°, 0, +30°}（覆盖不同机位）；薄片 |w| < 1.5 cm；沿轴 t 每 1 cm 一档，h(t) = 该档内 u 向最大值（外轮廓高度）。
//   静止对照 h0(t)：静止网格、静止轴 d0、扇区方向 u0 = q⁻¹·u（同一块材料方向），同样取 max。
//   凹陷 D = max_{t∈[6,30]cm} (h0(t) − h(t))（外轮廓沉进静止外形的深度，mm；躯干侵入只会抬高 h，不会制造假凹陷）。
//   截面比 S(t)：垂直 d1 的平面上 36 个方位扇区的最大半径（≤15 cm，薄片 ±0.75 cm），面积 ½Σr²Δθ，与静止同 t 之比；报 t = 10/15/20 cm。
//   只取本侧材料（静止 x 与髋枢轴同号，排除对侧腿）；只用裤子 prim2 + 衬衫 prim1（离枢轴 45 cm 内；不用皮肤 prim0：静止下垂的手臂会被算进外侧轮廓）。
import { T } from './rig.mjs';
export function hipFrame(M, L, W, side) {
  const C = M.corr?.cfg?.sides?.[side] || { d0: [side === 'left' ? 0.00103 : -0.00103, -1, 0.00296] };
  const d0 = new T.Vector3(...C.d0).normalize(); const qT = new T.Quaternion().setFromRotationMatrix(W[side + 'Thigh']); const qP = new T.Quaternion().setFromRotationMatrix(W.pelvis);
  const qrel = qP.clone().invert().multiply(qT); // 大腿相对骨盆（= 局部 q）
  return { d0, qrel, qP };
}
export function dentMetric(M, L, out, W, side, opts = {}) {
  const G = opts.gam || [-30, 0, 30]; const prims = opts.prims || [1, 2]; const tA = opts.tA ?? 0.06, tB = opts.tB ?? 0.30;
  const { d0, qrel, qP } = hipFrame(M, L, W, side);
  const c0 = M.restW[side + 'Thigh']; const c1 = new T.Vector3().setFromMatrixPosition(W[side + 'Thigh']);
  // 骨盆坐标里的 d1、u
  const d1p = d0.clone().applyQuaternion(qrel); let up = d0.clone().negate(); up.addScaledVector(d1p, -up.dot(d1p));
  if (up.length() < 1e-3) up = new T.Vector3(side === 'left' ? -1 : 1, 0, 0).addScaledVector(d1p, -d1p.x * (side === 'left' ? -1 : 1)); up.normalize();
  const qinv = qrel.clone().invert();
  const res = { D: 0, Dg: null, S: {}, h: {} };
  // 预取顶点
  const PTS = [], RST = [];
  for (const pi of prims) { const p = M.P[pi], X = p.X, Y = out[pi]; for (let i = 0; i < p.pos.n; i++) { const x = X[3*i], y = X[3*i+1], z = X[3*i+2]; if (Math.hypot(x - c0.x, y - c0.y, z - c0.z) > 0.45 || x * c0.x <= 0.00002) continue; // 只取本侧（静止 x 与枢轴同号）：排除对侧腿
      RST.push(x - c0.x, y - c0.y, z - c0.z); const v = new T.Vector3(Y[3*i] - c1.x, Y[3*i+1] - c1.y, Y[3*i+2] - c1.z).applyQuaternion(qP.clone().invert()); PTS.push(v.x, v.y, v.z); } }
  const nb = Math.round(tB * 100) + 1;
  for (const g of G) { const u = up.clone().applyAxisAngle(d1p, g * Math.PI / 180); const w = d1p.clone().cross(u).normalize();
    const u0 = u.clone().applyQuaternion(qinv), w0 = w.clone().applyQuaternion(qinv);
    const h = new Array(nb).fill(-1), h0 = new Array(nb).fill(-1);
    for (let k = 0; k < PTS.length; k += 3) { // 姿势
      const x = PTS[k], y = PTS[k+1], z = PTS[k+2]; const t = x * d1p.x + y * d1p.y + z * d1p.z; const ww = x * w.x + y * w.y + z * w.z; if (Math.abs(ww) > 0.015 || t < -0.005 || t > tB + 0.005) continue;
      const b = Math.round(t * 100); const hu = x * u.x + y * u.y + z * u.z; if (hu > h[b]) h[b] = hu;
      const xr = RST[k], yr = RST[k+1], zr = RST[k+2]; }
    for (let k = 0; k < RST.length; k += 3) { const x = RST[k], y = RST[k+1], z = RST[k+2]; const t = x * d0.x + y * d0.y + z * d0.z; const ww = x * w0.x + y * w0.y + z * w0.z; if (Math.abs(ww) > 0.015 || t < -0.005 || t > tB + 0.005) continue;
      const b = Math.round(t * 100); const hu = x * u0.x + y * u0.y + z * u0.z; if (hu > h0[b]) h0[b] = hu; }
    let D = -1e9, at = 0; for (let b = Math.round(tA * 100); b < nb; b++) { if (h[b] < 0 || h0[b] < 0) continue; const d = h0[b] - h[b]; if (d > D) { D = d; at = b; } }
    res.h[g] = { h: h.map(v => +(v * 1000).toFixed(1)), h0: h0.map(v => +(v * 1000).toFixed(1)) };
    if (D * 1000 > (res.Dg ? res.D : -1e9)) { res.D = D * 1000; res.Dg = g; res.Dt = at; } }
  // 截面比
  for (const tc of opts.secT || [0.10, 0.15, 0.20]) { const one = (P, ax, ref) => { const e1 = new T.Vector3().crossVectors(ax, ref).normalize(), e2 = new T.Vector3().crossVectors(ax, e1); const R = new Array(36).fill(0);
      for (let k = 0; k < P.length; k += 3) { const x = P[k], y = P[k+1], z = P[k+2]; const t = x * ax.x + y * ax.y + z * ax.z; if (Math.abs(t - tc) > 0.0075) continue; const a = x * e1.x + y * e1.y + z * e1.z, b2 = x * e2.x + y * e2.y + z * e2.z; const r = Math.hypot(a, b2); if (r > 0.15) continue;
        const s = Math.floor(((Math.atan2(b2, a) + Math.PI) / (2 * Math.PI)) * 36) % 36; if (r > R[s]) R[s] = r; }
      return R.reduce((q, r) => q + 0.5 * r * r * (2 * Math.PI / 36), 0); };
    const A1 = one(PTS, d1p, up), A0 = one(RST, d0, up.clone().applyQuaternion(qinv)); res.S[tc] = A0 > 0 ? A1 / A0 : null; }
  return res;
}
