// 正面正交投影外轮廓 + 尖点指标。usage: node tools/contour.mjs <topo.glb> <yawDeg> <tag1> <tag2> ...（读 out/<tag>.bin），输出 JSON 到 stdout
// 指标：轮廓按弧长 0.5 mm 重采样、σ=1 mm 高斯平滑；K = 10 mm 窗内切线转角（度，+ 凸 / − 凹）；E = K − 50 mm 窗平均转率×10 mm（去趋势尖点，度）
import fs from 'node:fs';
import { readGlb, meshData } from '../lib/glb.mjs';
const [topo, yawS, ...tags] = process.argv.slice(2); const yaw = +yawS * Math.PI / 180;
const g = await readGlb(topo); const P = meshData(g); const IDX = P.map(p => p.idx.arr); const CNT = P.map(p => p.pos.n);
const PRIMS = (process.env.PRIMS || '0,1,2').split(',').map(Number);
const RES = 0.00025, X0 = -0.45, X1 = 0.45, Y0 = 0.80, Y1 = 1.62; const NX = Math.round((X1 - X0) / RES), NY = Math.round((Y1 - Y0) / RES);
function raster(F) { const m = new Uint8Array(NX * NY); let base = 0; const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const px = new Float64Array(F.length / 3), py = new Float64Array(F.length / 3);
  for (let i = 0; i < F.length / 3; i++) { const x = F[3*i], z = F[3*i+2]; px[i] = ((x * cy + z * sy) - X0) / RES; py[i] = (F[3*i+1] - Y0) / RES; }
  for (let pi = 0; pi < P.length; pi++) { const I = IDX[pi]; if (PRIMS.includes(pi)) for (let t = 0; t < I.length; t += 3) { const a = base + I[t], b = base + I[t+1], c = base + I[t+2];
      const ax = px[a], ay = py[a], bx = px[b], by = py[b], cx = px[c], cy2 = py[c]; let x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(NX - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy2))), y1 = Math.min(NY - 1, Math.ceil(Math.max(ay, by, cy2)));
      if (x0 > x1 || y0 > y1) continue; const A = (bx - ax) * (cy2 - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-12) continue; const s = A > 0 ? 1 : -1;
      for (let y = y0; y <= y1; y++) { const yc = y + 0.5; for (let x = x0; x <= x1; x++) { const xc = x + 0.5;
        const w0 = s * ((bx - ax) * (yc - ay) - (by - ay) * (xc - ax)), w1 = s * ((cx - bx) * (yc - by) - (cy2 - by) * (xc - bx)), w2 = s * ((ax - cx) * (yc - cy2) - (ay - cy2) * (xc - cx));
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) m[y * NX + x] = 1; } } }
    base += CNT[pi]; }
  return m; }
const at = (m, x, y) => { const i = Math.floor((x - X0) / RES), j = Math.floor((y - Y0) / RES); return i >= 0 && i < NX && j >= 0 && j < NY ? m[j * NX + i] : 0; };
// 行扫描：每侧 躯干外缘 xt、臂内缘 xai、臂外缘 xao
function rows(m, sg) { const R = []; for (let j = NY - 1; j >= 0; j--) { const y = Y0 + (j + 0.5) * RES; let i = Math.floor((0 - X0) / RES); const st = sg > 0 ? 1 : -1; const row = j * NX; if (!m[row + i]) { R.push({ y }); continue; }
    while (i >= 0 && i < NX && m[row + i]) i += st; const xt = X0 + (i + (st > 0 ? 0 : 1)) * RES; let k = i; while (k >= 0 && k < NX && !m[row + k]) k += st; if (k < 0 || k >= NX) { R.push({ y, xo: xt }); continue; }
    const xai = X0 + (k + (st > 0 ? 0 : 1)) * RES; let q = k; while (q >= 0 && q < NX && m[row + q]) q += st; const xao = X0 + (q + (st > 0 ? 0 : 1)) * RES; R.push({ y, xt, xai, xao, gap: Math.abs(xai - xt) }); }
  return R; }
// 射线：肩帽轮廓
function rays(m, C, a0, a1, step = 0.25) { const pts = []; for (let a = a0; sgn(a1 - a0) * (a1 - a) >= 0; a += step * sgn(a1 - a0)) { const r = a * Math.PI / 180; const dx = Math.cos(r), dy = Math.sin(r); let t = 0, out = 0, last = 0;
    for (t = 0; t < 0.2; t += RES / 2) { if (at(m, C[0] + dx * t, C[1] + dy * t)) { last = t; out = 0; } else if (++out > 16) break; }
    pts.push([C[0] + dx * last, C[1] + dy * last]); } return pts; }
