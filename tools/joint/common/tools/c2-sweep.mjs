// r3 几何扫描：node sweep3.mjs <model.glb> <poses.json> <out.json> [filter: all|ds] [budgetSec]
// 髋区（裤）自相交拆成：local（两三角形静止距离 <5 cm：折缝里自己翻折/互穿 = 蒙皮缺陷）与 contact（静止距离 ≥5 cm：大腿碰大腿、大腿碰肚子 = 身体部位接触）
// fold：相邻面夹角 >120°（静止 <60°）的边数。肩区同 r2（上衣）。
import fs from 'node:fs';
import { loadModelC as loadModel, skinAllC as skinAll, T } from './c2-rig.mjs';
import { weld, countIsect } from './isect.mjs';
const [mf, pf, of, filt = 'all', bud = '100', part = '0/1'] = process.argv.slice(2); const [pk, pn] = part.split('/').map(Number);
const M = await loadModel(mf); let poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
if (filt === 'ds') poses = poses.filter(P => { const [f, a] = P.L; if (P.set === 'H1' || P.set === 'H2') return f % 30 === 0 && (a + 30) % 30 === 0; if (P.set === 'H3') { const [g, b] = P.R; return (f + g) % 90 === 0 && a !== 15; } return false; });
if (filt === 'hip') poses = poses.filter(P => P.set[0] === 'H'); poses = poses.filter((_, i) => i % pn === pk);
const PR = [1, 2]; const Wd = {}, EDG = {};
for (const pi of PR) { const p = M.P[pi]; Wd[pi] = weld(p.X, p.pos.n); const ix = p.idx.arr, E = new Map();
  for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[pi][ix[t + e]], b = Wd[pi][ix[t + (e + 1) % 3]]; const k = a < b ? a * 1e6 + b : b * 1e6 + a; const L = E.get(k); if (L) L.push(t); else E.set(k, [t]); }
  EDG[pi] = [...E.values()].filter(L => L.length === 2); }
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
function folds(pi, X, c, r) { const p = M.P[pi], ix = p.idx.arr; let k = 0; for (const [t1, t2] of EDG[pi]) { const a = ix[t1]; if (Math.hypot(X[3*a]-c[0], X[3*a+1]-c[1], X[3*a+2]-c[2]) > r) continue;
  const n1 = fn(X, ix, t1), n2 = fn(X, ix, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(p.X, ix, t1), m2 = fn(p.X, ix, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; k++; } return k; }
const cen = (X, ix, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {};
const t0 = Date.now(); const extra = M.extraDrive;
for (const P of poses) { if (res[P.id]) continue; if (Date.now() - t0 > +bud * 1000) break;
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: PR });
  const r = {}; const regs = [];
  if (P.set[0] === 'H') regs.push(['hip', new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(), 0.34, 2]);
  else { regs.push(['shL', new T.Vector3().setFromMatrixPosition(W.leftUpperArm).toArray(), 0.22, 1]); regs.push(['shR', new T.Vector3().setFromMatrixPosition(W.rightUpperArm).toArray(), 0.22, 1]); }
  for (const [reg, c, rad, mesh] of regs) { const ci = countIsect([{ X: out[mesh], ix: M.P[mesh].idx.arr, Wd: Wd[mesh] }], c, rad); let loc = 0;
    for (const [A, B] of ci.hitPairs) { const a = cen(M.P[mesh].X, M.P[mesh].idx.arr, A.t), b = cen(M.P[mesh].X, M.P[mesh].idx.arr, B.t); if (Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < 0.05) loc++; }
    r[reg] = ci.pairs; r[reg + 'L'] = loc; r[reg + 'F'] = folds(mesh, out[mesh], c, rad); }
  res[P.id] = r; }
fs.writeFileSync(of, JSON.stringify(res)); console.log(Object.keys(res).length, 'done', (Date.now() - t0) / 1000, 's');
