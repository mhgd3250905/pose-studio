#!/usr/bin/env node
// 姿势摆放（Pose Studio）分享码解码器
// 用法：node decode.mjs 'PS1.xxxx'      或   echo 'PS1.xxxx' | node decode.mjs
//       也可直接传带 #p= 的链接。输出 JSON：骨骼名 → 四元数 [x,y,z,w] 与欧拉角 XYZ（度）。
// 带帧号的分享码（托马斯全旋，obj 里 a:"flare", f:帧号）会额外输出：基准帧、改了哪些关节、改动前后的欧拉角与肘/膝角。
// 2026-12-02 v4：另支持 资产码 PSA1.（姿势库里的一个姿势：名称/标签/备注 + PS1 内容）、姿势库文件（node decode.mjs 库文件.json），
//   以及 PS1 的 v4 新字段 ar（箭头标注）、jc（关节备注）。旧 PS1 / PSK1 输出不变（只多 annotations 字段）。
// 坐标约定：模型面朝 +Z，+X 为模型左侧，Y 向上，单位米；所有骨骼静止（T 字站姿）局部旋转为单位四元数，
// 因此四元数/欧拉角就是“相对静止姿势的局部旋转”。欧拉顺序 XYZ（与 three.js Euler 'XYZ' 一致）。
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
function loadLZ() {
  const req = createRequire(import.meta.url);
  try { return req('lz-string'); } catch {}
  for (const p of [join(here, 'node_modules/lz-string'), join(here, '../node_modules/lz-string')]) {
    if (existsSync(p)) { try { return req(p); } catch {} }
  }
  // 回退：直接读网页 vendor 里的 UMD 版（仓库根 package.json 是 type:module，不能 require .js）
  const v = join(here, '../site/vendor/libs/lz-string.min.js');
  if (existsSync(v)) { const m = { exports: {} }; new Function('module', 'exports', readFileSync(v, 'utf8'))(m, m.exports); if (m.exports.decompressFromEncodedURIComponent) return m.exports; }
  throw new Error('找不到 lz-string（需要 npm 安装 lz-string 或 site/vendor/libs/lz-string.min.js）');
}

const JOINT_NAMES = {
  pelvis: '骨盆（整体）', spineLower: '腰椎', spineUpper: '胸椎下段', torso: '胸廓', neck: '颈', head: '头',
  leftScapula: '左锁骨/肩胛', leftUpperArm: '左肩', leftForearm: '左肘', leftHand: '左腕/手',
  rightScapula: '右锁骨/肩胛', rightUpperArm: '右肩', rightForearm: '右肘', rightHand: '右腕/手',
  leftThigh: '左髋', leftShin: '左膝', leftFoot: '左踝', rightThigh: '右髋', rightShin: '右膝', rightFoot: '右踝',
};
const FOREFOOT_NAMES = { leftToe: '左前脚掌', rightToe: '右前脚掌' };
const jointName = id => JOINT_NAMES[id] || FOREFOOT_NAMES[id] || id;

// 四元数 → 欧拉 XYZ（与 three.js Euler.setFromRotationMatrix 'XYZ' 相同）
function quatToEulerXYZ([x, y, z, w]) {
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const cl = v => Math.max(-1, Math.min(1, v));
  const ey = Math.asin(cl(m13));
  let ex, ez;
  if (Math.abs(m13) < 0.9999999) { ex = Math.atan2(-m23, m33); ez = Math.atan2(-m12, m11); }
  else { ex = Math.atan2(m32, m22); ez = 0; }
  const d = r => Math.round(r * 180 / Math.PI * 100) / 100;
  return [d(ex), d(ey), d(ez)];
}


