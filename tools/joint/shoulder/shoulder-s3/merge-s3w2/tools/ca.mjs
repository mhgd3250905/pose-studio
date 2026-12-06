// 交叉内收区指标：node tools/ca.mjs <glb> [tag]  → 开哥姿势区域位移 + 右肩胛前伸扫描 + 背面轮廓宽（同 audit-a1 crossarm/ca25 口径）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { armSTP } from '../site/jointcorr-shoulder.js'; import { scapPE } from '../site/jointcorr-scap.js'; import { topo } from '../lib/c2-lib.mjs';
WA.on = true; WA.mode = 'sepa';
const [F, TAG] = process.argv.slice(2); const M = await loadModel(F);
const code = JSON.parse(fs.readFileSync(`${process.env.PS_JOINT}/audit-a1/out/pose-crossarm-raw.json`, 'utf8').trim().split('\n').pop()); const PEL = [0, 0.9633286653284275, 0.0082285];
const REG = { capLat: (x, y, z, s) => s * x > 0.17 && s * x < 0.27 && y > 1.30 && y < 1.44, capPost: (x, y, z, s) => s * x > 0.13 && s * x < 0.24 && y > 1.27 && y < 1.43 && z < -0.03,
  postAx: (x, y, z, s) => s * x > 0.09 && s * x < 0.20 && y > 1.18 && y < 1.30 && z < -0.02, scap: (x, y, z, s) => s * x > 0.03 && s * x < 0.15 && y > 1.20 && y < 1.42 && z < -0.05,
  clav: (x, y, z, s) => s * x > 0.03 && s * x < 0.17 && y > 1.37 && y < 1.46 && z > -0.01, sideChest: (x, y, z, s) => s * x > 0.12 && s * x < 0.185 && y > 1.12 && y < 1.27 && Math.abs(z) < 0.05 };
const sel = {}; for (const [rn, f] of Object.entries(REG)) for (const [sd, s] of [['L', 1], ['R', -1]]) { const L = []; for (const pi of [0, 1]) { const X = M.P[pi].X; for (let i = 0; i < X.length / 3; i++) if (f(X[3*i], X[3*i+1], X[3*i+2], s)) L.push([pi, i]); } sel[rn + sd] = L; }
const mkL = (over = {}) => { const L = {}; for (const [k, v] of Object.entries({ ...code.q, ...over })) L[k] = new T.Quaternion(...v).normalize(); return L; };
const regs = O => Object.fromEntries(Object.entries(sel).map(([k, S]) => { let m = 0, mx = 0, v = [0, 0, 0]; for (const [pi, i] of S) { const d = [0, 1, 2].map(c => O[pi][3*i+c] - M.P[pi].X[3*i+c]); m += Math.hypot(...d); mx = Math.max(mx, Math.hypot(...d)); v = v.map((a, c) => a + d[c]); } return [k, [+(m / S.length * 1000).toFixed(1), +(mx * 1000).toFixed(1), ...v.map(a => +(a / S.length * 1000).toFixed(1))]]; }));
const sil = O => { const r = {}; for (const yy of [1.20, 1.25, 1.30, 1.35]) { let mn = 9, mx = -9; for (const pi of [0, 1]) { const Y = O[pi]; for (let i = 0; i < Y.length / 3; i++) if (Math.abs(Y[3*i+1] - yy) < 0.004 && Y[3*i+2] < 0.25) { mn = Math.min(mn, Y[3*i]); mx = Math.max(mx, Y[3*i]); } } r[yy] = [+mn.toFixed(3), +mx.toFixed(3)]; } return r; };
const res = { file: F, md5: null };
const L0 = mkL(); res.arm = {}; for (const [s, sg] of [['left', 1], ['right', -1]]) { const d0 = M.restW[s + 'Forearm'].clone().sub(M.restW[s + 'UpperArm']).normalize(); const r0 = new T.Quaternion().setFromUnitVectors(d0, new T.Vector3(sg, 0, 0)); res.arm[s] = armSTP(L0[s + 'UpperArm'].toArray(), d0.toArray(), sg, r0.toArray()).map(v => +v.toFixed(1)); }
res.scapPE = scapPE(code.q.rightScapula, -1).map(v => +v.toFixed(1));
{ const { out: O } = skinAll(M, mkL(), PEL, { mask: M.dqsMask, prims: [0, 1] }); res.full = regs(O); res.sil = sil(O); fs.writeFileSync(`out/ca-${TAG || 'x'}.bin`, Buffer.concat([0, 1].map(pi => Buffer.from(new Float32Array(O[pi]).buffer)))); }
// 背部驼峰/台阶：右侧背区（x −0.22..−0.02, y 1.12..1.42, z < −0.02）沿静止法线的外鼓 dn（mm）均/最大，与 dn 的离散拉普拉斯（一圈均值 − 自身）95 分位/最大（台阶、凹口尖锐度）
{ const O = Float64Array.from(fs.readFileSync(`out/ca-${TAG || 'x'}.bin`).buffer.slice(0)); const PB = {}; let off = 0; for (const pi of [0, 1]) { const n = M.P[pi].pos.n; PB[pi] = new Float32Array(O.buffer ? new Float32Array(fs.readFileSync(`out/ca-${TAG || 'x'}.bin`).buffer).slice(off, off + 3 * n) : []); off += 3 * n; }
  const hump = {}; for (const [sd, sg] of [['R', -1], ['L', 1]]) { const dnAll = [], lap = []; for (const pi of [1]) { const p = M.P[pi]; const tp = topo(p); const ix = tp.ix; const vn = new Float64Array(tp.nw * 3);
      for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2]; const X = p.X; const ux = X[3*b]-X[3*a], uy = X[3*b+1]-X[3*a+1], uz = X[3*b+2]-X[3*a+2], vx = X[3*c]-X[3*a], vy = X[3*c+1]-X[3*a+1], vz = X[3*c+2]-X[3*a+2]; const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; for (const q of [a, b, c]) { const v = tp.Wd[q]; vn[3*v] += nx; vn[3*v+1] += ny; vn[3*v+2] += nz; } }
      const dn = new Float64Array(tp.nw), inR = new Uint8Array(tp.nw); const Y = PB[pi];
      for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; const l = Math.hypot(vn[3*v], vn[3*v+1], vn[3*v+2]) || 1; dn[v] = ((Y[3*i]-x) * vn[3*v] + (Y[3*i+1]-y) * vn[3*v+1] + (Y[3*i+2]-z) * vn[3*v+2]) / l * 1000;
        if (sg * x > 0.02 && sg * x < 0.22 && y > 1.12 && y < 1.42 && z < -0.02) { inR[v] = 1; dnAll.push(dn[v]); } }
      for (let v = 0; v < tp.nw; v++) { if (!inR[v]) continue; let s = 0, m = 0; for (const u of tp.nb[v]) { s += dn[u]; m++; } if (m) lap.push(Math.abs(s / m - dn[v])); } }
    dnAll.sort((a, b) => a - b); lap.sort((a, b) => a - b); const q = (A, f) => A[Math.min(A.length - 1, Math.floor(A.length * f))];
    hump[sd] = { dnMean: +(dnAll.reduce((a, b) => a + b, 0) / dnAll.length).toFixed(1), dnMax: +q(dnAll, 1).toFixed(1), dn95: +q(dnAll, 0.95).toFixed(1), lap95: +q(lap, 0.95).toFixed(2), lapMax: +q(lap, 1).toFixed(2) }; }
  res.hump = hump; }
