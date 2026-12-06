import { loadModel } from '../../../spine/spine-twist/lib/rig.mjs';
const M = await loadModel(process.argv[2]);
console.log(M.R.names.join(' '));
console.log(JSON.stringify(M.jf.helpers.map(h=>[h.name,h.parent,h.src,h.f,h.ad,h.x])));
console.log(Object.keys(M.jf), JSON.stringify(M.jf.adapt));
console.log(M.P.map(p=>[p.pi,p.pos.n, p.dqs? 'dqs':'' ]));
for (const n of M.R.names) console.log(n, M.restW[n].toArray().map(v=>v.toFixed(3)).join(','));
