// 去掉 morph 的 NORMAL 增量（只留位置）：node tools/c2-nonrm.mjs in.glb out.glb
import { readGlb, writeGlb } from './glb.mjs';
const [IN, OUT] = process.argv.slice(2); const g = await readGlb(IN); const J = g.json; const dead = new Set(); const deadAcc = new Set();
for (const pr of J.meshes[0].primitives) for (const t of pr.targets || []) if (t.NORMAL != null) { deadAcc.add(t.NORMAL); delete t.NORMAL; }
for (const i of deadAcc) { const a = J.accessors[i]; if (a.sparse) { dead.add(a.sparse.indices.bufferView); dead.add(a.sparse.values.bufferView); } a.sparse = undefined; delete a.sparse; a.__dead = 1; }
// 删 accessor（重排编号）
const amap = []; let na = 0; J.accessors.forEach((a, i) => { amap[i] = a.__dead ? -1 : na++; }); J.accessors = J.accessors.filter(a => !a.__dead);
const fa = o => { for (const k of Object.keys(o)) o[k] = amap[o[k]]; };
for (const m of J.meshes) for (const pr of m.primitives) { fa(pr.attributes); if (pr.indices != null) pr.indices = amap[pr.indices]; for (const t of pr.targets || []) fa(t); }
for (const s of J.skins || []) if (s.inverseBindMatrices != null) s.inverseBindMatrices = amap[s.inverseBindMatrices];
for (const an of J.animations || []) for (const sm of an.samplers) { sm.input = amap[sm.input]; sm.output = amap[sm.output]; }
const keep = J.bufferViews.map((_, i) => !dead.has(i)); const remap = []; let n = 0; keep.forEach((k, i) => { remap[i] = k ? n++ : -1; });
const fix = o => { if (o && o.bufferView != null) o.bufferView = remap[o.bufferView]; };
J.accessors.forEach(a => { fix(a); if (a.sparse) { fix(a.sparse.indices); fix(a.sparse.values); } }); (J.images || []).forEach(fix);
J.bufferViews = J.bufferViews.filter((_, i) => keep[i]); g.views = g.views.filter((_, i) => keep[i]);
writeGlb(OUT, J, g.views); console.log('removed normal targets', deadAcc.size);
