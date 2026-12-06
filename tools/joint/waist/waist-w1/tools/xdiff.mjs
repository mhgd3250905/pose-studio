// 静止：新增的衬衫×裤子相交衬衫三角形（相对底版）位置与位移
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs'; import { countIsect, weld } from '../lib/isect.mjs';
const [fa, fb] = process.argv.slice(2); const zc = 0.0432;
async function hits(f) { const g = await readGlb(f); const R = rig(g); const P = meshData(g); const sh = restPos(R, P[1]), pa = restPos(R, P[2]);
  const ci = countIsect([{ X: sh, ix: P[1].idx.arr, Wd: weld(sh, P[1].pos.n) }, { X: pa, ix: P[2].idx.arr, Wd: weld(pa, P[2].pos.n) }], [0, 1.08, 0.03], 0.30, { pairsOf: (a, b) => a !== b });
  const S = new Set(); for (const [A, B] of ci.hitPairs) S.add((A.mi === 0 ? A.t : B.t) + ':' + (A.mi === 0 ? B.t : A.t)); return { S, sh, P }; }
const a = await hits(fa), b = await hits(fb); const nw = [...b.S].filter(k => !a.S.has(k)), gone = [...a.S].filter(k => !b.S.has(k));
console.log('new', nw.length, 'gone', gone.length);
const I = b.P[1].idx.arr; const L = {};
for (const k of nw) { const t = +k.split(':')[0]; const v = I[t]; const x = b.sh[3*v], y = b.sh[3*v+1], z = b.sh[3*v+2]; const r1 = Math.hypot(x, z - zc), r0 = Math.hypot(a.sh[3*v], a.sh[3*v+2] - zc); const ph = Math.atan2(z - zc, Math.abs(x)) * 180 / Math.PI;
  const key = `${x > 0 ? 'L' : 'R'} y${y.toFixed(3)} φ${ph.toFixed(0)}`; L[key] = (L[key] || '') + ` d${((r1 - r0) * 1000).toFixed(1)}`; }
for (const [k, v] of Object.entries(L)) console.log(k, v);