// ---- 四元数 / 前向运动学（与网页骨骼约定一致：静止 T 姿所有骨骼世界旋转为单位） ----
const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const qrot = (q, v) => { const [x, y, z] = qmul(qmul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return [x, y, z]; };
const qnorm = q => { const n = Math.hypot(...q) || 1; return q.map(x => x / n); };
const qangle = (a, b) => { a = qnorm(a); b = qnorm(b); const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; };
const PARENT = { spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftFoot: 'leftShin', rightThigh: 'pelvis', rightShin: 'rightThigh', rightFoot: 'rightShin' };
const REST = { pelvis: [0, 0.8901, 0.0102], torso: [0, 1.28, -0.02], neck: [0, 1.4003, -0.0024], head: [0, 1.5328, 0.0109],
  spineLower: [0, 1.00, -0.01], spineUpper: [0, 1.14, -0.02], leftScapula: [0.05, 1.36, -0.03], rightScapula: [-0.05, 1.36, -0.03],
  leftUpperArm: [0.1879, 1.3608, -0.0042], leftForearm: [0.4432, 1.3424, -0.0250], leftHand: [0.6703, 1.3301, -0.0090],
  rightUpperArm: [-0.1879, 1.3608, -0.0042], rightForearm: [-0.4432, 1.3424, -0.0250], rightHand: [-0.6703, 1.3301, -0.0090],
  leftThigh: [0.0815, 0.8425, 0.0057], leftShin: [0.0819, 0.4896, 0.0067], leftFoot: [0.0828, 0.0806, -0.0186],
  rightThigh: [-0.0815, 0.8425, 0.0057], rightShin: [-0.0819, 0.4896, 0.0067], rightFoot: [-0.0828, 0.0806, -0.0186] };
function fk(Q, pelvisPos) {
  const W = {}, P = {};
  const get = n => { if (W[n]) return; const p = PARENT[n], q = qnorm(Q[n] || [0, 0, 0, 1]);
    if (!p) { W[n] = q; P[n] = pelvisPos; return; } get(p);
    W[n] = qmul(W[p], q); const off = REST[n].map((x, i) => x - REST[p][i]); const r = qrot(W[p], off); P[n] = P[p].map((x, i) => x + r[i]); };
  for (const n of Object.keys(REST)) get(n);
  return P;
}
const angAt = (P, a, b, c) => { const u = P[a].map((x, i) => x - P[b][i]), w = P[c].map((x, i) => x - P[b][i]);
  const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2]; return Math.round(Math.acos(Math.max(-1, Math.min(1, d / Math.hypot(...u) / Math.hypot(...w)))) * 1800 / Math.PI) / 10; };
const limbAngles = P => ({ 左肘: angAt(P, 'leftUpperArm', 'leftForearm', 'leftHand'), 右肘: angAt(P, 'rightUpperArm', 'rightForearm', 'rightHand'),
  左膝: angAt(P, 'leftThigh', 'leftShin', 'leftFoot'), 右膝: angAt(P, 'rightThigh', 'rightShin', 'rightFoot') });
let ANIM = null;
// 底版动画读本仓库 site/anim（v4 预览含 Breaking 定格底版 bboy-*-v3r3.json 与 v3r7 的全部 anim）
// 2026-12-02 v3r8-bboy：先找 v3r8-bboy 预览的 anim（含 Breaking 定格底版 bboy-*-v3r3.json），再找 v3r7-final
const ANIM_DIRS = [join(here, '../site/anim')];   // 仓库版：底版动画读本仓库 site/anim
const animPath = n => ANIM_DIRS.map(d => join(d, n + '.json')).find(f => existsSync(f));
const ANIMS = {}; const loadAnim = (b = 'flare') => { b = String(b).replace(/[^a-z0-9-]/g, ''); const f = animPath(b); if (!f) throw new Error('找不到底版动画 ' + b); return ANIMS[b] ??= JSON.parse(readFileSync(f, 'utf8')); };
// v3 系分享码（m=v3-armfix-r2，v3 与 v3r3 共用）：底版优先 <b>-v3r3.json（线上默认入口），其次 <b>-v3.json，最后 <b>.json
const animFor = (b, isV3) => { b = String(b || 'flare').replace(/[^a-z0-9-]/g, ''); if (isV3) for (const s of ['-v3r3', '-v3']) if (animPath(b + s)) return b + s; return b; };

// 工程码 PSK1.：k 存旧骨架的局部旋转和骨盆位置，forefoot 按帧存可选的前脚掌旋转。
export function decodeProjectCode(code) {
  code = String(code).trim().replace(/\s+/g, '');
  if (!code.startsWith('PSK1.')) throw new Error('不是工程码（应以 PSK1. 开头）');
  const raw = JSON.parse(loadLZ().decompressFromEncodedURIComponent(code.slice(5)) || 'null');
  if (!raw || raw.v !== 1 || !raw.k) throw new Error('工程码无法解析');
  const isV3 = /^v3/.test(raw.m || ''), A = loadAnim(animFor(raw.b, isV3));
  const keys = Object.keys(raw.k).map(Number).sort((a, b) => a - b).map(f => {
    const fr = A.frames[f], k = raw.k[f];
    const toe = Object.entries(raw.forefoot?.[f] || {}).filter(([id, q]) => Object.hasOwn(FOREFOOT_NAMES, id) && Array.isArray(q) && q.length === 4 && q.every(Number.isFinite));
    const edits = { ...k.q, ...Object.fromEntries(toe) };
    const changes = Object.entries(edits).map(([id, q1]) => { const q0 = fr.q[id] || [0, 0, 0, 1];
      return { joint: id, name: jointName(id), rotatedDeg: Math.round(qangle(q0, q1) * 10) / 10, eulerBefore: quatToEulerXYZ(q0), eulerAfter: quatToEulerXYZ(q1), quatAfter: q1 }; });
    const Q = { ...fr.q, ...edits }, P1 = k.p || fr.p;
    return { frame: f, changedJoints: changes, pelvisMovedCm: k.p ? k.p.map((x, i) => Math.round((x - fr.p[i]) * 1000) / 10) : null,
      anglesBefore: limbAngles(fk(fr.q, fr.p)), anglesAfter: limbAngles(fk(Q, P1)), fullPoseQuat: Q, pelvisPos: P1 };
  });
  return { format: 'pose-studio-project@1', model: raw.m, base: raw.b, baseName: A.name, blendFrames: raw.R, linkGap: raw.G, keys, raw };
}

