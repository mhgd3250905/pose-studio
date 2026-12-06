// 翻折边定位：node tools/folds.mjs <glb> <poses.json> <id>
import fs from 'fs'; import { loadModel, skinAll, T, WA, corrWA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs';
WA.on = true; WA.mode = 'sepa';
const M = await loadModel(process.argv[2]); const P = JSON.parse(fs.readFileSync(process.argv[3])).find(p => p.id === process.argv[4]);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const wa = corrWA(M, L);
const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] }); const p = M.P[2], tp = topo(p), X = out[2], ix = tp.ix;
const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray(); const c0 = M.restW.leftThigh;
const fn = (Y, t) => { const a = ix[t], b = ix[t+1], cc = ix[t+2]; const u = [Y[3*b]-Y[3*a], Y[3*b+1]-Y[3*a+1], Y[3*b+2]-Y[3*a+2]], v = [Y[3*cc]-Y[3*a], Y[3*cc+1]-Y[3*a+1], Y[3*cc+2]-Y[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const rows = [];
for (const [t1, t2] of tp.edges) { const a = ix[t1]; if (Math.hypot(X[3*a]-c[0], X[3*a+1]-c[1], X[3*a+2]-c[2]) > 0.34) continue; const n1 = fn(X, t1), n2 = fn(X, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(p.X, t1), m2 = fn(p.X, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue;
  rows.push([(p.X[3*a]-c0.x)*100, (p.X[3*a+1]-c0.y)*100, (p.X[3*a+2]-c0.z)*100].map(v => v.toFixed(1)).join(',')); }
console.log(P.id, 'corrA w', wa ? wa.map((w, i) => w > 1e-3 ? i + ':' + w.toFixed(2) : '').filter(Boolean).join(' ') : '-', 'folds', rows.length); console.log(rows.sort().join(' | '));
