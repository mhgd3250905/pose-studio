// K1 膝部修正形状构建（离线）：在屈膝结点 e ∈ flex[1..] 的关键姿势（两腿同屈、小腿不扭）上求「目标形状」，世界位移经每顶点蒙皮线性映射 A 求逆转回绑定空间，
//   追加为裤子图元 prim 2 的稀疏 morph target（槽位接在已有髋/肘槽位之后，offset 自动取），其余图元 = 无 bufferView 的全零 accessor；
//   驱动配置写进 extras.jointFix.corrK（权重 = site/jointcorr-knee.js corrWeightsK：屈膝角的分段线性连续函数，不看姿势名、不查表）。
// 目标形状（第一性原则）：
//   (1) 体积：膝近似铰链，两骨共枢轴。LBS 把过渡带顶点线性插值 → 前侧（髌前）与截面塌陷；绕枢轴旋转插值（DQS）保持到铰链轴距离 → 前侧补体积。
//       按「姿势后顶点在内角平分方向 b（指向腘窝）上的坐标 o」平滑过渡：o < −oc 取 DQS，o > +oc 取 LBS（dqsIn 给内侧也掺一部分 DQS）。
//   (1b) 腘窝折缝松弛（可选 relK）：一圈面有符号面积比 < r1 的顶点做拉普拉斯平滑（同髋 c2），rho 把朝内的法向分量退回（只理顺、不削肉）。
//   (2) 接触压扁：小腿肚与大腿后侧相遇处，接触面 = 过枢轴、法向 n = (f − u)/|f − u| 的平分面；本段到平分面的有符号距离 t ≤ ε+H 时单调映射
//       g(t) = ε + H·exp((t−ε)/H − 1)（C1、g ≥ t、永不越面），压缩处沿铰链轴横向补宽 (1/g')^β（≤ bmax）近似保截面；只在内侧（o > 0）按 oc2 平滑生效。
//       段归属：soft=0 用静止高度（膝枢轴上/下），soft>0 用小腿权重 wf（0.5 为界，|wf−0.5|/soft 渐入）。
//   (3) 渐退：位移 × (1 − smoothstep(静止离膝枢轴距离, rad0, rad1))，只动本侧膝区顶点。
// usage: node tools/k1-build.mjs <in.glb> <params.json> <out.glb> [report.json]
import fs from 'node:fs';
import { loadModel, skinAll, skinMats, T } from '../lib/rig.mjs';
import { topo, sstep, badness } from '../lib/c2-lib.mjs';
import { readGlb } from '../lib/glb.mjs';
import { vnormals } from '../lib/c2-target.mjs';
import { kneeEP } from '../site/jointcorr-knee.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
await MeshoptEncoder.ready;
const [IN, PJ, OUT, REP] = process.argv.slice(2); const C = JSON.parse(fs.readFileSync(PJ, 'utf8'));
const R = { radSq: null, eps: 0.0015, dqs: 'outer', oc: 0.02, dqsIn: 0, rad: [0.12, 0.17], relK: 0, r0: 0.4, r1: 0.85, relDil: 3, relR: [0.06, 0.10], lam: 0.5, rho: 0, mu: 0, relIn: 0, H: 0, oc2: 0.01, beta: 0.5, bmax: 1.4, kap: 1, soft: 0, sqSm: 0, sqGain: 1, ...(C.R || {}) };
const M = await loadModel(IN); const PI = C.prim ?? 2; const p = M.P[PI]; const tp = topo(p); const n = p.pos.n;
const qE = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ'));
const SD = { left: 1, right: -1 }; const NM = Object.fromEntries(M.R.names.map((nm, b) => [nm, b]));
const SIDE = {};
function hullA(pts) { if (pts.length < 3) return 0; pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]); const lo = [], up = [];
  for (const q of pts) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], q) <= 0) lo.pop(); lo.push(q); } for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], q) <= 0) up.pop(); up.push(q); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let A = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; A += a[0]*b[1] - a[1]*b[0]; } return Math.abs(A) / 2; }
