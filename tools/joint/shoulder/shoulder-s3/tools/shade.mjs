// 卡通着色暗斑（CPU，上衣 prim1）：node tools/shade.mjs <glb> <tag>   开哥交叉姿势，页面法线 = 底法线 + Σ w·ΔN（corrS/corrS3/corrP 带 NORMAL 的槽）经每顶点 LBS/DQS 线性映射；
//   对照 = 姿势后几何法线（焊接一圈面积加权，再拉普拉斯平滑 2 次）。光 = toon-r6 uLight 视空间 (-0.45,0.75,0.55) 按 shots 机位换到世界；阈值 nl = 0.10。
//   区域：右侧腋前侧 sideAx（x −0.19..−0.10, y 1.12..1.30, z −0.02..0.08）、右上背 back（x −0.20..−0.02, y 1.15..1.42, z < −0.02）、右肩全区 all（离右肩枢轴 0.30 m）。
//   报告每机位每区：可见顶点数、页面暗 / 几何暗 比例、假暗（页面暗且几何亮）、假亮、法线夹角 p95/max（°）。
import fs from 'node:fs'; import { loadModel, skinAll, skinMats, T, WA } from '../lib/rig.mjs'; import { acc } from '../lib/glb.mjs'; import { topo } from '../lib/c2-lib.mjs';
import { corrWeightsS } from '../site/jointcorr-shoulder.js'; import { corrWeightsS3, corrWeightsP } from '../site/jointcorr-scap.js';
WA.on = true; WA.mode = 'sepa';
const [F, TAG] = process.argv.slice(2); const M = await loadModel(F); const g = M.g; const PI = 1; const p = M.P[PI]; const n = p.pos.n;
const code = JSON.parse(fs.readFileSync('../audit-a1/out/pose-crossarm-raw.json', 'utf8').trim().split('\n').pop()); const PEL = [0, 0.9633286653284275, 0.0082285];
const L = {}; for (const [k, v] of Object.entries(code.q)) L[k] = new T.Quaternion(...v).normalize(); const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w];
const readS = ai => { const a = g.json.accessors[ai]; const o = new Float64Array(a.count * 3); if (a.bufferView != null) { const b = acc(g, ai).arr; o.set(b); } if (a.sparse) { const s = a.sparse; const iv = g.views[s.indices.bufferView], vv = g.views[s.values.bufferView];
  const I = new Uint32Array(iv.buffer.slice(iv.byteOffset, iv.byteOffset + 4 * s.count)), V = new Float32Array(vv.buffer.slice(vv.byteOffset, vv.byteOffset + 12 * s.count)); for (let j = 0; j < s.count; j++) for (let c = 0; c < 3; c++) o[3 * I[j] + c] += V[3 * j + c]; } return o; };
const pr = g.json.meshes[0].primitives[PI]; const N0 = acc(g, pr.attributes.NORMAL).arr; const NB = Float64Array.from(N0); const jf = M.jf; let nslots = 0;
for (const [k, fn] of [['corrS', corrWeightsS], ['corrS3', corrWeightsS3], ['corrP', corrWeightsP]]) { const C = jf[k]; if (!C || !(C.prims || []).includes(PI)) continue; const w = fn(C, Q);
  w.forEach((wk, j) => { if (!wk) return; const t = pr.targets[C.offset + j]; if (t.NORMAL == null) return; nslots++; const D = readS(t.NORMAL); for (let q = 0; q < NB.length; q++) NB[q] += wk * D[q]; }); }
const A = skinAll(M, L, PEL, { mask: M.dqsMask, prims: [PI] }); const X = A.out[PI]; const S = skinMats(M, A.W, null);
const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
const linA = i => { const e = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; e[0] += w*m[0]; e[1] += w*m[1]; e[2] += w*m[2]; e[3] += w*m[4]; e[4] += w*m[5]; e[5] += w*m[6]; e[6] += w*m[8]; e[7] += w*m[9]; e[8] += w*m[10]; }
  const k = M.dqsMask ? M.dqsMask(PI, i) : 0; if (k > 0) { let b = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const q = Sq[p.J.arr[4*i+cc]]; sc = q.s; if (!ref) ref = q.q; const sg = (ref.x*q.q.x+ref.y*q.q.y+ref.z*q.q.z+ref.w*q.q.w) < 0 ? -w : w; b[0] += sg*q.q.x; b[1] += sg*q.q.y; b[2] += sg*q.q.z; b[3] += sg*q.q.w; }
    const l2 = Math.hypot(...b); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(b[0]/l2, b[1]/l2, b[2]/l2, b[3]/l2)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]]; for (let j = 0; j < 9; j++) e[j] = (1 - k) * e[j] + k * sc * rr[j]; }
  return new T.Matrix3().fromArray(e); };
