// 合并版槽数据与单独版逐值比较：node slotcmp.mjs <merge.glb> <f1k.glb> <a5e.glb>
import { loadModel } from '../lib/rig.mjs';
const [mg, f1, a5] = process.argv.slice(2); const M = await loadModel(mg), F = await loadModel(f1), A = await loadModel(a5);
const cmp = (X, Y, k) => { const x = X.XG.find(g => g.k === k), y = Y.XG.find(g => g.k === k); if (!x || !y) return k + ' 缺'; let mx = 0, n = 0;
  for (const pi of Object.keys(x.D)) x.D[pi].forEach((d, s) => { const e = y.D[pi][s]; for (let i = 0; i < d.length; i++) { mx = Math.max(mx, Math.abs(d[i] - e[i])); if (d[i]) n++; } }); return `${k}: 槽 ${x.cfg.targets.length}/${y.cfg.targets.length} offset ${x.cfg.offset}/${y.cfg.offset} 非零分量 ${n} 最大差 ${mx}`; };
console.log(cmp(M, F, 'corrSL')); console.log(cmp(M, F, 'corrST')); console.log(cmp(M, A, 'corrSA'));
console.log('jointFix 键', Object.keys(M.jf).join(','));
for (const k of Object.keys(M.jf)) { if (k === 'corrSA') continue; const a = JSON.stringify(M.jf[k]), b = JSON.stringify(F.jf[k]); if (a !== b) console.log('cfg 不同', k); }
{ const a = { ...M.jf.corrSA }, b = { ...A.jf.corrSA }; delete a.offset; delete b.offset; console.log('corrSA cfg（除 offset）相同', JSON.stringify(a) === JSON.stringify(b)); }
