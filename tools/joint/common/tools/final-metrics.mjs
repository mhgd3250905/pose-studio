// 验收指标（V5 vs v6j），输出 qa/metrics.json + qa/metrics.md
//  - 截面面积损失：关节外侧各站点截面（凸包）面积相对静止，取最差（%，正 = 变细）
//  - 过渡带半径收缩：V5 过渡带顶点（父/子权重都在 5%–95%）到关节枢轴的距离相对静止的收缩；p95 与最大（%）。LBS 塌陷/切角会让它变大
//  - 折叠三角形：区域内相邻面夹角 >150°（静止 <60°）的边数，表面局部对折（穿插）的代理
//  - 肩部静止：上臂枢轴外 3 cm 截面周长；站姿双三角肌宽（上衣，y 1.25–1.42 的 |x| 最大值 ×2）
import fs from 'node:fs'; import { T, loadModel, frameToL, skinAll } from './rig.mjs'; import { prepare, analyze } from './metrics.mjs';
const Q = `${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/qa/`;
const poses = JSON.parse(fs.readFileSync(Q + 'poses.json', 'utf8'));
const MV = await loadModel(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
const MN = await loadModel(`${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/model/coach-v6j.glb`);
const KEYS = ['lShoulder', 'rShoulder', 'lHip', 'rHip', 'lElbow', 'lKnee', 'lWrist'];
const VIS = { lShoulder: 1, rShoulder: 1, lHip: 2, rHip: 2, lElbow: 0, lKnee: 2, lWrist: 0 };
// 过渡带顶点（按 V5 权重定，两个模型用同一批顶点）
const BAND = { lShoulder: ['leftScapula', 'leftUpperArm', 'torso', [1]], rShoulder: ['rightScapula', 'rightUpperArm', 'torso', [1]], lHip: ['pelvis', 'leftThigh', 'spineLower', [2]], rHip: ['pelvis', 'rightThigh', 'spineLower', [2]] };
const band = {}; for (const [k, [pa, ch, pa2, prims]] of Object.entries(BAND)) { const ip = MV.R.names.indexOf(pa), ic = MV.R.names.indexOf(ch), ip2 = MV.R.names.indexOf(pa2); const piv = MV.restW[ch]; band[k] = [];
  for (const pi of prims) { const p = MV.P[pi]; for (let i = 0; i < p.pos.n; i++) { let wc = 0, wp = 0; for (let c = 0; c < 4; c++) { const j = p.J.arr[4 * i + c], w = p.W.arr[4 * i + c]; if (j === ic) wc += w; else if (j === ip || j === ip2) wp += w; }
    if (wc > 0.05 && wc < 0.95 && wp > 0.05) band[k].push([pi, i, Math.hypot(p.X[3 * i] - piv.x, p.X[3 * i + 1] - piv.y, p.X[3 * i + 2] - piv.z)]); } } }
const SV = prepare(MV), SN = prepare(MN);
const R = { band: Object.fromEntries(Object.entries(band).map(([k, v]) => [k, v.length])), poses: {} };
function shrink(M, out, W, k) { const ch = BAND[k][1]; const piv = new T.Vector3().setFromMatrixPosition(W[ch]); const s = band[k].map(([pi, i, r0]) => 1 - Math.hypot(out[pi][3 * i] - piv.x, out[pi][3 * i + 1] - piv.y, out[pi][3 * i + 2] - piv.z) / r0).sort((a, b) => a - b);
  return { p95: s[Math.floor(0.95 * (s.length - 1))] * 100, max: s[s.length - 1] * 100 }; }
for (const ps of poses) { if (ps.group === 'sweep' && !/abd140|abd90-scap40|flex120|flex140/.test(ps.id)) continue; const row = {};
  for (const [lab, M, S, mask] of [['v5', MV, SV, null], ['v6j', MN, SN, MN.dqsMask]]) {
    const { res, out } = analyze(M, S, ps, mask); const { W } = skinAll(M, frameToL(ps), ps.p, { mask, prims: [] });
    for (const k of KEYS) { const r = res[k]; (row[k] ||= {})[lab] = { area: +(r.worst?.area * 100).toFixed(1), flips: r.crease[VIS[k]]?.flips ?? 0, ...(band[k] ? Object.fromEntries(Object.entries(shrink(M, out, W, k)).map(([a, b]) => [a, +b.toFixed(1)])) : {}) }; } }
  R.poses[ps.id] = { group: ps.group, ...row }; }
// 肩部静止
function restShoulder(M) { const piv = M.restW.leftUpperArm, ax = M.restW.leftForearm.clone().sub(piv).normalize(); const pts = [];
  for (const pi of [0, 1]) { const p = M.P[pi]; for (let i = 0; i < p.pos.n; i++) { const v = new T.Vector3(p.X[3 * i], p.X[3 * i + 1], p.X[3 * i + 2]); if (v.x < 0) continue; const rel = v.sub(piv); const x = rel.dot(ax); const rr = rel.clone().addScaledVector(ax, -x); if (Math.abs(x - 0.03) < 0.002 && rr.length() < 0.08) pts.push([rr.dot(new T.Vector3(0, 1, 0)), rr.dot(new T.Vector3(0, 0, 1))]); } }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const H = lo.slice(0, -1).concat(up.slice(0, -1)); let per = 0; for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const top = Math.max(...pts.map(p => p[0]));
  const stand = poses.find(p => p.id === 'fit-stand'); const { out } = skinAll(M, frameToL(stand), stand.p, { mask: M.dqsMask, prims: [1] }); let wmax = 0; for (let i = 0; i < M.P[1].pos.n; i++) { const y = out[1][3 * i + 1]; if (y > 1.25 && y < 1.42) wmax = Math.max(wmax, Math.abs(out[1][3 * i])); }
  return { girth3cm: +(per * 100).toFixed(2), capHeight3cm: +(top * 100).toFixed(2), bideltoid: +(2 * wmax * 100).toFixed(2) }; }
R.restShoulder = { v5: restShoulder(MV), v6j: restShoulder(MN) };
fs.writeFileSync(Q + 'metrics.json', JSON.stringify(R, null, 1));
// markdown
const f = (o, k) => o == null || o[k] == null || Number.isNaN(o[k]) ? '—' : o[k];
let md = `# 指标（V5 → v6j）\n\n肩部静止：上臂外 3 cm 截面周长 ${R.restShoulder.v5.girth3cm} → ${R.restShoulder.v6j.girth3cm} cm；该截面顶部离上臂轴 ${R.restShoulder.v5.capHeight3cm} → ${R.restShoulder.v6j.capHeight3cm} cm；站姿双三角肌宽 ${R.restShoulder.v5.bideltoid} → ${R.restShoulder.v6j.bideltoid} cm\n\n`;
md += `| 姿势 | 关节 | 截面面积损失 % | 过渡带半径收缩 p95 % | 收缩最大 % | 折叠三角形 |\n|---|---|---|---|---|---|\n`;
for (const [pid, r] of Object.entries(R.poses)) for (const k of KEYS) { const a = r[k].v5, b = r[k].v6j; if (!a) continue; md += `| ${pid} | ${k} | ${f(a, 'area')} → ${f(b, 'area')} | ${f(a, 'p95')} → ${f(b, 'p95')} | ${f(a, 'max')} → ${f(b, 'max')} | ${a.flips} → ${b.flips} |\n`; }
fs.writeFileSync(Q + 'metrics.md', md); console.log(JSON.stringify(R.restShoulder), JSON.stringify(R.band));
