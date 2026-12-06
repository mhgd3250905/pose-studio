// 列出翻折边：node tools/folddump.mjs <glb> <poseId> <xmin> <xmax> <ymin> <ymax>
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld } from './isect.mjs';
const [mf, pid, x0, x1, y0, y1] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], X = out[2], R = p.X, ix = p.idx.arr, Wd = weld(R, p.pos.n), nm = M.R.names;
const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const k = a < b ? a * 1e6 + b : b * 1e6 + a; const l = E.get(k); if (l) l.push(t); else E.set(k, [t]); }
const fn = (X, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const ws = i => { const w = []; for (let k = 0; k < 4; k++) { const x = p.W.arr[4*i+k]; if (x > 0) w.push(nm[p.J.arr[4*i+k]].replace(/left|right/,'') + ':' + x.toFixed(2)); } return w.join(' ') + (p.dqs ? ' dq' + p.dqs[i].toFixed(2) : ''); };
let n = 0;
for (const l of E.values()) { if (l.length !== 2) continue; const [t1, t2] = l; const a = ix[t1]; const r = [R[3*a], R[3*a+1], R[3*a+2]]; if (r[0] < x0 || r[0] > x1 || r[1] < y0 || r[1] > y1) continue;
  const n1 = fn(X, t1), n2 = fn(X, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(R, t1), m2 = fn(R, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue;
  if (n++ > 6) continue; console.log('edge tris', t1, t2); for (const v of new Set([ix[t1], ix[t1+1], ix[t1+2], ix[t2], ix[t2+1], ix[t2+2]])) console.log('  ', [0,1,2].map(c => R[3*v+c].toFixed(3)).join(','), '->', [0,1,2].map(c => X[3*v+c].toFixed(3)).join(','), ws(v)); }
console.log('total', n);
