// node tools/jfcfg.mjs <glb> key...：打印 extras.jointFix 某些键的摘要
import { readGlb } from '../lib/glb.mjs';
const g = await readGlb(process.argv[2]); const jf = g.json.extras.jointFix;
for (const k of process.argv.slice(3)) { const c = jf[k]; if (!c) { console.log(k, '无'); continue; } const o = { ...c }; if (o.targets) { o.nT = o.targets.length; o.kinds = [...new Set(o.targets.map(t => t.kind))]; o.targets = o.targets.slice(0, 3); } if (o.helpers) o.helpers = o.helpers.length; console.log(k, JSON.stringify(o).slice(0, +(process.env.LEN || 900))); }
