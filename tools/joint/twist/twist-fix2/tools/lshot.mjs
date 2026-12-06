// twist-fix2 肢体版（= twist-audit/tools/nshot.mjs 改网格与机位）：LIMB=ankle（左小腿：裤 prim2 + 袜 prim3，沿小腿轴每 1 cm 纬线、绕轴每 15° 经线，s = −30..+2 cm 相对足枢轴）
//   或 LIMB=forearm（左前臂：皮肤 prim0 + 手 prim4，沿前臂轴每 1 cm 纬线、绕轴每 15° 经线，s = −6..+26 cm 相对肘枢轴）。网格画在静止空间 → 扭转在网格上直接可见。不套站姿手臂。
// node tools/lshot.mjs <glb> <poses.json> <ids,...|all> <outdir> [views]
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../cpu/lib/rig.mjs'; import { writePNG } from '../cpu/lib/png.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, idsA, od, viewsA] = process.argv.slice(2); fs.mkdirSync(od, { recursive: true });
const M = await loadModel(mf); let poses = JSON.parse(fs.readFileSync(pf, 'utf8')); if (idsA !== 'all') { const S = new Set(idsA.split(',')); poses = poses.filter(p => S.has(p.id)); }
const STAND = {};
const VIEWS0 = { F: { yaw: 0, pitch: 5, dist: 3.4, ty: 0.95 }, S: { yaw: 90, pitch: 5, dist: 3.4, ty: 0.95 }, B: { yaw: 180, pitch: 5, dist: 3.4, ty: 0.95 }, T: { yaw: 0, pitch: 80, dist: 3.0, ty: 1.0 },
  ZF: { yaw: 0, pitch: 5, dist: 1.25, ty: 1.12 }, Z3: { yaw: 40, pitch: 8, dist: 1.25, ty: 1.12 }, ZS: { yaw: 90, pitch: 5, dist: 1.25, ty: 1.12 }, ZB: { yaw: 180, pitch: 5, dist: 1.25, ty: 1.12 }, ZT: { yaw: 0, pitch: 60, dist: 1.3, ty: 1.10 } };
const LIMB = process.env.LIMB || 'ankle'; const LC = LIMB === 'ankle' ? { A: 'leftShin', B: 'leftFoot', O: 'leftFoot', s: [-30, 2], prims: [2, 3] } : { A: 'leftForearm', B: 'leftHand', O: 'leftForearm', s: [-6, 26], prims: [0, 4] };
const GD = M.restW[LC.B].clone().sub(M.restW[LC.A]).normalize(), GO = M.restW[LC.O].clone(); const GU = new T.Vector3(0, 0, 1).sub(GD.clone().multiplyScalar(GD.z)).normalize(), GW = GD.clone().cross(GU);
const TG = GO.clone().addScaledVector(GD, (LC.s[0] + LC.s[1]) / 200);
const VIEWS = LIMB === 'ankle' ? { AF: { yaw: 0, pitch: 3, dist: 0.95 }, A3: { yaw: 40, pitch: 5, dist: 0.95 }, AS: { yaw: 90, pitch: 3, dist: 0.95 }, A3B: { yaw: 140, pitch: 5, dist: 0.95 }, AB: { yaw: 180, pitch: 3, dist: 0.95 } }
  : { FF: { yaw: 0, pitch: 3, dist: 0.5 }, FT: { yaw: 0, pitch: 75, dist: 0.5 }, FB: { yaw: 180, pitch: 3, dist: 0.5 }, F3: { yaw: 30, pitch: -30, dist: 0.5 } };
const views = (viewsA || Object.keys(VIEWS).join(',')).split(',');
const W = 480, H = 600, fov = 32 * Math.PI / 180;
const COL = { 0: [222, 186, 160], 4: [222, 186, 160], 1: [150, 185, 230], 2: [95, 100, 115] };
// 网格：静止空间（prims 1/2），纬线 |frac(y/0.02)| 近 0，经线 绕 (0,z=-0.01) 每 15°
function gridOf(x, y, z) { if (x * Math.sign(GO.x) < 0.02) return 0; const px = x - GO.x, py = y - GO.y, pz = z - GO.z; const s = (px * GD.x + py * GD.y + pz * GD.z) * 100; if (s < LC.s[0] || s > LC.s[1]) return 0; const a = ((s % 1) + 1) % 1, lat = Math.min(a, 1 - a) < 0.09;
  const ang = Math.atan2(px * GW.x + py * GW.y + pz * GW.z, px * GU.x + py * GU.y + pz * GU.z) * 180 / Math.PI; const b = ((ang + 360) / 15) % 1, mer = Math.min(b, 1 - b) < 0.06; return lat ? 1 : mer ? 2 : 0; }
