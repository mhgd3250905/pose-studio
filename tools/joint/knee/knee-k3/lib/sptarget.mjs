// spine-f1 修正目标：同拓扑 V5 的蒙皮权重（按骨名映射到 v6j 骨），作用在 v6j 当前绑定位置（含该姿势下已激活的其他 morph，如 corrW）上 = 目标姿势形状 y5；
//   求绑定空间增量 D 使 v6j 实际蒙皮（LBS/DQS 混合 + 其他 morph）(x_m + D) = y5（定点迭代，雅可比用 v6j 按顶点 LBS 线性部分）。
// 只对 mask 内顶点求解；其他顶点 D = 0。
import { loadModel, skinAll, boneWorld, drive, skinMats, T } from './rig.mjs';
export async function loadPair(f6, f5) { const M6 = await loadModel(f6), M5 = await loadModel(f6), V5 = await loadModel(f5);
  const map = V5.R.names.map(n => { const k = M6.R.names.indexOf(n); if (k < 0) throw Error('V5 骨 ' + n + ' 不在 v6j'); return k; });
  for (const pi of [0, 1, 2, 3, 4]) { const p = M5.P[pi], q = V5.P[pi]; const J = new (p.J.arr.constructor)(p.J.arr.length); for (let j = 0; j < J.length; j++) J[j] = map[q.J.arr[j]];
    p.J = { ...p.J, arr: J }; p.W = { ...p.W, arr: Float32Array.from(q.W.arr) }; p.dqs = null; }
  M5.dqsMask = null; return { M6, M5, V5 }; }
const cloneL = L => { const o = {}; for (const [k, q] of Object.entries(L)) if (q && q.isQuaternion) o[k] = q.clone(); return o; };
// 线性部分 A = Σ w S_b[:3,:3]（v6j 权重）→ 逆
function linInv(M, S, p, i) { const m = new Array(9).fill(0); for (let c = 0; c < 4; c++) { const w = p.W.arr[4 * i + c]; if (!w) continue; const e = S[p.J.arr[4 * i + c]].elements; m[0] += w * e[0]; m[1] += w * e[1]; m[2] += w * e[2]; m[3] += w * e[4]; m[4] += w * e[5]; m[5] += w * e[6]; m[6] += w * e[8]; m[7] += w * e[9]; m[8] += w * e[10]; }
  return new T.Matrix3().fromArray(m).invert(); } // fromArray 列主序：m[0..2] = 第一列
export function solveD(P, L, pelvis, masks, { it = 4, target = null } = {}) { const { M6, M5 } = P; const prims = Object.keys(masks).map(Number);
  const y5 = target || skinAll(M5, cloneL(L), pelvis, { mask: null, prims }).out; // target：给定姿势空间目标（每图元全长数组）时代替 V5 形状
  const L6 = cloneL(L); drive(M6, L6); delete L6.__waPhi; const W = boneWorld(M6, L6, pelvis); const S = M6.R.names.map((n, b) => W[n].clone().multiply(M6.ibm[b]));
  const D = {}; for (const pi of prims) D[pi] = new Float64Array(M6.P[pi].pos.n * 3); const base = {}; for (const pi of prims) base[pi] = M6.P[pi].pos.arr;
  const Ainv = {}; for (const pi of prims) { const p = M6.P[pi]; Ainv[pi] = new Map(); for (const i of masks[pi]) Ainv[pi].set(i, linInv(M6, S, p, i)); }
  let res = 0; const v = new T.Vector3();
  for (let k = 0; k <= it; k++) { for (const pi of prims) { const b = base[pi], a = Float64Array.from(b); for (let j = 0; j < a.length; j++) a[j] += D[pi][j]; M6.P[pi].pos.arr = a; }
    let cur; try { cur = skinAll(M6, cloneL(L), pelvis, { mask: M6.dqsMask, prims }).out; } finally { for (const pi of prims) M6.P[pi].pos.arr = base[pi]; }
    res = 0; for (const pi of prims) for (const i of masks[pi]) { const ex = y5[pi][3*i] - cur[pi][3*i], ey = y5[pi][3*i+1] - cur[pi][3*i+1], ez = y5[pi][3*i+2] - cur[pi][3*i+2]; res = Math.max(res, Math.hypot(ex, ey, ez)); if (k === it) continue;
      v.set(ex, ey, ez).applyMatrix3(Ainv[pi].get(i)); D[pi][3*i] += v.x; D[pi][3*i+1] += v.y; D[pi][3*i+2] += v.z; } }
  return { D, res, y5 }; }
// 有效权重差掩码：v6j 与 V5 权重在给定骨组上不同（|Δ|>tol）的顶点
export function diffMask(P, pi, pred, tol = 1e-3) { const { M6, M5 } = P; const p6 = M6.P[pi], p5 = M5.P[pi]; const out = [];
  const eff = (M, p, i) => { const e = {}; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (!w) continue; const n = M.R.names[p.J.arr[4*i+c]]; const g = n === 'spineLower' ? 'L' : n === 'spineUpper' ? 'U' : (n === 'neck' || n === 'head') ? 'N' : /pelvis|Thigh|Hip|Shin|Foot|Patella/.test(n) ? 'P' : 'T'; e[g] = (e[g] || 0) + w; } return e; };
  for (let i = 0; i < p6.pos.n; i++) { const x = p6.X.subarray(3*i, 3*i+3); if (!pred(x)) continue; const a = eff(M6, p6, i), b = eff(M5, p5, i); let d = 0; for (const g of ['P','L','U','T','N']) d += Math.abs((a[g]||0) - (b[g]||0)); if (d > tol) out.push(i); }
  return out; }
