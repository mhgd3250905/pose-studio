/* jointtwist-neck.js（2026-12-06 neck-yaw 候选）：转头扭转沿颈链分摊——页面 jointfix.js 与 CPU lib/rig.mjs 共用同一函数。
 *  头骨局部旋转 q_h = swing·twist，twist 绕局部轴 a（静止 = 界面「转动」Y 轴）：θ_h = 2·atan2(q·a, q.w)（q.w ≥ 0，θ ∈ [−180°, 180°]）；颈骨 q_n 同式得 θ_n。
 *  颈骨在蒙皮里换成同名代理骨（挂真颈骨下、位置 0、局部 = R(a, φ)），φ = share·θ_h·fade(θ_h) − neckShare·θ_n·fade(θ_n)：
 *    颈根带（躯干|颈）承担 θ_n + φ，颈头带（颈|头）承担 θ_h − φ。neckShare = 1 − share 时两带按 share : 1−share 分总扭转 θ_n + θ_h。
 *    扭转不再全挤在 2 cm 宽的颈头权重带（或全挤在颈根带）。
 *  fade(θ) = 1 − smoothstep(f0, 180°, |θ|)：|θ| ≤ f0 恒 1；θ = ±180° 处为 0（主值 ±180 两侧一致 → φ 是关节四元数的连续函数）。
 *  头骨、颈骨本身不动 → 分享码、头/发世界位置、各修正形状驱动都不变；θ_h = θ_n = 0（站姿、只低头/仰头/侧歪、全身其他关节）时 φ = 0，代理骨 = 单位，蒙皮逐位不变。
 *  mode 'cap'（采用）：φ = clamp(g·(share·θ_h − (1−share)·θ_n), [min(0,θ_h), max(0,θ_h)])——头的扭转只往下挪、挪到颈根带占总扭转的 share 为止，不往上推；
 *    颈本身转够（如颈 60 + 头 30）时 φ = 0，与底版逐位相同；只动颈不动头时 φ = 0。
 *    g = gate(颈摆角; gateNeck) · gate(头摆角; gateHead)，gate = 1 − smoothstep(g0, g1, 摆角°)：颈/头已经低头、仰头或侧歪时整体连续退到 0
 *    （弯着的颈根带/颈头带再挪进扭转会压扁凹侧——yawscan2 实测；纯转头时 g = 1）。摆角 = 轴 a 经 q 转后与 a 的夹角（不含扭转）。
 *  cfg = model extras.jointFix.neckTwist：{ src:'head', dst:'neck', axis:[0,1,0], share, mode:'cap', fade0, gateNeck:[g0,g1], gateHead:[g0,g1] } */
const twistOf = (a, q) => { if (!q) return 0; let [x, y, z, w] = q; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const p = x * a[0] + y * a[1] + z * a[2]; return p === 0 ? 0 : 2 * Math.atan2(p, w); };
const swingOf = (a, q) => { if (!q) return 0; const [x, y, z, w] = q; const l2 = x * x + y * y + z * z + w * w || 1; // 轴 a 经 q 转后与 a 的夹角（只含摆动，不含绕 a 的扭转）
  const rx = 2 * (x * y - w * z) * a[1] + (1 - 2 * (y * y + z * z)) * a[0] + 2 * (x * z + w * y) * a[2], ry = 2 * (x * y + w * z) * a[0] + (1 - 2 * (x * x + z * z)) * a[1] + 2 * (y * z - w * x) * a[2], rz = 2 * (x * z - w * y) * a[0] + 2 * (y * z + w * x) * a[1] + (1 - 2 * (x * x + y * y)) * a[2];
  return Math.acos(Math.max(-1, Math.min(1, (rx * a[0] + ry * a[1] + rz * a[2]) / l2))) * 180 / Math.PI; };
const gateOf = (s, g) => { if (!g || s <= g[0]) return 1; const u = Math.min(1, (s - g[0]) / (g[1] - g[0])); return 1 - u * u * (3 - 2 * u); };
const fadeOf = (th, f0) => { const at = Math.abs(th) * 180 / Math.PI; if (at <= f0) return 1; const u = Math.min(1, (at - f0) / (180 - f0)); return 1 - u * u * (3 - 2 * u); };
export function neckTwistAngle(cfg, qHead, qNeck) { // 四元数 [x,y,z,w]（局部）→ φ（弧度，绕 cfg.axis）
  const a = cfg.axis, f0 = cfg.fade0 ?? 120; let th = twistOf(a, qHead), tn = twistOf(a, qNeck); th = th ? th * fadeOf(th, f0) : 0; tn = tn ? tn * fadeOf(tn, f0) : 0;
  if (cfg.mode === 'cap') { // 只把头的扭转往下挪、挪到颈根带占总扭转的 share 为止；颈本身已扭够（θ_n ≥ share·T）时不动；φ 夹在 0 与 θ_h 之间（clamp 连续）
    const g = gateOf(swingOf(a, qNeck), cfg.gateNeck) * gateOf(swingOf(a, qHead), cfg.gateHead); // 颈/头摆动（低头/仰/侧歪）大时整体连续退到 0（颈根带/颈头带已弯时再挪扭转会压扁凹侧）
    const t = g * (cfg.share * th - (1 - cfg.share) * tn); return Math.min(Math.max(t, Math.min(0, th)), Math.max(0, th)); }
  return cfg.share * th - (cfg.neckShare || 0) * tn; }
