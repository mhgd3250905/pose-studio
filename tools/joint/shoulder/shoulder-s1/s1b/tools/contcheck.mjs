// ±180 连续性：左上臂欧拉 X/Y/Z 单轴 −180→180（1° 步）+ 两条斜线；每步上衣/皮肤（肩区）顶点最大位移、corrS 权重 Σ|Δw|、肩辅助骨四元数步长。
// 与 base 同路径对比：候选的单步最大位移不应明显超出 base（base 连续）。node tools/contcheck.mjs base.glb cand.glb
import { loadModel, skinAll, corrWS, drive, T } from '../lib/rig.mjs';
const [FB, FC, ONLY] = process.argv.slice(2); const MB = await loadModel(FB), MC = await loadModel(FC);
const r = Math.PI / 180; const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * r, y * r, z * r, 'XYZ'));
const P0 = MB.restW.leftUpperArm; const sel = MB.P.map(p => { const s = []; for (let i = 0; i < p.pos.n; i++) if (Math.hypot(p.X[3*i] - P0.x, p.X[3*i+1] - P0.y, p.X[3*i+2] - P0.z) < 0.25 && p.X[3*i] > 0) s.push(i); return s; });
const paths = { X: t => [t, 0, 0], Y: t => [0, t, 0], Z: t => [0, 0, t], 'XY': t => [t, t * 0.75, -40], 'YZ': t => [30, t, t * 0.6], '限位内 Z@X-90Y-135': t => [-90, -135, t * 100 / 180], '限位内 X@Y-135Z45': t => [t * 90 / 180, -135, 45], '限位内 Y@X-90Z45': t => [-90, -135 + (t + 180) * 185 / 360, 45] };
for (const [nm, f] of Object.entries(paths)) { if (ONLY && !nm.startsWith(ONLY)) continue; const st = {};
  for (const [tag, M] of [['base', MB], ['cand', MC]]) { let prev = null, pw = null, mx = 0, at = 0, mw = 0, aw = 0;
    for (let t = -180; t <= 180; t++) { const L = { leftUpperArm: qE(...f(t)) }; const o = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] }).out;
      const w = corrWS(M, { leftUpperArm: qE(...f(t)) });
      if (prev) { for (const pi of [0, 1]) for (const i of sel[pi]) { const d = Math.hypot(o[pi][3*i] - prev[pi][3*i], o[pi][3*i+1] - prev[pi][3*i+1], o[pi][3*i+2] - prev[pi][3*i+2]); if (d > mx) { mx = d; at = t; } }
        if (w) { const s = w.reduce((a, x, k) => a + Math.abs(x - pw[k]), 0); if (s > mw) { mw = s; aw = t; } } }
      prev = o; pw = w; }
    st[tag] = `单步最大位移 ${(mx * 1000).toFixed(2)} mm @${at}°` + (pw ? `  corrS Σ|Δw| 最大 ${mw.toFixed(3)} @${aw}°` : ''); }
  console.log(`路径 ${nm}: base ${st.base} | cand ${st.cand}`); }
