// 静止 + 站姿：衬衫×裤子、衬衫×皮肤（0/4）相交对（不同图元间），中心 = 骨盆上 0.12 m、R 0.30；以及下摆处衬衫-裤子径向最小间隙
// usage: node tools/xstat.mjs <glb> <stand-tag>
import fs from 'node:fs'; import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs'; import { countIsect, weld } from '../lib/isect.mjs';
const [f, tag] = process.argv.slice(2); const g = await readGlb(f); const R = rig(g); const P = meshData(g);
const J = JSON.parse(fs.readFileSync(`out/${tag}.json`)); const F = new Float32Array(fs.readFileSync(`out/${tag}.bin`).buffer.slice(0));
const off = J.off; const posed = pi => Float64Array.from(F.subarray(off[pi] * 3, (off[pi] + P[pi].pos.n) * 3));
const res = {};
for (const [nm, getX, c] of [['rest', pi => restPos(R, P[pi]), [0, 1.08, 0.03]], ['stand', posed, [J.bones.pelvis[0], J.bones.pelvis[1] + 0.12, J.bones.pelvis[2]]]]) {
  const M = pi => { const X = getX(pi); return { X, ix: P[pi].idx.arr, Wd: weld(X, P[pi].pos.n) }; };
  const sh = M(1), pa = M(2), sk0 = M(0), sk4 = M(4);
  res[nm] = { shirt_pants: countIsect([sh, pa], c, 0.30, { pairsOf: (a, b) => a !== b }).pairs, shirt_skin: countIsect([sh, sk0, sk4], c, 0.30, { pairsOf: (a, b) => a !== b && (a === 0 || b === 0) }).pairs,
    shirt_self: countIsect([sh], c, 0.30).pairs };
}
console.log(JSON.stringify(res));
