// 开哥交叉姿势：上衣/皮肤 右侧躯干背/腋后区 新增折边（姿势后相邻面法线夹角 > A°，静止 < 25°）计数与位置
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; WA.on = true; WA.mode = 'sepa';
const [F, AA] = process.argv.slice(2); const A = +(AA || 50); const M = await loadModel(F); const code = JSON.parse(fs.readFileSync('../audit-a1/out/pose-crossarm-raw.json', 'utf8').trim().split('\n').pop());
const L = {}; for (const [k, v] of Object.entries(code.q)) L[k] = new T.Quaternion(...v).normalize(); const { out: O } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] });
const fn = (X, ix, t) => { const a = ix[t], b = ix[t+1], c = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
for (const pi of [1, 0]) { const p = M.P[pi]; const tp = topo(p); const ix = tp.ix; const hits = [];
  for (const [t1, t2] of tp.edges) { const c = [0, 1, 2].map(k => (p.X[3*ix[t1]+k] + p.X[3*ix[t1+1]+k] + p.X[3*ix[t1+2]+k]) / 3); const BX = (process.env.BOX || "-0.26,-0.02,1.1,1.45,-9,9").split(",").map(Number); if (!(c[0] > BX[0] && c[0] < BX[1] && c[1] > BX[2] && c[1] < BX[3] && c[2] > BX[4] && c[2] < BX[5])) continue;
    const r1 = fn(p.X, ix, t1), r2 = fn(p.X, ix, t2); if (Math.acos(Math.min(1, r1[0]*r2[0]+r1[1]*r2[1]+r1[2]*r2[2])) * 180 / Math.PI > 25) continue;
    const n1 = fn(O[pi], ix, t1), n2 = fn(O[pi], ix, t2); const ang = Math.acos(Math.max(-1, Math.min(1, n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]))) * 180 / Math.PI; if (ang > A) hits.push([+ang.toFixed(0), c.map(x => +x.toFixed(3))]); }
  hits.sort((a, b) => b[0] - a[0]); console.log(`prim${pi} 折边>${A}° ${hits.length}`, JSON.stringify(hits.slice(0, 6))); }
