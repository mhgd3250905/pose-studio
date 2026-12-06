// 比较两个 glb 中某组修正形状（corr/corrE/corrK）的 cfg 与 morph 数据
import { loadModel } from '../lib/rig.mjs';
const [A, B, ...groups] = process.argv.slice(2);
const MA = await loadModel(A), MB = await loadModel(B);
for (const k of groups) { const a = MA[k], b = MB[k]; if (!a || !b) { console.log(k, 'missing', !!a, !!b); continue; }
  const ca = { ...a.cfg }, cb = { ...b.cfg }; const offA = ca.offset, offB = cb.offset; delete ca.offset; delete cb.offset;
  const cfgSame = JSON.stringify(ca) === JSON.stringify(cb);
  let maxd = 0, n = 0; for (let t = 0; t < a.D.length; t++) { const x = a.D[t], y = b.D[t]; const ax = x.arr || x, by = y.arr || y; n = Math.max(n, ax.length); for (let i = 0; i < ax.length; i++) maxd = Math.max(maxd, Math.abs(ax[i] - by[i])); if (ax.length !== by.length) console.log('len diff', t); }
  console.log(JSON.stringify({ group: k, offA, offB, targetsA: a.D.length, targetsB: b.D.length, cfgSame, maxDiffM: maxd, len: n }));
}
const jf = MA.jf, jfb = MB.jf; console.log('jf keys', Object.keys(jf || {}).join(','), '|', Object.keys(jfb || {}).join(','));
