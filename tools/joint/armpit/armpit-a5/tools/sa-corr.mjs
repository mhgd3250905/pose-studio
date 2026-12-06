// 体检 #5 腋前褶顶小钩线 修正组 corrSA builder（离线；只追加 morph 槽，原 BIN / bufferView 逐字节保留）
// 成因（armpit-a5 README）：①站姿正面左「浮线」= 页面法线（S1 权重场蒙皮的底法线；corrS 只改位置不改法线）比实际几何更朝向镜头，
//   屏幕空间描边切平面判据在腋前褶陡壁上误判成遮挡轮廓；②褶顶「钩」= 腋前褶顶的凹槽上端是 U 形圆头，遮挡轮廓沿槽壁绕顶回钩（真实几何）。
// 修法：新增组 corrSA（prims 默认 [1] 衬衫，2 槽：左/右），驱动 = corrWeightsS，配置复制 corrS 的 th/ph/tw/tw0/sides，targets 只取站姿结点 (ti 1 = 12.9°, pj 4 = 107.4°) 左右
//   → 权重与 corrS 站姿结点槽逐位相同（站姿 0.9991，θ 0–30 × φ 40–160 × ψ 帐篷渐退，连续，不按姿势开关）。
//   目标（站姿姿势空间）：腋前褶顶区内加权拉普拉斯/Taubin 整形（填平 U 形槽顶），区内法线 = 整形后平滑几何法线（渐退混合）；
//   位移/法线经每顶点 LBS/DQS 线性映射求逆、除以站姿权重，存为绑定空间 morph（POSITION + NORMAL，float32 原值）。
// usage: node tools/sa-corr.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, T } from '../lib/rig.mjs'; import { readGlb, meshData } from '../lib/glb.mjs';
import { poseFull, inv3cm, mulcm, readS } from '../lib/skinx.mjs'; import { reshape } from '../lib/fair.mjs';
import { corrWeightsS } from '../site/jointcorr-shoulder.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready; process.env.WA = process.env.WA || '';
const [IN, PJ, OUT, REP] = process.argv.slice(2); const prm = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const M = await loadModel(IN); const gI = await readGlb(IN);
if (!M.jf?.corrS) throw Error('输入没有 corrS'); if (M.jf.corrSA) throw Error('输入已有 corrSA');
const CS = M.jf.corrS; const PR = prm.prims || [1];
const cfgSA = { version: 'sa1', prims: PR, th: CS.th, ph: CS.ph, tw: CS.tw, tw0: CS.tw0, sides: JSON.parse(JSON.stringify(CS.sides)), targets: [{ side: 'left', ti: 1, pj: 4, name: 'leftShSA_t12.9_p107.4' }, { side: 'right', ti: 1, pj: 4, name: 'rightShSA_t12.9_p107.4' }] };
const pose = JSON.parse(fs.readFileSync(prm.pose || 'out/pose-stand.json', 'utf8')); const L = {}; for (const [k, v] of Object.entries(pose.q)) L[k] = new T.Quaternion(...v).normalize();
const r0 = poseFull(M, L, pose.p, { needE: true, prims: PR }); const wS = corrWeightsS(cfgSA, r0.Q); // [左, 右]
const P = meshData(gI); const res = reshape(P, r0.F, r0.PN, prm.shape);
const D = {}, DN = {}; const st = { wStand: wS, perPrim: {} };
for (const pi of PR) { const nn = M.P[pi].pos.n, o = r0.off[pi]; const d = [new Float32Array(nn * 3), new Float32Array(nn * 3)], dn = [new Float32Array(nn * 3), new Float32Array(nn * 3)]; let np = 0, nN = 0, mxP = 0, mxN = 0;
  for (let i = 0; i < nn; i++) { const v = o + i; const s = r0.F[3*v] >= 0 ? 0 : 1; const w = wS[s]; if (!(w > 0)) continue; const Ei = inv3cm(Array.from(r0.E[pi].subarray(9*i, 9*i+9)));
    const dw = [res.F2[3*v] - r0.F[3*v], res.F2[3*v+1] - r0.F[3*v+1], res.F2[3*v+2] - r0.F[3*v+2]];
    if (dw[0] || dw[1] || dw[2]) { const db = mulcm(Ei, dw); for (let c = 0; c < 3; c++) d[s][3*i+c] = db[c] / w; np++; mxP = Math.max(mxP, Math.hypot(...dw)); }
    const n2 = [res.N2[3*v], res.N2[3*v+1], res.N2[3*v+2]], n1 = [r0.PN[3*v], r0.PN[3*v+1], r0.PN[3*v+2]];
    if (n2[0] !== n1[0] || n2[1] !== n1[1] || n2[2] !== n1[2]) { const tb = mulcm(Ei, n2); const l = Math.hypot(...tb); const nb = r0.NB[pi]; const lb = Math.hypot(nb[3*i], nb[3*i+1], nb[3*i+2]);
      for (let c = 0; c < 3; c++) dn[s][3*i+c] = (tb[c] / l * lb - nb[3*i+c]) / w; nN++; mxN = Math.max(mxN, Math.acos(Math.max(-1, Math.min(1, n1[0]*n2[0] + n1[1]*n2[1] + n1[2]*n2[2]))) * 180 / Math.PI); } }
  D[pi] = d; DN[pi] = dn; st.perPrim[pi] = { posVerts: np, nrmVerts: nN, maxPosMm: +(mxP * 1000).toFixed(3), maxNrmDeg: +mxN.toFixed(2) }; }
