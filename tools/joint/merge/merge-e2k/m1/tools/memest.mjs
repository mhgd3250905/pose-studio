// 加载内存估计：每图元 targets 数 × 顶点数（GLTFLoader 给每个 morph 槽分配 Float32 position[,normal]）；安装后保留：jointfix 留下的组
import { readGlb } from '../lib/glb.mjs';
for (const f of process.argv.slice(2)) { const g = await readGlb(f); const J = g.json; let tmp = 0, tmpN = 0, verts = 0; const rows = [];
  J.meshes.forEach(m => m.primitives.forEach((p, i) => { const n = J.accessors[p.attributes.POSITION].count; const t = (p.targets || []).length; const hasN = (p.targets || []).some(x => x.NORMAL != null); verts += n; tmp += n * t * 12; if (hasN) tmpN += n * t * 12; rows.push(`p${i}:${n}v×${t}${hasN ? '+N' : ''}`); }));
  const jf = J.extras?.jointFix || J.meshes[0].extras?.jointFix || J.nodes.find(x => x.extras?.jointFix)?.extras?.jointFix;
  const gp = {}; for (const k of ['corr', 'corrE', 'corrK']) if (jf?.[k]) { const c = jf[k]; gp[c.prim] = (gp[c.prim] || 0) + c.targets.length; }
  let keep = 0; for (const [pi, t] of Object.entries(gp)) keep += J.accessors[J.meshes[0].primitives[pi].attributes.POSITION].count * t * 16;
  console.log(JSON.stringify({ f: f.split('/').slice(-2).join('/'), joints: J.skins[0].joints.length, rows: rows.join(' '), verts, tmpPosMB: +(tmp / 1e6).toFixed(1), tmpNormMB: +(tmpN / 1e6).toFixed(1), keptGroups: gp, morphTexMB: +(keep / 1e6).toFixed(1) })); }
