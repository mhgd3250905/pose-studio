// S3 × W 顶点重叠检查（只读别的目录的 glb）：node tools/ovl-s3.mjs <s3.glb> <w2.glb> <w-ref(base).glb>
import { readGlb } from '../lib/glb.mjs';
const [S3, W2, BASE] = process.argv.slice(2);
const sp = (g, ai) => { const a = g.json.accessors[ai]; if (!a.sparse) return { idx: [], val: [] }; const iv = g.views[a.sparse.indices.bufferView], vv = g.views[a.sparse.values.bufferView];
  const I = new Uint32Array(iv.buffer, iv.byteOffset, a.sparse.count); const V = new Float32Array(vv.buffer, vv.byteOffset, a.sparse.count * 3); return { idx: [...I], val: V }; };
const gs = await readGlb(S3), gw = await readGlb(W2), gb = await readGlb(BASE);
const nb = gb.json.meshes[0].primitives[0].targets.length; const ex = gs.json.extras.jointFix; const k3 = ex.corrS3 ? 'corrS3' : 'corrP'; const c3 = ex[k3];
console.log('base 槽', nb, 'S3', k3, 'offset', c3.offset, '槽', gs.json.meshes[0].primitives[0].targets.length - c3.offset, 'prims', c3.prims);
const cw = gw.json.extras.jointFix.corrW; const pi = 1; const wt = gw.json.meshes[0].primitives[pi].targets[cw.offset].POSITION; const W = sp(gw, wt); const wset = new Set(W.idx);
const pos = (() => { const a = gb.json.accessors[gb.json.meshes[0].primitives[pi].attributes.POSITION]; return a; })();
let S = new Map(); const T = gs.json.meshes[0].primitives[pi].targets; for (let t = c3.offset; t < T.length; t++) { const r = sp(gs, T[t].POSITION); r.idx.forEach((i, j) => { const m = Math.hypot(r.val[3*j], r.val[3*j+1], r.val[3*j+2]); if (m > 1e-6) S.set(i, Math.max(S.get(i) || 0, m)); }); }
const ov = [...S.keys()].filter(i => wset.has(i)); let mx = 0; for (const i of ov) mx = Math.max(mx, S.get(i));
console.log(`衬衫 prim1: corrW 顶点 ${wset.size}，S3 非零(>1µm 绑定) 顶点 ${S.size}，重叠 ${ov.length}，重叠处 S3 最大 |Δ| ${(mx*1000).toFixed(3)} mm(绑定)`);