const NP = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const v = new T.Vector3(NB[3*i], NB[3*i+1], NB[3*i+2]).applyMatrix3(linA(i)).normalize(); NP[3*i] = v.x; NP[3*i+1] = v.y; NP[3*i+2] = v.z; }
const tp = topo(p); const ix = tp.ix; const G = new Float64Array(tp.nw * 3);
for (let t = 0; t < ix.length; t += 3) { const a = tp.Wd[ix[t]], b = tp.Wd[ix[t+1]], c = tp.Wd[ix[t+2]]; const i0 = ix[t], i1 = ix[t+1], i2 = ix[t+2]; const ux = X[3*i1]-X[3*i0], uy = X[3*i1+1]-X[3*i0+1], uz = X[3*i1+2]-X[3*i0+2], vx = X[3*i2]-X[3*i0], vy = X[3*i2+1]-X[3*i0+1], vz = X[3*i2+2]-X[3*i0+2];
  const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; for (const q of [a, b, c]) { G[3*q] += nx; G[3*q+1] += ny; G[3*q+2] += nz; } }
const nrm = Z => { for (let v = 0; v < tp.nw; v++) { const l = Math.hypot(Z[3*v], Z[3*v+1], Z[3*v+2]) || 1; Z[3*v] /= l; Z[3*v+1] /= l; Z[3*v+2] /= l; } }; nrm(G);
for (let it = 0; it < 2; it++) { const Z = G.slice(); for (let v = 0; v < tp.nw; v++) { let ax = 0, ay = 0, az = 0, m = 0; for (const u of tp.nb[v]) { ax += G[3*u]; ay += G[3*u+1]; az += G[3*u+2]; m++; } if (m) { Z[3*v] = 0.5 * G[3*v] + 0.5 * ax / m; Z[3*v+1] = 0.5 * G[3*v+1] + 0.5 * ay / m; Z[3*v+2] = 0.5 * G[3*v+2] + 0.5 * az / m; } } G.set(Z); nrm(G); }
const P0 = M.restW.rightUpperArm; const REG = { sideAx: (x, y, z) => x > -0.19 && x < -0.10 && y > 1.12 && y < 1.30 && z > -0.02 && z < 0.08, back: (x, y, z) => x > -0.20 && x < -0.02 && y > 1.15 && y < 1.42 && z < -0.02, all: (x, y, z) => Math.hypot(x - P0.x, y - P0.y, z - P0.z) < 0.30 };
const VIEWS = { sideR: [-90, 0], backR: [200, 0], back: [180, 0], top: [180, 70] };
const res = { file: F, nslots, views: {} };
for (const [vn, [yaw, pit]] of Object.entries(VIEWS)) { const r = yaw * Math.PI / 180, e = pit * Math.PI / 180; const zc = new T.Vector3(Math.sin(r) * Math.cos(e), Math.sin(e), Math.cos(r) * Math.cos(e)); const xc = new T.Vector3(0, 1, 0).cross(zc).normalize(); const yc = zc.clone().cross(xc);
  const Lw = xc.clone().multiplyScalar(-0.45).addScaledVector(yc, 0.75).addScaledVector(zc, 0.55).normalize(); const out = {};
  for (const [rn, f] of Object.entries(REG)) { let vis = 0, dP = 0, dG = 0, fD = 0, fL = 0; const ang = []; const seen = new Set();
    for (let i = 0; i < n; i++) { const v = tp.Wd[i]; if (seen.has(v)) continue; if (!f(p.X[3*i], p.X[3*i+1], p.X[3*i+2])) continue; seen.add(v); const gx = G[3*v], gy = G[3*v+1], gz = G[3*v+2]; if (gx * zc.x + gy * zc.y + gz * zc.z < 0.15) continue; vis++;
      const nlP = NP[3*i] * Lw.x + NP[3*i+1] * Lw.y + NP[3*i+2] * Lw.z, nlG = gx * Lw.x + gy * Lw.y + gz * Lw.z; const a = nlP < 0.10, b = nlG < 0.10; if (a) dP++; if (b) dG++; if (a && !b) fD++; if (b && !a) fL++;
      ang.push(Math.acos(Math.max(-1, Math.min(1, NP[3*i] * gx + NP[3*i+1] * gy + NP[3*i+2] * gz))) * 180 / Math.PI); }
    ang.sort((a, b) => a - b); out[rn] = { vis, darkP: dP, darkG: dG, fakeDark: fD, fakeLight: fL, p95: +(ang[Math.floor(ang.length * 0.95)] || 0).toFixed(1), max: +(ang[ang.length - 1] || 0).toFixed(1) }; }
  res.views[vn] = out; }
fs.writeFileSync(`out/shade-${TAG}.json`, JSON.stringify(res)); console.log(TAG, 'slots', nslots); for (const [vn, o] of Object.entries(res.views)) console.log(' ', vn.padEnd(6), Object.entries(o).map(([k, r]) => `${k} vis ${r.vis} 暗P/G ${r.darkP}/${r.darkG} 假暗 ${r.fakeDark} 假亮 ${r.fakeLight} ∠p95 ${r.p95} max ${r.max}`).join(' | '));
