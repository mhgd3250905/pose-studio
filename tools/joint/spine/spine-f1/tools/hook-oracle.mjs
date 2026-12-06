// ascan HOOK：每姿势精确求 D（V5 权重目标）加到绑定位置；GRP=1,2 选组（1 腰 mask，2 胸 mask）
const GAIN = +(process.env.GAIN || 1);
const G1 = +(process.env.GAIN1 ?? GAIN), G2 = +(process.env.GAIN2 ?? GAIN);
import { loadPair, solveD, diffMask } from '../lib/sptarget.mjs';
import { T } from '../lib/rig.mjs';
let P, m;
export async function init(M) { P = await loadPair(M.file, `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`); const G = (process.env.GRP || '1,2').split(',');
  m = { 1: [], 2: [] }; if (G.includes('1')) { m[1].push(...diffMask(P, 1, x => x[1] < 1.12)); m[2].push(...diffMask(P, 2, x => x[1] < 1.12)); } if (G.includes('2')) m[1].push(...diffMask(P, 1, x => x[1] > 1.1 && x[1] < 1.39)); }
export function pre(M, L, Pz) { if (Pz.id === 'REST') return null; const Lc = {}; for (const [k, q] of Object.entries(L)) if (q?.isQuaternion) Lc[k] = q.clone(); const r = solveD(P, Lc, Pz.p || [0, 0.9633, 0.0082], m); const saved = [];
  for (const pi of [1, 2]) { if (!m[pi].length) continue; const p = M.P[pi]; const b = p.pos.arr, a = Float64Array.from(b); for (let j = 0; j < a.length; j++) a[j] += (pi === 1 ? G1 : G2) * r.D[pi][j]; p.pos.arr = a; saved.push([p, b]); }
  return () => { for (const [p, b] of saved) p.pos.arr = b; }; }
