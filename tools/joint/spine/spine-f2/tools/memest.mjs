// 显存/内存估算：node tools/memest.mjs base.glb cand.glb  —— 按 three.js：每图元每槽稠密 float32 vec3（位置；该图元任一槽有 NORMAL 则另加法线）；
// GPU morph 纹理每顶点每槽 1 texel(位置)+1 texel(法线，若有) × RGBA32F 16 B。报各图元槽数与增量。
import fs from 'node:fs';
const J = f => { const b = fs.readFileSync(f); const l = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + l).toString()); };
const est = f => { const j = J(f); let cpu = 0, gpu = 0; const per = []; for (const pr of j.meshes[0].primitives) { const n = j.accessors[pr.attributes.POSITION].count; const T = pr.targets || []; const hn = T.some(t => t.NORMAL != null); const k = T.length;
  cpu += n * k * 12 * (hn ? 2 : 1); gpu += n * k * 16 * (hn ? 2 : 1); per.push({ n, slots: k, normals: hn }); } return { cpu, gpu, per, size: fs.statSync(f).size }; };
const [a, b] = process.argv.slice(2).map(est); const MB = x => (x / 1048576).toFixed(1);
console.log(JSON.stringify({ base: { cpuMB: MB(a.cpu), gpuMB: MB(a.gpu), size: a.size, slots: a.per[0].slots }, cand: { cpuMB: MB(b.cpu), gpuMB: MB(b.gpu), size: b.size, slots: b.per[0].slots }, dCpuMB: MB(b.cpu - a.cpu), dGpuMB: MB(b.gpu - a.gpu), dSize: b.size - a.size, prims: b.per.map(p => [p.n, p.normals]) }));