export function decodePoseCode(code) {
  code = String(code).trim().replace(/^.*#p=/, '').replace(/\s+/g, '');
  try { code = decodeURIComponent(code); } catch {}
  if (code.startsWith('PSA1.')) return decodeAssetCode(code);
  if (!code.startsWith('PS1.')) throw new Error('不是有效的分享码（应以 PS1. 开头；资产码 PSA1.、工程码 PSK1. 也可）');
  const json = loadLZ().decompressFromEncodedURIComponent(code.slice(4));
  if (!json) throw new Error('分享码解压失败');
  return decodePoseObj(JSON.parse(json));
}
// 资产码 PSA1.：{v:1, kind:'asset', name, tags, note, base, created, updated, pose:<PS1 内层对象>}
export function decodeAssetCode(code) {
  code = String(code).trim().replace(/\s+/g, '');
  const raw = JSON.parse(loadLZ().decompressFromEncodedURIComponent(code.slice(5)) || 'null');
  if (!raw || raw.v !== 1 || !raw.pose) throw new Error('资产码无法解析');
  return { format: 'pose-studio-asset@1', name: raw.name, tags: raw.tags || [], note: raw.note || '', base: raw.base, created: raw.created, updated: raw.updated, pose: decodePoseObj(raw.pose) };
}
// 姿势库文件（页面「导出库文件」）：{format:'pose-studio-library@1', assets:[{id,name,tags,note,base,code,versions,…}]}
export function decodeLibrary(obj) {
  if (obj.format !== 'pose-studio-library@1') throw new Error('不是姿势库文件');
  return { format: obj.format, exported: obj.exported, origin: obj.origin, assets: obj.assets.map(a => { let pose = null, err = null; try { pose = decodePoseCode(a.code); } catch (e) { err = e.message; }
    return { id: a.id, name: a.name, tags: a.tags, note: a.note, base: a.base, created: a.created && new Date(a.created).toISOString(), updated: a.updated && new Date(a.updated).toISOString(), deleted: !!a.deleted, versions: (a.versions || []).length, hasRefPhoto: !!a.ref, code: a.code, pose, error: err }; }) };
}
export function decodePoseObj(raw) {
  const bones = {};
  // 不给旧分享码凭空补脚掌骨，避免改变旧版解码结果的骨架结构。
  const ids = [...Object.keys(JOINT_NAMES), ...Object.keys(FOREFOOT_NAMES).filter(id => raw.q?.[id])];
  for (const id of ids) {
    const q = raw.q?.[id] || [0, 0, 0, 1];
    bones[id] = { name: jointName(id), quaternion: q, eulerXYZdeg: quatToEulerXYZ(q), changed: !!raw.q?.[id] };
  }
  const isV3 = /^v3/.test(raw.m || '');
  // v3 分享码：骨盆偏移相对 v3 静止骨盆，基准帧取 <动画>-v3.json（否则会把重定向的骨盆位移误报成“用户改动”）
  const restPelvis = isV3 ? JSON.parse(readFileSync(join(here, 'rest-v3.json'), 'utf8')).P.pelvis : REST.pelvis;
  const pelvisPos = restPelvis.map((x, i) => x + (raw.p?.[i] || 0));
  const after = limbAngles(fk(raw.q || {}, pelvisPos));
  let animation = null;
  if (raw.f != null) {
    const A = loadAnim(animFor(raw.b, isV3)), fr = A.frames[raw.f];
    const ph = A.phases.filter(p => p.f === raw.f).map(p => p.n);
    const changes = [];
    for (const id of ids) {
      const b0 = fr.q[id] || [0, 0, 0, 1], b1 = raw.q?.[id] || [0, 0, 0, 1], d = qangle(b0, b1);
      if (d > 0.5) changes.push({ joint: id, name: jointName(id), rotatedDeg: Math.round(d * 10) / 10, eulerBefore: quatToEulerXYZ(b0), eulerAfter: quatToEulerXYZ(b1), quatAfter: b1 });
    }
    const pd = fr.p.map((x, i) => Math.round((pelvisPos[i] - x) * 1000) / 10);
    const before = limbAngles(fk(fr.q, fr.p));
    animation = { id: raw.a || 'flare', name: A.name, frame: raw.f, phase: ph, support: fr.lock[0] && fr.lock[1] ? '双手撑地' : fr.lock[0] ? '左手撑地' : fr.lock[1] ? '右手撑地' : '腾空',
      changedJoints: changes, pelvisMovedCm: Math.hypot(...pd) > 0.5 ? pd : null,
      anglesBefore: before, anglesAfter: after, videoAngles: { 左肘: fr.a[0], 右肘: fr.a[1], 左膝: fr.a[2], 右膝: fr.a[3] } };
  }
  return {
    format: 'pose-studio-share@1', model: raw.m, anatomicalLimits: !!raw.lim, animation, limbAngles: after,
    pelvisOffsetMetres: raw.p || [0, 0, 0],
    camera: raw.c ? { position: raw.c.p, target: raw.c.t, fov: raw.c.f } : null,
    notes: (raw.n || []).map((n, i) => ({ index: i + 1, bone: n.b, boneName: jointName(n.b), localPosition: n.p, text: n.t })),
    annotations: { arrows: (raw.ar || []).map((a, i) => ({ index: i + 1, from: { bone: a.a.b, boneName: jointName(a.a.b), localPosition: a.a.p }, to: { bone: a.z.b, boneName: jointName(a.z.b), localPosition: a.z.p }, text: a.t || '' })),
      jointComments: Object.entries(raw.jc || {}).map(([b, t]) => ({ bone: b, boneName: jointName(b), text: t })) },
    bones, raw,
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('decode.mjs')) {
  let arg = process.argv[2] ?? readFileSync(0, 'utf8');
  try {
    if (/\.json$/i.test(String(arg).trim()) && existsSync(String(arg).trim())) { const r = decodeLibrary(JSON.parse(readFileSync(String(arg).trim(), 'utf8')));
      for (const a of r.assets) console.error(`【${a.name}】${a.deleted ? '（回收站）' : ''}底版 ${a.base} · 标签 ${(a.tags || []).join('、') || '—'} · ${a.versions} 个旧版本${a.error ? ' · 解码失败：' + a.error : ''}`);
      console.log(JSON.stringify(r, null, 2)); process.exit(0); }
    if (String(arg).trim().startsWith('PSA1.')) { const r = decodeAssetCode(arg); console.error(`【资产】${r.name} · 底版 ${r.base} · 标签 ${(r.tags || []).join('、') || '—'}${r.note ? ' · 备注：' + r.note : ''}`); console.log(JSON.stringify(r, null, 2)); process.exit(0); }
    if (String(arg).trim().startsWith('PSK1.')) { const r = decodeProjectCode(arg);
      for (const k of r.keys) console.error(`【${r.baseName}（${r.base}）第 ${k.frame} 帧关键帧】改了 ${k.changedJoints.length} 个关节：${k.changedJoints.map(c => c.name + ' ' + c.rotatedDeg + '°').join('，') || '无'}${k.pelvisMovedCm ? '；骨盆移动 ' + k.pelvisMovedCm.join(',') + ' cm' : ''}`);
      console.log(JSON.stringify(r, null, 2)); process.exit(0); }
    const r = decodePoseCode(arg);
    if (r.animation) { const a = r.animation; console.error(`【${a.name}第 ${a.frame} 帧${a.phase.length ? '（' + a.phase.join('、') + '）' : ''} · ${a.support}】改了 ${a.changedJoints.length} 个关节：${a.changedJoints.map(c => c.name + ' ' + c.rotatedDeg + '°').join('，') || '无'}${a.pelvisMovedCm ? '；骨盆移动 ' + a.pelvisMovedCm.join(',') + ' cm' : ''}`);
      console.error('肘/膝角 改前 ' + JSON.stringify(a.anglesBefore) + ' → 改后 ' + JSON.stringify(a.anglesAfter)); }
    console.log(JSON.stringify(r, null, 2));
  }
  catch (e) { console.error('解码失败：' + e.message); process.exit(1); }
}
