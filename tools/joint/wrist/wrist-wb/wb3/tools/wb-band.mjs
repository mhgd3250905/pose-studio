// W-B 腕口权重统一 band 版（离线，只改权重）：node tools/wb-band.mjs in.glb out.glb [fadeS=0.025] [fadeH=0.01] [report.json]
//  问题：腕口「皮肤 prim0 末端」与「手 prim4 腕口」两层几乎重合（半径差 <0.1 mm，重叠 0.5–1 cm），两层权重不同 → 屈腕时相对错动、互穿。
//  BANDLO/BANDHI（米，可选）：w_band 改取「皮肤末端 dB 往手方向 [BANDLO, BANDHI]」那一圈手顶点的平均权重（让腕弯从更靠肘处开始）。
//  做法：两层在重叠带 [dA(方位), dB(方位)] 内用同一组、沿前臂轴不变的权重 w_band(方位)（= 重叠带内手腕口顶点权重按方位平均，36 格环向平滑、线性插值），
//        → 重叠带里两层是同一个刚体变换，没有相对错动；带外渐变回各自原权重：皮肤往肘方向 fadeS 内 smoothstep、手往手掌方向 fadeH 内 smoothstep。
//    dA(方位) = 手腕口起点（手顶点 d 最小值），dB(方位) = 皮肤末端（皮肤顶点 d 最大值）；d = 沿 肘→腕 轴、以腕枢轴为 0。
//  权重都是关于 (d, 方位) 的连续函数；只写 JOINTS_0/WEIGHTS_0（prim0、prim4），其余 bufferView 压缩字节逐字节不变，改动的 4 个 view 用 meshopt 重新压缩追加在 BIN 末尾。
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
await MeshoptEncoder.ready;
const [IN, OUT, FS = '0.025', FH = '0.01', REP] = process.argv.slice(2); const fadeS = +FS, fadeH = +FH;
const g = await readGlb(IN); const R = rig(g); const P = meshData(g); for (const p of P) p.X = restPos(R, p);
const N = R.names; const rw = n => R.rest[N.indexOf(n)]; const pr = g.json.meshes[0].primitives;
const VJ = {}, VW = {}, BV = []; for (const pi of [0, 4]) { const j = g.json.accessors[pr[pi].attributes.JOINTS_0].bufferView, w = g.json.accessors[pr[pi].attributes.WEIGHTS_0].bufferView; VJ[pi] = new Uint8Array(g.views[j]); VW[pi] = new Uint8Array(g.views[w]); BV.push([j, VJ[pi]], [w, VW[pi]]); }
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const wOf = (p, i) => { const m = {}; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (w) m[p.J.arr[4*i+c]] = (m[p.J.arr[4*i+c]] || 0) + w; } return m; };
const ss = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const rep = { fadeS, fadeH, sides: {} }; const NB = 36;
for (const s of ['left', 'right']) {
  const sg = s === 'left' ? 1 : -1; const E = rw(s + 'Forearm'), H = rw(s + 'Hand'); let ax = sub(H, E); const l = Math.hypot(...ax); ax = ax.map(x => x / l);
  const up = [0, 1, 0]; const e1 = sub(up, ax.map(x => x * dot(up, ax))); const l1 = Math.hypot(...e1); const U = e1.map(x => x / l1); const V = [ax[1]*U[2]-ax[2]*U[1], ax[2]*U[0]-ax[0]*U[2], ax[0]*U[1]-ax[1]*U[0]];
  const cyl = X => { const w = sub(X, H); const d = dot(w, ax); const r = sub(w, ax.map(x => x * d)); return [d, Math.atan2(dot(r, U), dot(r, V)), Math.hypot(...r)]; };
  const bin = an => ((Math.floor((an + Math.PI) / (2 * Math.PI) * NB)) % NB + NB) % NB;
  const ring = arr => arr.map((_, b) => (arr[(b + NB - 1) % NB] + 2 * arr[b] + arr[(b + 1) % NB]) / 4);
  const interp = (arr, an) => { const x = (an + Math.PI) / (2 * Math.PI) * NB - 0.5; const b0 = Math.floor(x), f = x - b0; return [((b0 % NB) + NB) % NB, (((b0 + 1) % NB) + NB) % NB, f]; };
  const C = pi => { const p = P[pi]; const out = []; for (let i = 0; i < p.pos.n; i++) { const X = [p.X[3*i], p.X[3*i+1], p.X[3*i+2]]; if (X[0] * sg < 0.3) { out.push(null); continue; } out.push(cyl(X)); } return out; };
  const C0 = C(0), C4 = C(4);
  let dB = new Array(NB).fill(-1), dA = new Array(NB).fill(1);
  C0.forEach(c => { if (!c) return; const [d, an, r] = c; if (d < -0.08 || d > 0.03 || r > 0.06) return; dB[bin(an)] = Math.max(dB[bin(an)], d); });
  C4.forEach(c => { if (!c) return; const [d, an, r] = c; if (d < -0.08 || d > 0.03 || r > 0.045) return; dA[bin(an)] = Math.min(dA[bin(an)], d); });
  dA = ring(dA); dB = ring(dB);
  const at = (arr, an) => { const [b0, b1, f] = interp(arr, an); return arr[b0] * (1 - f) + arr[b1] * f; };
  // w_band：重叠带内手顶点权重按方位平均（稠密；带宽不足时上下各放宽 3 mm）
  const acc = Array.from({ length: NB }, () => ({ n: 0, w: {} }));
  C4.forEach((c, i) => { if (!c) return; const [d, an, r] = c; if (r > 0.045) return; if (process.env.BANDLO != null ? (d < at(dB, an) + +process.env.BANDLO || d > at(dB, an) + +process.env.BANDHI) : (d < Math.min(at(dA, an), at(dB, an)) - 0.003 || d > Math.max(at(dA, an), at(dB, an)) + 0.003)) return; const A = acc[bin(an)]; A.n++; for (const [j, w] of Object.entries(wOf(P[4], i))) A.w[j] = (A.w[j] || 0) + w; });
  let band = acc.map(A => { const m = {}; for (const [j, w] of Object.entries(A.w)) m[j] = w / A.n; return m; });
  rep.emptyBins = (rep.emptyBins || 0) + acc.filter(A => !A.n).length; if (acc.every(A => !A.n)) throw Error('empty band ' + s);
  { const has = acc.map(A => A.n > 0); for (let it = 0; it < NB && has.some(h => !h); it++) { const nb = band.slice(), nh = has.slice();   // 空格：取相邻有值格的平均（环向扩散）
      for (let b = 0; b < NB; b++) if (!has[b]) { const L = (b + NB - 1) % NB, Rr = (b + 1) % NB; const src = [L, Rr].filter(k => has[k]); if (!src.length) continue; const o = {}; for (const k of src) for (const [j2, w] of Object.entries(band[k])) o[j2] = (o[j2] || 0) + w / src.length; nb[b] = o; nh[b] = true; }
      band = nb; has.splice(0, NB, ...nh); } }
  band = band.map((_, b) => { const m = {}; for (const [k, f] of [[(b + NB - 1) % NB, 0.25], [b, 0.5], [(b + 1) % NB, 0.25]]) for (const [j, w] of Object.entries(band[k])) m[j] = (m[j] || 0) + f * w; return m; });
  const bandAt = an => { const [b0, b1, f] = interp(band, an); const m = {}; for (const [j, w] of Object.entries(band[b0])) m[j] = (m[j] || 0) + (1 - f) * w; for (const [j, w] of Object.entries(band[b1])) m[j] = (m[j] || 0) + f * w; return m; };
  const R2 = { dA_cm: dA.map(x => +(x * 100).toFixed(2)), dB_cm: dB.map(x => +(x * 100).toFixed(2)), band: band.filter((_, b) => b % 6 === 0).map(m => Object.fromEntries(Object.entries(m).filter(([, w]) => w > 0.01).map(([j, w]) => [N[j].replace(s, ''), +w.toFixed(2)]))) };
  for (const [pi, Cs] of [[0, C0], [4, C4]]) { const p = P[pi]; let nChg = 0, maxDw = 0; const byD = {};
    Cs.forEach((c, i) => { if (!c) return; const [d, an, r] = c; if (r > 0.065 || d > 0.03 || d < -0.12) return;
      const alpha = pi === 0 ? (d >= at(dA, an) ? 1 : 1 - ss((at(dA, an) - d) / fadeS)) : (d <= at(dB, an) ? 1 : 1 - ss((d - at(dB, an)) / fadeH)); if (alpha <= 0) return;
      const wo = wOf(p, i), wb = bandAt(an), wn = {}; for (const [j, w] of Object.entries(wb)) wn[j] = (wn[j] || 0) + alpha * w; for (const [j, w] of Object.entries(wo)) wn[j] = (wn[j] || 0) + (1 - alpha) * w;
      let ent = Object.entries(wn).sort((x, y) => y[1] - x[1]).slice(0, 4); const sum = ent.reduce((a, x) => a + x[1], 0); ent = ent.map(([j, w]) => [+j, w / sum]);
      const q8 = ent.map(([, w]) => Math.round(w * 255)); q8[0] += 255 - q8.reduce((a, b) => a + b, 0);
      const J = VJ[pi], W = VW[pi]; let chg = false; for (let k = 0; k < 4; k++) { const nj = ent[k] ? ent[k][0] : 0, nw = ent[k] ? q8[k] : 0; if (W[4*i+k] !== nw || (nw && J[4*i+k] !== nj)) chg = true; J[4*i+k] = nj; W[4*i+k] = nw; }
      if (chg) nChg++; const nw = {}; for (let k = 0; k < 4; k++) if (W[4*i+k]) nw[J[4*i+k]] = W[4*i+k] / 255; let dw = 0; for (const k of new Set([...Object.keys(nw), ...Object.keys(wo)])) dw += Math.abs((nw[k] || 0) - (wo[k] || 0)); dw /= 2; maxDw = Math.max(maxDw, dw);
      const bk = Math.round(d * 100); const B = byD[bk] ||= { n: 0, dw: 0, a: 0 }; B.n++; B.dw += dw; B.a += alpha; });
    R2['prim' + pi] = { changed: nChg, maxDw: +maxDw.toFixed(3), byD_cm: Object.fromEntries(Object.entries(byD).sort((a, b) => a[0] - b[0]).map(([k, B]) => [k, { n: B.n, alpha: +(B.a / B.n).toFixed(2), dw: +(B.dw / B.n).toFixed(3) }])) }; }
  rep.sides[s] = R2;
}
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const json = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = n => (4 - (n % 4)) % 4; const parts = [bin0]; let off = binLen + pad4(binLen); if (pad4(binLen)) parts.push(Buffer.alloc(pad4(binLen)));
for (const [bv, data] of BV) { const e = json.bufferViews[bv].extensions.EXT_meshopt_compression; const enc = MeshoptEncoder.encodeGltfBuffer(data, e.count, e.byteStride, e.mode);
  e.byteOffset = off; e.byteLength = enc.byteLength; parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; const p = pad4(off); if (p) { parts.push(Buffer.alloc(p)); off += p; } }
json.buffers[0].byteLength = off; let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const binA = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + binA.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(binA.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, binA]));
const g2 = await readGlb(OUT); const M2 = new Map(BV); let bad = 0; const diffViews = []; g.views.forEach((v, i) => { const ref = M2.get(i) || v; if (Buffer.compare(Buffer.from(ref), Buffer.from(g2.views[i])) !== 0) bad++; if (Buffer.compare(Buffer.from(v), Buffer.from(g2.views[i])) !== 0) diffViews.push(i); });
rep.verify = { mismatch: bad, changedViews: diffViews, size: fs.statSync(OUT).size };
console.log(JSON.stringify(rep.verify), JSON.stringify(Object.fromEntries(Object.entries(rep.sides).map(([s, r]) => [s, { p0: r.prim0.changed, p4: r.prim4.changed, dw0: r.prim0.maxDw, dw4: r.prim4.maxDw, band0: r.band[0] }]))));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
