// spine-f1 结点目标（带压缩区松弛）：Y = 现形状 + g·(V5 − 现形状) → 可动区松弛（lib/sprelax.mjs）→ 求绑定空间 D（lib/sptarget.mjs solveD target 模式）
import { skinAll, T } from './rig.mjs';
import { solveD } from './sptarget.mjs';
import { relax } from './sprelax.mjs';
import { sstep } from './c2-lib.mjs';
import { guard, guardIsect } from './spguard.mjs';
const cloneL = L => { const o = {}; for (const [k, q] of Object.entries(L)) if (q && q.isQuaternion) o[k] = q.clone(); return o; };
// 可动区 = 权重差掩码顶点（及与之同位焊接的顶点）× 静止 y 带门（smooth）
export function movableOf(P, CB, masks, band) { const { M6 } = P; const mv = new Float64Array(CB.n); const inM = new Uint8Array(CB.n);
  for (const pi of CB.prims) for (const i of (masks[pi] || [])) inM[CB.off[pi] + i] = 1;
  const wm = new Uint8Array(CB.tp.nw); for (let i = 0; i < CB.n; i++) if (inM[i]) wm[CB.tp.Wd[i]] = 1;
  for (let i = 0; i < CB.n; i++) { if (!wm[CB.tp.Wd[i]]) continue; const y = CB.p.X[3*i+1]; mv[i] = sstep((y - band[0]) / band[1]) * (1 - sstep((y - band[2]) / band[3])); }
  return mv; }
export function nodeTarget(P, CB, L, pel, masks, g, R, GU) { const { M6, M5 } = P; const prims = CB.prims;
  const cur0 = skinAll(M6, cloneL(L), pel, { mask: M6.dqsMask, prims }).out, y5 = skinAll(M5, cloneL(L), pel, { mask: null, prims }).out;
  const Y0 = new Float64Array(CB.n * 3); for (const pi of prims) { const o = CB.off[pi] * 3, a = cur0[pi], b = y5[pi]; Y0.set(a, o); for (const i of (masks[pi] || [])) for (let k = 0; k < 3; k++) Y0[o + 3*i+k] = a[3*i+k] + g * (b[3*i+k] - a[3*i+k]); } // V5 份额只给权重差掩码顶点（其余 = 现形状，含 DQS）
  let rD = null, st = null; if (R) { const mv = movableOf(P, CB, masks, R.band); const r = relax(CB, Y0, mv, R); rD = r.D; st = r.st; }
  let gst = null; if (GU) { const Yc = new Float64Array(CB.n * 3); for (let j = 0; j < Yc.length; j++) Yc[j] = Y0[j] + (rD ? rD[j] : 0); const mv = movableOf(P, CB, masks, GU.band); gst = GU.mode === 'isect' ? guardIsect(CB, Yc, mv, GU) : guard(CB, Yc, mv, GU);
    if (!rD) rD = new Float64Array(CB.n * 3); for (let j = 0; j < Yc.length; j++) rD[j] = Yc[j] - Y0[j]; st = { ...(st || {}), guard: gst }; } // f1j：衬衫在裤外守护（GU 缺省时与 f1h 逐位相同）
  const target = {}, m2 = {}; for (const pi of prims) { const o = CB.off[pi], n = M6.P[pi].pos.n; const t = new Float64Array(n * 3); const set = new Set(masks[pi] || []);
    for (let i = 0; i < n; i++) { let moved = false; for (let k = 0; k < 3; k++) { t[3*i+k] = Y0[3*(o+i)+k] + (rD ? rD[3*(o+i)+k] : 0); if (Math.abs(t[3*i+k] - cur0[pi][3*i+k]) > 1e-7) moved = true; } if (moved) set.add(i); }
    target[pi] = t; m2[pi] = [...set].sort((a, b) => a - b); }
  const r = solveD(P, L, pel, m2, { it: 5, target }); return { D: r.D, res: r.res, masks: m2, st, target, cur0 }; }