res.sweep = {}; for (const deg of [12.5, 25, 46.7]) { const { out: O } = skinAll(M, mkL({ rightScapula: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), deg * Math.PI / 180).toArray() }), PEL, { mask: M.dqsMask, prims: [0, 1] }); const r = regs(O); res.sweep[deg] = { postAxR: r.postAxR, scapR: r.scapR, sideChestR: r.sideChestR, clavR: r.clavR }; }
// 只肩胛前伸 25°，其余静止
{ const L = { rightScapula: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), 25 * Math.PI / 180) }; const { out: O } = skinAll(M, L, PEL, { mask: M.dqsMask, prims: [0, 1] }); const r = regs(O); res.scapOnly25 = { postAxR: r.postAxR, scapR: r.scapR, sideChestR: r.sideChestR, clavR: r.clavR }; }
const f = r => `${r[0]}/${r[1]}`;
console.log(`[${TAG}] arm L ${res.arm.left} R ${res.arm.right} scapPE ${res.scapPE}`);
console.log(' full: ' + ['postAx', 'scap', 'sideChest', 'clav', 'capLat', 'capPost'].map(k => `${k} R ${f(res.full[k + 'R'])} L ${f(res.full[k + 'L'])}`).join(' | '));
console.log(' sil: ' + JSON.stringify(res.sil) + ' 背外鼓 dn 均/95/最大 · 台阶 lap95/最大: ' + ['R', 'L'].map(k => `${k} ${res.hump[k].dnMean}/${res.hump[k].dn95}/${res.hump[k].dnMax} · ${res.hump[k].lap95}/${res.hump[k].lapMax}`).join('  '));
console.log(' sweep(背/腋后/侧胸/锁骨 均): ' + Object.entries(res.sweep).map(([d, r]) => `${d}° ${r.scapR[0]}/${r.postAxR[0]}/${r.sideChestR[0]}/${r.clavR[0]}`).join('  ') + ` | 只肩胛25° ${res.scapOnly25.scapR[0]}/${res.scapOnly25.postAxR[0]}/${res.scapOnly25.sideChestR[0]}/${res.scapOnly25.clavR[0]}`);
fs.writeFileSync(`out/ca-${TAG || 'x'}.json`, JSON.stringify(res, null, 1));
