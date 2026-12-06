// 站姿逐顶点差（CPU，全部图元）：node tools/standdiff.mjs a.glb b.glb [pose.json=out/pose-stand.json]  → 每图元最大差 mm、变化顶点数（>1e-7 m）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; WA.on = true; WA.mode = 'sepa';
const [A, B, PF] = process.argv.slice(2); const pj = JSON.parse(fs.readFileSync(PF || 'out/pose-stand.json', 'utf8')); const fr = Array.isArray(pj) ? pj[0] : (pj.frames ? pj.frames[0] : pj);
const mk = () => { const L = {}; for (const [k, v] of Object.entries(fr.q)) L[k] = new T.Quaternion(...v).normalize(); return L; }; const PEL = fr.p && fr.p.some(x => x) ? fr.p : [0, 0.9633286653284275, 0.0082285];
const MA = await loadModel(A), MB = await loadModel(B); const oa = skinAll(MA, mk(), PEL, { mask: MA.dqsMask }).out, ob = skinAll(MB, mk(), PEL, { mask: MB.dqsMask }).out; const r = {};
for (const k of Object.keys(oa)) { let m = 0, n = 0; for (let i = 0; i < oa[k].length; i += 3) { const d = Math.hypot(oa[k][i] - ob[k][i], oa[k][i+1] - ob[k][i+1], oa[k][i+2] - ob[k][i+2]); if (d > 1e-7) n++; m = Math.max(m, d); } r['p' + k] = [+(m * 1000).toFixed(6), n]; }
console.log(JSON.stringify({ pose: fr.id || 'stand', pel: PEL, r }));
