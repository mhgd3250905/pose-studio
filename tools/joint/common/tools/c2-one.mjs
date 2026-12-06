// 单姿势对比：node tools/c2-one.mjs <glb> <poseId> [mask: all|single|pair|none]
import fs from 'node:fs';
import { loadModelC, skinAllC, corrW, T } from './c2-rig.mjs';
import { topo, metrics } from './c2-lib.mjs';
const [mf, pid, ...modes] = process.argv.slice(2); const M = await loadModelC(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const p = M.P[2], tp = topo(p); const D0 = M.corr.D.slice();
for (const mode of modes.length ? modes : ['all']) { M.corr.D = D0.map((D, k) => { const s = M.corr.cfg.targets[k].side; const keep = mode === 'all' || (mode === 'single' && (s === 'left' || s === 'right')) || (mode === 'pair' && s.startsWith('pair')); return keep ? D : new Float64Array(D.length); });
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const w = corrW(M, L);
  const { out, W } = skinAllC(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] }); const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const m = metrics(p, tp, out[2], c); console.log(pid, mode, `${m.isect}/${m.local}/${m.fold}`, 'w', w.map((x, k) => x > 0.001 ? M.corr.cfg.targets[k].name + ':' + x.toFixed(2) : '').filter(Boolean).join(' ')); }
