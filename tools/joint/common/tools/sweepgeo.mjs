// 几何扫描：node sweepgeo.mjs <model.glb> <poses.json> <out.json> <mode: none|dm> [params.json]
// 每个姿势：CPU 蒙皮（LBS/DQS/辅助骨，与页面同算法）→（mode=dm）关节区 Delta Mush（与页面 deltamush.js 同一代码）
// → 髋区（裤）/ 左右肩区（上衣）统计：自相交三角形对数（isect）与折叠边数（fold：相邻面法线夹角 >120°，静止 <60°）
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
import { dmSetup, dmApply } from './deltamush.mjs';
import { dmMask, DM_DEFAULT } from './dmmask.mjs';
import { ctSetup, ctApply, CT_DEFAULT } from './jointcontact.mjs';
const [mf, pf, of, mode = 'none', prmF] = process.argv.slice(2);
const PRM = { ...DM_DEFAULT, ...(prmF ? JSON.parse(fs.readFileSync(prmF, 'utf8')) : {}) };
const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const PR = [1, 2]; const Wd = {}, DM = {}, EDG = {}; const CTP = [0, 1, 2]; let CT = null;
if (mode.includes('ct')) { const cp = structuredClone(CT_DEFAULT); if (PRM.ct) for (const k in PRM.ct) Object.assign(cp[k], PRM.ct[k]); CT = ctSetup({ meshes: CTP.map(pi => ({ rest: M.P[pi].X, skinIndex: M.P[pi].J.arr, skinWeight: M.P[pi].W.arr, n: M.P[pi].pos.n, layerId: pi })), bones: M.R.names, bonePos: n => M.restW[n].toArray(), params: cp }); console.log('ct', JSON.stringify(CT.stats)); }
for (const pi of PR) { const p = M.P[pi]; Wd[pi] = weld(p.X, p.pos.n);
  // 内部边（焊接后两面共享）→ 折叠统计
  const ix = p.idx.arr, E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[pi][ix[t + e]], b = Wd[pi][ix[t + (e + 1) % 3]]; const k = a < b ? a * 1e6 + b : b * 1e6 + a; const L = E.get(k); if (L) L.push(t); else E.set(k, [t]); }
  EDG[pi] = [...E.values()].filter(L => L.length === 2);
  if (mode.includes('dm')) { const mask = p.dmMask || dmMask(M, p, PRM); DM[pi] = dmSetup({ rest: p.X, index: ix, mask, iters: PRM.iters, lambda: PRM.lambda }); } }
const fn = (X, ix, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
function folds(pi, X, c, r) { const p = M.P[pi], ix = p.idx.arr; let k = 0; for (const [t1, t2] of EDG[pi]) { const a = ix[t1]; if (Math.hypot(X[3*a]-c[0], X[3*a+1]-c[1], X[3*a+2]-c[2]) > r) continue;
  const n1 = fn(X, ix, t1), n2 = fn(X, ix, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(p.X, ix, t1), m2 = fn(p.X, ix, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; k++; } return k; }
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {};
const t0 = Date.now();
for (const P of poses) { if (res[P.id]) continue; if (Date.now() - t0 > 90000) break;
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: CT ? CTP : PR });
  if (CT) { const m12 = nm => { const e = W[nm].clone().multiply(new T.Matrix4().makeTranslation(M.restW[nm].clone().negate())).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]]; }; const fr = CT.J.map(j => ({ c: m12(j.child), p: m12(j.parent) }));
    const D = CTP.map(pi => new Float64Array(out[pi].length)); ctApply(CT, fr, CTP.map(pi => out[pi]), D); CTP.forEach((pi, k) => { for (let i = 0; i < D[k].length; i++) out[pi][i] += D[k][i]; }); }
  if (mode.includes('dm')) for (const pi of PR) { const d = new Float64Array(out[pi].length); dmApply(DM[pi], out[pi], d, null); for (let i = 0; i < d.length; i++) out[pi][i] += d[i]; }
  const r = {};
  const regs = []; if (P.regions.includes('hipL')) regs.push(['hip', new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(), 0.34, 2]);
  if (P.regions.includes('shL')) { regs.push(['shL', new T.Vector3().setFromMatrixPosition(W.leftUpperArm).toArray(), 0.22, 1]); regs.push(['shR', new T.Vector3().setFromMatrixPosition(W.rightUpperArm).toArray(), 0.22, 1]); }
  for (const [reg, c, rad, mesh] of regs) { r[reg] = countIsect([{ X: out[mesh], ix: M.P[mesh].idx.arr, Wd: Wd[mesh] }], c, rad).pairs; r[reg + 'F'] = folds(mesh, out[mesh], c, rad); }
  res[P.id] = r; }
fs.writeFileSync(of, JSON.stringify(res)); console.log(Object.keys(res).length, '/', poses.length, 'done', (Date.now() - t0) / 1000, 's');
