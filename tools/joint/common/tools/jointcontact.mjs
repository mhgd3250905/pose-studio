/* jointcontact.js（关节优化 r2，2026-12-04）：肩/髋折缝「防穿插」——与姿势无关的通用蒙皮后修正（浏览器与 node 共用，纯数组，不依赖 three）。
 * 根因：大角度屈髋/外展（肩同理）时，折缝两侧的面（大腿前侧 ↔ 小腹/裆部、上臂 ↔ 胸侧）蒙皮后互相穿过；
 *   描边是反向外壳（背面渲染），穿到前面来的那一侧背面连同它的外壳一起露出来，沿着两张网格的交线画出锯齿黑线（「撕裂」）。
 * 机制：把每根肢体（大腿、上臂）近端的真实外形记成一张「肢体外形表」R(x, θ)（肢体静止坐标系：x = 沿骨轴距离，θ = 绕轴角度，值 = 该处最外层表面离轴半径），
 *   每个不属于这根肢体的顶点（躯干、裆部、另一条腿/另一侧……，按蒙皮权重的连续份额 c 计）在任意姿势下换到这根肢体的当前坐标系里，
 *   算它陷进肢体外形多深 pen = R − r；静止时已经在里面的（腹股沟、腋窝本来就贴着）只允许保持静止时的深度 pen0，
 *   超出的部分沿肢体径向平滑推出去（C1 软限位），推的量 × c × 距离衰减。结果：两侧表面在折缝里贴合成一条干净接触线、不再互穿；
 *   静止姿势位移为 0；不按姿势/角度查表，任何姿势、任何两腿/两臂组合都用同一规则（另一条腿也是碰撞体，两腿交叉也会互相推开）。
 * 输出：每顶点对象空间位移（与 Delta Mush 等后处理共用 jfDelta 通道）。 */
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const CT_DEFAULT = {
  hip: { plane: { phi: [30, 60], sector: [-0.2, 0.35], band: 0.75 }, table: true, x: [-0.02, 0.34], nx: 18, nt: 24, own: [0.25, 0.7], col: [0.1, 0.4], fall: [0.30, 0.42], margin: 0.004, k: 0.004, xfade: 0.03, rMin: 0.012, tsmooth: 0.5, layer: [2] },
  shoulder: { plane: null, table: true, x: [-0.02, 0.26], nx: 14, nt: 24, own: [0.25, 0.7], col: [0.1, 0.4], fall: [0.24, 0.34], margin: 0.004, k: 0.004, xfade: 0.03, rMin: 0.010, tsmooth: 0.5, layer: [0, 1] },
};
// joints: [{ kind, child, tip, side, blend, fam(RegExp), other }]，与 build 一致
export const CT_JOINTS = [
  ...['left', 'right'].map(s => ({ kind: 'hip', key: s + 'Hip', parent: 'pelvis', child: s + 'Thigh', tip: s + 'Shin', side: s, blend: s + 'HipBlend', fam: /^(Thigh|Shin|Foot|Patella)$/ })),
  ...['left', 'right'].map(s => ({ kind: 'shoulder', key: s + 'Shoulder', parent: s + 'Scapula', child: s + 'UpperArm', tip: s + 'Forearm', side: s, blend: s + 'ShoulderBlend', fam: /^(UpperArm|Forearm|Hand|ForearmTwist\d+|WristBend\d+)$/ })),
];
function basis(a) { const t = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let e1 = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]]; let l = Math.hypot(...e1); e1 = e1.map(v => v / l);
  const e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]]; return [e1, e2]; }
/* meshes: [{ rest: Float(3n, 对象空间), skinIndex, skinWeight（4n）, n, layerId }]；bones: 骨名数组；bonePos(name) → 静止对象空间位置 [x,y,z]
 * → state：每个关节的外形表；每个网格的作用顶点表（顶点、关节、c·w、pen0） */
