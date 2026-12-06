// 肩区 衬衫×皮肤 真穿插对（同 xs3 口径：跨图元共焊接顶点的三角形对跳过）：两侧上臂枢轴 0.22 m 内之和；另报 皮肤/衬衫 自身（含跨图元）穿插 n 不在此列
// node tools/xssh.mjs <glb> <poses.json> <out.json>
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = (j => Array.isArray(j) ? j : [{ id: 'STAND', ...j }])(JSON.parse(fs.readFileSync(pf, 'utf8')));
const TP = [0, 1].map(pi => topo(M.P[pi])); const m = new Map(); let u = 0; const J = pi => { const X = M.P[pi].X, n = M.P[pi].pos.n, W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; };
const WJ = [0, 1].map(J); const R = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {};
for (const P of [{ id: 'REST', q: {} }, ...poses]) { if (R[P.id]) continue; const L = {}; for (const [k, v] of Object.entries(P.q || {})) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] }); const mk = pi => ({ X: out[pi], ix: TP[pi].ix, Wd: WJ[pi] }); const o = { pairsOf: (a, b) => a !== b, crossAdj: true };
  const r = {}; for (const s of ['left', 'right']) r[s] = countIsect([mk(0), mk(1)], new T.Vector3().setFromMatrixPosition(W[s + 'UpperArm']).toArray(), 0.22, o).pairs; R[P.id] = r; }
fs.writeFileSync(of, JSON.stringify(R)); console.error(`${Object.keys(R).length}/${poses.length + 1}`);
