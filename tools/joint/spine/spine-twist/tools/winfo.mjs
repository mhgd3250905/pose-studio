// 颈/头权重沿高度分布（静止）
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]);
const nm = M.R.names; console.log('bones', nm.length, nm.join(','));
for (const b of ['torso','neck','head','leftScapula']) console.log(b, M.restW[b].toArray().map(v=>v.toFixed(4)).join(','));
console.log('jointFix keys', Object.keys(M.jf||{}).join(','));
const iN = nm.indexOf('neck'), iH = nm.indexOf('head'), iT = nm.indexOf('torso');
const nk = M.restW.neck;
for (const pi of [0,1]) { const p = M.P[pi]; console.log('prim', pi, 'n', p.pos.n);
  const bins = {}; for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (y < 1.30 || y > 1.75) continue; if (Math.hypot(x-nk.x, z-nk.z) > 0.09) continue;
    let wn=0, wh=0, wt=0, wo=0; for (let q=0;q<4;q++){ const w=p.W.arr[4*i+q], j=p.J.arr[4*i+q]; if(!w) continue; if(j===iN) wn+=w; else if(j===iH) wh+=w; else if(j===iT) wt+=w; else wo+=w; }
    const k = (Math.floor(y*100)/100).toFixed(2); const B = bins[k] || (bins[k] = {n:0,wn:0,wh:0,wt:0,wo:0,dq:0, whmin:1, whmax:0}); B.n++; B.wn+=wn; B.wh+=wh; B.wt+=wt; B.wo+=wo; B.dq += p.dqs ? p.dqs[i] : 0; B.whmin=Math.min(B.whmin,wh); B.whmax=Math.max(B.whmax,wh); }
  for (const k of Object.keys(bins).sort()) { const B = bins[k]; console.log(k, String(B.n).padStart(4), 'torso', (B.wt/B.n).toFixed(2), 'neck', (B.wn/B.n).toFixed(2), 'head', (B.wh/B.n).toFixed(2), `[${B.whmin.toFixed(2)}-${B.whmax.toFixed(2)}]`, 'other', (B.wo/B.n).toFixed(2), 'dqs', (B.dq/B.n).toFixed(2)); } }
