// 姿势蒙皮 + 页面法线 + 每顶点线性映射（LBS/DQS 混合的线性部分），供 posen.mjs 与 sa-corr.mjs 共用（同 shoulder-s3 raster.mjs 的法线算法）
import { skinAll, skinMats, T } from './rig.mjs'; import { acc } from './glb.mjs';
import { corrWeights, corrWeightsE } from '../site/jointcorr.js'; import { corrWeightsK } from '../site/jointcorr-knee.js'; import { corrWeightsA } from '../site/jointcorr-hipabd.js'; import { corrWeightsS } from '../site/jointcorr-shoulder.js'; import { corrWeightsS3, corrWeightsP } from '../site/jointcorr-scap.js'; import { corrWeightsW } from '../site/jointcorr-waist.js';
export const GR = [['corr', corrWeights], ['corrE', corrWeightsE], ['corrK', corrWeightsK], ['corrA', corrWeightsA], ['corrS', corrWeightsS], ['corrS3', corrWeightsS3], ['corrP', corrWeightsP], ['corrW', corrWeightsW], ['corrHS', corrWeights], ['corrSA', corrWeightsS], ['corrSF', corrWeightsS]];
export function readS(g, ai) { const a = g.json.accessors[ai]; const o = new Float64Array(a.count * 3); if (a.bufferView != null) o.set(acc(g, ai).arr); if (a.sparse) { const s = a.sparse; const iv = g.views[s.indices.bufferView], vv = g.views[s.values.bufferView];
  const I = new Uint32Array(iv.buffer.slice(iv.byteOffset, iv.byteOffset + 4 * s.count)), V = new Float32Array(vv.buffer.slice(vv.byteOffset, vv.byteOffset + 12 * s.count)); for (let j = 0; j < s.count; j++) for (let c = 0; c < 3; c++) o[3 * I[j] + c] += V[3 * j + c]; } return o; }
// → { F (f32 全图元位置), PN (f32 页面法线), NB (按图元：底法线 + 活跃 NORMAL 增量，绑定空间), E (按图元：Float64Array n×9 线性映射，行主 [m00 m01 m02; …] 作用于列向量), off }
export function poseFull(M, L, PEL, { prims = null, needE = false, skip = [] } = {}) { const g = M.g; const jf = M.jf; const Q = {}; for (const [k, q] of Object.entries(L)) if (q && q.isQuaternion) Q[k] = [q.x, q.y, q.z, q.w];
  const A = skinAll(M, L, PEL, { mask: M.dqsMask }); const S = skinMats(M, A.W, null);
  const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const n = M.P.reduce((a, p) => a + p.pos.n, 0); const F = new Float32Array(n * 3), PN = new Float32Array(n * 3); const NBo = {}, Eo = {}; const off = []; let o0 = 0;
  for (const p of M.P) { const pi = p.pi; off.push(o0); const pr = g.json.meshes[0].primitives[pi]; const NB = Float64Array.from(acc(g, pr.attributes.NORMAL).arr);
    for (const [k, fn] of GR) { const C = jf?.[k]; if (!C || skip.includes(k)) continue; const ps = C.prims || [C.prim]; if (!ps.includes(pi)) continue; const w = fn(C, Q); w.forEach((wk, j) => { if (!wk) return; const t = pr.targets[(C.offset || 0) + j]; if (t?.NORMAL == null) return; const D = readS(g, t.NORMAL); for (let q = 0; q < NB.length; q++) NB[q] += wk * D[q]; }); }
    const nn = p.pos.n; const keepE = needE && (!prims || prims.includes(pi)); const EE = keepE ? new Float64Array(nn * 9) : null;
    for (let i = 0; i < nn; i++) { const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
      const k = M.dqsMask ? M.dqsMask(pi, i) : 0; if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const q = Sq[p.J.arr[4*i+cc]]; sc = q.s; if (!ref) ref = q.q; const sg = (ref.x*q.q.x+ref.y*q.q.y+ref.z*q.q.z+ref.w*q.q.w) < 0 ? -w : w; b[0] += sg*q.q.x; b[1] += sg*q.q.y; b[2] += sg*q.q.z; b[3] += sg*q.q.w; }
        const l2 = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l2, b[1]/l2, b[2]/l2, b[3]/l2)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]]; for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
      // e 是 three Matrix3 列主数组（fromArray）：v' = [e0 e3 e6; e1 e4 e7; e2 e5 e8] v
      const v = new T.Vector3(NB[3*i], NB[3*i+1], NB[3*i+2]).applyMatrix3(new T.Matrix3().fromArray(e)).normalize(); PN[3*(o0+i)] = v.x; PN[3*(o0+i)+1] = v.y; PN[3*(o0+i)+2] = v.z;
      if (EE) for (let j = 0; j < 9; j++) EE[9*i+j] = e[j]; }
    F.set(A.out[pi], o0 * 3); NBo[pi] = NB; if (EE) Eo[pi] = EE; o0 += nn; }
  return { F, PN, NB: NBo, E: Eo, off, Q }; }
export function inv3cm(e) { // 列主 3×3 求逆，返回列主
  const m = new T.Matrix3().fromArray(e); return m.invert().toArray(); }
export function mulcm(e, v) { return [e[0]*v[0] + e[3]*v[1] + e[6]*v[2], e[1]*v[0] + e[4]*v[1] + e[7]*v[2], e[2]*v[0] + e[5]*v[1] + e[8]*v[2]]; }
