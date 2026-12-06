/* jointtwist-neck.js nt2（2026-12-06 twist-audit：+ mode 'cap2'，见函数内说明；mode 'cap' 逐行同 nt1）。原 nt1 说明：
 * jointtwist-neck.js（2026-12-06 neck-yaw 候选）：转头扭转沿颈链分摊——页面 jointfix.js 与 CPU lib/rig.mjs 共用同一函数。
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
  if (cfg.mode === 'cap2') { // nt2（twist-audit 2026-12-06）：cap 的双向版——颈自己的扭转也可往上挪进颈头带，但颈头带只收到 ρ 为止
    // ① 往下（头的扭转挪进颈根带）= nt1 cap 逐式相同：φ1 = clamp(g·t, [min(0,θ_h), max(0,θ_h)])，t = share·θ_h − (1−share)·θ_n，g = nt1 门。
    // ② 往上（颈的扭转挪进颈头带）只取超出 nt1 区间的部分：φ2 = clamp(g_up·t, [min(0,θ_h,−θ_n), max(0,θ_h,−θ_n)])，ext = φ2 − clamp(φ2, nt1 区间)；
    //    g_up = gate(颈摆角; gateUpNeck) · gate(头摆角; gateUpHead)，比 nt1 门窄得多：颈头带或颈根带只要弯一点就不往上挪（弯着的窄带再加扭转压扁凹侧——twist-audit nkchg 实测）。
    // ③ 接收上限：颈头带新扭转 |θ_h − φ| ≤ max(|θ_h|, ρ)（nt1 历程 v2「窄带不该再加」）。φ = φ1 + ext，再按③夹。
    // θ_n = 0（只转头）或 g_up = 0 时 ext = 0 → 与 nt1 cap 逐位相同。全部为 clamp/max/smoothstep 的连续组合。
    const sn = swingOf(a, qNeck), sh = swingOf(a, qHead); const g = gateOf(sn, cfg.gateNeck) * gateOf(sh, cfg.gateHead); const t = cfg.share * th - (1 - cfg.share) * tn;
    const lo1 = Math.min(0, th), hi1 = Math.max(0, th); const f1 = Math.min(Math.max(g * t, lo1), hi1);
    const gu = gateOf(sn, cfg.gateUpNeck) * gateOf(sh, cfg.gateUpHead); if (gu === 0) return f1;
    const f2 = Math.min(Math.max(gu * t, Math.min(lo1, -tn)), Math.max(hi1, -tn)); const ext = f2 - Math.min(Math.max(f2, lo1), hi1);
    const Mh = Math.max(Math.abs(th), (cfg.rho || 0) * Math.PI / 180); return Math.min(Math.max(f1 + ext, th - Mh), th + Mh); }
  if (cfg.mode === 'cap') { // 只把头的扭转往下挪、挪到颈根带占总扭转的 share 为止；颈本身已扭够（θ_n ≥ share·T）时不动；φ 夹在 0 与 θ_h 之间（clamp 连续）
    const g = gateOf(swingOf(a, qNeck), cfg.gateNeck) * gateOf(swingOf(a, qHead), cfg.gateHead); // 颈/头摆动（低头/仰/侧歪）大时整体连续退到 0（颈根带/颈头带已弯时再挪扭转会压扁凹侧）
    const t = g * (cfg.share * th - (1 - cfg.share) * tn); return Math.min(Math.max(t, Math.min(0, th)), Math.max(0, th)); }
  return cfg.share * th - (cfg.neckShare || 0) * tn; }
