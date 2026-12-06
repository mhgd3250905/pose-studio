// 稀疏 morph 改为共用一组索引（全部 target 非零顶点的并集），值按并集写（体积：一个索引 view；零值压缩得很小）
// usage: node tools/c2-union.mjs in.glb out.glb
import { readGlb, writeGlb } from './glb.mjs';
const [IN, OUT] = process.argv.slice(2); const g = await readGlb(IN); const J = g.json;
const sp = J.accessors.map((a, i) => [a, i]).filter(([a]) => a.sparse);
const rd = (bv, T, n) => { const v = g.views[bv]; return new T(v.buffer.slice(v.byteOffset, v.byteOffset + n * T.BYTES_PER_ELEMENT)); };
const U = new Set(); const dat = sp.map(([a]) => { const I = rd(a.sparse.indices.bufferView, Uint32Array, a.sparse.count), V = rd(a.sparse.values.bufferView, Float32Array, a.sparse.count * 3); I.forEach(i => U.add(i)); return { I, V }; });
const UI = Uint32Array.from([...U].sort((x, y) => x - y)); const pos = new Map(); UI.forEach((v, k) => pos.set(v, k));
g.views.push(new Uint8Array(UI.buffer)); J.bufferViews.push({ buffer: 0, byteLength: UI.byteLength }); const ui = J.bufferViews.length - 1;
const dead = new Set();
sp.forEach(([a], k) => { const { I, V } = dat[k]; const W = new Float32Array(UI.length * 3); I.forEach((v, j) => { const p = pos.get(v); W[3*p] = V[3*j]; W[3*p+1] = V[3*j+1]; W[3*p+2] = V[3*j+2]; });
  dead.add(a.sparse.indices.bufferView); const vb = a.sparse.values.bufferView; g.views[vb] = new Uint8Array(W.buffer); J.bufferViews[vb].byteLength = W.byteLength; a.sparse = { count: UI.length, indices: { bufferView: ui, componentType: 5125 }, values: { bufferView: vb } }; });
// 删掉不再引用的索引 view（重排 bufferView 编号）
const keep = J.bufferViews.map((_, i) => !dead.has(i)); const remap = []; let n = 0; keep.forEach((k, i) => { remap[i] = k ? n++ : -1; });
const fix = o => { if (o && o.bufferView != null) o.bufferView = remap[o.bufferView]; };
J.accessors.forEach(a => { fix(a); if (a.sparse) { fix(a.sparse.indices); fix(a.sparse.values); } }); (J.images || []).forEach(fix);
J.bufferViews = J.bufferViews.filter((_, i) => keep[i]); g.views = g.views.filter((_, i) => keep[i]);
writeGlb(OUT, J, g.views); console.log('union verts', UI.length, 'sparse accessors', sp.length);
