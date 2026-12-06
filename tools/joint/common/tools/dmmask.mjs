// 关节区 Delta Mush 作用范围（mask）：离髋/肩枢轴的距离衰减（静止位置），build 时写进模型 _DM 属性
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const DM_DEFAULT = { iters: 16, lambda: 0.5, hip: [0.20, 0.32], shoulder: [0.16, 0.26] };
export function dmMask(M, p, PRM = DM_DEFAULT) {
  const X = p.X, n = p.pos.n, out = new Float32Array(n);
  const piv = [['hip', M.restW.leftThigh], ['hip', M.restW.rightThigh], ['shoulder', M.restW.leftUpperArm], ['shoulder', M.restW.rightUpperArm]];
  for (let i = 0; i < n; i++) { let m = 0; for (const [k, H] of piv) { const d = Math.hypot(X[3*i]-H.x, X[3*i+1]-H.y, X[3*i+2]-H.z); m = Math.max(m, 1 - sstep(PRM[k][0], PRM[k][1], d)); } out[i] = m; }
  return out;
}