export function ctSetup({ meshes, bones, bonePos, params = CT_DEFAULT }) {
  const J = CT_JOINTS.filter(j => bones.includes(j.child) && bones.includes(j.tip) && bones.includes(j.parent)).map(j => {
    const P = params[j.kind]; const H = bonePos(j.child), T = bonePos(j.tip); let a = [T[0] - H[0], T[1] - H[1], T[2] - H[2]]; const l = Math.hypot(...a); a = a.map(v => v / l);
    const [e1, e2] = basis(a); const cls = bones.map(nm => nm.startsWith(j.blend) ? +nm.slice(j.blend.length) / 4 : (nm.startsWith(j.side) && j.fam.test(nm.slice(j.side.length))) ? 1 : 0);
    return { ...j, P, H, a, e1, e2, cls, R: new Float32Array(P.nx * P.nt).fill(-1) };
  });
  const loc = (j, p) => { const q = [p[0] - j.H[0], p[1] - j.H[1], p[2] - j.H[2]]; const x = q[0] * j.a[0] + q[1] * j.a[1] + q[2] * j.a[2]; const u = q[0] * j.e1[0] + q[1] * j.e1[1] + q[2] * j.e1[2], v = q[0] * j.e2[0] + q[1] * j.e2[1] + q[2] * j.e2[2]; return [x, Math.hypot(u, v), Math.atan2(v, u)]; };
  const share = (j, m, i) => { let s = 0, t = 0; for (let c = 0; c < 4; c++) { const w = m.skinWeight[4 * i + c]; if (!w) continue; t += w; s += w * j.cls[m.skinIndex[4 * i + c]]; } return t > 0 ? s / t : 0; };
  // 1) 外形表：肢体自己的顶点（份额 ≥ own[1]，指定层）每格取最大半径；姿势下每次按当前蒙皮位置重建（肢体自身的变形、DQS 鼓起都算进去）
  for (const j of J) { const P = j.P; j.ownList = meshes.map(m => { const L = []; if (P.layer.includes(m.layerId)) for (let i = 0; i < m.n; i++) if (share(j, m, i) >= P.own[1]) L.push(i); return Int32Array.from(L); });
    buildTable(j, meshes.map(m => m.rest), [j.H, j.a, j.e1, j.e2]); }
  // 2) 作用顶点：不属于该肢体的份额 c × 距离衰减 w；静止陷入深度 pen0
  const work = meshes.map(m => { const L = []; for (let i = 0; i < m.n; i++) { const p = [m.rest[3 * i], m.rest[3 * i + 1], m.rest[3 * i + 2]];
      for (let ji = 0; ji < J.length; ji++) { const j = J[ji], P = j.P; const d = Math.hypot(p[0] - j.H[0], p[1] - j.H[1], p[2] - j.H[2]); const w = 1 - sstep(P.fall[0], P.fall[1], d); if (w <= 0) continue;
        const sh = share(j, m, i), c = 1 - sstep(P.col[0], P.col[1], sh); const [x, r, th] = loc(j, p); const pen0 = (x >= P.x[0] && x <= P.x[1]) ? lookup(j, x, th) - r : -1; /* 静止时在外形表范围外 = 不算「本来就贴着」 */ L.push(i, ji, c * w, pen0, w, sh); } }
    const col = k => L.filter((_, q) => q % 6 === k);
    return { idx: Int32Array.from(col(0)), jt: Int8Array.from(col(1)), cw: Float32Array.from(col(2)), pen0: Float32Array.from(col(3)), w: Float32Array.from(col(4)), s: Float32Array.from(col(5)) }; });
  return { J, work, stats: { joints: J.map(j => j.key), verts: work.map(w => w.idx.length) } };
}
function buildTable(j, X, [H, a, e1, e2]) {
  const P = j.P, nx = P.nx, nt = P.nt, R = j.R || (j.R = new Float32Array(nx * nt)); R.fill(-1);
  for (let mi = 0; mi < X.length; mi++) { const L = j.ownList[mi], Y = X[mi]; if (!Y) continue; for (let k = 0; k < L.length; k++) { const i = L[k];
      const qx = Y[3 * i] - H[0], qy = Y[3 * i + 1] - H[1], qz = Y[3 * i + 2] - H[2]; const x = qx * a[0] + qy * a[1] + qz * a[2];
      const fx = (x - P.x[0]) / (P.x[1] - P.x[0]) * nx; if (fx < 0 || fx >= nx) continue; const u = qx * e1[0] + qy * e1[1] + qz * e1[2], v = qx * e2[0] + qy * e2[1] + qz * e2[2];
      const r = Math.hypot(u, v), ft = ((Math.atan2(v, u) / (2 * Math.PI) + 1) % 1) * nt; const c = Math.floor(fx) * nt + Math.floor(ft) % nt; if (r > R[c]) R[c] = r; } }
  for (let pass = 0; pass < 6; pass++) for (let ix = 0; ix < nx; ix++) for (let it = 0; it < nt; it++) { const k = ix * nt + it; if (R[k] >= 0) continue; let s = 0, c = 0;
    for (const [dx, dt] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x2 = ix + dx; if (x2 < 0 || x2 >= nx) continue; const v = R[x2 * nt + (it + dt + nt) % nt]; if (v >= 0) { s += v; c++; } } if (c) R[k] = s / c; }
  for (let k = 0; k < R.length; k++) if (R[k] < 0) R[k] = 0;
  const S = j.S || (j.S = new Float32Array(nx * nt)); const sm = P.tsmooth || 0; for (let ix = 0; ix < nx; ix++) for (let it = 0; it < nt; it++) { let mx = 0, s = 0, c = 0; for (let dx = -1; dx <= 1; dx++) for (let dt = -1; dt <= 1; dt++) { const x2 = ix + dx; if (x2 < 0 || x2 >= nx) continue; const v = R[x2 * nt + (it + dt + nt) % nt]; s += v; c++; if (v > mx) mx = v; } S[ix * nt + it] = mx * (1 - sm) + (s / c) * sm; }
  j.T = S; }
