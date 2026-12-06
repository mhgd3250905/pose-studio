// 肩区权重结构概览（只读）：node tools/winsp.mjs <glb>
import { loadModel, T } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const NM = Object.fromEntries(M.R.names.map((n, b) => [n, b]));
const s = 'left'; const P0 = M.restW[s + 'UpperArm'], ax = M.restW[s + 'Forearm'].clone().sub(P0).normalize();
console.log('pivot', P0.toArray().map(v => v.toFixed(4)), 'axis', ax.toArray().map(v => v.toFixed(4)), 'scap', M.restW[s+'Scapula'].toArray().map(v=>v.toFixed(4)), 'torso', M.restW.torso.toArray().map(v=>v.toFixed(4)), 'neck', M.restW.neck.toArray().map(v=>v.toFixed(4)), 'forearm', M.restW[s+'Forearm'].toArray().map(v=>v.toFixed(4)));
const CH = [s + 'Scapula', s + 'ShoulderBlend1', s + 'ShoulderBlend2', s + 'ShoulderBlend3', s + 'UpperArm'].map(n => NM[n]);
for (const p of M.P) { let n = 0; const hist = {}; const bones = {}; let dq = 0;
  for (let i = 0; i < p.pos.n; i++) { if (p.X[3*i] <= 0) continue; let has = false; for (let c = 0; c < 4; c++) if (p.W.arr[4*i+c] > 0 && CH.includes(p.J.arr[4*i+c])) has = true; if (!has) continue; n++;
    for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (w > 0) bones[M.R.names[p.J.arr[4*i+c]]] = (bones[M.R.names[p.J.arr[4*i+c]]] || 0) + w; }
    const u = new T.Vector3(p.X[3*i], p.X[3*i+1], p.X[3*i+2]).sub(P0); const r = u.length(); const ph = Math.acos(u.dot(ax) / r) * 180 / Math.PI;
    let s0 = 0, tot = 0; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; const k = CH.indexOf(p.J.arr[4*i+c]); if (k > 0) s0 += w * k / 4; tot += w; }
    const kk = `phi${Math.floor(ph / 20) * 20}`; const h = hist[kk] || (hist[kk] = { n: 0, s: 0, r: 0, rmax: 0 }); h.n++; h.s += s0; h.r += r; h.rmax = Math.max(h.rmax, r); if (p.dqs && p.dqs[i] > 0) dq++; }
  if (!n) continue; console.log(`prim${p.pi} n=${n} dqs>0 ${dq}`); console.log('  bones', Object.entries(bones).map(([k, v]) => k + ':' + v.toFixed(0)).join(' '));
  for (const [k, h] of Object.entries(hist).sort((a, b) => +a[0].slice(3) - +b[0].slice(3))) console.log(`  ${k} n=${h.n} s0=${(h.s / h.n).toFixed(2)} r=${(h.r / h.n).toFixed(3)} rmax=${h.rmax.toFixed(3)}`); }
