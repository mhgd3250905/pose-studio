// 肩胛 × 手臂 组合姿势（两侧镜像）：node tools/scapposes.mjs <glb> <out.json>
import fs from 'node:fs'; import { loadModel, T } from '../lib/rig.mjs';
const [glb, of] = process.argv.slice(2); const M = await loadModel(glb); const SG = { left: 1, right: -1 }; const r = Math.PI / 180; const S = {};
for (const s of ['left', 'right']) { const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize(); S[s] = { d0, r0: new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(SG[s], 0, 0)) }; }
const armQ = (s, th, ph, ps) => { const sg = SG[s]; const d = new T.Vector3(sg * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)).applyQuaternion(S[s].r0.clone().invert()).normalize(); return new T.Quaternion().setFromUnitVectors(S[s].d0, d).multiply(new T.Quaternion().setFromAxisAngle(S[s].d0, sg * ps * r)); };
const scapQ = (s, p, e) => { const sg = SG[s]; const d = new T.Vector3(sg * Math.cos(e * r) * Math.cos(p * r), Math.sin(e * r), Math.cos(e * r) * Math.sin(p * r)); return new T.Quaternion().setFromUnitVectors(new T.Vector3(sg, 0, 0), d); };
const ARMS = { rest: null, stand: [12.9, 107.4, 7.5], fwd: [90, 0, 0], fwdT: [90, 0, 40], up: [150, 90, 0], cross: [90, -40, 0], down0: [20, 0, 0] };
const out = [{ id: 'REST', set: 'REST', q: {} }];
for (const [p, e] of [[-20, 0], [12.5, 0], [25, 0], [46.7, 0], [0, -15], [0, 15], [0, 30], [25, 30], [25, -15], [46.7, 30], [-20, 30], [12.5, 15]]) for (const [an, a] of Object.entries(ARMS)) { const q = {};
  for (const s of ['left', 'right']) { q[s + 'Scapula'] = scapQ(s, p, e).toArray(); if (a) q[s + 'UpperArm'] = armQ(s, ...a).toArray(); }
  out.push({ id: `S-P${p}-E${e}-${an}`, set: 'S', q, A: { p, e, arm: an, tags: [an] } }); }
fs.writeFileSync(of, JSON.stringify(out)); console.log(out.length - 1, 'poses');
