// 导出姿势后网格（prims 0–2,4）给 python 光栅化诊断：node tools/dump.mjs <glb> <pose.json> <out.bin>
import fs from 'fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const o = JSON.parse(fs.readFileSync(process.argv[3]));
const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, o.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
const meta = { prims: [], bones: {} }; const bufs = [];
for (const pi of [0, 1, 2, 3, 4]) { const Y = Float32Array.from(out[pi]); const I = Uint32Array.from(M.P[pi].idx.arr); const X = Float32Array.from(M.P[pi].X); meta.prims.push({ pi, n: Y.length / 3, ni: I.length }); bufs.push(Buffer.from(Y.buffer), Buffer.from(X.buffer), Buffer.from(I.buffer)); }
for (const n of ['pelvis', 'leftThigh', 'rightThigh', 'leftShin', 'rightShin']) meta.bones[n] = new T.Vector3().setFromMatrixPosition(W[n]).toArray();
meta.cam = o.c; fs.writeFileSync(process.argv[4], Buffer.concat(bufs)); fs.writeFileSync(process.argv[4] + '.json', JSON.stringify(meta));
