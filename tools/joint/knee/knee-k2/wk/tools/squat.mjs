// 深蹲接触补扫（只测量）：屈髋 h × 屈膝 f（两腿同姿、小腿不扭），每侧量 脚（鞋 prim5–7 + 袜 prim3 + 裤腿下段：静止离膝枢轴向下 > 15 cm）
//   与 大腿后侧/臀部（裤子 prim2 中静止高于膝枢轴 12 cm 的部分）的接触：
//   X = 两组之间的三角形相交对数（Xshoe = 其中鞋/袜参与的，Xcalf = 裤腿下段×大腿/臀部）；gap = 鞋跟（鞋顶点，静止 y < 8 cm 且在踝后）到大腿/臀部裤面的最近距离（cm，穿入时按最近面顶点法向取负 = 穿入深度）；
//   gapAll = 整只鞋+袜到大腿/臀部的最近距离。node tools/squat.mjs <glb> <out.json>
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [MF, OF] = process.argv.slice(2); const M = await loadModel(MF);
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const PR = [2, 3, 5, 6, 7]; const res = {};
const SIDES = { left: 1, right: -1 };
function groups(s) { const sg = SIDES[s]; const K = M.restW[s + 'Shin'], F = M.restW[s + 'Foot']; const G = [];
  for (const pi of PR) { const p = M.P[pi]; const g = new Int8Array(p.pos.n);
    for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg <= 0) continue;
      if (pi === 2) { if (y > K.y + 0.12) g[i] = 2; else if (y < K.y - 0.15) g[i] = 1; } else { g[i] = (y < 0.08 && z < F.z - 0.02 && pi !== 3) ? 3 : 1; } } G.push(g); } return G; }
const GR = { left: groups('left'), right: groups('right') };
function vnorm(X, ix, n) { const N = new Float64Array(n * 3); for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2];
  const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const nn = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
  for (const k of [a, b, c]) for (let j = 0; j < 3; j++) N[3*k+j] += nn[j]; } return N; }
for (const h of [90, 110, 130]) for (const f of [90, 120, 135, 150]) { const id = `S-h${h}-k${f}`;
  const L = { leftThigh: qE(-h, 0, 0), rightThigh: qE(-h, 0, 0), leftShin: qE(f, 0, 0), rightShin: qE(f, 0, 0) };
  const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: PR }); const r = { A: { hip: h, knee: f } };
  const NP = vnorm(out[2], M.P[2].idx.arr, M.P[2].pos.n);
  for (const s of ['left', 'right']) { const G = GR[s];
    // 三角形：只取两组的三角形（三个顶点同组）
    const meshes = PR.map((pi, k) => { const I = M.P[pi].idx.arr, ix = []; for (let t = 0; t < I.length; t += 3) { const g0 = G[k][I[t]]; if (g0 && G[k][I[t+1]] && G[k][I[t+2]]) ix.push(I[t], I[t+1], I[t+2]); } return { X: out[pi], ix: Uint32Array.from(ix), Wd: Int32Array.from({ length: M.P[pi].pos.n }, (_, i) => i + 1e6 * k), k }; });
    const c = new T.Vector3().setFromMatrixPosition(W[s + 'Shin']).toArray(); const ci = countIsect(meshes, c, 0.7);
    const grpOf = (A) => { const m = meshes[A.m ?? A.mi ?? 0]; const k = m.k; return G[k][m.ix[A.t]] === 2 ? 2 : 1; };
    let X = 0, Xs = 0; for (const [A, B] of ci.hitPairs) { if (grpOf(A) !== grpOf(B)) { X++; if (A.mi > 0 || B.mi > 0) Xs++; } }
    // 最近距离
    const P2 = out[2], th = []; for (let i = 0; i < M.P[2].pos.n; i++) if (G[0][i] === 2) th.push(i);
    // 空间哈希（4 cm 格）找 12 cm 内最近大腿/臀部顶点；更远记 > 12
    const H = new Map(), cs = 0.04, key = (x, y, z) => `${Math.floor(x / cs)},${Math.floor(y / cs)},${Math.floor(z / cs)}`;
    for (const j of th) { const kk = key(P2[3*j], P2[3*j+1], P2[3*j+2]); const L2 = H.get(kk); if (L2) L2.push(j); else H.set(kk, [j]); }
    let gap = 0.12, gapAll = 0.12;
    for (let k = 1; k < PR.length; k++) { const Xo = out[PR[k]]; for (let i = 0; i < M.P[PR[k]].pos.n; i++) { const g = G[k][i]; if (!g) continue; const x = Xo[3*i], y = Xo[3*i+1], z = Xo[3*i+2];
        let best = 1e9, bj = -1; const fx = Math.floor(x / cs), fy = Math.floor(y / cs), fz = Math.floor(z / cs);
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let c2 = -3; c2 <= 3; c2++) { const L2 = H.get(`${fx+a},${fy+b},${fz+c2}`); if (!L2) continue; for (const j of L2) { const d = (x-P2[3*j])**2 + (y-P2[3*j+1])**2 + (z-P2[3*j+2])**2; if (d < best) { best = d; bj = j; } } }
        if (bj < 0) continue; let d = Math.sqrt(best); if (d > 0.12) continue; const nl = Math.hypot(NP[3*bj], NP[3*bj+1], NP[3*bj+2]) || 1; const sd = ((x-P2[3*bj])*NP[3*bj] + (y-P2[3*bj+1])*NP[3*bj+1] + (z-P2[3*bj+2])*NP[3*bj+2]) / nl; if (sd < 0 && d < 0.05) d = sd;
        gapAll = Math.min(gapAll, d); if (g === 3) gap = Math.min(gap, d); } }
    r[s[0].toUpperCase()] = { X, Xshoe: Xs, Xcalf: X - Xs, raw: ci.pairs, heelGapCm: +(gap * 100).toFixed(2), footGapCm: +(gapAll * 100).toFixed(2) }; }
  res[id] = r; console.log(id, JSON.stringify(r.L), JSON.stringify(r.R)); }
fs.writeFileSync(OF, JSON.stringify(res, null, 1));
