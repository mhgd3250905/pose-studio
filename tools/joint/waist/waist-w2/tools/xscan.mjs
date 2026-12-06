// 姿势集上的 衬衫×裤子 / 衬衫×皮肤(0/4) 相交对（与 xstat.mjs 同口径：中心 = 骨盆上 0.12 m、R 0.30，不同图元间）
// usage: node tools/xscan.mjs <glb> <poses.json> <out.json>  （续跑；TMAX 秒预算，每 5 个落盘）
import fs from 'node:fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs'; import { countIsect, weld } from '../lib/isect.mjs';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); const BUD = +(process.env.TMAX || 1e9) * 1000; let k = 0;
const ix = {}; for (const pi of [0, 1, 2, 4]) ix[pi] = M.P[pi].idx.arr;
for (const P of poses) { if (res[P.id]) continue; if (Date.now() - t0 > BUD) break;
  const L = {}; for (const [kk, v] of Object.entries(P.q)) L[kk] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1, 2, 4] });
  const pv = new T.Vector3().setFromMatrixPosition(W.pelvis); const c = [pv.x, pv.y + 0.12, pv.z];
  const mk = pi => ({ X: out[pi], ix: ix[pi], Wd: weld(out[pi], M.P[pi].pos.n) }); const sh = mk(1), pa = mk(2), s0 = mk(0), s4 = mk(4);
  res[P.id] = { sp: countIsect([sh, pa], c, 0.30, { pairsOf: (a, b) => a !== b }).pairs, ss: countIsect([sh, s0, s4], c, 0.30, { pairsOf: (a, b) => a !== b && (a === 0 || b === 0) }).pairs };
  if (++k % 5 === 0) fs.writeFileSync(of, JSON.stringify(res)); }
fs.writeFileSync(of, JSON.stringify(res)); console.log(Object.keys(res).length, '/', poses.length);