for (const s of ['left', 'right']) { const sg = SD[s]; const P1 = M.restW[s + 'Shin']; const sb = NM[s + 'Shin'], tb = NM[s + 'Thigh'];
  const d = new Float64Array(n), rr = new Float64Array(n), inS = new Uint8Array(n), band = new Uint8Array(n), wf = new Float64Array(n);
  for (let i = 0; i < n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg <= 0) continue; d[i] = -(y - P1.y); rr[i] = Math.hypot(x - P1.x, y - P1.y, z - P1.z); if (rr[i] < Math.max(R.rad[1], (C.R?.radSq || R.rad)[1])) inS[i] = 1;
    let hf = 0, hu = 0; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (!w) continue; const j = p.J.arr[4*i+c]; if (j === sb) hf += w; if (j === tb) hu += w; } wf[i] = hf; if (hf > 0 && hu > 0 && rr[i] < R.rad[1]) band[i] = 1; }
  SIDE[s] = { d, rr, inS, band, wf }; }
const targets = [], stat = [];
const nodesF = C.flex.slice(1).map((e, k) => [k + 1, e]); const rotN = C.rot ? C.rot.map((v, j) => [j, v]) : [[null, 0]];
const SGK = { left: -1, right: 1 }; // 扭转取号：两侧外旋（脚尖朝外，= mkknee 的 r > 0）为正
const AX = s => M.restW[s + 'Foot'].clone().sub(M.restW[s + 'Shin']).normalize().toArray();
// 关键姿势：界面同一欧拉构造 q = Euler(x, y, 0)，迭代求 x、y 使 corrWeightsK 量到的 (e, ψ) 恰为结点值 → 结点上权重精确为 1
function nodeQ(s, e, r) { let x = e, y = SGK[s] * -r; for (let it = 0; it < 30; it++) { const [e1, p1] = kneeEP(qE(x, y, 0).toArray(), AX(s)); x += e - e1; y -= SGK[s] * (r - SGK[s] * p1) * 0.9; } return qE(x, y, 0); }
const posed = (L, mask) => skinAll(M, L, [0, 0.9633, 0.0082], { mask, prims: [PI] });
const RB = { ...R };
for (const [fi, e] of nodesF) for (const [rj, rv] of rotN) {
  for (const k of Object.keys(R)) delete R[k]; Object.assign(R, RB, C.nodeR?.[e] || {}, C.nodeR?.[`${e},${rv}`] || {});
  const QL = nodeQ('left', e, rv), QR = nodeQ('right', e, rv); const mk = () => ({ leftShin: QL.clone(), rightShin: QR.clone() });   // r=0 ≈ tools/mkknee.mjs 的 K-h0-k{e}-r0
  const L = mk(); const { out, W } = posed(L, M.dqsMask); const X = out[PI];
  const md = (pi, i) => (pi === PI && (SIDE.left.band[i] || SIDE.right.band[i])) ? 1 : (M.dqsMask ? M.dqsMask(pi, i) : 0); const Xd = posed(mk(), md).out[PI];
  const S = skinMats(M, W, null); const Sq = S.map(m => { const el = m.elements; const sc = Math.hypot(el[0], el[1], el[2]); const r = new T.Matrix4().set(el[0]/sc, el[4]/sc, el[8]/sc, 0, el[1]/sc, el[5]/sc, el[9]/sc, 0, el[2]/sc, el[6]/sc, el[10]/sc, 0, 0, 0, 0, 1); return { q: new T.Quaternion().setFromRotationMatrix(r), s: sc }; });
  const Dw = new Float64Array(n * 3); const info = {};
  for (const s of ['left', 'right']) { const SS = SIDE[s]; const pos = nm => new T.Vector3().setFromMatrixPosition(W[s + nm]);
    const P = pos('Shin'), u = pos('Thigh').sub(P).normalize(), f = pos('Foot').sub(P).normalize(); const nn = f.clone().sub(u).normalize(), b = u.clone().add(f).normalize();
    const Y = new Float64Array(tp.nw * 3), Y0 = new Float64Array(tp.nw * 3), act = new Uint8Array(tp.nw), side = new Int8Array(tp.nw);
    for (let v = 0; v < tp.nw; v++) { const i = tp.rep[v]; if (!SS.inS[i]) continue; act[v] = 1; side[v] = SS.d[i] < 0 ? -1 : 1;
      let a = 0; if (R.dqs === 'all') a = 1; else if (R.dqs === 'outer') { const o = (X[3*i]-P.x)*b.x + (X[3*i+1]-P.y)*b.y + (X[3*i+2]-P.z)*b.z; a = 1 - sstep((o + R.oc) / (2 * R.oc)); a += (1 - a) * Math.min(1, (R.dqsIn || 0) + (R.dqsInPsi || 0) * Math.abs(rv) / 30); /* K2 dqsInPsi：内侧掺 DQS 的比例随该结点小腿扭转 |ψ| 线性增加（结点形状的连续规则，不按姿势开关） */ }
      for (let k = 0; k < 3; k++) { Y0[3*v+k] = X[3*i+k]; Y[3*v+k] = X[3*i+k] + a * (Xd[3*i+k] - X[3*i+k]); } }
    const sOf = v => (Y[3*v]-P.x)*nn.x + (Y[3*v+1]-P.y)*nn.y + (Y[3*v+2]-P.z)*nn.z;
    let nRel = 0; if (R.relK) { const Xo = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const v = tp.Wd[i]; for (let k = 0; k < 3; k++) Xo[3*i+k] = act[v] ? Y[3*v+k] : X[3*i+k]; }
      const bd = badness(p, tp, Xo); let w = new Float64Array(tp.nw);
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const i = tp.rep[v]; w[v] = (1 - sstep((bd[v] - R.r0) / (R.r1 - R.r0))) * (1 - sstep((SS.rr[i] - R.relR[0]) / (R.relR[1] - R.relR[0]))); if (R.relIn) { const o = (Y[3*v]-P.x)*b.x + (Y[3*v+1]-P.y)*b.y + (Y[3*v+2]-P.z)*b.z; w[v] *= sstep((o + R.relIn) / (2 * R.relIn)); } if (w[v] > 0.01) nRel++; }
      for (let r = 0; r < R.relDil; r++) { const nx = w.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let m = w[v], s2 = 0; for (const u2 of tp.nb[v]) { m = Math.max(m, w[u2]); s2 += w[u2]; } nx[v] = 0.5 * m + 0.5 * s2 / tp.nb[v].length; } w = nx; }
      const Yb = Y.slice(); for (let it = 0; it < R.relK; it++) { const Z = Y.slice(); const lam = (R.mu && it % 2) ? R.mu : R.lam; for (let v = 0; v < tp.nw; v++) { const sv = w[v]; if (!(sv > 0) || !act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Y[3*u2]; ay += Y[3*u2+1]; az += Y[3*u2+2]; } const mm = tp.nb[v].length, a = lam * sv;
          Z[3*v] += a * (ax / mm - Y[3*v]); Z[3*v+1] += a * (ay / mm - Y[3*v+1]); Z[3*v+2] += a * (az / mm - Y[3*v+2]); } Y.set(Z); }
      if (R.rho) { const Nv = vnormals(tp, Y); for (let v = 0; v < tp.nw; v++) { if (!(w[v] > 0) || !act[v]) continue; const dx = Y[3*v]-Yb[3*v], dy = Y[3*v+1]-Yb[3*v+1], dz = Y[3*v+2]-Yb[3*v+2]; const dn = dx*Nv[3*v] + dy*Nv[3*v+1] + dz*Nv[3*v+2];
          if (dn < 0) for (let k = 0; k < 3; k++) Y[3*v+k] -= R.rho * dn * Nv[3*v+k]; } } }
    const Ysq = Y.slice(); let nSq = 0; /* K2：Ysq = 体积层（DQS/松弛）结果；之后的接触压扁位移单独按 radSq 渐退 */ if (R.H) { const hx = u.clone().cross(f).normalize();
      for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; const sg2 = R.soft ? Math.sign(SS.wf[tp.rep[v]] - 0.5) || 1 : side[v]; const st = R.soft ? Math.min(1, Math.abs(SS.wf[tp.rep[v]] - 0.5) / R.soft) : 1; const t = sg2 * sOf(v); if (t >= R.eps + R.H) continue; const o = (Y[3*v]-P.x)*b.x + (Y[3*v+1]-P.y)*b.y + (Y[3*v+2]-P.z)*b.z; const wi = sstep((o + R.oc2) / (2 * R.oc2)); if (!wi) continue;
        const ex = Math.exp(Math.min(0, (t - R.eps) / R.H - 1)); const g = R.eps + R.H * ex; const kk = R.kap * st * wi; const dt = kk * (g - t) * sg2; const kh = 1 + kk * (Math.min(R.bmax, Math.pow(1 / ex, R.beta)) - 1) * (R.bhFade ? 1 - sstep((SS.rr[tp.rep[v]] - (R.bhRad || R.rad)[0]) / ((R.bhRad || R.rad)[1] - (R.bhRad || R.rad)[0])) : 1); /* K2 bhFade：逐顶点横向补宽只在 K1 膝区（rad）内，区外改由截面保持 secK */ const lh = (Y[3*v]-P.x)*hx.x + (Y[3*v+1]-P.y)*hx.y + (Y[3*v+2]-P.z)*hx.z;
        Y[3*v] += dt * nn.x + (kh - 1) * lh * hx.x; Y[3*v+1] += dt * nn.y + (kh - 1) * lh * hx.y; Y[3*v+2] += dt * nn.z + (kh - 1) * lh * hx.z; nSq++; } }
    if (R.H && R.sqSm) { const D0 = new Float64Array(tp.nw * 3); for (let v = 0; v < tp.nw; v++) for (let k = 0; k < 3; k++) D0[3*v+k] = Y[3*v+k] - Ysq[3*v+k]; let Dd = D0;
      for (let it = 0; it < R.sqSm; it++) { const Z = Dd.slice(); for (let v = 0; v < tp.nw; v++) { if (!act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Dd[3*u2]; ay += Dd[3*u2+1]; az += Dd[3*u2+2]; } const mm = tp.nb[v].length;
          Z[3*v] = 0.5 * Dd[3*v] + 0.5 * ax / mm; Z[3*v+1] = 0.5 * Dd[3*v+1] + 0.5 * ay / mm; Z[3*v+2] = 0.5 * Dd[3*v+2] + 0.5 * az / mm; } Dd = Z; }
      for (let v = 0; v < tp.nw; v++) if (act[v]) for (let k = 0; k < 3; k++) Y[3*v+k] = Ysq[3*v+k] + R.sqGain * Dd[3*v+k]; }
    // K2 截面保持（secK > 0）：接触压扁把截面的接触侧削平；按段（大腿/小腿）沿本段骨轴 1 cm 分层，比较同一组顶点压扁前（Ysq）后（Y）的截面凸包面积 A0/A1，
    //   在该层沿铰链轴 hx 横向放大 s = 1 + secK·(A0/A1 − 1)（≤ smax；层间 [1,2,1] 平滑 3 次、顶点按轴向线性插值）→ 面积回到压扁前（扁而宽 = 软组织受压外鼓）。连续：A0/A1 随屈膝角连续变化，形状在结点间插值。
    if (R.H && R.secK) { const hx2 = u.clone().cross(f).normalize(); const BW = 0.01, NB = 40; const segs = { '-1': u, '1': f }; const Ypre = Ysq;
      for (let pass = 0; pass < (R.secIt || 1); pass++) for (const sd of [-1, 1]) { const ax = segs[sd]; const w2 = ax.clone().cross(hx2).normalize(); const bins = Array.from({ length: NB }, () => [[], []]);
        const coord = (Z, v) => { const x = Z[3*v]-P.x, y = Z[3*v+1]-P.y, z = Z[3*v+2]-P.z; return [x*ax.x + y*ax.y + z*ax.z, x*hx2.x + y*hx2.y + z*hx2.z, x*w2.x + y*w2.y + z*w2.z]; };
        for (let v = 0; v < tp.nw; v++) { if (!act[v] || side[v] !== sd) continue; const c0 = coord(Ysq, v); const bi = Math.floor(c0[0] / BW); if (bi < 0 || bi >= NB) continue; const c1 = coord(Y, v); bins[bi][0].push([c0[1], c0[2]]); bins[bi][1].push([c1[1], c1[2]]); }
        if (process.env.DBG && e === 150 && rv === 0 && s === 'left') console.log('DBG', sd, bins.map(([a, b]) => a.length < 8 ? '-' : (hullA(b) / hullA(a)).toFixed(3) + '/' + a.length).join(' '));
        const triSec = (Z, c) => { const p0 = [P.x + ax.x * c, P.y + ax.y * c, P.z + ax.z * c]; const pts = []; const I = p.idx.arr; const dd = i => (Z[3*i]-p0[0])*ax.x + (Z[3*i+1]-p0[1])*ax.y + (Z[3*i+2]-p0[2])*ax.z;
          for (let t = 0; t < I.length; t += 3) { const vv = [tp.Wd[I[t]], tp.Wd[I[t+1]], tp.Wd[I[t+2]]]; if (!act[vv[0]] || side[vv[0]] !== sd || side[vv[1]] !== sd || side[vv[2]] !== sd) continue; const sv = vv.map(dd); if ((sv[0] > 0 && sv[1] > 0 && sv[2] > 0) || (sv[0] < 0 && sv[1] < 0 && sv[2] < 0)) continue;
            for (let e2 = 0; e2 < 3; e2++) { const a1 = vv[e2], b1 = vv[(e2+1)%3], sa = sv[e2], sb = sv[(e2+1)%3]; if ((sa > 0) === (sb > 0)) continue; const k = sa / (sa - sb); const q = [0, 1, 2].map(j => Z[3*a1+j] + k * (Z[3*b1+j] - Z[3*a1+j]) - p0[j]); pts.push([q[0]*hx2.x + q[1]*hx2.y + q[2]*hx2.z, q[0]*w2.x + q[1]*w2.y + q[2]*w2.z]); } }
          return hullA(pts); };
        if (R.secTri) for (let i = 0; i < NB; i++) { const c = (i + 0.5) * BW; const A0 = triSec(Ysq, c), A1 = triSec(Y, c); bins[i] = A0 > 0 && A1 > 0 ? [[A0], [A1], 1] : [[], [], 1]; }
        let S2 = bins.map(([a, b]) => { if (R.secTri) { if (!a.length) return 1; } else if (a.length < 8) return 1; const A0 = R.secTri ? a[0] : hullA(a), A1 = R.secTri ? b[0] : hullA(b); if (!(A1 > 0) || A1 >= A0 * 0.999) return 1; return Math.min(R.smax || 1.5, 1 + R.secK * (A0 / A1 - 1)); });
        for (let it = 0; it < 3; it++) S2 = S2.map((x, i) => (S2[Math.max(0, i-1)] + 2 * x + S2[Math.min(NB-1, i+1)]) / 4);
        let smx = 1; for (let v = 0; v < tp.nw; v++) { if (!act[v] || side[v] !== sd) continue; const c0 = coord(Ysq, v); const tb = c0[0] / BW - 0.5; const i0 = Math.max(0, Math.min(NB - 1, Math.floor(tb))), i1 = Math.min(NB - 1, i0 + 1); const fr = Math.max(0, Math.min(1, tb - i0)); const sv = (tb < 0 ? S2[0] : S2[i0] * (1 - fr) + S2[i1] * fr);
          if (sv <= 1) continue; smx = Math.max(smx, sv); const lh = (Y[3*v]-P.x)*hx2.x + (Y[3*v+1]-P.y)*hx2.y + (Y[3*v+2]-P.z)*hx2.z; for (let k = 0; k < 3; k++) Y[3*v+k] += (sv - 1) * lh * hx2.getComponent(k); }
        if (process.env.DBG && e === 150 && rv === 0 && s === 'left') { const after = Array.from({ length: NB }, () => []); for (let v = 0; v < tp.nw; v++) { if (!act[v] || side[v] !== sd) continue; const c0 = coord(Ysq, v); const bi = Math.floor(c0[0] / BW); if (bi < 0 || bi >= NB) continue; const c1 = coord(Y, v); after[bi].push([c1[1], c1[2]]); }
          console.log('DBG2', sd, bins.map(([a, b2], i) => R.secTri ? (a.length ? (b2[0] / a[0]).toFixed(2) + '>' + (triSec(Y, (i + 0.5) * BW) / a[0]).toFixed(2) + ':' + S2[i].toFixed(2) : '-') : a.length < 8 ? '-' : (hullA(after[i]) / hullA(a)).toFixed(3) + ':' + S2[i].toFixed(2)).join(' ')); }
        info['sec' + s + sd] = +smx.toFixed(3); } }
    // K2 翻折松弛（fRel > 0，每个结点同一规则）：在最终目标形状上找翻折边（相邻面法线夹角 > 120° 且静止 < 60°，= ekscan F 判据），
    //   把这些面的顶点及 fDil 圈邻居做 fRel 次拉普拉斯平滑（λ 0.5，只动本侧活动顶点），重查，最多 fRounds 轮。只理顺折缝，不针对姿势。
    let nFold0 = -1, nFold1 = -1; if (R.fRel) { const ix = p.idx.arr; const Xo = new Float64Array(n * 3);
      const fnv = (Z, t) => { const a = ix[t], b2 = ix[t + 1], c = ix[t + 2]; const ux = Z[3*b2]-Z[3*a], uy = Z[3*b2+1]-Z[3*a+1], uz = Z[3*b2+2]-Z[3*a+2], vx = Z[3*c]-Z[3*a], vy = Z[3*c+1]-Z[3*a+1], vz = Z[3*c+2]-Z[3*a+2]; const q = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
      const folds = () => { for (let i = 0; i < n; i++) { const v = tp.Wd[i]; for (let k = 0; k < 3; k++) Xo[3*i+k] = act[v] ? Y[3*v+k] : X[3*i+k]; } const bad = new Uint8Array(tp.nw); let F = 0;
        for (const [t1, t2] of tp.edges) { const va = tp.Wd[ix[t1]]; if (!act[va]) continue; const m1 = fnv(p.X, t1), m2 = fnv(p.X, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue; const n1 = fnv(Xo, t1), n2 = fnv(Xo, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; F++;
          for (const t of [t1, t2]) for (let e2 = 0; e2 < 3; e2++) bad[tp.Wd[ix[t + e2]]] = 1; } return { F, bad }; };
      let Ybest = null, Fbest = 1e9; for (let rd = 0; rd < (R.fRounds || 3); rd++) { const { F, bad } = folds(); if (rd === 0) nFold0 = F; if (F >= Fbest) { Y.set(Ybest); break; } Fbest = F; Ybest = Y.slice(); nFold1 = F; if (!F) break; let m = bad; /* 单调：一轮松弛后翻折不减少就退回上一轮 */
        for (let d = 0; d < (R.fDil ?? 2); d++) { const nx = m.slice(); for (let v = 0; v < tp.nw; v++) if (m[v]) for (const u2 of tp.nb[v]) nx[u2] = 1; m = nx; }
        if (R.fR) for (let v = 0; v < tp.nw; v++) if (m[v] && SS.rr[tp.rep[v]] > R.fR) m[v] = 0;
        for (let it = 0; it < R.fRel; it++) { const Nv = R.fTan ? vnormals(tp, Y) : null; const Z = Y.slice(); for (let v = 0; v < tp.nw; v++) { if (!m[v] || !act[v]) continue; let ax = 0, ay = 0, az = 0; for (const u2 of tp.nb[v]) { ax += Y[3*u2]; ay += Y[3*u2+1]; az += Y[3*u2+2]; } const mm = tp.nb[v].length;
            let lx = 0.5 * (ax / mm - Y[3*v]), ly = 0.5 * (ay / mm - Y[3*v+1]), lz = 0.5 * (az / mm - Y[3*v+2]); if (Nv) { const nl = Math.hypot(Nv[3*v], Nv[3*v+1], Nv[3*v+2]) || 1; const nx0 = Nv[3*v]/nl, ny0 = Nv[3*v+1]/nl, nz0 = Nv[3*v+2]/nl; const dn = lx*nx0 + ly*ny0 + lz*nz0; lx -= dn*nx0; ly -= dn*ny0; lz -= dn*nz0; } Z[3*v] += lx; Z[3*v+1] += ly; Z[3*v+2] += lz; } Y.set(Z); } }
      { const r2 = folds(); if (r2.F > Fbest && Ybest) Y.set(Ybest); nFold1 = Math.min(r2.F, Fbest); } info['fold' + s] = [nFold0, nFold1]; }
    const RQ = R.radSq || R.rad; let mx = 0, nz = 0; for (let i = 0; i < n; i++) { if (!SS.inS[i]) continue; const v = tp.Wd[i]; const fo = 1 - sstep((SS.rr[i] - R.rad[0]) / (R.rad[1] - R.rad[0])); const fq = 1 - sstep((SS.rr[i] - RQ[0]) / (RQ[1] - RQ[0]));
      for (let k = 0; k < 3; k++) Dw[3*i+k] = fo * (Ysq[3*v+k] - Y0[3*v+k]) + fq * (Y[3*v+k] - Ysq[3*v+k]); const l = Math.hypot(Dw[3*i], Dw[3*i+1], Dw[3*i+2]); if (l > 1e-6) nz++; mx = Math.max(mx, l); }
    info[s] = { relax: nRel, squash: nSq, maxCm: +(mx * 100).toFixed(2), nz }; }
  const Db = { left: new Float32Array(n * 3), right: new Float32Array(n * 3) }; const A = new T.Matrix3(), Ai = new T.Matrix3();
  for (let i = 0; i < n; i++) { const dx = Dw[3*i], dy = Dw[3*i+1], dz = Dw[3*i+2]; if (Math.hypot(dx, dy, dz) < 1e-7) continue;
    const el = new Array(9).fill(0); for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const m = S[p.J.arr[4*i+cc]].elements; el[0] += w*m[0]; el[1] += w*m[1]; el[2] += w*m[2]; el[3] += w*m[4]; el[4] += w*m[5]; el[5] += w*m[6]; el[6] += w*m[8]; el[7] += w*m[9]; el[8] += w*m[10]; }
    const k = M.dqsMask ? M.dqsMask(PI, i) : 0;
    if (k > 0) { let bq = [0, 0, 0, 0], ref = null, sc = 1; for (let cc = 0; cc < 4; cc++) { const w = p.W.arr[4*i+cc]; if (!w) continue; const Q = Sq[p.J.arr[4*i+cc]]; sc = Q.s; if (!ref) ref = Q.q; const sg = (ref.x*Q.q.x+ref.y*Q.q.y+ref.z*Q.q.z+ref.w*Q.q.w) < 0 ? -w : w; bq[0] += sg*Q.q.x; bq[1] += sg*Q.q.y; bq[2] += sg*Q.q.z; bq[3] += sg*Q.q.w; }
      const l = Math.hypot(...bq); const rm = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion(bq[0]/l, bq[1]/l, bq[2]/l, bq[3]/l)).elements; const rr = [rm[0], rm[1], rm[2], rm[4], rm[5], rm[6], rm[8], rm[9], rm[10]];
      for (let j = 0; j < 9; j++) el[j] = (1 - k) * el[j] + k * sc * rr[j]; }
    A.fromArray(el); Ai.copy(A).invert(); const v = new T.Vector3(dx, dy, dz).applyMatrix3(Ai); const s = p.X[3*i] > 0 ? 'left' : 'right'; Db[s][3*i] = v.x; Db[s][3*i+1] = v.y; Db[s][3*i+2] = v.z; }
  for (const s of ['left', 'right']) targets.push({ side: s, fi, ...(rj != null ? { rj } : {}), name: `${s}Knee_f${e}${rj != null ? '_r' + rv : ''}`, d: Db[s] });
  stat.push(`f${e}${rj != null ? ' r' + rv : ''}: ` + JSON.stringify(info));
}
console.log(stat.join('\n'));
// ---------- 写 glb：原 BIN 逐字节保留，新 morph 的稀疏索引/值 view 用 meshopt 压缩追加到 BIN 末尾（值用 EXPONENTIAL 滤波）----------
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
if (J.extras.jointFix.corrK) throw Error('输入模型已有 corrK');
const pad4 = x => (4 - (x % 4)) % 4; const parts = [bin0]; let off = binLen; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
let fo = J.buffers[1].byteLength; fo += pad4(fo);
const pushView = (raw, stride, filter) => { const count = raw.byteLength / stride; let src = raw;
  if (filter) src = MeshoptEncoder.encodeFilterExp(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), count, stride, C.mbits || 12, 'Separate');
  const enc = MeshoptEncoder.encodeGltfBuffer(src, count, stride, 'ATTRIBUTES');
  const e = { buffer: 0, byteOffset: off, byteLength: enc.byteLength, byteStride: stride, mode: 'ATTRIBUTES', count, ...(filter ? { filter: 'EXPONENTIAL' } : {}) };
  parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; if (pad4(off)) { parts.push(Buffer.alloc(pad4(off))); off += pad4(off); }
  J.bufferViews.push({ buffer: 1, byteOffset: fo, byteLength: raw.byteLength, extensions: { EXT_meshopt_compression: e } }); fo += raw.byteLength + pad4(raw.byteLength); return J.bufferViews.length - 1; };
