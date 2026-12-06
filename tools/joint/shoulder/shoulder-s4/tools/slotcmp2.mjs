// 合并版每个 XG 组槽数据与单独版逐值比较：node slotcmp2.mjs <merge.glb> <f2aC.glb> <a5e.glb>
// corrST/corrSL 对 f2a-C；corrSA 对 a5e；其它组对两者都比
import { loadModel } from '../lib/rig.mjs';
const [mg, fp, ap] = process.argv.slice(2); const M = await loadModel(mg), F = await loadModel(fp), A = await loadModel(ap);
const cmp = (X, Y, k, tag) => { const x = X.XG.find(g => g.k === k), y = Y.XG.find(g => g.k === k); if (!x || !y) return `${k} vs ${tag}: 缺 (${!!x}/${!!y})`; let mx = 0, n = 0;
  for (const pi of Object.keys(x.D)) x.D[pi].forEach((d, s) => { const e = y.D[pi][s]; for (let i = 0; i < d.length; i++) { mx = Math.max(mx, Math.abs(d[i] - e[i])); if (d[i]) n++; } }); return `${k} vs ${tag}: 槽 ${x.cfg.targets?.length}/${y.cfg.targets?.length} offset ${x.cfg.offset}/${y.cfg.offset} 非零分量 ${n} 最大差 ${mx}`; };
console.log('XG 组', M.XG.map(g => g.k).join(','));
for (const g of M.XG) { const k = g.k; if (k === 'corrSA') console.log(cmp(M, A, k, 'a5e')); else if (k === 'corrST' || k === 'corrSL') console.log(cmp(M, F, k, 'f2aC')); else { console.log(cmp(M, F, k, 'f2aC')); console.log(cmp(M, A, k, 'a5e')); } }
console.log('jointFix 键', Object.keys(M.jf).join(','));
for (const k of Object.keys(M.jf)) { if (k === 'corrSA') continue; if (JSON.stringify(M.jf[k]) !== JSON.stringify(F.jf[k])) console.log('cfg 不同 vs f2aC', k); }
for (const k of Object.keys(A.jf)) { if (k === 'corrSA') continue; if (JSON.stringify(M.jf[k]) !== JSON.stringify(A.jf[k])) console.log('cfg 不同 vs a5e', k); }
{ const a = { ...M.jf.corrSA }, b = { ...A.jf.corrSA }; console.log('corrSA offset', a.offset, b.offset); delete a.offset; delete b.offset; console.log('corrSA cfg（除 offset）相同', JSON.stringify(a) === JSON.stringify(b)); }
