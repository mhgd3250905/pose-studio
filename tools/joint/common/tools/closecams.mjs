// 生成特写机位：对每个姿势、每个关心关节，从 v0 机位方向（或指定方向）拉近到关节
import { T, loadModel, frameToL, boneWorld } from './rig.mjs'; import fs from 'node:fs';
const M = await loadModel(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
const P = JSON.parse(fs.readFileSync('qa/poses.json', 'utf8')); const spec = JSON.parse(process.argv[2]); const jobs = [];
for (const [pid, joint, dist, dirOv] of spec) { const ps = P.find(p => p.id === pid); const W = boneWorld(M, frameToL(ps), ps.p); const c = new T.Vector3().setFromMatrixPosition(W[joint]);
  let d = dirOv ? new T.Vector3(...dirOv) : new T.Vector3(...ps.cam.p).sub(new T.Vector3(...ps.cam.t)); d.normalize();
  jobs.push({ id: `${pid}--${joint}`, pose: { q: ps.q, p: ps.p }, cam: { p: c.clone().addScaledVector(d, dist).toArray(), t: c.toArray(), f: 30 }, w: 500, h: 500 }); }
console.log(JSON.stringify(jobs));
