// 只改驱动配置（不重算形状）：node tools/c2-recfg.mjs <in.glb> <out.glb> '<json 合并进 extras.jointFix.corr>'
import { readGlb, writeGlb } from './glb.mjs';
const [IN, OUT, js] = process.argv.slice(2); const g = await readGlb(IN); const c = g.json.extras.jointFix.corr; Object.assign(c, JSON.parse(js)); for (const [k, v] of Object.entries(JSON.parse(js))) if (v === null) delete c[k];
c.params = { ...c.params, ...JSON.parse(js) }; writeGlb(OUT, g.json, g.views); console.log(JSON.stringify(Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'targets' && k !== 'params' && k !== 'sides'))));
