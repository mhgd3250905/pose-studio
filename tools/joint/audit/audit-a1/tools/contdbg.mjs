import { loadModel, drive, boneWorld, corrWS, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa'; const M = await loadModel(process.argv[2]); const R = Math.PI / 180;
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * R, y * R, z * R, 'XYZ'));
for (const [x, y] of [[-90, -90], [-45, -135]]) for (const z of [89.5, 90, 90.5, 91]) { const L = { leftUpperArm: qE(x, y, z) }; const q = L.leftUpperArm.clone(); drive(M, L); const d = new T.Vector3(1, 0, 0).applyQuaternion(q);
  const th = Math.acos(-d.y) / R, ph = Math.atan2(d.x, d.z) / R; const w = corrWS(M, { leftUpperArm: q });
  const hb = ['leftShoulderBlend1', 'leftShoulderBlend2', 'leftShoulderBlend3'].map(n => L[n] ? L[n].toArray().map(v => v.toFixed(2)).join(',') : '-');
  console.log(`x${x} y${y} z${z} dir θ${th.toFixed(1)} φ${ph.toFixed(1)} q ${q.toArray().map(v => v.toFixed(3))} helpers ${hb.join(' | ')} corrS ${w ? w.map(v => v.toFixed(2)).join(',') : '-'}`); }
