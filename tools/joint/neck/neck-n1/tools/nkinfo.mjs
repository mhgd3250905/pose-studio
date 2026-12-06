import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]);
const nm = M.R.names; console.log('bones', nm.length, nm.join(','));
const iN = nm.indexOf('neck'), iH = nm.indexOf('head'), iT = nm.indexOf('torso');
console.log('rest neck', M.restW.neck.toArray(), 'head', M.restW.head.toArray(), 'torso', M.restW.torso.toArray());
for (const pi of [0,1]) { const p = M.P[pi]; const n = p.pos.n; const H = {}; let dq = {};
  for (let i = 0; i < n; i++) { let wn = 0, wh = 0, wt = 0, other = {}; for (let q = 0; q < 4; q++) { const w = p.W.arr[4*i+q], j = p.J.arr[4*i+q]; if (!w) continue; if (j === iN) wn += w; else if (j === iH) wh += w; else if (j === iT) wt += w; else other[nm[j]] = (other[nm[j]]||0)+w; }
    if (wn + wh < 1e-4) continue; const y = Math.round(p.X[3*i+1]*100)/100; const k = y.toFixed(2); const e = H[k] || (H[k] = { n: 0, wn: 0, wh: 0, wt: 0, oth: 0, dq: 0, dqmax: 0 }); e.n++; e.wn += wn; e.wh += wh; e.wt += wt; e.oth += Object.values(other).reduce((a,b)=>a+b,0); const d = p.dqs ? p.dqs[i] : 0; e.dq += d; e.dqmax = Math.max(e.dqmax, d);
    for (const o of Object.keys(other)) dq[o] = (dq[o]||0)+1; }
  console.log('prim', pi, 'other bones', JSON.stringify(dq));
  for (const k of Object.keys(H).sort()) { const e = H[k]; console.log(pi, k, e.n, 'neck', (e.wn/e.n).toFixed(2), 'head', (e.wh/e.n).toFixed(2), 'torso', (e.wt/e.n).toFixed(2), 'oth', (e.oth/e.n).toFixed(2), 'dqs', (e.dq/e.n).toFixed(2), e.dqmax.toFixed(2)); } }
console.log('jf keys', Object.keys(M.jf), 'dqsAttr', M.jf.dqsAttr);