for (const P of poses) {
  const L = {}; for (const [k, v] of Object.entries(STAND)) L[k] = new T.Quaternion(...v).normalize(); for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v).normalize();
  const { out } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
  for (const vn of views) { const V = VIEWS[vn]; const fn = `${od}/${P.id}-${vn}.png`;
    const r = V.yaw * Math.PI / 180, e = V.pitch * Math.PI / 180; const tg = TG.clone(); const eye = new T.Vector3(tg.x + Math.sin(r) * Math.cos(e) * V.dist, tg.y + Math.sin(e) * V.dist, tg.z + Math.cos(r) * Math.cos(e) * V.dist);
    const cam = new T.PerspectiveCamera(32, W / H, 0.05, 20); cam.position.copy(eye); if (Math.abs(V.pitch) > 60) cam.up.set(0, 0, -1); cam.lookAt(tg); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); const PV = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const zb = new Float32Array(W * H).fill(Infinity), img = Buffer.alloc(W * H * 3, 255); const ld = new T.Vector3(0.3, 0.6, 1).normalize().applyQuaternion(cam.quaternion);
    for (const pi of [0, 1, 2, 3, 4, 5, 6, 7]) { const p = M.P[pi]; if (!p || !out[pi]) continue; const Y = out[pi], X = p.X, I = p.idx.arr, n = p.pos.n;
      // 焊接法线
      const key = new Map(), wid = new Int32Array(n); let u = 0; for (let i = 0; i < n; i++) { const kk = `${Math.round(X[3*i]*1e4)},${Math.round(X[3*i+1]*1e4)},${Math.round(X[3*i+2]*1e4)}`; let v = key.get(kk); if (v === undefined) { v = u++; key.set(kk, v); } wid[i] = v; }
      const NW = new Float64Array(u * 3); for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2]; const ux = Y[3*b]-Y[3*a], uy = Y[3*b+1]-Y[3*a+1], uz = Y[3*b+2]-Y[3*a+2], vx = Y[3*c]-Y[3*a], vy = Y[3*c+1]-Y[3*a+1], vz = Y[3*c+2]-Y[3*a+2];
        const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; for (const q of [a, b, c]) { NW[3*wid[q]] += nx; NW[3*wid[q]+1] += ny; NW[3*wid[q]+2] += nz; } }
      const S = new Float64Array(n * 3); const v = new T.Vector3(); for (let i = 0; i < n; i++) { v.set(Y[3*i], Y[3*i+1], Y[3*i+2]).applyMatrix4(PV); S[3*i] = (v.x * 0.5 + 0.5) * W; S[3*i+1] = (1 - (v.y * 0.5 + 0.5)) * H; S[3*i+2] = v.z; }
      const col = COL[pi] || [170, 170, 170];
      for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t+1], c = I[t+2];
        const x0 = S[3*a], y0 = S[3*a+1], x1 = S[3*b], y1 = S[3*b+1], x2 = S[3*c], y2 = S[3*c+1]; const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-12) continue;
        const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2))); if (minx > maxx || miny > maxy) continue;
        for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) { const sx = px + 0.5, sy = py + 0.5; const l0 = ((y1 - y2) * (sx - x2) + (x2 - x1) * (sy - y2)) / den, l1 = ((y2 - y0) * (sx - x2) + (x0 - x2) * (sy - y2)) / den, l2 = 1 - l0 - l1; if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const z = l0 * S[3*a+2] + l1 * S[3*b+2] + l2 * S[3*c+2]; const o = py * W + px; if (z >= zb[o]) continue; zb[o] = z;
          let nx = 0, ny = 0, nz = 0; for (const [q, l] of [[a, l0], [b, l1], [c, l2]]) { nx += l * NW[3*wid[q]]; ny += l * NW[3*wid[q]+1]; nz += l * NW[3*wid[q]+2]; } const nl = Math.hypot(nx, ny, nz) || 1;
          const dif = Math.max(0, (nx * ld.x + ny * ld.y + nz * ld.z) / nl); let sh = 0.35 + 0.65 * dif; let cc = col;
          if (LC.prims.includes(pi)) { const rx = l0 * X[3*a] + l1 * X[3*b] + l2 * X[3*c], ry = l0 * X[3*a+1] + l1 * X[3*b+1] + l2 * X[3*c+1], rz = l0 * X[3*a+2] + l1 * X[3*b+2] + l2 * X[3*c+2]; const gq = gridOf(rx, ry, rz); if (gq === 1) cc = [200, 60, 50]; else if (gq === 2) cc = [40, 120, 40]; }
          img[3*o] = Math.min(255, cc[0] * sh); img[3*o+1] = Math.min(255, cc[1] * sh); img[3*o+2] = Math.min(255, cc[2] * sh); } } }
    writePNG(fn, W, H, img); } }
