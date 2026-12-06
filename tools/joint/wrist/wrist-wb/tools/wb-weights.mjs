// W-B 腕口权重统一（离线，只改权重）。MODE=h2s（默认）：只改「手」图元 prim4；MODE=s2h：只改前臂皮肤 prim0 末端（下面「皮肤/手」角色互换）。原说明（h2s）：node tools/wb-weights.mjs in.glb out.glb [fade_m=0.025] [report.json]
//  每侧：手图元靠腕一圈顶点 → 在前臂皮肤（prim0，同侧、腕枢轴 9 cm 内、腕枢轴近端）上找最近点，按三角形重心坐标插值 prim0 的骨骼权重 w_s；
//  α = 1（顶点沿前臂轴 d ≤ 皮肤在该方位的末端 d_edge(角度)，即与皮肤重叠的那一圈）→ 往手方向 fade 内 smoothstep 降到 0：w = α·w_s + (1−α)·w_orig，保留前 4 个、归一、量化到 uint8（和 = 255）。
//  d_edge(角度)：prim0 同侧顶点按绕前臂轴方位角分 36 格取最大 d，再环向平滑、线性插值（连续）。
//  只改权重：位置、法线、骨骼、其余图元与其余 bufferView 的压缩字节逐字节不变；改动的两个 bufferView 用 meshopt（ATTRIBUTES，stride 4）重新压缩追加在 BIN 末尾。
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { readGlb, meshData, rig, restPos } from '../lib/glb.mjs';
await MeshoptEncoder.ready;
const [IN, OUT, FADE = '0.025', REP] = process.argv.slice(2); const fade = +FADE;
const g = await readGlb(IN); const R = rig(g); const P = meshData(g); for (const p of P) p.X = restPos(R, p);
const N = R.names; const rw = n => R.rest[N.indexOf(n)];
const MODE = process.env.MODE || 'h2s';   // h2s：手腕口取皮肤权重（往手方向渐退）；s2h：皮肤末端取手腕口权重（往肘方向渐退）
const SRC = MODE === 'h2s' ? 0 : 4, DST = MODE === 'h2s' ? 4 : 0;
const S = P[SRC], Hd = P[DST]; const prH = g.json.meshes[0].primitives[DST]; const bvJ = g.json.accessors[prH.attributes.JOINTS_0].bufferView, bvW = g.json.accessors[prH.attributes.WEIGHTS_0].bufferView;
const J = new Uint8Array(g.views[bvJ]), Wt = new Uint8Array(g.views[bvW]);   // 副本
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2], add = (a, b, k = 1) => [a[0]+k*b[0], a[1]+k*b[1], a[2]+k*b[2]];
function closestTri(p, a, b, c) {   // Ericson 5.1.5，返回 [点, u, v, w]
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a); const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return [a, 1, 0, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return [b, 0, 1, 0];
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [add(a, ab, v), 1 - v, v, 0]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return [c, 0, 0, 1];
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [add(a, ac, w), 1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [add(b, sub(c, b), w), 0, 1 - w, w]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; return [add(add(a, ab, v), ac, w), 1 - v - w, v, w]; }
const wOf = (p, i) => { const m = {}; for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (w) m[p.J.arr[4*i+c]] = (m[p.J.arr[4*i+c]] || 0) + w; } return m; };
const rep = { fade, mode: MODE, sides: {} };
for (const s of ['left', 'right']) {
  const sg = s === 'left' ? 1 : -1; const E = rw(s + 'Forearm'), H = rw(s + 'Hand'); let ax = sub(H, E); const l = Math.hypot(...ax); ax = ax.map(x => x / l);
  const up = [0, 1, 0]; const e1 = sub(up, ax.map(x => x * dot(up, ax))); const l1 = Math.hypot(...e1); const U = e1.map(x => x / l1); const V = [ax[1]*U[2]-ax[2]*U[1], ax[2]*U[0]-ax[0]*U[2], ax[0]*U[1]-ax[1]*U[0]];
  const cyl = X => { const w = sub(X, H); const d = dot(w, ax); const r = sub(w, ax.map(x => x * d)); return [d, Math.atan2(dot(r, U), dot(r, V)), Math.hypot(...r)]; };
  // 皮肤末端 d_edge(方位)
  // 重叠带边界（按方位）：h2s = 皮肤末端（皮肤 d 最大值），s2h = 手腕口起点（手 d 最小值，只看前臂轴半径 4.5 cm 内）
  const NB = 36, edge = new Array(NB).fill(MODE === 'h2s' ? -1 : 1); const EP = P[MODE === 'h2s' ? 0 : 4];
  for (let i = 0; i < EP.pos.n; i++) { const X = [EP.X[3*i], EP.X[3*i+1], EP.X[3*i+2]]; if (X[0] * sg < 0.3) continue; const [d, an, r] = cyl(X); if (d < -0.08 || d > 0.03 || r > (MODE === 'h2s' ? 0.06 : 0.045)) continue; const b = ((Math.floor((an + Math.PI) / (2 * Math.PI) * NB)) % NB + NB) % NB; edge[b] = MODE === 'h2s' ? Math.max(edge[b], d) : Math.min(edge[b], d); }
  const sm = edge.map((_, b) => (edge[(b + NB - 1) % NB] + 2 * edge[b] + edge[(b + 1) % NB]) / 4);
  const dEdge = an => { const x = (an + Math.PI) / (2 * Math.PI) * NB - 0.5; const b0 = Math.floor(x), f = x - b0; return sm[((b0 % NB) + NB) % NB] * (1 - f) + sm[(((b0 + 1) % NB) + NB) % NB] * f; };
  // 候选皮肤三角形
  const T0 = []; const I = S.idx.arr; for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t+1], I[t+2]]; const C = [0, 1, 2].map(k => (S.X[3*v[0]+k] + S.X[3*v[1]+k] + S.X[3*v[2]+k]) / 3); if (C[0] * sg < 0.3) continue; const [d, , r] = cyl(C); if (d < -0.09 || d > (MODE === 'h2s' ? 0.01 : 0.005) || r > 0.065) continue; T0.push(v.map(i => [S.X[3*i], S.X[3*i+1], S.X[3*i+2]]).concat([v])); }
  let nChg = 0, nFull = 0, maxDist = 0, maxDw = 0; const byD = {};
  for (let i = 0; i < Hd.pos.n; i++) {
    const X = [Hd.X[3*i], Hd.X[3*i+1], Hd.X[3*i+2]]; if (X[0] * sg < 0.3) continue; const [d, an, r] = cyl(X); if (r > 0.06) continue;
    const de = dEdge(an); const u = MODE === 'h2s' ? (d - de) / fade : (de - d) / fade; if (MODE !== 'h2s' && d > 0.005) continue; if (u >= 1) continue; const t = Math.max(0, u); const alpha = 1 - t * t * (3 - 2 * t);
    let best = null; for (const tr of T0) { const [q, a, b, c] = closestTri(X, tr[0], tr[1], tr[2]); const dd = Math.hypot(...sub(q, X)); if (!best || dd < best[0]) best = [dd, a, b, c, tr[3]]; }
    const ws = {}; [best[1], best[2], best[3]].forEach((bc, k) => { if (!bc) return; for (const [j, w] of Object.entries(wOf(S, best[4][k]))) ws[j] = (ws[j] || 0) + bc * w; });
    const wo = wOf(Hd, i); const wn = {}; for (const [j, w] of Object.entries(ws)) wn[j] = (wn[j] || 0) + alpha * w; for (const [j, w] of Object.entries(wo)) wn[j] = (wn[j] || 0) + (1 - alpha) * w;
    let ent = Object.entries(wn).sort((x, y) => y[1] - x[1]).slice(0, 4); const sum = ent.reduce((a, x) => a + x[1], 0); ent = ent.map(([j, w]) => [+j, w / sum]);
    const q8 = ent.map(([, w]) => Math.round(w * 255)); let diff = 255 - q8.reduce((a, b) => a + b, 0); q8[0] += diff;   // 和 = 255
    const old = [0, 1, 2, 3].map(c => [J[4*i+c], Wt[4*i+c]]);
    for (let c = 0; c < 4; c++) { J[4*i+c] = ent[c] ? ent[c][0] : 0; Wt[4*i+c] = ent[c] ? q8[c] : 0; }
    const chg = old.some(([j, w], c) => j !== J[4*i+c] || w !== Wt[4*i+c]); if (chg) nChg++; if (alpha >= 0.999) nFull++; maxDist = Math.max(maxDist, alpha > 0.5 ? best[0] : 0);
    // 权重变化量（L1/2）
    const nw = {}; for (let c = 0; c < 4; c++) if (Wt[4*i+c]) nw[J[4*i+c]] = Wt[4*i+c] / 255; const keys = new Set([...Object.keys(nw), ...Object.keys(wo)]); let dw = 0; for (const k of keys) dw += Math.abs((nw[k] || 0) - (wo[k] || 0)); dw /= 2; maxDw = Math.max(maxDw, dw);
    const bk = Math.round(d * 100); const B = byD[bk] ||= { n: 0, dw: 0, alpha: 0 }; B.n++; B.dw += dw; B.alpha += alpha;
  }
  rep.sides[s] = { changed: nChg, fullAlpha: nFull, maxDistToSkin_mm: +(maxDist * 1000).toFixed(2), maxWeightChange: +maxDw.toFixed(3), edge_cm: sm.map(x => +(x * 100).toFixed(2)), byD_cm: Object.fromEntries(Object.entries(byD).sort((a, b) => a[0] - b[0]).map(([k, B]) => [k, { n: B.n, meanAlpha: +(B.alpha / B.n).toFixed(2), meanDw: +(B.dw / B.n).toFixed(3) }])) };
}
// 写出：只重新压缩 bvJ/bvW
const b = fs.readFileSync(IN); const jl = b.readUInt32LE(12); const json = JSON.parse(b.subarray(20, 20 + jl).toString()); const binLen = b.readUInt32LE(20 + jl); const bin0 = b.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
const pad4 = n => (4 - (n % 4)) % 4; const parts = [bin0]; let off = binLen + pad4(binLen); if (pad4(binLen)) parts.push(Buffer.alloc(pad4(binLen)));
for (const [bv, data] of [[bvJ, J], [bvW, Wt]]) { const e = json.bufferViews[bv].extensions.EXT_meshopt_compression; const enc = MeshoptEncoder.encodeGltfBuffer(data, e.count, e.byteStride, e.mode);
  e.byteOffset = off; e.byteLength = enc.byteLength; parts.push(Buffer.from(enc.buffer, enc.byteOffset, enc.byteLength)); off += enc.byteLength; const p = pad4(off); if (p) { parts.push(Buffer.alloc(p)); off += p; } }
json.buffers[0].byteLength = off; let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length), 0x20)]); const bin = Buffer.concat(parts);
const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8); const c1 = Buffer.alloc(8); c1.writeUInt32LE(js.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(bin.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync(OUT, Buffer.concat([h, c1, js, c2, bin]));
// 校验：解压后 bvJ/bvW = 新数据，其余 view 与输入逐字节相同
const g2 = await readGlb(OUT); let bad = 0, diffViews = []; g.views.forEach((v, i) => { const w = g2.views[i]; const ref = i === bvJ ? J : i === bvW ? Wt : v; if (Buffer.compare(Buffer.from(ref), Buffer.from(w)) !== 0) bad++; if (Buffer.compare(Buffer.from(v), Buffer.from(w)) !== 0) diffViews.push(i); });
rep.verify = { mismatch: bad, changedViews: diffViews, size: fs.statSync(OUT).size };
console.log(JSON.stringify(rep.verify), JSON.stringify(Object.fromEntries(Object.entries(rep.sides).map(([s, r]) => [s, { changed: r.changed, full: r.fullAlpha, maxDist_mm: r.maxDistToSkin_mm, maxDw: r.maxWeightChange }]))));
if (REP) fs.writeFileSync(REP, JSON.stringify(rep, null, 1));
