// r2：在 r1 模型（build-v6j.mjs 输出的未压缩 glb）上标出参与折缝防穿插的网格层 _CTL（0 = 不参与；1 皮肤 / 2 上衣 / 3 裤，= layerId+1）
// 并写参数 extras.jointFix.contact（运行时 jointcontact.js 读取；外形表、作用顶点都由静止网格 + 蒙皮权重在载入时算出，不按姿势配置）
// usage: node add-ct.mjs <in-raw.glb> <out-raw.glb> [params.json]
import fs from 'node:fs';
import { readGlb, writeGlb } from './glb.mjs';
import { CT_DEFAULT } from './jointcontact.mjs';
import { RX_DEFAULT } from './jointrelax.mjs';
const [IN, OUT, PF] = process.argv.slice(2);
const PJ = PF ? JSON.parse(fs.readFileSync(PF, 'utf8')) : {}; const params = structuredClone(CT_DEFAULT); { const o = PJ.contact || {}; for (const k in o) Object.assign(params[k], o[k]); }
const relax = PJ.relax === null ? null : { layers: [2], hip: [0.20, 0.32], ...(PJ.relax || {}), params: { ...RX_DEFAULT, ...((PJ.relax || {}).params || {}) } };
const g = await readGlb(IN), J = g.json; const LAYER = { skin: 0, shirt: 1, pants: 2 };
J.meshes[0].primitives.forEach((pr, pi) => { const n = J.accessors[pr.attributes.POSITION].count; const nm = J.materials[pr.material]?.name; const id = (pi <= 2 && nm in LAYER) ? LAYER[nm] + 1 : 0;
  const a = new Float32Array(n).fill(id); g.views.push(new Uint8Array(a.buffer)); J.bufferViews.push({ buffer: 0, byteLength: a.byteLength, target: 34962 });
  J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: n, type: 'SCALAR' }); pr.attributes._CTL = J.accessors.length - 1; console.log(pi, nm, '_CTL', id); });
J.extras.jointFix.version = 'r2'; J.extras.jointFix.contact = { attr: '_CTL', params, relax };
J.asset.generator = J.asset.generator.replace('coach-v6j (model-joint-r1-2026-12-03/tools/build-v6j.mjs)', 'coach-v6j r2 (model-joint-r2-2026-12-04/tools/build-v6j.mjs + add-ct.mjs)');
writeGlb(OUT, J, g.views);
