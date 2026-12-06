// rom-r2「生理限位」回归：node tests/rom.mjs [站点目录=site] [输出目录=tests/out/rom] [cpu|page|all=all]
// cpu：纯 CPU（rom.js 表驱动边界、方向、幂等、镜像、连续性、联动、无损改写、底版冲突快照、训练者档、正在改的关节让步）
// page：页面（默认开/偏好、膝不能反折、肘不能侧弯、关开关自由、开时夹回可撤销、超限底版原样+标红、时间轴超限帧、分享码新旧互读、
//       训练者档、滑块动态范围、IK 夹后重解、支撑点补偿、手机端）。一次只开一个无头 Chromium。
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const here = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname));
const root = path.resolve(process.argv[2] || path.join(here, '../site')), out = process.argv[3] || 'tests/out/rom', part = process.argv[4] || 'all';
fs.mkdirSync(out, { recursive: true });
const N = await import(pathToFileURL(path.join(root, 'rom.js')).href);
let fail = 0, pass = 0; const R = {};
const ok = (c, m, info) => { R[m] = { ok: !!c, ...(info !== undefined ? { info } : {}) }; console.log((c ? 'PASS ' : 'FAIL ') + m + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); c ? pass++ : fail++; };
const E = N.eulerToQ, I = { x: 0, y: 0, z: 0, w: 1 };
const T = N.makeTable(), TT = N.makeTable({ prof: 'trainer' });
const mir = q => ({ x: q.x, y: -q.y, z: -q.z, w: q.w });
const ang = (a, b) => N.qangle(a, b);
const W = (id, P, t = T) => N.measureJoint(id, P, t);
const has = (m, k) => m.items.some(i => i.k === k && i.over > N.TOL);

// ---------- GLB 静止骨架（无损改写的世界位置核对用） ----------
function glbRest(file) {
  const d = fs.readFileSync(file), j = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString('utf8'));
  const W = {}, par = {}; j.nodes.forEach((n, i) => (n.children || []).forEach(c => par[c] = i));
  const mat = n => { const t = n.translation || [0, 0, 0], r = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1]; const [x, y, z, w] = r;
    return [(1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + w * z)) * s[0], (2 * (x * z - w * y)) * s[0], 0, (2 * (x * y - w * z)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + w * x)) * s[1], 0, (2 * (x * z + w * y)) * s[2], (2 * (y * z - w * x)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1]; };
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const wm = i => W[i] ??= par[i] != null ? mul(wm(par[i]), mat(j.nodes[i])) : mat(j.nodes[i]);
  const pos = {}; j.nodes.forEach((n, i) => { if (n.name) { const m = wm(i); pos[n.name] = [m[12], m[13], m[14]]; } }); return pos;
}
const REST = glbRest(path.join(root, 'model/coach-v6j.glb'));
const off = (p, c) => REST[c].map((v, i) => v - REST[p][i]);
N.setBoneAxes({ upperArm: off('leftUpperArm', 'leftForearm'), forearm: off('leftForearm', 'leftHand'), thigh: off('leftThigh', 'leftShin'), shin: off('leftShin', 'leftFoot') });
const qm = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const rot = (q, v) => { const u = [q.x, q.y, q.z], c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = c(u, v).map(x => 2 * x), k = c(u, t); return v.map((x, i) => x + q.w * t[i] + k[i]); };
const CHAIN = { left: { arm: ['leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand'], leg: ['leftThigh', 'leftShin', 'leftFoot'] }, right: { arm: ['rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand'], leg: ['rightThigh', 'rightShin', 'rightFoot'] } };
const TIPS = { leftHand: [0.09, 0, 0], rightHand: [-0.09, 0, 0], leftFoot: [0, -0.04, 0.12], rightFoot: [0, -0.04, 0.12] };
function fk(P, ids) {   // 从链根起（根的父 = 单位），返回各关节世界位置与末端朝向
  let Wq = I, Wp = [0, 0, 0]; const outp = {};
  ids.forEach((id, k) => { if (k) { const o = off(ids[k - 1], id); const r = rot(Wq, o); Wp = Wp.map((v, i) => v + r[i]); } Wq = qm(Wq, P[id] || I); outp[id] = Wp.slice(); });
  const e = ids[ids.length - 1], t = rot(Wq, TIPS[e]); outp.tip = Wp.map((v, i) => v + t[i]); return { p: outp, q: Wq };
}