const prims = J.meshes[0].primitives; const off0 = prims[0].targets.length; const zeroAcc = {};
for (let k = 0; k < prims.length; k++) if (k !== PI) { J.accessors.push({ componentType: 5126, count: J.accessors[prims[k].attributes.POSITION].count, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }); zeroAcc[k] = J.accessors.length - 1; }
let nzTot = 0;
for (const t of targets) { const idx = []; for (let i = 0; i < n; i++) if (Math.abs(t.d[3*i]) + Math.abs(t.d[3*i+1]) + Math.abs(t.d[3*i+2]) > 2e-6) idx.push(i);
  const I = Uint32Array.from(idx), V = new Float32Array(idx.length * 3); idx.forEach((i, j) => { V[3*j] = t.d[3*i]; V[3*j+1] = t.d[3*i+1]; V[3*j+2] = t.d[3*i+2]; });
  const mn = [0, 0, 0], mx = [0, 0, 0]; for (let j = 0; j < V.length; j++) { mn[j % 3] = Math.min(mn[j % 3], V[j]); mx[j % 3] = Math.max(mx[j % 3], V[j]); }
  const acc = { componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx };
  if (idx.length) acc.sparse = { count: idx.length, indices: { bufferView: pushView(new Uint8Array(I.buffer), 4, false), componentType: 5125 }, values: { bufferView: pushView(new Uint8Array(V.buffer), 12, true) } };
  J.accessors.push(acc); t.acc = J.accessors.length - 1; nzTot += idx.length; }