const sgn = x => x < 0 ? -1 : 1;
// Moore 边界追踪：从 (列 xs 最上方实心像素) 出发，沿外缘走向 sg 方向，直到 y < yStop 且 sg*x > xMinStop
function traceCap(m, sg, xs, yStop, xMinStop) { const i0 = Math.floor((xs - X0) / RES); let j0 = NY - 1; while (j0 > 0 && !m[j0 * NX + i0]) j0--; if (j0 <= 0) return [];
  const D = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]]; // 逆时针（j 向上）
  const on = (i, j) => i >= 0 && i < NX && j >= 0 && j < NY && m[j * NX + i];
  const run = (dirSign) => { let i = i0, j = j0, back = 2; const pts = []; for (let it = 0; it < 400000; it++) { pts.push([X0 + (i + 0.5) * RES, Y0 + (j + 0.5) * RES]);
      let found = false; for (let q = 1; q <= 8; q++) { const d = ((back + dirSign * q) % 8 + 8) % 8; const ni = i + D[d][0], nj = j + D[d][1]; if (on(ni, nj)) { back = ((d + 4 - dirSign * 1) % 8 + 8) % 8; back = (d + 4) % 8; i = ni; j = nj; found = true; break; } }
      if (!found) break; const x = X0 + (i + 0.5) * RES, y = Y0 + (j + 0.5) * RES; if (y < yStop && sg * x > xMinStop) break; if (sg * x < sg * xs - 0.02) return null; } return pts; };
  return run(-1) || run(1) || []; }

function metrics(pts, convexSign, filt) { // pts 有序折线；convexSign 使「外凸」为 +
  if (pts.length < 10) return null; const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  const ds = 0.0005, N = Math.floor(L[L.length-1] / ds); if (N < 40) return null; const Q = []; let k = 0; for (let s = 0; s <= N; s++) { const S = s * ds; while (k < L.length - 2 && L[k+1] < S) k++; const f = (S - L[k]) / ((L[k+1] - L[k]) || 1); Q.push([pts[k][0] + f * (pts[k+1][0]-pts[k][0]), pts[k][1] + f * (pts[k+1][1]-pts[k][1])]); }
  const sig = 2, W = 6, ker = []; for (let i = -W; i <= W; i++) ker.push(Math.exp(-i*i/(2*sig*sig))); const ks = ker.reduce((a, b) => a + b);
  const S = Q.map((_, i) => { let x = 0, y = 0; for (let j = -W; j <= W; j++) { const q = Q[Math.min(Q.length-1, Math.max(0, i+j))]; x += q[0]*ker[j+W]; y += q[1]*ker[j+W]; } return [x/ks, y/ks]; });
  const th = []; for (let i = 0; i < S.length - 1; i++) th.push(Math.atan2(S[i+1][1]-S[i][1], S[i+1][0]-S[i][0])); for (let i = 1; i < th.length; i++) { while (th[i]-th[i-1] > Math.PI) th[i] -= 2*Math.PI; while (th[i]-th[i-1] < -Math.PI) th[i] += 2*Math.PI; }
  const h = 10, H = 50; let Kmax = 0, Emax = 0, Ecv = 0, Ecc = 0, iK = 0, iE = 0; const prof = [];
  for (let i = H; i < th.length - H; i++) { if (filt && !filt(S[i])) continue; const K = convexSign * (th[i+h] - th[i-h]) * 180 / Math.PI; const Kl = convexSign * (th[i+H] - th[i-H]) * 180 / Math.PI * (2*h) / (2*H); const E = K - Kl;
    if (Math.abs(K) > Math.abs(Kmax)) { Kmax = K; iK = i; } if (Math.abs(E) > Math.abs(Emax)) { Emax = E; iE = i; } if (E > Ecv) Ecv = E; if (E < Ecc) Ecc = E; if (i % 10 === 0) prof.push([+S[i][0].toFixed(4), +S[i][1].toFixed(4), +K.toFixed(1), +E.toFixed(1)]); }
  const r = v => +v.toFixed(2); return { len_mm: r(L[L.length-1]*1000), Kmax: r(Kmax), atK: S[iK]?.map(v=>+v.toFixed(4)), Emax: r(Emax), atE: S[iE]?.map(v=>+v.toFixed(4)), Ecvx: r(Ecv), Ecav: r(Ecc), prof }; }
