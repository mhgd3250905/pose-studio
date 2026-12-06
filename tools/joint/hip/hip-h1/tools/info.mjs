import fs from 'fs'; import { loadModel, T, corrW, corrWK, corrWE } from '../lib/rig.mjs'; import { legFA } from '../site/jointcorr.js';
const M = await loadModel(process.argv[2]);
console.log('prims', M.P.map(p => [p.pi, p.name, p.pos.n]), 'bones', M.R.names.length);
console.log('corr cfg', JSON.stringify({flex:M.corr.cfg.flex, abd:M.corr.cfg.abd, pole:M.corr.cfg.pole, sides:M.corr.cfg.sides, n:M.corr.cfg.targets.length, prim:M.corr.cfg.prim, oppAbd:M.corr.cfg.oppAbd, oppAdd:M.corr.cfg.oppAdd, pairDiff: M.corr.cfg.pairDiff}));
console.log('targets', JSON.stringify(M.corr.cfg.targets));
console.log('helpers', M.jf.helpers.map(h => `${h.name}<${h.parent} src ${h.src} f ${h.f?.toFixed?.(2)} x ${h.x?.toFixed?.(2)} ad ${h.ad}`).join('\n'));
console.log('adapt', JSON.stringify(M.jf.adapt));
console.log('restW thigh', M.restW.leftThigh, M.restW.rightThigh, M.restW.pelvis);
for (const f of process.argv.slice(3)) { const o = JSON.parse(fs.readFileSync(f)); const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v);
  for (const s of ['left', 'right']) { const C = M.corr.cfg.sides[s]; const q = o.q[C.src] || [0,0,0,1]; const fa = legFA(q, C.d0, C.side);
    const qq = new T.Quaternion(...q); const d0 = new T.Vector3(...C.d0); const p = qq.x*d0.x+qq.y*d0.y+qq.z*d0.z; let tw = 2*Math.atan2(p, qq.w)*180/Math.PI; if (tw>180) tw-=360; if (tw<-180) tw+=360;
    const e = new T.Euler().setFromQuaternion(qq, 'XYZ'); console.log(f, s, 'f,a', fa.map(x => x.toFixed(1)), 'twist', tw.toFixed(1), 'eulerXYZ', [e.x,e.y,e.z].map(x=>(x*180/Math.PI).toFixed(1))); }
  console.log('corrW', corrW(M, L).map((w, i) => w > 1e-4 ? `${i}:${w.toFixed(3)}` : '').filter(Boolean).join(' ')); console.log('corrK', (corrWK(M,L)||[]).map((w,i)=>w>1e-4?`${i}:${w.toFixed(2)}`:'').filter(Boolean).join(' ')); }
