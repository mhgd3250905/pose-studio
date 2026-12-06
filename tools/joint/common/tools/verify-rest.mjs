// 核对：v6j 与 V5 的骨名/静止位置/IBM/层级一致；静止网格只在肩衔接区有位移；手脚指端位置不变
import { readGlb, meshData, rig, restPos } from './glb.mjs';
const A = await readGlb(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`), B = await readGlb(process.argv[2]);
const RA = rig(A), RB = rig(B); let bad = [];
RA.names.forEach((n, i) => { if (RB.names[i] !== n) bad.push('name ' + i); for (let k = 0; k < 3; k++) if (RA.rest[i][k] !== RB.rest[i][k]) bad.push('rest ' + n); for (let k = 0; k < 16; k++) if (Math.abs(RA.ibm[i * 16 + k] - RB.ibm[i * 16 + k]) > 1e-9) { bad.push('ibm ' + n); break; } });
const PA = meshData(A), PB = meshData(B); const out = { v5Joints: RA.names.length, v6jJoints: RB.names.length, extra: RB.names.slice(RA.names.length), mismatch: bad, prims: [] };
PA.forEach((p, pi) => { const X = restPos(RA, p), Y = restPos(RB, PB[pi]); let mv = 0, mx = 0, ymin = 9, ymax = -9, xmin = 9; for (let i = 0; i < p.pos.n; i++) { const d = Math.hypot(X[3 * i] - Y[3 * i], X[3 * i + 1] - Y[3 * i + 1], X[3 * i + 2] - Y[3 * i + 2]); if (d > 1e-6) { mv++; mx = Math.max(mx, d); ymin = Math.min(ymin, X[3 * i + 1]); ymax = Math.max(ymax, X[3 * i + 1]); xmin = Math.min(xmin, Math.abs(X[3 * i])); } }
  out.prims.push({ pi, mat: p.mat, verts: p.pos.n, moved: mv, maxMM: +(mx * 1000).toFixed(2), ...(mv ? { yRange: [+ymin.toFixed(3), +ymax.toFixed(3)], minAbsX: +xmin.toFixed(3) } : {}), idxSame: Buffer.compare(Buffer.from(new Float64Array(p.idx.arr).buffer), Buffer.from(new Float64Array(PB[pi].idx.arr).buffer)) === 0 }); });
console.log(JSON.stringify(out, null, 1));