const OUT = {};
for (const tag of tags) { const F = new Float32Array(fs.readFileSync(`out/${tag}.bin`).buffer.slice(0)); const J = JSON.parse(fs.readFileSync(`out/${tag}.json`, 'utf8')); const m = raster(F); const res = {};
  for (const [side, sg] of [['L', 1], ['R', -1]]) { const R = rows(m, sg); const s = side === 'L' ? 'left' : 'right'; const UA = J.bones[s + 'UpperArm'], FA = J.bones[s + 'Forearm'], HA = J.bones[s + 'Hand'];
    // 腋下缝：从下往上连续有缝的最高行
    // 腋下缝：从 y≈1.15 行（须有缝）往上爬到缝顶 yg，往下到缝底 yb
    const byY = R.slice().sort((a, b) => a.y - b.y); const has = r => r && r.gap > 0.0015; let k0 = byY.findIndex(r => r.y >= 1.15); let yg = null, yb = null;
    if (has(byY[k0])) { let k = k0; while (k + 1 < byY.length && has(byY[k + 1]) && byY[k + 1].y < UA[1]) k++; yg = byY[k].y; k = k0; while (k - 1 >= 0 && has(byY[k - 1])) k--; yb = byY[k].y; }
    const tor = R.filter(r => r.xt != null && yg != null && r.y <= yg && r.y >= Math.max(0.90, yb)).sort((a, b) => b.y - a.y);
    const seg = (y0, y1) => tor.filter(r => r.y <= y0 && r.y >= y1).map(r => [r.xt, r.y]);
    const cs = sg; // 躯干外缘：外凸为 +（向外鼓）。沿 y 从上往下走，左侧（+x）外凸 = 顺时针 = 转角负 → 乘 -sg? 经验校正见下
    const armOut = R.filter(r => r.xao != null && r.y < UA[1] - 0.06 && r.y > HA[1] + 0.03).sort((a, b) => b.y - a.y).map(r => [r.xao, r.y]);
    const armIn = R.filter(r => r.xai != null && yg != null && r.y < yg - 0.002 && r.y >= yb && r.y > HA[1] + 0.03).sort((a, b) => b.y - a.y).map(r => [r.xai, r.y]);
    const cap = traceCap(m, sg, sg * 0.10, UA[1] - 0.10, Math.abs(UA[0]));
    // 外凸符号：沿 y 递减走，右手（−x）外缘外凸时转角为 +（逆时针）；左手为 −
    const vs = sg > 0 ? -1 : 1;
    const fit = (pts) => { const n = pts.length; if (n < 5) return null; let sx = 0, sy = 0, sxy = 0, syy = 0; for (const [x, y] of pts) { sx += x; sy += y; sxy += x*y; syy += y*y; } const b = (n*sxy - sx*sy) / (n*syy - sy*sy); return Math.atan(b) * 180 / Math.PI; };
    const yE = FA[1]; const up = armOut.filter(p => p[1] > yE + 0.04 && p[1] < yE + 0.14), lo = armOut.filter(p => p[1] < yE - 0.04 && p[1] > yE - 0.14);
    const upI = armIn.filter(p => p[1] > yE + 0.04 && p[1] < yE + 0.12), loI = armIn.filter(p => p[1] < yE - 0.04 && p[1] > yE - 0.14);
    const ang = (a, b) => a == null || b == null ? null : +(sg * (a - b)).toFixed(2); // 轮廓线相对竖直的倾角（+ = 下端向外）差：前臂 − 上臂
    res[side] = { gapTop: yg && +yg.toFixed(4), gapBot: yb && +yb.toFixed(4), capN: cap.length, shoulderCap: metrics(cap, sg > 0 ? -1 : 1), capTop: metrics(cap, sg > 0 ? -1 : 1, q => sg * q[0] < Math.abs(UA[0]) + 0.02 && q[1] > UA[1] + 0.03), capOut: metrics(cap, sg > 0 ? -1 : 1, q => !(sg * q[0] < Math.abs(UA[0]) + 0.02 && q[1] > UA[1] + 0.03)), armpit: metrics(seg(yg, yg - 0.08), vs), sideTorso: metrics(seg(Math.min(yg, 1.23), 0.93), vs), waistband: metrics(seg(1.05, 0.95), vs),
      elbowOut: metrics(armOut.filter(p => Math.abs(p[1] - yE) < 0.07), vs), elbowIn: metrics(armIn.filter(p => Math.abs(p[1] - yE) < 0.07), -vs),
      elbowLines: { outerUp: fit(up), outerLo: fit(lo), outerBend: ang(-fit(lo), -fit(up)), innerBend: ang(-fit(loI), -fit(upI)), boneUp: +(Math.atan2(sg*(FA[0]-UA[0]), UA[1]-FA[1])*180/Math.PI).toFixed(2), boneLo: +(Math.atan2(sg*(HA[0]-FA[0]), FA[1]-HA[1])*180/Math.PI).toFixed(2) },
      torsoX: tor.filter((r, i) => i % 40 === 0).map(r => [+r.y.toFixed(3), +r.xt.toFixed(4)]) };
  }
  OUT[tag] = res; if (process.env.MASK) fs.writeFileSync(`out/${tag}-y${yawS}.mask`, m); }
console.log(JSON.stringify(OUT));
