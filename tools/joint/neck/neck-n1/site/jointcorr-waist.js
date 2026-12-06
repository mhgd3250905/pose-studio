// W2 腰部修正层 corrW（2026-12-05，独立文件；node / 浏览器共用，与 CPU 扫描同一函数，不依赖其他 jointcorr*）
// 驱动量 Θ = Σ g_b · α_b：脊柱各骨（spineLower / spineUpper / torso，局部旋转，父骨 = 骨盆 / 下脊 / 上脊）的旋转角 α = 2·atan2(|q.xyz|, |q.w|)（°，0..180），
//   按骨对腰区衬衫的影响加权（cfg.sides[*].g）；可选 h0：只计超出 h0 的部分 g·max(0, α − h0)（大腿深屈时下摆被大腿挤皱，W1 的平滑没有外观收益）。屈、伸、侧屈、扭转都计入（W1 的自折在这几个方向都出现，无一致方向性）。
// 权重 = tent(th, Θ)[ti] × gain：分段线性、连续，Θ ≤ th[0] 时为 0（站姿脊柱为单位旋转 → Θ = 0 → 权重 0，模型逐位等于 W1）；超出末结点夹在末结点。
//   不看姿势名、不查表、无开关。
// cfg = { th:[θ0, θ1, …], sides:{spineLower:{src:'spineLower', g:1}, …}, targets:[{ti, gain?, name}] }
export function spineTheta(cfg, Q) { let th = 0;
  for (const S of Object.values(cfg.sides)) { const q = Q[S.src] || [0, 0, 0, 1]; const v = Math.hypot(q[0], q[1], q[2]); th += (S.g ?? 1) * Math.max(0, 2 * Math.atan2(v, Math.abs(q[3])) * 180 / Math.PI - (S.h0 || 0)); }
  return th; }
const tentW = (G, v) => { const n = G.length; const out = new Array(n).fill(0); if (v <= G[0]) { out[0] = 1; return out; } if (v >= G[n - 1]) { out[n - 1] = 1; return out; }
  for (let i = 0; i < n - 1; i++) if (v <= G[i + 1]) { const t = (v - G[i]) / (G[i + 1] - G[i]); out[i] = 1 - t; out[i + 1] = t; return out; } out[n - 1] = 1; return out; };
export function corrWeightsW(cfg, Q) { const t = tentW(cfg.th, spineTheta(cfg, Q)); return cfg.targets.map(T => t[T.ti] * (T.gain ?? 1)); }
