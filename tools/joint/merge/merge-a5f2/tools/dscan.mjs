// node tools/dscan.mjs <glb> <poses.json> <out.json>  —— 每姿势左右两侧凹陷/截面（只算 sides 里列出的侧）
import fs from 'fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { dentMetric } from '../lib/hipdent.mjs';
import { topo, metrics } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const M = await loadModel(process.argv[2]); const poses = JSON.parse(fs.readFileSync(process.argv[3])); const R = (process.env.RESUME && fs.existsSync(process.argv[4])) ? JSON.parse(fs.readFileSync(process.argv[4])) : []; const done = new Set(R.map(r => r.id)); let t0 = Date.now(); const BUD = +(process.env.BUD || 1e9);
// GEO=1：髋区几何（同 sweep3 口径：裤子 prim2、骨盆 0.34 m 内 isect/local/fold）+ 裤子×衬衫 交叉相交对 xs（衬衫下摆被裤子顶穿）
const GEO = !!process.env.GEO; const TP2 = GEO ? topo(M.P[2]) : null, TP1 = GEO ? topo(M.P[1]) : null; console.error('setup', ((Date.now() - t0) / 1000).toFixed(1), 's'); t0 = Date.now();
for (const P of poses) { if (done.has(P.id)) continue; if ((Date.now() - t0) / 1000 > BUD) break; const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1, 2] }); const r = { id: P.id };
  for (const s of P.sides || ['left']) { const m = dentMetric(M, L, out, W, s); r[s] = { D: +m.D.toFixed(1), g: m.Dg, t: m.Dt, S10: +m.S[0.1]?.toFixed(3), S15: +m.S[0.15]?.toFixed(3), S20: +m.S[0.2]?.toFixed(3) }; if (process.env.PROF) r[s].h = m.h; }
  if (GEO) { const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(); const m = metrics(M.P[2], TP2, out[2], c); r.isect = m.isect; r.local = m.local; r.fold = m.fold;
    r.xs = countIsect([{ X: out[2], ix: TP2.ix, Wd: TP2.Wd }, { X: out[1], ix: TP1.ix, Wd: TP1.Wd }], c, 0.34, { pairsOf: (a, b) => a !== b }).pairs; }
  R.push(r); if (process.env.V) console.log(JSON.stringify(r)); }
fs.writeFileSync(process.argv[4], JSON.stringify(R)); console.error(`${R.length}/${poses.length}`);
