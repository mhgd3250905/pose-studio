// 关节折缝接触（r2，CPU 参考实现；jointfix.js 里 shader/CPU 同算法）
// 每个关节（左右髋、左右肩）：父段「离开子骨的方向」u = -(父骨旋转 · 子骨静止方向)，子骨方向 a = 子骨旋转 · 子骨静止方向，
// 两者的角平分面（过关节枢轴，法线 n = normalize(a - u) 指向子侧）就是两侧表面在折缝里的接触面。
// 每个顶点带 (w, s)：w = 该关节接触份额（离枢轴距离衰减 × 不属于另一条肢体），s = 子侧份额（0 = 父侧，1 = 子侧，过渡带连续）。
// 子侧顶点 d = (p-H)·n 不得 < 0、父侧不得 > 0：用平滑 max（宽 k）把越过平分面的部分收回到面上 → 两侧不再互穿、折缝是一条干净的接触线。
// 只在折缝一侧（m = normalize(a + u) 方向的扇区）、且折角 φ 大于阈值时起作用（φ 连续渐入）。法线按位移场的雅可比修正。
import { T } from './rig.mjs';
export const JC_DEFAULT = { k: 0.010, phi: [25, 55], sector: [-0.15, 0.35], sideBand: 0.2 };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// smooth max（多项式），≥ max(a,b)
export const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
export function jointFrames(M, W, joints) {
  return joints.map(J => { const Rp = new T.Quaternion().setFromRotationMatrix(W[J.parent]), Rc = new T.Quaternion().setFromRotationMatrix(W[J.child]);
    const ar = M.restW[J.tip].clone().sub(M.restW[J.child]).normalize();
    const a = ar.clone().applyQuaternion(Rc), u = ar.clone().applyQuaternion(Rp).negate();
    const H = new T.Vector3().setFromMatrixPosition(W[J.child]);
    const phi = Math.acos(Math.max(-1, Math.min(1, a.dot(u.clone().negate())))) * 180 / Math.PI;
    const n = a.clone().sub(u); const nl = n.length(); n.divideScalar(nl || 1); const m = a.clone().add(u); const ml = m.length(); m.divideScalar(ml || 1);
    return { H, n, m, phi, ok: nl > 1e-6 && ml > 1e-6 }; });
}
// pos: Float64Array posed; jc: Float32Array 4*n（joint pair 0: x=w,y=s；pair 1: z=w,w=s）; F: 两个关节的 frame
export function applyContact(pos, jc, F, P = JC_DEFAULT, stat) {
  const n = pos.length / 3; const ramp = F.map(f => f.ok ? sstep(P.phi[0], P.phi[1], f.phi) : 0);
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    const w = jc[4 * i + 2 * j]; if (!(w > 0) || !(ramp[j] > 0)) continue; const s = jc[4 * i + 2 * j + 1]; const f = F[j];
    const rx = pos[3 * i] - f.H.x, ry = pos[3 * i + 1] - f.H.y, rz = pos[3 * i + 2] - f.H.z; const rl = Math.hypot(rx, ry, rz) || 1;
    const sec = sstep(P.sector[0], P.sector[1], (rx * f.m.x + ry * f.m.y + rz * f.m.z) / rl); const amt = w * sec * ramp[j]; if (!(amt > 0)) continue;
    const d = rx * f.n.x + ry * f.n.y + rz * f.n.z; let dd = 0;
    const sc = sstep(0.5, 0.5 + P.sideBand, s), sp = sstep(0.5, 0.5 + P.sideBand, 1 - s);
    if (sc > 0) dd += (smax(d, 0, P.k) - d) * sc; if (sp > 0) dd += (-smax(-d, 0, P.k) - d) * sp;
    dd *= amt; if (dd === 0) continue;
    pos[3 * i] += dd * f.n.x; pos[3 * i + 1] += dd * f.n.y; pos[3 * i + 2] += dd * f.n.z; if (stat) { stat.moved++; stat.max = Math.max(stat.max, Math.abs(dd)); }
  }
}