// ---- 写 glb（同 seam-shoe hs-corr.mjs：值视图 float32 原值，不加指数滤波）
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let bo = binLen; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride) => { const count = raw.byteLength / stride; const enc = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: bo, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); bo += enc.byteLength; if (pad4(bo)) { parts.push(Buffer.alloc(pad4(bo))); bo += pad4(bo); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const sparseAcc = (d) => { const n = d.length / 3; const idx = []; for (let i = 0; i < n; i++) if (d[3*i] || d[3*i+1] || d[3*i+2]) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = d[3*i]; V[3*j+1] = d[3*i+1]; V[3*j+2] = d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const a = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) a.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12) } };
  J.accessors.push(a); return J.accessors.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; for (const pr of prims) if (pr.targets.length !== off0) throw Error('各图元 morph 数不同');
const zeroAcc = {}; for (let k = 0; k < prims.length; k++) if (!PR.includes(k)) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
const acP = {}, acN = {}; const anyN0 = PR.some(pi => DN[pi].some(d => d.some(x => x))); for (const pi of PR) { acP[pi] = D[pi].map(sparseAcc); if (anyN0) acN[pi] = DN[pi].map(sparseAcc); }
const anyN = PR.some(pi => DN[pi].some(d => d.some(x => x))); // 法线增量全 0 时不写 NORMAL（与 corrS 同：只有 POSITION）
prims.forEach((pr, k) => { for (let t = 0; t < 2; t++) pr.targets.push(PR.includes(k) ? (anyN ? { POSITION: acP[k][t], NORMAL: acN[k][t] } : { POSITION: acP[k][t] }) : { POSITION: zeroAcc[k] }); });
const names = cfgSA.targets.map(t => t.name);
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...names.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...names];
J.extras.jointFix.corrSA = { ...cfgSA, offset: off0, params: prm, tool: 'armpit-a5/tools/sa-corr.mjs' };
J.buffers[0].byteLength = bo; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j sa1 armpit-fold corr (armpit-a5/tools/sa-corr.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
// 自检：原视图逐字节；新模型站姿位置/法线 = 目标；权重 ≡ corrS 站姿结点槽（随机 5000 组）
const g2 = await readGlb(OUT); let bad = 0; gI.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const M2 = await loadModel(OUT); const r2 = poseFull(M2, L, pose.p); let ep = 0, en = 0; for (let i = 0; i < r2.F.length; i++) { ep = Math.max(ep, Math.abs(r2.F[i] - res.F2[i])); en = Math.max(en, Math.abs(r2.PN[i] - res.N2[i])); }
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648); const rq = () => { const u = [rnd(), rnd(), rnd()]; return [Math.sqrt(1-u[0])*Math.sin(2*Math.PI*u[1]), Math.sqrt(1-u[0])*Math.cos(2*Math.PI*u[1]), Math.sqrt(u[0])*Math.sin(2*Math.PI*u[2]), Math.sqrt(u[0])*Math.cos(2*Math.PI*u[2])]; };
const C0 = g2.json.extras.jointFix.corrS, C1 = g2.json.extras.jointFix.corrSA; let wd = 0; for (let s = 0; s < 5000; s++) { const Q = { leftUpperArm: rq(), rightUpperArm: rq() }; const a = corrWeightsS(C0, Q), b2 = corrWeightsS(C1, Q); if (a[2] !== b2[0] || a[3] !== b2[1]) wd++; }
const rep = { ...st, offset: off0, shape: { dmaxMm: +(res.dmax * 1000).toFixed(3), nPos: res.nPos, nNrm: res.nNrm }, size: fs.statSync(OUT).size, origViewMismatch: bad, standPosErrMm: +(ep * 1000).toFixed(5), standNrmErr: +en.toFixed(6), weightMismatch: wd };
console.log(JSON.stringify(rep)); if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
