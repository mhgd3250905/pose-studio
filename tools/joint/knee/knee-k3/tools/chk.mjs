import { loadModel, boneWorld, T } from '../lib/rig.mjs';
import { kneeEP } from '../site/jointcorr-knee.js';
const M = await loadModel('build/base-1ec689a1.glb');
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
for (const s of ['left','right']) { const r=M.restW; const u=r[s+'Thigh'].clone().sub(r[s+'Shin']).normalize(), f=r[s+'Foot'].clone().sub(r[s+'Shin']).normalize(); console.log(s,'rest angle thigh-shin',(Math.acos(-u.dot(f))*180/Math.PI).toFixed(2), u.toArray().map(x=>x.toFixed(3)), f.toArray().map(x=>x.toFixed(3)));
  for (const e of [170,175,178,180]) { const L={[s+'Shin']:qE(e,0,0)}; const W=boneWorld(M,L,[0,0.9633,0.0082]); const P=new T.Vector3().setFromMatrixPosition(W[s+'Shin']); const uu=new T.Vector3().setFromMatrixPosition(W[s+'Thigh']).sub(P).normalize(), ff=new T.Vector3().setFromMatrixPosition(W[s+'Foot']).sub(P).normalize(); const a=M.restW[s+'Foot'].clone().sub(M.restW[s+'Shin']).normalize().toArray();
   console.log(e, 'kneeEP', kneeEP(qE(e,0,0).toArray(),a).map(x=>x.toFixed(2)), 'angle u,f', (Math.acos(uu.dot(ff))*180/Math.PI).toFixed(2), '|uxf|', uu.clone().cross(ff).length().toFixed(4)); } }
