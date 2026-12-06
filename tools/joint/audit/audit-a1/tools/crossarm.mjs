// 交叉内收（开哥 PSA1 码）诊断：node tools/crossarm.mjs  → out/crossarm.json + 控制台表
// 模型：V5（v5-2026-11-18 68dcdd98）、k1b（joint-k1b 94547d22，S1 之前肩）、现网（merge-s2 5372cac0）；变体：全量 / 去肩胛旋转 / 去肩辅助骨 / 去 corrS
import fs from 'node:fs'; import { loadModel, skinAll, drive, boneWorld, corrWS, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const V = `${process.env.PS_JOINT}`;
const MODELS = { v5: `${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`, k1b: V + '/joint-k1b/site/model/coach-v6j.glb', cur: V + '/merge-s2/site/model/coach-v6j.glb' };
const code = JSON.parse(fs.readFileSync('out/pose-crossarm-raw.json', 'utf8').trim().split('\n').pop());
const PEL = [0, 0.9633286653284275, 0.0082285];
const mkL = (over = {}) => { const L = {}; for (const [k, v] of Object.entries({ ...code.q, ...over })) L[k] = new T.Quaternion(...v).normalize(); return L; };
const R = Math.PI / 180;
// 区域（静止坐标，s = 侧符号 +1 左 / −1 右）
const REGIONS = {
  capLat: (x, y, z, s) => s * x > 0.17 && s * x < 0.27 && y > 1.30 && y < 1.44,           // 肩外侧/三角肌帽
  capPost: (x, y, z, s) => s * x > 0.13 && s * x < 0.24 && y > 1.27 && y < 1.43 && z < -0.03,   // 肩后（三角肌后束）
  postAx: (x, y, z, s) => s * x > 0.09 && s * x < 0.20 && y > 1.18 && y < 1.30 && z < -0.02,   // 腋后壁
  scap: (x, y, z, s) => s * x > 0.03 && s * x < 0.15 && y > 1.20 && y < 1.42 && z < -0.05,    // 肩胛背面
  clav: (x, y, z, s) => s * x > 0.03 && s * x < 0.17 && y > 1.37 && y < 1.46 && z > -0.01,    // 锁骨上缘/前
  sideChest: (x, y, z, s) => s * x > 0.12 && s * x < 0.185 && y > 1.12 && y < 1.27 && Math.abs(z) < 0.05,
};
const out = { pose: code.q, models: {} };
const qinfo = (q) => { const a = 2 * Math.acos(Math.min(1, Math.abs(q.w))) / R; return +a.toFixed(1); };
function armDir(L, side) { const s = side === 'left' ? 1 : -1; const q = L[side + 'UpperArm']; const d = new T.Vector3(s, 0, 0).applyQuaternion(q); // 局部（相对肩胛）
  const th = Math.acos(Math.max(-1, Math.min(1, -d.y))) / R; const ph = Math.atan2(s * d.x, d.z) / R; return { th: +th.toFixed(1), ph: +ph.toFixed(1), dir: d.toArray().map(v => +v.toFixed(3)), total: qinfo(q) }; }
for (const [mn, mf] of Object.entries(MODELS)) {
  const M = await loadModel(mf); const jf0 = M.jf;
  const sel = {}; for (const [rn, f] of Object.entries(REGIONS)) for (const side of ['left', 'right']) { const s = side === 'left' ? 1 : -1; const L = []; for (const pi of [0, 1]) { const X = M.P[pi].X; for (let i = 0; i < X.length / 3; i++) if (f(X[3*i], X[3*i+1], X[3*i+2], s)) L.push([pi, i]); } sel[rn + (side === 'left' ? 'L' : 'R')] = L; }
  // 肩胛骨权重分布
  const scapW = {}; for (const side of ['left', 'right']) { const b = M.R.names.indexOf(side + 'Scapula'); let n = 0, sw = 0; const yr = [9, -9]; for (const pi of [0, 1]) { const p = M.P[pi]; for (let i = 0; i < p.pos.n; i++) for (let c = 0; c < 4; c++) if (p.J.arr[4*i+c] === b && p.W.arr[4*i+c] > 0.05) { n++; sw += p.W.arr[4*i+c]; yr[0] = Math.min(yr[0], p.X[3*i+1]); yr[1] = Math.max(yr[1], p.X[3*i+1]); } } scapW[side] = { verts: n, wsum: +sw.toFixed(1), yRange: yr.map(v => +v.toFixed(3)) }; }
  const helperNames = (jf0?.helpers || []).filter(h => /Shoulder/.test(h.name)).map(h => h.name);
  const variants = { full: {}, noScap: { over: { rightScapula: [0, 0, 0, 1] } }, noHelper: { noHelp: true }, noCorrS: { noCorrS: true }, noHelperNoScap: { noHelp: true, over: { rightScapula: [0, 0, 0, 1] } } };
  const res = { file: mf, scapulaWeights: scapW, helpers: helperNames, variants: {} }; const REST = {}; for (const pi of [0, 1]) REST[pi] = M.P[pi].X;
  let base = null;
  for (const [vn, o] of Object.entries(variants)) {
    if (o.noHelp && !helperNames.length) continue;
    M.jf = o.noHelp && jf0 ? { ...jf0, helpers: jf0.helpers.filter(h => !/Shoulder/.test(h.name)) } : jf0;
    const L = mkL(o.over); const Ld = mkL(o.over); drive(M, Ld); const W = boneWorld(M, Ld, PEL);
    const { out: O } = skinAll(M, L, PEL, { mask: M.dqsMask, prims: [0, 1], noCorrS: !!o.noCorrS });
    const bones = {}; for (const n of ['rightScapula', 'rightUpperArm', 'rightForearm', 'leftScapula', 'leftUpperArm', 'leftForearm', ...helperNames]) if (W[n]) { const p = new T.Vector3().setFromMatrixPosition(W[n]); const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(W[n])); bones[n] = { pos: p.toArray().map(v => +v.toFixed(3)), dRest_mm: +(p.distanceTo(M.restW[n]) * 1000).toFixed(1), rotDeg: qinfo(q), localRotDeg: Ld[n] ? qinfo(Ld[n]) : 0 }; }
    const cw = M.corrS ? (corrWS(M, mkL(o.over)) || []).map(v => +v.toFixed(3)) : null;
    const reg = {}; for (const [rk, L2] of Object.entries(sel)) { let s = 0, mx = 0, sx = [0, 0, 0]; for (const [pi, i] of L2) { const d = [O[pi][3*i] - REST[pi][3*i], O[pi][3*i+1] - REST[pi][3*i+1], O[pi][3*i+2] - REST[pi][3*i+2]]; const l = Math.hypot(...d); s += l; mx = Math.max(mx, l); sx[0] += d[0]; sx[1] += d[1]; sx[2] += d[2]; }
      const n = L2.length || 1; reg[rk] = { n: L2.length, meanDisp_mm: +(s / n * 1000).toFixed(1), maxDisp_mm: +(mx * 1000).toFixed(1), meanVec_mm: sx.map(v => +(v / n * 1000).toFixed(1)) }; }
    // 与 full 的差（贡献）
    let contrib = null; if (vn === 'full') base = O; else { contrib = {}; for (const [rk, L2] of Object.entries(sel)) { let s = 0, mx = 0; for (const [pi, i] of L2) { const l = Math.hypot(O[pi][3*i] - base[pi][3*i], O[pi][3*i+1] - base[pi][3*i+1], O[pi][3*i+2] - base[pi][3*i+2]); s += l; mx = Math.max(mx, l); } contrib[rk] = [+(s / (L2.length || 1) * 1000).toFixed(1), +(mx * 1000).toFixed(1)]; } }
    // 背面正交轮廓宽度（只皮肤+衬衫，相机在 −z）：各高度 y 的左右最外 x
    const rows = {}; for (const yy of [1.20, 1.25, 1.30, 1.35, 1.40, 1.44]) { let mn = 9, mxx = -9; for (const pi of [0, 1]) { const Y = O[pi]; for (let i = 0; i < Y.length / 3; i++) if (Math.abs(Y[3*i+1] - yy) < 0.004 && Y[3*i+2] < 0.25) { mn = Math.min(mn, Y[3*i]); mxx = Math.max(mxx, Y[3*i]); } } rows[yy] = [+mn.toFixed(3), +mxx.toFixed(3)]; }
    res.variants[vn] = { bones, corrS: cw, regions: reg, contribVsFull: contrib, silhouetteRows: rows, arm: { left: armDir(Ld, 'left'), right: armDir(Ld, 'right') } };
    if (vn === 'full') { fs.writeFileSync(`out/crossarm-${mn}.bin`, Buffer.concat([0, 1].map(pi => Buffer.from(new Float32Array(O[pi]).buffer)))); }
  }
  M.jf = jf0; out.models[mn] = res;
  console.log(`== ${mn} 肩胛权重 L ${JSON.stringify(scapW.left)} R ${JSON.stringify(scapW.right)} helpers ${helperNames.length}`);
  for (const [vn, v] of Object.entries(res.variants)) { console.log(` [${vn}] corrS ${v.corrS ? v.corrS.filter(x => x).length + '非零' : '-'} arm L ${JSON.stringify(v.arm.left)} R θ${v.arm.right.th} φ${v.arm.right.ph}`);
    console.log('   区域 均/最大位移 mm: ' + Object.entries(v.regions).map(([k, r]) => `${k} ${r.meanDisp_mm}/${r.maxDisp_mm}`).join(' | '));
    if (v.contribVsFull) console.log('   与全量差 均/最大 mm: ' + Object.entries(v.contribVsFull).map(([k, r]) => `${k} ${r[0]}/${r[1]}`).join(' | '));
    console.log('   背面轮廓 x(y): ' + Object.entries(v.silhouetteRows).map(([y, r]) => `${y}:${r[0]}..${r[1]}`).join(' '));
    console.log('   骨: ' + Object.entries(v.bones).filter(([n]) => /Scapula|Blend/.test(n)).map(([n, b]) => `${n.replace('Shoulder', 'Sh')} Δ${b.dRest_mm}mm 局部转${b.localRotDeg}°`).join(' | ')); }
}
fs.writeFileSync('out/crossarm.json', JSON.stringify(out, null, 1));
