// CPU 蒙皮 + C2 修正形状（glb morph targets，稀疏）：skinAll 之前把 Σ w_k·D_k 加到 POSITION（绑定空间，与 three 的 morphTargetsRelative 相同）
import { loadModel, skinAll, T } from './rig.mjs';
import { corrWeights } from './c2-corr.mjs';
export { T };
const CT = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function readAcc(g, i) { const a = g.json.accessors[i]; const k = { SCALAR: 1, VEC3: 3 }[a.type]; const out = new Float64Array(a.count * k);
  const rv = (bvI, ct, n, kk, off = 0) => { const v = g.views[bvI]; const A = new CT[ct](v.buffer.slice(v.byteOffset + off, v.byteOffset + off + n * kk * CT[ct].BYTES_PER_ELEMENT)); return A; };
  if (a.bufferView != null) { const A = rv(a.bufferView, a.componentType, a.count, k, a.byteOffset || 0); for (let j = 0; j < out.length; j++) out[j] = A[j]; }
  if (a.sparse) { const s = a.sparse; const I = rv(s.indices.bufferView, s.indices.componentType, s.count, 1, s.indices.byteOffset || 0), V = rv(s.values.bufferView, a.componentType, s.count, k, s.values.byteOffset || 0);
    for (let j = 0; j < s.count; j++) for (let c = 0; c < k; c++) out[I[j] * k + c] = V[j * k + c]; }
  return out; }
export async function loadModelC(file) { const M = await loadModel(file); const cfg = M.g.json.extras?.jointFix?.corr; M.corr = null;
  if (cfg) { const pr = M.g.json.meshes[0].primitives[cfg.prim]; M.corr = { cfg, D: pr.targets.map(t => readAcc(M.g, t.POSITION)) }; }
  return M; }
export function corrW(M, L) { const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; return corrWeights(M.corr.cfg, Q); }
export function skinAllC(M, L, pel, opts = {}) {
  if (!M.corr || opts.noCorr) return skinAll(M, L, pel, opts);
  const w = corrW(M, L); const p = M.P[M.corr.cfg.prim]; const base = p.pos.arr; let arr = base;
  if (w.some(x => x)) { arr = Float64Array.from(base); w.forEach((wk, k) => { if (!wk) return; const D = M.corr.D[k]; for (let j = 0; j < arr.length; j++) arr[j] += wk * D[j]; }); }
  p.pos.arr = arr; try { const r = skinAll(M, L, pel, opts); r.corrW = w; return r; } finally { p.pos.arr = base; }
}