if (part !== 'page') {
  // 1 静止 T 字 / 站姿底版全 0
  { const r = N.poseOver({}, T, 0); ok(r.length === 0, 'C1 静止 T 字 19 关节越界全 0', r.map(o => o.id)); }
  { const fr = JSON.parse(fs.readFileSync(path.join(root, 'anim/bboy-stand-v3r3.json'))).frames[0]; const P = Object.fromEntries(Object.entries(fr.q).map(([k, v]) => [k, { x: v[0], y: v[1], z: v[2], w: v[3] }])); const r = N.poseOver(P, T, N.TOL); ok(r.length === 0, 'C1b 站姿底版越界全 0', r); }
  // 2 表驱动单轴边界（左右两侧）
  const AX = [
    ['spineLower', 0, 50], ['spineLower', 0, -25], ['spineLower', 2, 20], ['spineLower', 2, -20], ['spineLower', 1, 8], ['spineLower', 1, -8],
    ['spineUpper', 0, 25], ['spineUpper', 0, -12], ['spineUpper', 2, 12], ['spineUpper', 1, 15], ['torso', 0, 15], ['torso', 0, -8], ['torso', 2, -8], ['torso', 1, 25],
    ['neck', 0, 40], ['neck', 0, -40], ['neck', 2, 35], ['neck', 1, 45], ['neck', 1, -45], ['head', 0, 15], ['head', 0, -25], ['head', 2, 10], ['head', 1, 45],
    ['leftScapula', 0, 15], ['leftScapula', 1, -25], ['leftScapula', 1, 20], ['leftScapula', 2, 30], ['leftScapula', 2, -15],
    ['leftForearm', 1, -155], ['leftForearm', 1, 5], ['leftForearm', 2, 8], ['leftForearm', 2, -8], ['leftForearm', 0, 90], ['leftForearm', 0, -90],
    ['leftHand', 2, 80], ['leftHand', 2, -85], ['leftHand', 1, 40], ['leftHand', 1, -25], ['leftHand', 0, 90],
    ['leftThigh', 0, -110], ['leftThigh', 0, 30], ['leftThigh', 2, 50], ['leftThigh', 2, -30], ['leftThigh', 1, 50], ['leftThigh', 1, -45],
    ['leftShin', 0, 155], ['leftShin', 0, -5], ['leftShin', 1, 2], ['leftShin', 1, -2], ['leftShin', 2, 2], ['leftShin', 2, -2],
    ['leftFoot', 0, 60], ['leftFoot', 0, -20], ['leftFoot', 1, 15], ['leftFoot', 1, -25], ['leftFoot', 2, 20], ['leftFoot', 2, -35],
  ];
  const bad = [];
  for (const [lid, i, lim] of AX) for (const sd of ['left', 'right']) {
    if (sd === 'right' && !lid.startsWith('left')) continue;
    const id = sd === 'right' ? 'right' + lid.slice(4) : lid, s = Math.sign(lim);
    const mk = v => { const e = [0, 0, 0]; e[i] = v; const q = E(e); return sd === 'right' ? mir(q) : q; };
    const qIn = mk(lim - s * 0.5), qOut = mk(lim + s * 0.5);
    const rIn = N.clampJoint(id, { [id]: qIn }, T), rOut = N.clampJoint(id, { [id]: qOut }, T);
    const d = rOut ? ang(rOut.q, mk(lim)) : 99;
    if (rIn || !rOut || d > 0.05) bad.push({ id, i, lim, in: !!rIn, out: !!rOut, d: +d.toFixed(3) });
  }
  ok(!bad.length, `C2 单轴边界：上限−0.5° 不夹、+0.5° 夹回到上限（±0.05°），${AX.length} 项 × 左右`, bad);
  // 3 方向（防正负号写反）
  { const m1 = W('leftShin', { leftShin: E([-10, 0, 0]) }), m2 = W('leftForearm', { leftForearm: E([0, 20, 0]) }), m3 = W('leftHand', { leftHand: E([0, 50, 0]) }), m3r = W('leftHand', { leftHand: E([0, -30, 0]) }),
      m4 = W('leftFoot', { leftFoot: E([0, 0, 25]) }), m5 = W('leftThigh', { leftThigh: E([0, 55, 0]) }), m6 = W('neck', { neck: E([0, 30, 0]) }), m7 = W('rightShin', { rightShin: mir(E([-10, 0, 0])) }), m8 = W('rightHand', { rightHand: mir(E([0, 50, 0])) });
    ok(has(m1, 'khyper') && Math.abs(m1.v.flex + 10) < 0.01, 'C3a 膝 X−10 → 反折 10（超 5）', m1.items);
    ok(has(m2, 'hyper') && Math.abs(m2.v.flex + 20) < 0.01, 'C3b 肘 Y+20 → 过伸 20', m2.items);
    ok(has(m3, 'uln') && has(m3r, 'rad'), 'C3c 腕 Y+ 判尺偏、Y− 判桡偏（旧范围配反已改）', { m3: m3.items, m3r: m3r.items });
    ok(has(m4, 'ev'), 'C3d 踝 Z+ 判外翻', m4.items);
    ok(has(m5, 'hER'), 'C3e 髋 Y+ 判外旋', m5.items);
    ok(m6.v.rot > 29.9, 'C3f 颈 Y+ = 向模型左转（+）', m6.v);
    ok(has(m7, 'khyper') && has(m8, 'uln'), 'C3g 右侧镜像：右膝反折、右腕尺偏同判', { m7: m7.items, m8: m8.items }); }
  // 4 幂等 + 范围内原样
  let rnd = 20261206; const rand = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
  const rq = s => E([(rand() * 2 - 1) * s, (rand() * 2 - 1) * s, (rand() * 2 - 1) * s]);
  { let worst = 0, inRange = 0, bad4 = 0;
    for (let k = 0; k < 400; k++) { const P = {}; for (const id of N.LIMITED) P[id] = rq(k % 2 ? 60 : 150);
      const r = N.clampPose(P, T, { repair: false }), r2 = N.clampPose(r.P, T, { repair: false });
      for (const id of N.LIMITED) worst = Math.max(worst, ang(r.P[id], r2.P[id])); if (r.after.length) bad4++;
      const P0 = {}; for (const id of N.LIMITED) P0[id] = rq(1.2); if (N.clampPose(P0, T).changed.length === 0) inRange++; }
    ok(worst < 0.02 && bad4 === 0 && inRange === 400, 'C4 幂等 clamp(clamp)=clamp（400 个随机全身姿势）、夹后全合规、范围内姿势原样不写', { worstDeg: +worst.toFixed(4), notClean: bad4, inRange }); }
  // 5 镜像对称
  { let w = 0; for (let k = 0; k < 300; k++) { const q = rq(120); for (const lid of ['leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'leftThigh', 'leftShin', 'leftFoot']) {
      const rid = 'right' + lid.slice(4), a = N.clampJoint(lid, { [lid]: q }, T), b = N.clampJoint(rid, { [rid]: mir(q) }, T);
      if (!!a !== !!b) { w = 999; continue; } if (a) w = Math.max(w, ang(mir(a.q), b.q)); } }
    ok(w < 1e-4, 'C5 镜像对称 clamp(mirror(q)) = mirror(clamp(q))', w); }
  // 6 连续性（随机游走 2000 步，步长 0.5°；肩过头顶一圈；欧拉 |Y|≈90）
  { const res = {}; const step = 0.5;
    for (const id of N.LIMITED) { let q = I, prev = null, mx = 0; rnd = 7 + id.length;
      for (let k = 0; k < 2000; k++) { const ax = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1], l = Math.hypot(...ax), h = step * Math.PI / 360;
        q = qm({ x: ax[0] / l * Math.sin(h), y: ax[1] / l * Math.sin(h), z: ax[2] / l * Math.sin(h), w: Math.cos(h) }, q);
        const r = N.clampJoint(id, { [id]: q }, T), c = r ? r.q : q; if (prev) mx = Math.max(mx, ang(prev, c)); prev = c; q = c; }   // 拖到边界后从边界继续（同页面 gizmo）
      res[id] = +mx.toFixed(3); }
    const badc = Object.entries(res).filter(([, v]) => v > 2 * step + 1e-3);
    // 肩过头顶：θ 150–180 绕一圈（方向连续变化，夹后连续）
    let sh = 0, prev = null; for (let th = 150; th <= 180; th += 2) for (let ph = -180; ph <= 180; ph += 1) { const d = [Math.sin(th * Math.PI / 180) * Math.cos(ph * Math.PI / 180), -Math.cos(th * Math.PI / 180), Math.sin(th * Math.PI / 180) * Math.sin(ph * Math.PI / 180)];
      const c = Math.hypot(d[1], d[2]) < 1e-9 ? I : (() => { const ax = [0, -d[2], d[1]], s = Math.hypot(...ax), a = Math.acos(d[0]); return { x: 0, y: ax[1] / s * Math.sin(a / 2), z: ax[2] / s * Math.sin(a / 2), w: Math.cos(a / 2) }; })();
      const r = N.clampJoint('leftUpperArm', { leftUpperArm: c }, T), cq = r ? r.q : c; if (prev && ph > -180) sh = Math.max(sh, ang(prev.q0, c) > 1e-9 ? ang(prev.c, cq) / ang(prev.q0, c) : 0); prev = { c: cq, q0: c }; }
    let gy = 0, pg = null; for (let y = 80; y <= 100; y += 0.25) { const q = E([20, y, 30]); const r = N.clampJoint('leftUpperArm', { leftUpperArm: q }, T), c = r ? r.q : q; if (pg) gy = Math.max(gy, ang(pg, c)); pg = c; }
    ok(!badc.length && sh < 6 && gy < 1.0, 'C6 连续性：19 关节随机游走相邻步 ≤ 2×步长；肩过头顶一圈无跳变；欧拉 |Y|≈90 附近无跳变', { maxStep: res, overheadRatio: +sh.toFixed(2), gimbalMaxDeg: +gy.toFixed(3), bad: badc }); }
  // 7 联动
  { const a = N.clampJoint('leftThigh', { leftThigh: E([-120, 0, 0]) }, T), b = N.clampJoint('leftThigh', { leftThigh: E([-130, 0, 0]), leftShin: E([90, 0, 0]) }, T),
      c = N.clampJoint('leftShin', { leftShin: E([0, 10, 0]) }, T), d = N.clampJoint('leftShin', { leftShin: E([90, 30, 0]) }, T), e = N.clampJoint('leftThigh', { leftThigh: E([-120, 0, 0]) }, N.makeTable({ ham: false }));
    const af = a ? N.measureJoint('leftThigh', { leftThigh: a.q }, T).v.flex : 0, cr = c ? N.measureJoint('leftShin', { leftShin: c.q }, T).v.rot : 0;
    const f = N.clampJoint('leftFoot', { leftFoot: E([-28, 0, 0]) }, T), g = N.clampJoint('leftFoot', { leftFoot: E([-28, 0, 0]), leftShin: E([70, 0, 0]) }, T);
    ok(a && Math.abs(af - 110) < 0.05 && !b && c && Math.abs(cr - 2) < 0.05 && !d && !e && f && !g, 'C7 联动：直腿屈髋 120→110；屈膝 90 屈髋 130 不夹；直膝扭转 10→2；屈膝 90 外旋 30 不夹；关联动时直腿 120 不夹；踝背屈 28 直膝夹、屈膝 70 不夹', { af, cr }); }
  // 7b 正在改的关节让步：屈髋 120（屈膝 90）时伸膝 → 膝停在髋允许的角度
  { const P = { leftThigh: E([-120, 0, 0]), leftShin: E([90, 0, 0]) }; const r = N.clampActive('leftShin', { ...P, leftShin: E([0, 0, 0]) }, T, P.leftShin);
    const kf = N.measureJoint('leftShin', { leftShin: r.q }, T).v.flex, hip = N.measureJoint('leftThigh', { ...P, leftShin: r.q }, T).worst;
    ok(r.changed && kf > 30 && kf < 70 && hip <= N.TOL + 1e-6, 'C7b 拖膝伸直时被屈髋 120 卡住（膝让步，髋不动、仍合规）', { kneeFlex: +kf.toFixed(2), hipOver: hip }); }
  // 7c 前臂旋前合计：手已旋前 60 时前臂只能再旋前 30
  { const r = N.clampJoint('leftForearm', { leftForearm: E([60, 0, 0]), leftHand: E([60, 0, 0]) }, T); const t = r ? N.measureJoint('leftForearm', { leftForearm: r.q, leftHand: E([60, 0, 0]) }, T).v.pronTotal : 0;
    ok(r && Math.abs(t - 90) < 0.05, 'C7c 前臂 τ + 手 τ ≤ 90（手旋前 60 → 前臂停在 30）', t); }
  // 8 无损改写：肘/腕/膝/踝世界位置、手脚世界朝向不变（< 0.1 mm / 0.01°），越界变少
  { const bases = fs.readdirSync(path.join(root, 'anim')).filter(f => /^bboy-.*-v3r3\.json$/.test(f)); let dp = 0, dq = 0, red = [];
    for (const f of bases) { const fr = JSON.parse(fs.readFileSync(path.join(root, 'anim', f))).frames[0]; const P = {}; for (const [k, v] of Object.entries(fr.q)) { const l = Math.hypot(...v); P[k] = { x: v[0] / l, y: v[1] / l, z: v[2] / l, w: v[3] / l }; }
      const r = N.repairPose(P, T); const sumO = Q => N.poseOver(Q, T, N.TOL).reduce((s, o) => s + o.worst, 0);
      for (const sd of ['left', 'right']) for (const k of ['arm', 'leg']) { const ids = CHAIN[sd][k], A = fk(P, ids), B = fk(r.P, ids); for (const key of Object.keys(A.p)) dp = Math.max(dp, Math.hypot(...A.p[key].map((v, i) => v - B.p[key][i]))); dq = Math.max(dq, ang(A.q, B.q)); }
      red.push([f.replace('-v3r3.json', ''), r.done.map(d => `${d.sd}${d.kind} ${d.dev0.toFixed(1)}→${d.dev.toFixed(1)}`).join(' ')]); if (r.done.some(d => d.dev > d.dev0 + 1e-6)) red.push('WORSE'); }
    ok(dp * 1000 < 0.1 && dq < 0.01 && !red.includes('WORSE'), 'C8 无损改写：6 个底版肘/腕/膝/踝/指尖世界位置差 < 0.1 mm、手脚朝向差 < 0.01°；随后夹回的可见变化（骨轴+手脚朝向偏转°）只减不增', { mm: +(dp * 1000).toFixed(5), deg: +dq.toFixed(5), dev: red }); }
  // 9 冲突快照（底版 + 托马斯动画；表值改动时必须同步更新 fixtures/rom-conflicts.json 并在 CHANGELOG 记一笔）
  { const snapF = path.join(here, 'fixtures/rom-conflicts.json'); const cur = {};
    for (const f of fs.readdirSync(path.join(root, 'anim')).filter(f => /^bboy-.*-v3r3\.json$/.test(f) || f === 'flare-arm8legs-v3r3.json')) {
      const j = JSON.parse(fs.readFileSync(path.join(root, 'anim', f))); const agg = {};
      for (const fr of j.frames) { const P = {}; for (const [k, v] of Object.entries(fr.q)) P[k] = { x: v[0], y: v[1], z: v[2], w: v[3] }; for (const o of N.poseOver(P, T, 0.5)) { const g = agg[o.id] ??= [0, 0]; g[0]++; g[1] = Math.max(g[1], +o.worst.toFixed(1)); } }
      cur[f.replace('-v3r3.json', '')] = agg; }
    if (!fs.existsSync(snapF) || process.env.ROM_SNAP_UPDATE) { fs.mkdirSync(path.dirname(snapF), { recursive: true }); fs.writeFileSync(snapF, JSON.stringify(cur, null, 1)); }
    const want = JSON.parse(fs.readFileSync(snapF)); const diff = [];
    for (const k of new Set([...Object.keys(want), ...Object.keys(cur)])) for (const id of new Set([...Object.keys(want[k] || {}), ...Object.keys(cur[k] || {})])) { const a = want[k]?.[id], b = cur[k]?.[id]; if (!a || !b || a[0] !== b[0] || Math.abs(a[1] - b[1]) > 0.11) diff.push({ k, id, want: a, cur: b }); }
    ok(!diff.length, 'C9 冲突快照（6 底版 + 托马斯 162 帧：越界帧数/最大超出）与 fixtures/rom-conflicts.json 一致', diff.length ? diff : { handstand: cur['bboy-handstand'], flare: cur['flare-arm8legs'] }); }
  // 10 训练者档：髋外展 80 普通档越界、训练者档不越界；其余同普通档
  { const P = { leftThigh: E([0, 0, 80]) }; const a = W('leftThigh', P, T).worst, b = W('leftThigh', P, TT).worst, c = W('leftThigh', { leftThigh: E([0, 0, 95]) }, TT).worst;
    const same = ['spineLower', 'neck', 'leftForearm', 'leftHand', 'leftShin', 'leftFoot'].every(k => JSON.stringify(T[k]) === JSON.stringify(TT[k]));
    ok(a > 25 && b === 0 && c > 4 && same, 'C10 训练者档：髋外展 80 普通档超 / 训练者档不超（上限 90），其余关节同普通档', { a, b, c }); }
  // 11 前臂旋前合计（双手倒立底版的前臂 177°）全身夹回后合规
  { const fr = JSON.parse(fs.readFileSync(path.join(root, 'anim/bboy-handstand-v3r3.json'))).frames[0]; const P = {}; for (const [k, v] of Object.entries(fr.q)) P[k] = { x: v[0], y: v[1], z: v[2], w: v[3] };
    const r = N.clampPose(P, T); const pt = N.measureJoint('leftForearm', r.P, T).v.pronTotal;
    ok(r.after.length === 0 && Math.abs(pt) <= 90.05 && r.repaired.length >= 2, 'C11 双手倒立：先无损改写（扭转挪到肩、腕成背伸），全身夹回后 0 越界', { before: r.before.map(o => o.id + ':' + o.worst.toFixed(1)), mid: r.mid.map(o => o.id + ':' + o.worst.toFixed(1)), pronTotal: +pt.toFixed(1) }); }
}

