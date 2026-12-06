// 蒙皮一个姿势，输出各图元姿势后顶点（Float32，按图元拼接）+ 骨世界位置 + 辅助骨/morph 权重摘要
// usage: [WA=1 WAMODE=sepa] node tools/pose.mjs <glb> <pose.json(frames[0] 或 {p,q})> <out-prefix> [override.json]
import fs from 'node:fs';
import { loadModel, skinAll, T, corrWE, corrWK, corrWA, corrW, corrWS } from '../lib/rig.mjs';
const [mf, pf, op, ov] = process.argv.slice(2);
const M = await loadModel(mf);
if (ov) { const O = JSON.parse(fs.readFileSync(ov, 'utf8')); if (O.adapt && M.jf) for (const [k, v] of Object.entries(O.adapt)) Object.assign(M.jf.adapt[k], v); }
let P = JSON.parse(fs.readFileSync(pf, 'utf8')); if (P.frames) P = P.frames[0];
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v).normalize();
const Lc = Object.fromEntries(Object.entries(L).map(([k, q]) => [k, q.clone()]));
const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
const n = M.P.reduce((a, p) => a + p.pos.n, 0); const F = new Float32Array(n * 3); let o = 0; const off = [];
for (const p of M.P) { off.push(o / 3); F.set(out[p.pi], o); o += p.pos.n * 3; }
fs.writeFileSync(op + '.bin', Buffer.from(F.buffer));
const bones = {}; for (const nm of M.R.names) bones[nm] = new T.Vector3().setFromMatrixPosition(W[nm]).toArray();
const helpers = {}; for (const nm of M.R.names) if (/Blend|Twist|WristBend/.test(nm) && L[nm]) { const q = L[nm]; helpers[nm] = +(2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI).toFixed(2); }
const cw = {}; for (const [k, f] of [['corr', corrW], ['corrE', corrWE], ['corrK', corrWK], ['corrA', corrWA], ['corrS', corrWS]]) { try { const w = f(M, Lc); if (w) cw[k] = w.map((x, i) => [i, +x.toFixed(4)]).filter(e => e[1]); } catch (e) { cw[k] = 'err ' + e.message; } }
fs.writeFileSync(op + '.json', JSON.stringify({ model: mf, off, counts: M.P.map(p => p.pos.n), bones, helpers, corrW: cw }, null, 0));
console.log(op, 'ok', JSON.stringify(cw), JSON.stringify(helpers).slice(0, 400));
