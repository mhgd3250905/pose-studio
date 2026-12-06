// 弯折平面剖面的尖折指标：用「父骨轴 × 子骨轴」张成的弯折平面过关节枢轴切外层网格（髋 = 裤子，肩 = 上衣），
// 得到真实剖面轮廓（与机位、遮挡无关）；在枢轴 R 以内逐点算每 1 cm 弧长的转角（度/cm）。
//  凹折（向实体内折进去，= 尖折/夹角）与凸棱分开统计；完美圆弧半径 r 时转角 = 57.3/r(cm)。
// 输出：cavMax（最大凹折转角 °/cm，越小越圆）、vexMax（最大凸棱转角）、minAngle（剖面最小内夹角，180 = 平直，越大越圆）
import { T, loadModel, frameToL, skinAll, boneWorld } from './rig.mjs';
import fs from 'node:fs';
const SPEC = {
  lHip: { prim: 2, pivot: 'leftThigh', child: 'leftShin', parentAxis: ['pelvis', [0, -1, 0]], side: 1 },
  rHip: { prim: 2, pivot: 'rightThigh', child: 'rightShin', parentAxis: ['pelvis', [0, -1, 0]], side: -1 },
  lShoulder: { prim: 1, pivot: 'leftUpperArm', child: 'leftForearm', parentAxis: ['torso', [1, 0, 0]], side: 1 },
  rShoulder: { prim: 1, pivot: 'rightUpperArm', child: 'rightForearm', parentAxis: ['torso', [-1, 0, 0]], side: -1 },
};
const OUTER = 0.3;   // 只看弯折外侧（拉伸面）：与内侧角平分线夹角 > ~107°
export function profiles(M, pose, mask, R = 0.14) {
  const L = frameToL(pose); const { out, W } = skinAll(M, L, pose.p, { mask, prims: [1, 2] });
  const res = {};
  for (const [key, S] of Object.entries(SPEC)) {
    const piv = new T.Vector3().setFromMatrixPosition(W[S.pivot]); const ch = new T.Vector3().setFromMatrixPosition(W[S.child]).sub(piv).normalize();
    const pa = new T.Vector3(...S.parentAxis[1]).transformDirection(W[S.parentAxis[0]]);
    const bend = Math.acos(Math.max(-1, Math.min(1, ch.dot(pa)))) * 180 / Math.PI;
    if (bend < 20) { res[key] = { bend: +bend.toFixed(0), skip: true }; continue; }
    const nrm = new T.Vector3().crossVectors(pa, ch).normalize(); const X = out[S.prim], X0 = M.P[S.prim].X, ix = M.P[S.prim].idx.arr;
    const sd = i => (X[3 * i] - piv.x) * nrm.x + (X[3 * i + 1] - piv.y) * nrm.y + (X[3 * i + 2] - piv.z) * nrm.z;
    const ept = new Map(), adj = new Map(); const key2 = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
    const pt = (a, b) => { const k = key2(a, b); if (!ept.has(k)) { const da = sd(a), db = sd(b), t = da / (da - db); ept.set(k, { p: [0, 1, 2].map(c => X[3 * a + c] + t * (X[3 * b + c] - X[3 * a + c])), r: [0, 1, 2].map(c => X0[3 * a + c] + t * (X0[3 * b + c] - X0[3 * a + c])) }); } return k; };
    for (let k = 0; k < ix.length; k += 3) { const v = [ix[k], ix[k + 1], ix[k + 2]], s = v.map(sd); const cr = [];
      for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3]; if ((s[e] > 0) !== (s[(e + 1) % 3] > 0)) cr.push(pt(a, b)); }
      if (cr.length === 2) { for (const [u, w] of [[cr[0], cr[1]], [cr[1], cr[0]]]) (adj.get(u) || adj.set(u, []).get(u)).push(w); } }
    // 串成折线
    const seen = new Set(), lines = [];
    for (const st of adj.keys()) { if (seen.has(st)) continue; const line = [st]; seen.add(st); let cur = st;
      for (; ;) { const nx = (adj.get(cur) || []).find(q => !seen.has(q)); if (nx == null) break; seen.add(nx); line.push(nx); cur = nx; }
      cur = st; for (; ;) { const nx = (adj.get(cur) || []).find(q => !seen.has(q)); if (nx == null) break; seen.add(nx); line.unshift(nx); cur = nx; }
      if (line.length > 20) lines.push(line.map(k => ept.get(k))); }
    // 平面内 2D 坐标
    const e1 = pa.clone(), e2 = new T.Vector3().crossVectors(nrm, e1);
    const bin = pa.clone().negate().add(ch).normalize(); // 弯折内侧（躯干方向与子骨方向的角平分线）；外侧 = 反方向
    const bx = bin.dot(e1), by = bin.dot(e2);
    let cavMax = 0, vexMax = 0, minAng = 180, npts = 0;
    for (const ln of lines) {
      // 只要本侧、枢轴 R 内的段；先按弧长 1 mm 重采样
      const P2 = ln.map(o => { const d = new T.Vector3(...o.p).sub(piv); return { x: d.dot(e1), y: d.dot(e2), r: d.length(), ok: Math.sign(o.r[0]) === S.side || Math.abs(o.r[0]) < 0.004 }; });
      const area = P2.reduce((s, p, i) => { const q = P2[(i + 1) % P2.length]; return s + p.x * q.y - q.x * p.y; }, 0); // 闭合轮廓方向（实体在左/右）
      const cum = [0]; for (let i = 1; i < P2.length; i++) cum.push(cum[i - 1] + Math.hypot(P2[i].x - P2[i - 1].x, P2[i].y - P2[i - 1].y));
      const at = s => { let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m; else hi = m; } const t = (s - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo]); return [P2[lo].x + t * (P2[hi].x - P2[lo].x), P2[lo].y + t * (P2[hi].y - P2[lo].y), lo]; };
      const H = 0.005; // ±5 mm
      for (let s = H; s < cum[cum.length - 1] - H; s += 0.001) { const [x, y, li] = at(s); if (!P2[li].ok || Math.hypot(x, y) > R) continue; if ((x * bx + y * by) / Math.max(1e-9, Math.hypot(x, y)) > -OUTER) continue; const [x0, y0] = at(s - H), [x2, y2] = at(s + H);
        const ux = x - x0, uy = y - y0, vx = x2 - x, vy = y2 - y; const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180 / Math.PI; // 1 cm 内转角（带符号）
        const cav = turn * Math.sign(area) < 0; npts++; if (cav) cavMax = Math.max(cavMax, Math.abs(turn)); else vexMax = Math.max(vexMax, Math.abs(turn)); minAng = Math.min(minAng, 180 - Math.abs(turn)); }
    }
    res[key] = { bend: +bend.toFixed(0), cavMax: +cavMax.toFixed(1), vexMax: +vexMax.toFixed(1), minAngle: +minAng.toFixed(1), lines: lines.length, npts };
  }
  return res;
}
if (process.argv[1].endsWith('profile.mjs')) {
  const [outF, ...vs] = process.argv.slice(2); const poses = JSON.parse(fs.readFileSync(`${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/qa/poses.json`, 'utf8')); const R = {};
  for (const v of vs) { const [label, spec] = v.split('='); const [glb, mode = 'auto'] = spec.split(':'); const M = await loadModel(glb); const mask = mode === 'lbs' ? null : M.dqsMask; R[label] = {}; for (const ps of poses) R[label][ps.id] = profiles(M, ps, mask); }
  fs.writeFileSync(outF, JSON.stringify(R)); const labs = Object.keys(R);
  for (const pid of Object.keys(R[labs[0]])) console.log(pid.padEnd(30), ['lShoulder', 'rShoulder', 'lHip', 'rHip'].map(k => { const a = R[labs[0]][pid][k]; if (a.skip) return `${k} —`; return `${k}(${a.bend}°) 凹折 ${labs.map(l => R[l][pid][k].cavMax).join('→')} 夹角 ${labs.map(l => R[l][pid][k].minAngle).join('→')}`; }).join(' | '));
}
