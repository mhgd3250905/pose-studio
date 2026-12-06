// 前臂旋前份额拟合（只用权重，近似）：node tools/ftfit.mjs <glb> [phi°=90] [s0max=0]
// 每 1 cm 一个截面环（皮肤 prim0 + 手 prim4，离轴 ≤ 6 cm，左侧），环上各点的骨权重；同轴旋转的 LBS：点有效转角 = atan2(Σw·sinα, Σw·cosα)、半径比 = |Σw·e^{iα}|。
// α：前臂代理 s0·φ、ForearmTwistK s_k·φ（K=6 固定 1）、腕弯/手 φ。目标：最小化最大相邻环扭转梯度（°/cm）+ 半径损失罚项；s 单调、0 ≤ s ≤ 1。随机搜索 + 坐标下降。
import { loadModel, T } from '../lib/rig.mjs';
const [mf, phiA, s0A] = process.argv.slice(2); const M = await loadModel(mf); const PHI = (+phiA || 90) * Math.PI / 180; const S0MAX = +s0A || 0;
const sd = 'left'; const A = M.restW[sd + 'Forearm'], B = M.restW[sd + 'Hand']; const d = B.clone().sub(A).normalize();
const names = M.R.names; const idx = n => names.indexOf(sd + n); const CH = ['Forearm', 'ForearmTwist1', 'ForearmTwist2', 'ForearmTwist3', 'ForearmTwist4', 'ForearmTwist5', 'ForearmTwist6', 'WristBend1', 'WristBend2', 'Hand'].map(idx);
const rings = []; for (let s = -8; s <= 28; s++) { const O = A.clone().addScaledVector(d, s / 100); const pts = [];
  for (const pi of [0, 4]) { const p = M.P[pi], X = p.X, I = p.idx.arr, seen = new Set();
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; const da = (X[3*a]-O.x)*d.x + (X[3*a+1]-O.y)*d.y + (X[3*a+2]-O.z)*d.z, db = (X[3*b]-O.x)*d.x + (X[3*b+1]-O.y)*d.y + (X[3*b+2]-O.z)*d.z;
      if ((da > 0) === (db > 0)) continue; const k = da / (da - db); const x = [0, 1, 2].map(c => X[3*a+c] + k * (X[3*b+c] - X[3*a+c])); if (Math.hypot(x[0]-O.x, x[1]-O.y, x[2]-O.z) > 0.06 || x[0] < 0.004) continue;
      const kk = x.map(v => Math.round(v * 1e5)).join(); if (seen.has(kk)) continue; seen.add(kk);
      const w = new Float64Array(CH.length); for (const [v, f] of [[a, 1 - k], [b, k]]) for (let c = 0; c < 4; c++) { const wt = p.W.arr[4 * v + c]; if (!wt) continue; const j = CH.indexOf(p.J.arr[4 * v + c]); if (j >= 0) w[j] += f * wt; }
      pts.push(w); } }
  if (pts.length >= 10) rings.push({ s, pts }); }
function evalS(sh) { const al = [sh[0], ...sh.slice(1, 6), 1, 1, 1, 1].map(v => v * PHI); const tw = [], rr = [];
  for (const r of rings) { let st = 0, rs = 0; for (const w of r.pts) { let sn = 0, cs = 0, ws = 0; for (let j = 0; j < w.length; j++) { if (!w[j]) continue; sn += w[j] * Math.sin(al[j]); cs += w[j] * Math.cos(al[j]); ws += w[j]; } cs += Math.max(0, 1 - ws); ws = Math.max(ws, 1); /* 非链骨（上臂等）权重：α = 0 */ st += Math.atan2(sn, cs); rs += Math.hypot(sn, cs) / ws; }
    tw.push(st / r.pts.length * 180 / Math.PI); rr.push(rs / r.pts.length); }
  let g = 0; for (let i = 1; i < tw.length; i++) g = Math.max(g, Math.abs(tw[i] - tw[i - 1]) / (rings[i].s - rings[i - 1].s)); const rmin = Math.min(...rr); return { g, rmin, tw, rr }; }
const cost = sh => { const e = evalS(sh); return e.g + 200 * Math.max(0, 0.995 - e.rmin); };
const fix = sh => { sh[0] = Math.min(Math.max(sh[0], 0), S0MAX); for (let i = 1; i < 6; i++) sh[i] = Math.min(Math.max(sh[i], sh[i - 1]), 1); return sh; };
const base = [0, 1/6, 2/6, 3/6, 4/6, 5/6]; let best = base.slice(), bc = cost(best); const b0 = evalS(base); console.log('base g', b0.g.toFixed(2), 'rmin', b0.rmin.toFixed(4));
let rnd = 12345; const R = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let it = 0; it < 4000; it++) { const c = fix(best.map((v, i) => v + (R() - 0.5) * (it < 2000 ? 0.2 : 0.04) * (i === 0 && !S0MAX ? 0 : 1))); const cc = cost(c); if (cc < bc) { bc = cc; best = c; } }
const e = evalS(best); console.log('best', JSON.stringify(best.map(v => +v.toFixed(3))), 'g', e.g.toFixed(2), 'rmin', e.rmin.toFixed(4));
console.log('base tw', b0.tw.map(v => v.toFixed(1)).join(' ')); console.log('best tw', e.tw.map(v => v.toFixed(1)).join(' ')); console.log('rings s', rings.map(r => r.s).join(' '));
if (process.env.TRY) { const t = process.env.TRY.split(',').map(Number); const et = evalS(t); console.log('try', t, 'g', et.g.toFixed(2), 'rmin', et.rmin.toFixed(4)); }
