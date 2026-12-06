import { loadModel, drive, T, WA } from '../lib/rig.mjs'; WA.on=true; WA.mode='sepa';
const M = await loadModel(process.argv[2]); console.log(JSON.stringify(M.jf.adapt.leftShoulder));
const R=Math.PI/180; for (const z of [89.5,90,90.5,91]) { const L={leftUpperArm:new T.Quaternion().setFromEuler(new T.Euler(-90*R,-90*R,z*R,'XYZ'))}; drive(M,L); const q=L.leftUpperArm; console.log(z, q.toArray().map(v=>v.toFixed(3)).join(','), 'al',(2*Math.acos(Math.abs(q.w))/R).toFixed(1), [1,2,3].map(k=>L['leftShoulderBlend'+k].toArray().map(v=>v.toFixed(3)).join(',')).join(' | ')); }
