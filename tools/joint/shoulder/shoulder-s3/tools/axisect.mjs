// 腋后区相交：开哥交叉姿势，皮肤+上衣在中心 c、半径 r 内的非相邻三角形相交对（扣静止已相交）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { weld, countIsect } from '../lib/isect.mjs'; WA.on = true; WA.mode = 'sepa';
const [F, CC, RR] = process.argv.slice(2); const c = (CC || '-0.16,1.22,-0.03').split(',').map(Number), r = +(RR || 0.09);
const M = await loadModel(F); const code = JSON.parse(fs.readFileSync('../audit-a1/out/pose-crossarm-raw.json', 'utf8').trim().split('\n').pop());
for (const [nm, q] of [['REST', {}], ['kaige', code.q]]) { const L = {}; for (const [k, v] of Object.entries(q)) L[k] = new T.Quaternion(...v).normalize(); const { out: O } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] });
  // 用 REST 位置选区（静止位置在球内的三角形），姿势后测
  const meshes = [0, 1].map(pi => ({ X: O[pi], ix: M.P[pi].idx.arr, Wd: weld(M.P[pi].X, M.P[pi].pos.n) }));
  const res = countIsect(meshes, c, r); console.log(nm, 'pairs', res.pairs); }
