// neck-n1 颈部 DQS 混合比驱动（node / 浏览器共用，与 CPU lib/rig.mjs 同一函数）
// 页面每帧：dqsW_i = _DQS_i · (1 − c_i · s)（c_i = 模型属性 _DQSNK，只在颈根环「颈权重 > 0 且 _DQS > 0」的顶点非 0），s = neckS(cfg, 颈骨局部旋转 q)。
// mode 'swing'：θ = 去掉绕颈骨局部 Y 轴（= 转头滑块的扭转轴，cfg.d0）的扭转后的摆角；s = smoothstep((θ − a0)/(a1 − a0))。
//   纯转头 → θ = 0 → s = 0；颈不动 → s = 0 → dqsW 与底版逐位相同。连续、不看姿势名、无开关。
// 另有 'total'（总转角）、'lat'（侧屈分量 asin|d.x|）两种模式，仅供对照试验。
export function neckSq(C, q) { let [x, y, z, w] = q; const n = Math.hypot(x, y, z, w) || 1; x /= n; y /= n; z /= n; w /= n; let th;
  if (C.mode === 'swing') { const [a, b, c] = C.d0; const p = x * a + y * b + z * c; const tl = Math.hypot(p, w); // 扭转 t = (d0·p, w)/tl；摆动 s = q·t⁻¹，|s.w| = (w·w + p·p)/tl
    th = tl < 1e-12 ? 180 : 2 * Math.acos(Math.min(1, (w * w + p * p) / tl)) * 180 / Math.PI; }
  else if (C.mode === 'lat') { const dx = 2 * (x * y - w * z); th = Math.asin(Math.min(1, Math.abs(dx))) * 180 / Math.PI; }
  else th = 2 * Math.acos(Math.min(1, Math.abs(w))) * 180 / Math.PI;
  const a0 = C.a0 || 0; const t = Math.min(1, Math.max(0, (th - a0) / (C.a1 - a0))); return t * t * (3 - 2 * t); }