function lookup(j, x, th) { const P = j.P, nx = P.nx, nt = P.nt; let fx = (x - P.x[0]) / (P.x[1] - P.x[0]) * nx - 0.5; fx = Math.min(nx - 1, Math.max(0, fx)); const ft = ((th / (2 * Math.PI) + 1) % 1) * nt - 0.5;
  const x0 = Math.floor(fx), x1 = Math.min(nx - 1, x0 + 1), tx = fx - x0, t0 = Math.floor(ft), tt = ft - t0, a = (t0 % nt + nt) % nt, b = (a + 1) % nt, R = j.R;
  return (R[x0 * nt + a] * (1 - tt) + R[x0 * nt + b] * tt) * (1 - tx) + (R[x1 * nt + a] * (1 - tt) + R[x1 * nt + b] * tt) * tx; }
const ramp = (e, k) => e <= 0 ? 0 : e < k ? e * e / (2 * k) : e - k / 2;
/* frames[ji] = { c: 该肢体骨、p: 其父骨 的对象空间变换（静止对象空间 → 姿势对象空间），各 12 个数：列主序 3×4（r00,r10,r20, r01,r11,r21, r02,r12,r22, tx,ty,tz）}
 * posed[mi]: 该网格姿势对象空间位置（3n）；delta[mi]: 写入位移（只加，不清零）；返回统计 */
