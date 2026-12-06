// ascan HOOK：每姿势 = 结点目标（g + 压缩区松弛）精确施加；RX = 松弛参数 JSON；G = 增益
import { loadPair, diffMask } from '../lib/sptarget.mjs';
import { combo } from '../lib/sprelax.mjs';
import { nodeTarget } from '../lib/spnode.mjs';
const G = +(process.env.G ?? 0.75); const RX = process.env.RX ? JSON.parse(process.env.RX) : null;
let P, CB, m;
export async function init(M) { P = await loadPair(M.file, `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`); CB = combo(P.M6);
  m = { 1: diffMask(P, 1, x => x[1] < 1.12), 2: diffMask(P, 2, x => x[1] < 1.12) }; }
export function pre(M, L, Pz) { if (Pz.id === 'REST') return null; const Lc = {}; for (const [k, q] of Object.entries(L)) if (q?.isQuaternion) Lc[k] = q.clone();
  const R = RX ? { c: [0, 1.0, 0.05], cr: 0.3, ...RX } : null; const r = nodeTarget(P, CB, Lc, Pz.p || [0, 0.9633, 0.0082], m, G, R); if (r.st) console.error(Pz.id, JSON.stringify(r.st), 'res', r.res);
  const saved = []; for (const pi of [1, 2]) { const p = M.P[pi]; const b = p.pos.arr, a = Float64Array.from(b); for (let j = 0; j < a.length; j++) a[j] += r.D[pi][j]; p.pos.arr = a; saved.push([p, b]); }
  return () => { for (const [p, b] of saved) p.pos.arr = b; }; }
