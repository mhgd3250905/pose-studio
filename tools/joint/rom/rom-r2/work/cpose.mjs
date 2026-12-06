import fs from 'node:fs'; import { createRequire } from 'node:module';
import * as N from '../site/rom.js';
import { loadModel, boneWorld, T } from '../../tools/rig.mjs';
const LZ = createRequire(import.meta.url)(`${process.env.PS_WORK}/pose-studio/tools/node_modules/lz-string`);
const M = await loadModel('../site/model/coach-v6j.glb');
const off = (p, c) => M.restW[c].clone().sub(M.restW[p]).toArray();
N.setBoneAxes({ upperArm: off('leftUpperArm','leftForearm'), forearm: off('leftForearm','leftHand'), thigh: off('leftThigh','leftShin'), shin: off('leftShin','leftFoot') });
const decode = code => { const m = code.trim().match(/(PSA1\.|PS1\.)[A-Za-z0-9+\-$_]+/)[0]; const o = JSON.parse(LZ.decompressFromEncodedURIComponent(m.slice(m.indexOf('.') + 1))); return m.startsWith('PSA1.') ? o.pose : o; };
const SITE='../site/', poses=[];
for (const a of JSON.parse(fs.readFileSync(SITE+'seed-assets.json')).assets) poses.push([a.name, decode(a.code).q]);
for (const f of fs.readdirSync('../../qa/user-poses').filter(f=>f.endsWith('.txt'))) poses.push([f, decode(fs.readFileSync('../../qa/user-poses/'+f,'utf8')).q]);
for (const f of fs.readdirSync(SITE+'anim').filter(f=>/^bboy-.*-v3r3\.json$/.test(f))) poses.push([f, JSON.parse(fs.readFileSync(SITE+'anim/'+f)).frames[0].q]);
const T0 = N.makeTable();
const toL = P => Object.fromEntries(Object.entries(P).map(([k,q])=>[k,new T.Quaternion(q.x,q.y,q.z,q.w)]));
const ends = ['leftForearm','leftHand','rightForearm','rightHand','leftShin','leftFoot','rightShin','rightFoot'];
for (const [name, q] of poses) {
  const P = Object.fromEntries(Object.entries(q).map(([k,v])=>[k,{x:v[0],y:v[1],z:v[2],w:v[3]}]));
  const t0=Date.now(); const r = N.clampPose(P, T0); const ms=Date.now()-t0;
  // lossless check: repaired-only pose world positions/hand orientation
  const rp = N.repairPose(P, T0).P; const W0=boneWorld(M,toL(P)), W1=boneWorld(M,toL(rp));
  let dp=0, da=0; for (const id of ends){ const a=new T.Vector3().setFromMatrixPosition(W0[id]), b=new T.Vector3().setFromMatrixPosition(W1[id]); dp=Math.max(dp,a.distanceTo(b)); }
  for (const id of ['leftHand','rightHand','leftFoot','rightFoot']) { const a=new T.Quaternion().setFromRotationMatrix(W0[id]), b=new T.Quaternion().setFromRotationMatrix(W1[id]); da=Math.max(da,a.angleTo(b)*57.3); }
  const f = L => L.map(o=>o.id+':'+o.worst.toFixed(1)).join(' ');
  console.log(`\n## ${name} (${ms}ms) repaired=${JSON.stringify(r.repaired.map(d=>d.sd+d.kind+" a"+d.a.toFixed(1)+" b"+d.b.toFixed(1)+" dev "+d.dev0.toFixed(1)+"->"+d.dev.toFixed(1)))} lossless dp=${(dp*1000).toFixed(4)}mm dq=${da.toFixed(4)}°\n before: ${f(r.before)}\n afterRepair: ${f(r.mid)}\n final: ${f(r.after)}`);
}