if (part !== 'cpu') {
  const H = await import(process.env.HARNESS ? pathToFileURL(process.env.HARNESS).href : pathToFileURL(path.join(here, 'harness.mjs')).href);
  const PORT = +(process.env.PORT || 8964); const srv = await H.serve(root, PORT); const b = await H.browser();
  const OLD = process.env.ROM_OLD_SITE; const srvOld = OLD ? await H.serve(OLD, PORT + 1) : null;
  const URL0 = 'http://127.0.0.1:' + PORT + '/';
  const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
  try {
    // ---- P1 默认页（air chair A 底版超限）：原样、临时关、标红
    let { p, c, errs } = await H.open(b, URL0 + '?clean=1');
    const p1 = await p.evaluate(() => { const S = window.__poseStudio, r = S.rom, A = S.anim, st = S.getState(); let md = 0; for (const [k, q] of Object.entries(A.frames[0].q)) { const l = Math.hypot(...q); q.forEach((v, i) => md = Math.max(md, Math.abs(v / l - st.q[k][i]))); }
      return { on: r.on, temp: r.temp, pref: r.pref, over: r.over().length, red: document.querySelectorAll('#jointList .jp.over').length, note: !document.getElementById('romNote').hidden, noteTx: document.querySelector('#romNote .tx').textContent, sw: document.getElementById('limitToggle').checked, lab: document.querySelector('#limitToggle').closest('label').textContent, md }; });
    ok(!p1.on && p1.temp && p1.pref && p1.over > 0 && p1.red === p1.over && p1.note && !p1.sw && p1.md < 1e-6 && /生理限位/.test(p1.lab), 'P1 默认页 air chair A：数据原样、限位对它临时关（偏好仍开）、人体图红点数 = 超限关节数、提示条', p1);
    await shot(p, 'P1-default-temp-off');
    // ---- P2 收回（打开开关）→ 夹回 + toast + 一步撤销
    const p2 = await p.evaluate(() => { const S = window.__poseStudio; const before = JSON.stringify(S.getState().q); document.getElementById('romFix').click(); const t = document.querySelector('#toast span').textContent; const r = { on: S.rom.on, over: S.rom.over().length, toast: t, red: document.querySelectorAll('#jointList .jp.over').length };
      const pinned = JSON.stringify(S.getState().q) !== before; return { ...r, pinned, before }; });
    await shot(p, 'P2-clamp-toast');
    const p2u = await p.evaluate(b0 => { const S = window.__poseStudio; document.getElementById('undo').click(); return { same: JSON.stringify(S.getState().q) === b0, on: S.rom.on, temp: S.rom.temp }; }, p2.before);
    ok(p2.on && p2.over === 0 && p2.pinned && /已按生理限位收回 \d+ 个关节/.test(p2.toast) && p2.red === 0 && p2u.same && !p2u.on && p2u.temp, 'P2 「按生理限位收回」：夹回后 0 超限 + toast 列出夹回项；一步撤销 = 原姿势 + 原开关', { toast: p2.toast, undo: p2u });
    await p.close(); await c.close();
    // ---- 站姿底版（不超限）：默认开
    ({ p, c, errs } = await H.open(b, URL0 + '?clean=1&anim=bboy-stand'));
    const p3 = await p.evaluate(() => { const S = window.__poseStudio; return { on: S.rom.on, temp: S.rom.temp, over: S.rom.over().length, sw: document.getElementById('limitToggle').checked }; });
    ok(p3.on && !p3.temp && p3.over === 0 && p3.sw, 'P3 站姿底版不超限：生理限位默认开', p3);
    // ---- P4 膝不能反折（数字框、圆环写入路径、手机拖转路径）
    const p4 = await p.evaluate(() => { const S = window.__poseStudio, M = S.mob; S.select('leftShin'); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[0].value = '-40'; nums[0].dispatchEvent(new Event('change'));
      const a = S.rom.check().leftShin.v.flex, rng = document.querySelectorAll('#sliders input[type=range]')[0], mn = +rng.min, toast = document.querySelector('#toast span').textContent;
      S.beginEdit(); const B = S.bones.leftShin; B.quaternion.setFromAxisAngle(new B.position.constructor(1, 0, 0), -35 * Math.PI / 180); S.rom.applyLimit('leftShin'); S.endEdit(); const g = S.rom.check().leftShin.v.flex;
      S.select('rightShin'); M.beginEdit(); const B2 = S.bones.rightShin; const W0 = new B2.quaternion.constructor().setFromAxisAngle(new B2.position.constructor(1, 0, 0), -30 * Math.PI / 180); M.setWorldQ('rightShin', S.bones.rightThigh.getWorldQuaternion(new B2.quaternion.constructor()).multiply(W0)); M.applyLimit('rightShin'); M.endEdit(); const m = S.rom.check().rightShin.v.flex;
      return { a, mn, toast, g, m }; });
    ok(Math.abs(p4.a + 5) < 0.06 && Math.abs(p4.mn + 5) < 0.06 && Math.abs(p4.g + 5) < 0.06 && Math.abs(p4.m + 5) < 0.06 && /左膝：已到反折极限 5°/.test(p4.toast), 'P4 膝不能反折：数字框 −40 → −5、滑块下限 −5、圆环写入 −35 → −5、手机拖转 −30 → −5、提示「左膝：已到反折极限 5°」', p4);
    await shot(p, 'P4-knee-blocked');
    // ---- P5 肘不能侧弯（Z 侧偏 40 → 8；屈肘 90 后 X 甩 30 → 出平面 ≤ 8）
    const p5 = await p.evaluate(() => { const S = window.__poseStudio; S.select('leftForearm'); const nums = () => document.querySelectorAll('#sliders input[type=number]'); nums()[2].value = '40'; nums()[2].dispatchEvent(new Event('change')); const a = S.rom.check().leftForearm.v.off;
      nums()[2].value = '0'; nums()[2].dispatchEvent(new Event('change')); nums()[1].value = '-90'; nums()[1].dispatchEvent(new Event('change')); nums()[0].value = '30'; nums()[0].dispatchEvent(new Event('change')); const m = S.rom.check().leftForearm.v; const rg = S.rom.ranges('leftForearm');
      return { a, off: m.off, flex: m.flex, rx: rg[0], hint: document.getElementById('axisHint').textContent }; });
    ok(Math.abs(p5.a - 8) < 0.06 && Math.abs(p5.off) <= 8.06 && p5.flex > 85 && p5.rx[1] - p5.rx[0] < 25 && /旋前\/旋后请用/.test(p5.hint), 'P5 肘不能侧弯：侧偏 40 → 8；屈肘 90 后 X 甩 30 → 出平面 ≤ 8（X 滑块范围随屈肘收窄，提示改用腕 X）', p5);
    // ---- P6 滑块动态范围（膝扭转随屈膝放开；屈髋上限随膝角；腕桡/尺偏方向）
    const p6 = await p.evaluate(() => { const S = window.__poseStudio, set = (id, e) => { S.select(id); S.setJointEuler(id, e); }; const rg = (id, i) => { S.select(id); const r = document.querySelectorAll('#sliders input[type=range]')[i]; return [+(+r.min).toFixed(1), +(+r.max).toFixed(1)]; };
      set('leftShin', [0, 0, 0]); const k0 = rg('leftShin', 1), h0 = rg('leftThigh', 0); set('leftShin', [90, 0, 0]); const k90 = rg('leftShin', 1), h90 = rg('leftThigh', 0); set('leftShin', [0, 0, 0]); const w = rg('leftHand', 1), wr = rg('rightHand', 1); return { k0, k90, h0, h90, w, wr }; });
    ok(Math.abs(p6.k0[0] + 2) < 0.1 && Math.abs(p6.k0[1] - 2) < 0.1 && Math.abs(p6.k90[0] + 20) < 0.1 && Math.abs(p6.k90[1] - 35) < 0.1 && Math.abs(p6.h0[0] + 110) < 0.2 && Math.abs(p6.h90[0] + 135) < 0.2 && Math.abs(p6.w[0] + 25) < 0.1 && Math.abs(p6.w[1] - 40) < 0.1 && Math.abs(p6.wr[0] + 40) < 0.1 && Math.abs(p6.wr[1] - 25) < 0.1, 'P6 滑块动态范围：膝 Y 伸直 ±2 → 屈 90 [−20, 35]；屈髋下限 直膝 −110 / 屈膝 −135；左腕 Y [−25 桡, 40 尺]，右腕镜像', p6);
    // ---- P7 IK 夹后重解：右手拉到身后高处（够不到合规解时停在最近点，肩肘始终合规、肘不侧弯）
    const p7 = await p.evaluate(() => { const S = window.__poseStudio, T = S.ikTarget; S.setTool('ik'); S.setIkEnd('rightHand'); S.beginEdit(); S.ikBegin(); const sh = S.wp('rightUpperArm'); const res = [];
      for (const d of [[-0.05, -0.3, 0.25], [-0.25, 0.3, -0.35], [0.3, 0.1, -0.25], [-0.1, -0.5, -0.1]]) { T.position.set(sh[0] + d[0], sh[1] + d[1], sh[2] + d[2]); S.solveIK('rightHand', T.position); const ch = S.rom.check(); const h = S.wp('rightHand');
        res.push({ miss: +(Math.hypot(h[0] - T.position.x, h[1] - T.position.y, h[2] - T.position.z) * 1000).toFixed(1), sh: +ch.rightUpperArm.worst.toFixed(2), el: +ch.rightForearm.worst.toFixed(2), off: +ch.rightForearm.v.off.toFixed(2), wr: +ch.rightHand.worst.toFixed(2) }); }
      S.endEdit(); S.setTool('rotate'); return res; });
    ok(p7.every(r => r.sh <= 0.06 && r.el <= 0.06 && Math.abs(r.off) <= 8.06 && r.wr <= 0.06) && p7[0].miss < 3, 'P7 IK 夹后重解：4 个目标（含身后高处）肩/肘/腕始终合规、肘不侧弯；可达目标误差 < 3 mm', p7);
    // ---- P8 支撑点补偿：固定左手转腰，腕补偿也过限位
    const p8 = await p.evaluate(() => { const S = window.__poseStudio; S.pinSet('leftHand'); S.select('spineLower'); S.beginEdit(); for (let k = 1; k <= 10; k++) { S.setJointEuler('spineLower', [5 * k, 0, 2 * k]); S.pinFix(); } S.endEdit(); const ch = S.rom.check(); S.pinSet(''); return { hand: +ch.leftHand.worst.toFixed(3), fore: +ch.leftForearm.worst.toFixed(3), sp: +ch.spineLower.worst.toFixed(3) }; });
    ok(p8.hand <= 0.06 && p8.fore <= 0.06 && p8.sp <= 0.06, 'P8 固定支撑点补偿后腕/前臂/腰仍合规', p8);
    // ---- P9 关开关 → 自由；再开 → 夹回 + 撤销
    const p9 = await p.evaluate(() => { const S = window.__poseStudio, t = document.getElementById('limitToggle'); { const s = S.getState(); for (const k of ['leftShin', 'leftForearm', 'leftHand']) s.q[k] = [0, 0, 0, 1]; S.setState(s); } t.checked = false; t.dispatchEvent(new Event('change')); const pref = localStorage.getItem('ps4-rom');
      S.select('leftShin'); const n = document.querySelectorAll('#sliders input[type=number]'); n[0].value = '-30'; n[0].dispatchEvent(new Event('change')); S.select('leftForearm'); const n2 = document.querySelectorAll('#sliders input[type=number]'); n2[2].value = '40'; n2[2].dispatchEvent(new Event('change'));
      const free = { knee: S.rom.check().leftShin.v.flex, off: S.rom.check().leftForearm.v.off, red: [...document.querySelectorAll('#jointList .jp.over')].map(b => b.dataset.id), mk: S.bones.leftShin.children.find(m => m.userData.joint)?.material.color.getHexString() };
      const q0 = JSON.stringify(S.getState().q); t.checked = true; t.dispatchEvent(new Event('change')); const on = { knee: S.rom.check().leftShin.v.flex, off: S.rom.check().leftForearm.v.off, toast: document.querySelector('#toast span').textContent, pref: localStorage.getItem('ps4-rom') };
      document.getElementById('undo').click(); const back = JSON.stringify(S.getState().q) === q0 && !S.rom.on; t.checked = true; t.dispatchEvent(new Event('change')); return { pref, free, on, back, onAgain: S.rom.on }; });
    ok(p9.pref === '0' && Math.abs(p9.free.knee + 30) < 0.06 && Math.abs(p9.free.off - 40) < 0.06 && p9.free.red.includes('leftShin') && p9.free.red.includes('leftForearm') && Math.abs(p9.on.knee + 5) < 0.06 && Math.abs(p9.on.off) <= 8.06 && /收回 2 个关节/.test(p9.on.toast) && p9.on.pref === '1' && p9.back && p9.onAgain, 'P9 关开关自由摆（膝 −30、肘侧偏 40，红点）→ 开：膝夹回 −5、肘侧弯先无损转给肩扭转再夹到 ≤ 8 + toast；偏好写 localStorage；一步撤销', p9);
    await shot(p, 'P9-free-red');
    // ---- P10 训练者档 + 腘绳肌联动开关
    const p10 = await p.evaluate(() => { const S = window.__poseStudio; const rg = () => { S.select('leftThigh'); const r = document.querySelectorAll('#sliders input[type=range]'); return [+(+r[2].max).toFixed(1), +(+r[0].min).toFixed(1)]; };
      S.setState({ ...S.getState(), q: { ...S.getState().q, leftShin: [0, 0, 0, 1], leftThigh: [0, 0, 0, 1] } }); const n0 = rg(); const sel = document.getElementById('romProf'); sel.value = 'trainer'; sel.dispatchEvent(new Event('change')); const t1 = rg(), lsP = localStorage.getItem('ps4-rom-prof');
      const hm = document.getElementById('romHam'); hm.checked = false; hm.dispatchEvent(new Event('change')); const t2 = rg(); hm.checked = true; hm.dispatchEvent(new Event('change')); sel.value = 'normal'; sel.dispatchEvent(new Event('change')); return { n0, t1, t2, lsP, st: document.getElementById('romState').textContent }; });
    ok(Math.abs(p10.n0[0] - 50) < 0.2 && Math.abs(p10.t1[0] - 90) < 0.2 && p10.lsP === 'trainer' && Math.abs(p10.n0[1] + 110) < 0.2 && Math.abs(p10.t2[1] + 135) < 0.2, 'P10 训练者档：髋外展上限 50 → 90（记 localStorage）；直腿屈髋联动关掉时屈髋下限 −110 → −135', p10);
    // ---- P11 分享码：新码带 rom:1 + lim；新码 round-trip；旧码（无 rom，lim=1，超限）原样载入、临时关
    const AIR = fs.readFileSync(path.join(here, 'fixtures/kaige-airchair-a-01.txt'), 'utf8').trim();
    const p11 = await p.evaluate(async air => { const S = window.__poseStudio, PS = S.PS; S.select('leftShin'); S.setJointEuler('leftShin', [40, 0, 0]); const code = S.exportCode(), o = PS.parseCode(code).pose; const q1 = S.getState().q;
      await S.loadCode(code); const q2 = S.getState().q; let rt = 0; for (const k in q1) q1[k].forEach((v, i) => rt = Math.max(rt, Math.abs(v - q2[k][i])));
      const ow = PS.parseCode(air).pose; const old = { rom: ow.rom, lim: ow.lim }; await S.loadCode(air); const st = S.getState().q; let md = 0; for (const [k, q] of Object.entries(ow.q)) { const l = Math.hypot(...q); q.forEach((v, i) => md = Math.max(md, Math.abs(v / l - st[k][i]))); }
      const air1 = { on: S.rom.on, temp: S.rom.temp, md };
      const o2 = { ...ow, lim: 1 }; delete o2.rom; const c2 = 'PS1.' + LZString.compressToEncodedURIComponent(JSON.stringify(o2)); await S.loadCode(c2); const st2 = S.getState().q; let md2 = 0; for (const [k, q] of Object.entries(o2.q)) { const l = Math.hypot(...q); q.forEach((v, i) => md2 = Math.max(md2, Math.abs(v / l - st2[k][i]))); }
      return { rom: o.rom, lim: o.lim, rt, old, air1, oldLim1: { on: S.rom.on, temp: S.rom.temp, md: md2 }, code }; }, AIR);
    ok(p11.rom === 1 && p11.lim === 1 && p11.rt < 1e-4 && p11.old.rom === undefined && p11.air1.md < 1e-6 && !p11.air1.on && p11.air1.temp && p11.oldLim1.md < 1e-6 && !p11.oldLim1.on, 'P11 分享码：新码 rom:1 + lim:1、round-trip；旧码（无 rom，lim 0/1，超限）逐值原样载入、对它临时关', { ...p11, code: p11.code.slice(0, 40) });
    let p11o = null;
    if (srvOld) { const r = await H.open(b, 'http://127.0.0.1:' + (PORT + 1) + '/?clean=1&anim=bboy-stand');
      p11o = await r.p.evaluate(async code => { const S = window.__poseStudio; await S.loadCode(code); const o = S.PS.parseCode(code).pose, st = S.getState().q; let md = 0; for (const [k, q] of Object.entries(o.q)) { const l = Math.hypot(...q); q.forEach((v, i) => md = Math.max(md, Math.abs(v / l - st[k][i]))); } return { md, lim: document.getElementById('limitToggle').checked }; }, p11.code);
      ok(p11o.md < 1e-6 && p11o.lim, 'P11b 旧版页面（线上 d9275ad2 + 颈）读新码：rom 字段被忽略，姿势逐值相同、lim 照旧', p11o); await r.p.close(); await r.c.close(); }
    // ---- P12 换底版：超限底版原样 + 临时关；换回站姿 → 自动开
    const p12 = await p.evaluate(() => { const S = window.__poseStudio; S.changeBase('bboy-handstand'); const A = S.anim, st = S.getState().q; let md = 0; for (const [k, q] of Object.entries(A.frames[0].q)) { const l = Math.hypot(...q); q.forEach((v, i) => md = Math.max(md, Math.abs(v / l - st[k][i]))); }
      const a = { on: S.rom.on, temp: S.rom.temp, md, red: document.querySelectorAll('#jointList .jp.over').length }; S.changeBase('bboy-stand'); return { a, b: { on: S.rom.on, temp: S.rom.temp } }; });
    ok(!p12.a.on && p12.a.temp && p12.a.md < 1e-6 && p12.a.red > 0 && p12.b.on && !p12.b.temp, 'P12 换超限底版（双手倒立）：数据原样、临时关、红点；换回站姿：自动开', p12);
    ok(!errs.length, 'P13 页面无报错（站姿页）', errs);
    await p.close(); await c.close();
    // ---- P14 托马斯动画：时间轴超限帧红刻度，进入动画对超限帧临时关
    ({ p, c, errs } = await H.open(b, URL0 + '?clean=1&anim=flare-arm8legs'));
    const p14 = await p.evaluate(() => { const S = window.__poseStudio; S.goFrame(42); return { on: S.rom.on, temp: S.rom.temp, frames: S.rom.frames?.length, ticks: document.querySelectorAll('#romFr i').length, title: document.getElementById('romFr').title }; });
    await shot(p, 'P14-flare-timeline');
    ok(!p14.on && p14.temp && p14.frames > 50 && p14.ticks > 0, 'P14 托马斯动画：时间轴红刻度标出超限帧、第 42 帧（髋外展 90）临时关', p14);
    await p.close(); await c.close();
    // ---- P15 手机端
    ({ p, c, errs } = await H.open(b, URL0 + '?clean=1&anim=bboy-stand&mobile=1', { width: 390, height: 844 }));
    const p15 = await p.evaluate(() => { const S = window.__poseStudio, M = S.mob; const lab = document.getElementById('mLimit')?.closest('label')?.textContent, chk = document.getElementById('mLimit')?.checked;
      M.select('leftForearm'); M.beginEdit(); const B = S.bones.leftForearm; M.setWorldQ('leftForearm', S.bones.leftUpperArm.getWorldQuaternion(new B.quaternion.constructor()).multiply(new B.quaternion.constructor().setFromAxisAngle(new B.position.constructor(0, 0, 1), 50 * Math.PI / 180))); M.applyLimit('leftForearm'); M.endEdit();
      const off = S.rom.check().leftForearm.v.off; M.axisSet(0, 120); M.axisEnd(0); const tw = S.rom.check().leftForearm.v.pronTotal; return { lab, chk, off, tw }; });
    await shot(p, 'P15-mobile');
    ok(/生理限位/.test(p15.lab) && p15.chk && Math.abs(p15.off - 8) < 0.06 && p15.tw <= 90.06, 'P15 手机端：抽屉开关「生理限位」默认开；单指拖转肘侧弯 50 → 8；滑条旋前 120 → 合计 ≤ 90', p15);
    ok(!errs.length, 'P16 手机页无报错', errs);
    await p.close(); await c.close();
  } finally { await b.close(); srv.close(); srvOld?.close(); }
}
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(R, null, 1));
console.log(`SUMMARY rom ${pass}/${pass + fail} pass` + (fail ? ` (${fail} FAIL)` : ''));
process.exitCode = fail ? 1 : 0;
