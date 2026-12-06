// node tools/vdiff.mjs <a.glb> <b.glb> <poses.json> <out.json>：两模型同姿势全部 8 图元顶点最大差（mm）与差 >0 的顶点数（续跑，TMAX 秒预算）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../cpu/lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [fa, fb, pf, of] = process.argv.slice(2); const A = await loadModel(fa), B = await loadModel(fb); const P = JSON.parse(fs.readFileSync(pf, 'utf8'));
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(), BUD = +(process.env.TMAX || 1e9) * 1000;
for (const p of P) { if (res[p.id]) continue; if (Date.now() - t0 > BUD) break; const mk = () => { const L = {}; for (const [k, v] of Object.entries(p.q || {})) L[k] = new T.Quaternion(...v); return L; };
  const oa = skinAll(A, mk(), p.p || [0, 0.9633, 0.0082], { mask: A.dqsMask }).out, ob = skinAll(B, mk(), p.p || [0, 0.9633, 0.0082], { mask: B.dqsMask }).out;
  let mx = 0, nd = 0; for (const k of Object.keys(oa)) { const x = oa[k], y = ob[k]; for (let i = 0; i < x.length; i += 3) { const d = Math.hypot(x[i] - y[i], x[i+1] - y[i+1], x[i+2] - y[i+2]); if (d > 0) nd++; if (d > mx) mx = d; } }
  res[p.id] = { mm: +(mx * 1000).toFixed(4), nd }; fs.writeFileSync(of, JSON.stringify(res)); }
const v = Object.values(res); console.log(`${pf}: ${v.length}/${P.length}  顶点差 >0 的姿势 ${v.filter(r => r.nd).length}  最大 ${Math.max(...v.map(r => r.mm))} mm`);
