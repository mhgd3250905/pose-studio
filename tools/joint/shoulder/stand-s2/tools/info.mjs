import { loadModel } from '../lib/rig.mjs';
for (const f of process.argv.slice(2)) { const M = await loadModel(f);
  console.log(f.split('/').slice(-3).join('/'), 'prims', M.P.map(p => p.pos.n).join(','), 'bones', M.R.names.length, 'jf', M.jf ? Object.keys(M.jf) : null);
  for (const n of ['leftScapula','leftUpperArm','leftForearm','leftHand','spineLower','spineUpper','torso','pelvis']) console.log(' ', n, M.restW[n].toArray().map(v=>v.toFixed(4)).join(','));
  if (M.jf?.adapt) console.log(JSON.stringify(M.jf.adapt));
}