export function ctApply(st, frames, posed, delta, stat) {
  const F = st.J.map((j, ji) => { const m = frames[ji].c, mp = frames[ji].p; // 当前轴系：R·a, R·e1, R·e2，枢轴 = M·H
    const Rm = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]; const R = v => Rm(m, v);
    const H = R(j.H); H[0] += m[9]; H[1] += m[10]; H[2] += m[11]; const f = { H, a: R(j.a), e1: R(j.e1), e2: R(j.e2) }; if (j.P.table !== false) buildTable(j, posed, [f.H, f.a, f.e1, f.e2]);
    // 折缝平分面：子骨方向 a，父段「离开子骨」方向 u = −R_parent·a_rest；n 指向子侧，m 指向折缝里面；φ = 子骨相对父段转过的角度
    const u = Rm(mp, j.a).map(v => -v); const nn = [f.a[0] - u[0], f.a[1] - u[1], f.a[2] - u[2]], mm = [f.a[0] + u[0], f.a[1] + u[1], f.a[2] + u[2]]; const ln = Math.hypot(...nn), lm = Math.hypot(...mm);
    const cphi = -(f.a[0] * u[0] + f.a[1] * u[1] + f.a[2] * u[2]); const phi = Math.acos(Math.max(-1, Math.min(1, cphi))) * 180 / Math.PI; const pl = j.P.plane;
    f.n = nn.map(v => v / (ln || 1)); f.m = mm.map(v => v / (lm || 1)); f.ramp = pl && ln > 1e-6 && lm > 1e-6 ? sstep(pl.phi[0], pl.phi[1], phi) : 0; f.phi = phi; return f; });
  for (let mi = 0; mi < st.work.length; mi++) { const W = st.work[mi], X = posed[mi], D = delta[mi]; if (!X) continue;
    // 第一步：折缝平分面（凹侧扇区里，子侧顶点不得越到父侧、父侧不得越到子侧、过渡带顶点收到面上；凸侧不动）
    for (let k = 0; k < W.idx.length; k++) { const ji = W.jt[k], f = F[ji]; if (!(f.ramp > 0)) continue; const i = W.idx[k], pl = st.J[ji].P.plane;
      const rx = X[3 * i] - f.H[0], ry = X[3 * i + 1] - f.H[1], rz = X[3 * i + 2] - f.H[2]; const rl = Math.hypot(rx, ry, rz) || 1;
      const sec = sstep(pl.sector[0], pl.sector[1], (rx * f.m[0] + ry * f.m[1] + rz * f.m[2]) / rl); if (!(sec > 0)) continue;
      const d = rx * f.n[0] + ry * f.n[1] + rz * f.n[2], s = W.s[k]; const gC = sstep(0.5, pl.band, s), gP = sstep(0.5, pl.band, 1 - s);
      const d2 = Math.max(d, 0) * gC + Math.min(d, 0) * gP; const dd = (d2 - d) * W.w[k] * sec * f.ramp; if (dd === 0) continue;
      D[3 * i] += dd * f.n[0]; D[3 * i + 1] += dd * f.n[1]; D[3 * i + 2] += dd * f.n[2]; if (stat) { stat.np = (stat.np || 0) + 1; } }
    // 第二步：肢体外形表推出（不属于该肢体的顶点）
    for (let k = 0; k < W.idx.length; k++) { const i = W.idx[k], ji = W.jt[k], j = st.J[ji], P = j.P, f = F[ji]; if (P.table === false || !(W.cw[k] > 0)) continue;
      const qx = X[3 * i] - f.H[0], qy = X[3 * i + 1] - f.H[1], qz = X[3 * i + 2] - f.H[2]; const x = qx * f.a[0] + qy * f.a[1] + qz * f.a[2];
      if (x < P.x[0] || x > P.x[1]) continue; const u = qx * f.e1[0] + qy * f.e1[1] + qz * f.e1[2], v = qx * f.e2[0] + qy * f.e2[1] + qz * f.e2[2]; const r = Math.hypot(u, v); if (r < P.rMin) continue;
      const th = Math.atan2(v, u); const pen = lookup(j, x, th) - r; const allowed = Math.max(W.pen0[k], -P.margin); const e = pen - allowed; if (e <= 0) continue;
      const fx = sstep(P.x[0], P.x[0] + P.xfade, x) * (1 - sstep(P.x[1] - P.xfade, P.x[1], x)); const push = ramp(e, P.k) * W.cw[k] * fx; if (push <= 0) continue;
      const dx = (u * f.e1[0] + v * f.e2[0]) / r, dy = (u * f.e1[1] + v * f.e2[1]) / r, dz = (u * f.e1[2] + v * f.e2[2]) / r;
      D[3 * i] += push * dx; D[3 * i + 1] += push * dy; D[3 * i + 2] += push * dz; if (stat) { stat.n++; stat.max = Math.max(stat.max, push); } } }
}
