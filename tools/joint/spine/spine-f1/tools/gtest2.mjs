import { loadModel, skinAll, T } from '../lib/rig.mjs'; import { combo } from '../lib/sprelax.mjs'; import { guardIsect } from '../lib/spguard.mjs';
const M = await loadModel('site/model/coach-v6j.glb'); const CB = combo(M, [1, 2]);
const qE = (ex, ey, ez) => new T.Quaternion().setFromEuler(new T.Euler(ex * Math.PI / 180, ey * Math.PI / 180, ez * Math.PI / 180, 'XYZ'));
for (const [x, y, z] of [[50, -30, 0], [50, 0, 0], [25, -15, 25]]) { const L = { spineLower: qE(x, y, z) }; const o = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] }).out;
  const Y = new Float64Array(CB.n * 3); Y.set(o[1], 0); Y.set(o[2], CB.off[2] * 3); const mv = new Float64Array(CB.n); for (let i = 0; i < CB.n; i++) { const yy = CB.p.X[3*i+1]; mv[i] = yy > 0.8 && yy < 1.15 ? 1 : 0; }
  const t0 = Date.now(); const st = guardIsect(CB, Y, mv, { step: 0.002, it: 10, sm: 2 }); console.log(x, y, z, JSON.stringify(st), Date.now() - t0, 'ms'); }
