import { loadModel } from '../lib/rig.mjs';
const a = await loadModel(process.argv[2]), b = await loadModel(process.argv[3]); let mx = 0;
a.corrK.D.forEach((d, k) => { const e = b.corrK.D[k]; for (let i = 0; i < d.length; i++) mx = Math.max(mx, Math.abs(d[i] - e[i])); });
const ca = { ...a.corrK.cfg, offset: 0 }, cb = { ...b.corrK.cfg, offset: 0 };
console.log('corrK targets', a.corrK.D.length, b.corrK.D.length, 'offset', a.corrK.cfg.offset, b.corrK.cfg.offset, 'data maxdiff', mx, 'cfg same(excl offset)', JSON.stringify(ca) === JSON.stringify(cb));
