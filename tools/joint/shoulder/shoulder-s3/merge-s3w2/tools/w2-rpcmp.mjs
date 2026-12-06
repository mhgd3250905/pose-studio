// 重放等价核对：node tools/rpcmp.mjs <merged.glb> <w2.glb> <s3.glb>
// 检查 merged 的：各图元 POSITION/NORMAL 与 w2 相同；0..base-1 槽与 w2 相同；corrW 槽与 w2 的 corrW 相同；S3 槽与 s3 的 S3 槽相同；extras 中两层 offset 指向正确
import { readGlb, acc } from '../lib/glb.mjs';
const [MG, W2, S3] = process.argv.slice(2); const m = await readGlb(MG), w = await readGlb(W2), s = await readGlb(S3);
const raw = (g, ai) => { const a = g.json.accessors[ai]; const o = { n: a.count }; if (a.bufferView !== undefined) o.d = Buffer.from(acc(g, ai).arr.buffer); if (a.sparse) { o.i = Buffer.from(g.views[a.sparse.indices.bufferView]); o.v = Buffer.from(g.views[a.sparse.values.bufferView]); } return o; };
const eq = (x, y) => x.n === y.n && ['d', 'i', 'v'].every(k => (!x[k] && !y[k]) || (x[k] && y[k] && Buffer.compare(x[k], y[k]) === 0));
const jm = m.json.extras.jointFix, jw = w.json.extras.jointFix, js = s.json.extras.jointFix; const k3 = js.corrS3 ? 'corrS3' : 'corrP';
let bad = []; const PM = m.json.meshes[0].primitives, PW = w.json.meshes[0].primitives, PS = s.json.meshes[0].primitives;
PM.forEach((pr, k) => { for (const at of ['POSITION', 'NORMAL']) if (!eq(raw(m, pr.attributes[at]), raw(w, PW[k].attributes[at]))) bad.push(`prim${k} ${at}`);
  const base = jw.corrW.offset; for (let t = 0; t < base; t++) for (const at of ['POSITION', 'NORMAL']) if (PW[k].targets[t][at] !== undefined && !eq(raw(m, pr.targets[t][at]), raw(w, PW[k].targets[t][at]))) bad.push(`prim${k} t${t} ${at}`);
  for (const at of ['POSITION', 'NORMAL']) { const a = PW[k].targets[jw.corrW.offset][at]; if (a !== undefined && !eq(raw(m, pr.targets[jm.corrW.offset][at]), raw(w, a))) bad.push(`prim${k} corrW ${at}`); }
  const n3 = PS[k].targets.length - js[k3].offset; for (let t = 0; t < n3; t++) for (const at of ['POSITION', 'NORMAL']) { const a = PS[k].targets[js[k3].offset + t][at]; if (a !== undefined && !eq(raw(m, pr.targets[jm[k3].offset + t][at]), raw(s, a))) bad.push(`prim${k} ${k3}${t} ${at}`); } });
console.log(JSON.stringify({ merged: MG.split('/').pop(), slots: PM[0].targets.length, [k3 + '.offset']: jm[k3]?.offset, 'corrW.offset': jm.corrW?.offset, waistW1: !!jm.waistW1, mismatches: bad.length, first: bad.slice(0, 10) }));
