import fs from 'node:fs'; import * as T from 'three';
const P = JSON.parse(fs.readFileSync(process.argv[2]));
const a = new T.Vector3(0.9961,-0.0540,0.0702).normalize(), ah = new T.Vector3(a.x,0,a.z).normalize();
for (const p of P) { if (!p.q.leftForearm) continue; const q = new T.Quaternion(...p.q.leftForearm); if (q.w<0) q.set(-q.x,-q.y,-q.z,-q.w);
  const phi = 2*Math.atan2(q.x*ah.x+q.y*ah.y+q.z*ah.z,q.w); const sw = q.clone().multiply(new T.Quaternion().setFromAxisAngle(ah,-phi)); const d = a.clone().applyQuaternion(q);
  console.log(p.id, 'phi', (phi*180/Math.PI).toFixed(1), 'swing', (2*Math.acos(Math.min(1,Math.abs(sw.w)))*180/Math.PI).toFixed(1), 'flexAng', (Math.acos(d.dot(a))*180/Math.PI).toFixed(1)); }
