// 汇总：node tools/summarize.mjs out/geo-v5.json out/geo-r1.json out/geo-r3.json ...   （geo 或 tear 文件都可，按文件名前缀识别）
// 输出每组（H1/H2/H3/S1/S2/U）每个模型：姿势数、均值、超过阈值的姿势数、最大值；髋组另给「屈或展 >45°」子集。
import fs from 'node:fs';
const P = Object.fromEntries([...JSON.parse(fs.readFileSync('poses/sweep-poses.json')), ...JSON.parse(fs.readFileSync('poses/user-poses.json'))].map(p => [p.id, p]));
const files = process.argv.slice(2).map(f => [f.split('/').pop().replace('.json', ''), JSON.parse(fs.readFileSync(f))]);
const big = p => p.set[0] === 'H' && (Math.max(p.L[0], p.R ? p.R[0] : 0) > 45 || Math.max(p.L[1], p.R ? p.R[1] : 0) > 45);
const metrics = (name, r, p) => name.startsWith('tear') ? { tear: r.reduce((a, o) => a + o.tear, 0), ink: r.reduce((a, o) => a + o.ink, 0) }
  : r.hip != null ? { isect: r.hip, local: r.hipL, fold: r.hipF } : { isect: (r.shL || 0) + (r.shR || 0), local: (r.shLL || 0) + (r.shRL || 0), fold: (r.shLF || 0) + (r.shRF || 0) };
const rows = [];
for (const [grp, sel] of [['H1', p => p.set === 'H1'], ['H2', p => p.set === 'H2'], ['H3', p => p.set === 'H3'], ['H>45', big], ['S1', p => p.set === 'S1'], ['S2', p => p.set === 'S2'], ['U', p => p.set === 'U']])
  for (const [name, d] of files) { const ids = Object.keys(d).filter(i => P[i] && sel(P[i])); if (!ids.length) continue; const M = ids.map(i => metrics(name, d[i], P[i])); const keys = Object.keys(M[0]);
    const row = { group: grp, model: name, n: ids.length }; for (const k of keys) { const v = M.map(m => m[k]); row[k + '_mean'] = +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1); row[k + '_gt20'] = v.filter(x => x > 20).length; row[k + '_max'] = Math.max(...v); } rows.push(row); }
console.table(rows); fs.writeFileSync('out/summary.json', JSON.stringify(rows, null, 1));
