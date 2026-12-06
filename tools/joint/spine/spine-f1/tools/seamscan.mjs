// 缝隙扫描（CPU，与 audit-a1 auditscan 同口径：静止同位顶点对（prim 0–4，1e-5 m 取整）姿势后最大分离 mm）
// node tools/seamscan.mjs <glb> <poses.json> <out.json>   续跑：out 已有的 id 跳过；每 10 个落盘；MemAvailable < 2000 MB 停
// 每姿势报：all = 全部缝最大值及位置/图元对；waist = 衬衫|裤子 缝最大值；other = 除衬衫|裤子外的最大值
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const NM = ['skin', 'shirt', 'pants', 'sock', 'hand'];
const SEAM = (() => { const m = new Map(); const L = []; for (const pi of [0, 1, 2, 3, 4]) { const X = M.P[pi].X; for (let i = 0; i < M.P[pi].pos.n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; const e = m.get(k); if (e) L.push([e[0], e[1], pi, i]); else m.set(k, [pi, i]); } } return L; })();
const res = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; let k = 0; const t0 = Date.now();
const memAvail = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
for (const P of poses) { if (res[P.id]) continue; if (memAvail() < 2000) { console.error('停：内存'); break; }
  const L = {}; for (const [kk, v] of Object.entries(P.q)) L[kk] = new T.Quaternion(...v);
  const { out } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1, 2, 3, 4] });
  const r = { all: [0, null], waist: [0, null], other: [0, null] };
  for (const [p1, i1, p2, i2] of SEAM) { const a = out[p1], b = out[p2]; const d = Math.hypot(a[3*i1]-b[3*i2], a[3*i1+1]-b[3*i2+1], a[3*i1+2]-b[3*i2+2]) * 1000;
    const at = () => [a[3*i1], a[3*i1+1], a[3*i1+2]].map(v => +v.toFixed(3)).concat([NM[p1] + '|' + NM[p2]]);
    const w = (p1 === 1 && p2 === 2) || (p1 === 2 && p2 === 1); if (d > r.all[0]) r.all = [d, at()]; if (w && d > r.waist[0]) r.waist = [d, at()]; if (!w && d > r.other[0]) r.other = [d, at()]; }
  for (const x of ['all', 'waist', 'other']) r[x][0] = +r[x][0].toFixed(3);
  res[P.id] = r; if (++k % 10 === 0) fs.writeFileSync(of, JSON.stringify(res)); }
fs.writeFileSync(of, JSON.stringify(res)); console.error(`seamscan ${Object.keys(res).length}/${poses.length}（本次 ${k}，${((Date.now() - t0) / 1000).toFixed(0)} s）`);
