// 180° 缝连续性：node tools/seam.mjs <glb> <out.json> [N随机路径=40] [步长°=0.5]
// 路径：audit 的 Euler 路径（x,y 固定，z 80→100）+ N 条随机大圆路径，每条都穿过总转角 α = 180°（q(t) = slerp 于一个 α=170° 和其过 180° 的延长上，跨度 30°）
// 测量：左肩区（离枢轴 22 cm、x>0.05）皮肤+上衣顶点每步最大位移 mm；报告每条路径 最大步 / 中位步 / 比，及 α 跨 180° 那一步
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa'; const [F, OUTF, NN, ST] = process.argv.slice(2); const M = await loadModel(F); const STATE = !!process.env.STATE; const N = +(NN || 40), step = +(ST || 0.5); const R = Math.PI / 180;
const C = M.restW.leftUpperArm; const sel = {}; for (const pi of [0, 1]) { const X = M.P[pi].X; const s = []; for (let i = 0; i < X.length / 3; i++) if (X[3*i] > 0.05 && Math.hypot(X[3*i]-C.x, X[3*i+1]-C.y, X[3*i+2]-C.z) < 0.22) s.push(i); sel[pi] = s; }
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const paths = [];
for (const [x, y] of [[-90, -90], [-45, -135]]) paths.push({ name: `E x${x} y${y}`, q: t => new T.Quaternion().setFromEuler(new T.Euler(x * R, y * R, (80 + t) * R, 'XYZ')), len: 20 });
for (let k = 0; k < N; k++) { // 随机轴 a，角 α 从 165° 到 195°（绕同一轴连续转，跨 180°），再左乘一个随机小旋转 b（让路径不总在单轴上）
  const a = new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); const bax = new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); const bang = (rnd() - 0.5) * 40 * R;
  paths.push({ name: `R${k}`, q: t => new T.Quaternion().setFromAxisAngle(bax, bang * t / 30).multiply(new T.Quaternion().setFromAxisAngle(a, (165 + t) * R)), len: 30 }); }
const out = [];
for (const P of paths) { let prev = null, pa = null; M.jfState = STATE ? {} : null; const st = []; for (let t = 0; t <= P.len + 1e-9; t += step) { const q = P.q(t); const al = 2 * Math.acos(Math.min(1, Math.abs(q.w))) / R;
    const { out: O } = skinAll(M, { leftUpperArm: q }, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] });
    if (prev) { let mx = 0; for (const pi of [0, 1]) for (const i of sel[pi]) { const a = O[pi], b = prev[pi]; const d = Math.hypot(a[3*i]-b[3*i], a[3*i+1]-b[3*i+1], a[3*i+2]-b[3*i+2]); if (d > mx) mx = d; } st.push({ t: +t.toFixed(2), al: +al.toFixed(1), mm: +(mx * 1000).toFixed(2) }); }
    prev = O; pa = al; }
  const s = st.map(x => x.mm).sort((a, b) => a - b); const med = s[Math.floor(s.length / 2)]; const worst = st.reduce((a, b) => b.mm > a.mm ? b : a); out.push({ name: P.name, med, worst, ratio: +(worst.mm / med).toFixed(2), maxAl: Math.max(...st.map(x => x.al)) }); }
const ws = out.map(o => o.worst.mm), rs = out.map(o => o.ratio);
const sum = { paths: out.length, maxStep: Math.max(...ws), maxRatio: Math.max(...rs), medOfMed: out.map(o => o.med).sort((a, b) => a - b)[Math.floor(out.length / 2)], over4x: out.filter(o => o.ratio > 4).length };
fs.writeFileSync(OUTF, JSON.stringify({ sum, out }, null, 1)); console.log(JSON.stringify(sum)); for (const o of out.slice(0, 4)) console.log(o.name, o.med, JSON.stringify(o.worst), o.ratio);