// 本图元（裤子）已有的髋（及合并后的肘）morph 槽位保持不变；新槽位追加在末尾（offset = 原槽位数）；其余图元的新槽位 = 新的全零 accessor
prims.forEach((pr, k) => { for (const t of targets) pr.targets.push(k === PI ? { POSITION: t.acc } : { POSITION: zeroAcc[k] }); });
J.meshes[0].weights = [...(J.meshes[0].weights || []), ...targets.map(() => 0)]; const ex = J.meshes[0].extras || (J.meshes[0].extras = {}); ex.targetNames = [...(ex.targetNames || []), ...targets.map(t => t.name)];
const a0 = s => M.restW[s + 'Foot'].clone().sub(M.restW[s + 'Shin']).normalize().toArray().map(x => +x.toFixed(6));
J.extras.jointFix.corrK = { version: C.version || 'k2', prim: PI, offset: off0, flex: C.flex, ...(C.rot ? { rot: C.rot } : {}), sides: { left: { src: 'leftShin', a: a0('left'), sg: -1 }, right: { src: 'rightShin', a: a0('right'), sg: 1 } },
  targets: targets.map(t => ({ side: t.side, fi: t.fi, ...(t.rj != null ? { rj: t.rj } : {}), name: t.name })), params: { ...C, R } };
J.buffers[0].byteLength = off; J.buffers[1].byteLength = fo; J.asset.generator = 'coach-v6j k2 knee corr (knee-k2/tools/k2-build.mjs) + ' + J.asset.generator;
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
// 校验：原 view 解压后逐字节相同
const g1 = await readGlb(IN), g2 = await readGlb(OUT); let bad = 0; g1.views.forEach((v, i) => { if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) bad++; });
const rep = { targets: targets.length, offset: off0, sparseVerts: nzTot, size: fs.statSync(OUT).size, origViewMismatch: bad, stat };
console.log(JSON.stringify({ targets: rep.targets, offset: off0, sparseVerts: nzTot, size: rep.size, origViewMismatch: bad }));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
