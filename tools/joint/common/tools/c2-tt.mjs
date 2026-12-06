// 关键姿势上试目标：node tools/c2-tt.mjs <glb> <poseId> '<R json>'
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { topo, metrics } from './c2-lib.mjs';
import { relaxTarget } from './c2-target.mjs';
const [mf, pid, rj] = process.argv.slice(2); const R = { K: 40, lam: 0.5, r0: 0.4, r1: 0.85, dil: 3, rad: [0.2, 0.28], ytop: [0.95, 0.98], pushR: 0, pushStep: 0.002, pushSm: 3, ...JSON.parse(rj || '{}') };
const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], tp = topo(p), X = out[2]; const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
const piv = ['leftThigh', 'rightThigh'].map(n => M.restW[n].toArray());
const m0 = metrics(p, tp, X, c); const t0 = Date.now(); const { D, st } = relaxTarget(p, tp, X, c, piv, R);
const X2 = X.map((x, i) => x + D[i]); const m1 = metrics(p, tp, X2, c); let mx = 0; for (let i = 0; i < D.length; i += 3) mx = Math.max(mx, Math.hypot(D[i], D[i+1], D[i+2]));
console.log(pid, `base ${m0.isect}/${m0.local}/${m0.fold} -> ${m1.isect}/${m1.local}/${m1.fold}`, 'maxD cm', (mx*100).toFixed(2), 'push', st.push, ((Date.now()-t0)/1000).toFixed(1)+'s');
