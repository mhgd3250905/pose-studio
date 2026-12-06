// 方向×扭转网格姿势（两臂镜像）：node tools/gridposes.mjs <glb> <out.json> 'th1,th2' 'ph1,ph2' 'ps1,ps2'
import fs from 'node:fs'; import { loadModel, T } from '../lib/rig.mjs'; import { armSTP } from '../site/jointcorr-shoulder.js';
const [glb, of, a, b, c] = process.argv.slice(2); const TH = a.split(',').map(Number), PH = b.split(',').map(Number), PS = c.split(',').map(Number);
const M = await loadModel(glb); const SG = { left: 1, right: -1 }; const S = {};
for (const s of ['left', 'right']) { const P0 = M.restW[s + 'UpperArm']; const d0 = M.restW[s + 'Forearm'].clone().sub(P0).normalize(); S[s] = { d0, r0: new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(SG[s], 0, 0)) }; }
const r = Math.PI / 180; const out = [{ id: 'REST', set: 'REST', q: {} }]; let bad = 0;
for (const th of TH) for (const ph of PH) for (const ps of PS) { const q = {};
  for (const s of ['left', 'right']) { const sg = SG[s]; const d = new T.Vector3(sg * Math.sin(th * r) * Math.sin(ph * r), -Math.cos(th * r), Math.sin(th * r) * Math.cos(ph * r)).applyQuaternion(S[s].r0.clone().invert()).normalize();
    const sw = new T.Quaternion().setFromUnitVectors(S[s].d0, d); const tw = new T.Quaternion().setFromAxisAngle(S[s].d0, sg * ps * r); const qq = sw.multiply(tw); q[s + 'UpperArm'] = qq.toArray();
    const chk = armSTP(qq.toArray(), S[s].d0.toArray(), sg, S[s].r0.toArray()); if (Math.abs(chk[0] - th) > 0.1 || (th > 0 && Math.abs(((chk[1] - ph + 540) % 360) - 180) > 0.1) || Math.abs(chk[2] - ps) > 0.1) bad++; }
  out.push({ id: `G-t${th}-p${ph}-s${ps}`, set: 'S', q, A: { th, ph, ps } }); }
fs.writeFileSync(of, JSON.stringify(out)); console.log(out.length - 1, 'poses, chk bad', bad);
