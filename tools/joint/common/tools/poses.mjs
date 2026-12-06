// 生成验收姿势表 qa/poses.json：6 个 bboy 底版 + 开哥参考图同类姿势 + 5 个常规健身姿势 + 单关节扫描
// 欧拉角为 three.js XYZ（度），与 Pose Studio 滑块一致；左侧 thigh X 负 = 屈髋，Z 正 = 外展；leftUpperArm Z 负 = 放下、Z 正 = 上举
import * as T from 'three/build/three.module.js';
import fs from 'node:fs'; import vm from 'node:vm';
const SITE = `${process.env.PS_REPO}/site`;
const OUT = process.argv[2] || `${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/qa/poses.json`;
const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'XYZ')).toArray().map(v => +v.toFixed(6));
const anim = id => JSON.parse(fs.readFileSync(`${SITE}/anim/${id}-v3r3.json`, 'utf8'));
const ALL = ['pelvis', 'spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
const base = () => Object.fromEntries(ALL.map(k => [k, [0, 0, 0, 1]]));
const stand = anim('bboy-stand').frames[0];
const P = [];
for (const id of ['airchair-a', 'sanjiaocheng', 'airchair-b', 'handstand', 'onehand', 'stand']) { const a = anim('bboy-' + id); P.push({ id: 'bboy-' + id, group: 'bboy', q: a.frames[0].q, p: a.frames[0].p, cam: a.cams.v0 }); }
// 开哥作品 air chair A 宽分腿版（参考图 1 的同类：左肩胛 79°、左臂上举）
{ const ctx = { module: {}, exports: {} }; vm.runInNewContext(fs.readFileSync(`${SITE}/vendor/libs/lz-string.min.js`, 'utf8') + ';this.LZ=typeof LZString!=="undefined"?LZString:module.exports;', ctx);
  const code = fs.readFileSync(`${process.env.PS_REPO}/tests/fixtures/kaige-airchair-a-01.txt`, 'utf8').trim();
  const o = JSON.parse(ctx.LZ.decompressFromEncodedURIComponent(code.slice(4)));
  const qq = base(); for (const [k, v] of Object.entries(o.q)) qq[k] = v; P.push({ id: 'ref1-kaige-airchair-a-01', group: 'ref', q: qq, p: o.p, cam: o.c ? { p: o.c.p, t: o.c.t, f: o.c.f || 32 } : anim('bboy-airchair-a').cams.v0, note: '开哥 air chair A 宽分腿（参考图 1）' }); }
// 参考图 2 同类：单手撑、一腿高抬（大屈髋 + 外展）、另一腿屈膝
{ const a = anim('bboy-airchair-b').frames[0]; const qq = { ...base(), ...a.q };
  qq.leftThigh = q(-125, -10, 40); qq.leftShin = q(5, 0, 0); qq.rightThigh = q(-95, -20, 25); qq.rightShin = q(115, 0, 0);
  P.push({ id: 'ref2-hip-highleg', group: 'ref', q: qq, p: a.p, cam: anim('bboy-airchair-b').cams.v0, note: '一腿高抬屈髋 125°+外展 40°（参考图 2 同类）' }); }
// freeze 大开胯：双髋屈 90° + 外展 60°（鞍马/大开胯）
{ const qq = base(); qq.leftUpperArm = q(0, 0, -60); qq.rightUpperArm = q(0, 0, 60);
  qq.leftThigh = q(-90, 0, 60); qq.rightThigh = q(-90, 0, -60); qq.leftShin = q(10, 0, 0); qq.rightShin = q(10, 0, 0);
  P.push({ id: 'ref2b-straddle', group: 'ref', q: qq, p: [0, 0.55, 0], cam: { p: [0.9, 0.9, 2.6], t: [0, 0.55, 0.15], f: 32 }, note: '大开胯：屈髋 90°+外展 60°' }); }
// 深屈髋抱膝（freeze 常见团身）
{ const qq = base(); qq.leftUpperArm = q(0, 0, -70); qq.rightUpperArm = q(0, 0, 70);
  qq.leftThigh = q(-140, 0, 15); qq.rightThigh = q(-140, 0, -15); qq.leftShin = q(140, 0, 0); qq.rightShin = q(140, 0, 0);
  P.push({ id: 'ref2c-tuck', group: 'ref', q: qq, p: [0, 0.6, 0], cam: { p: [2.4, 0.9, 1.2], t: [0, 0.65, 0.1], f: 32 }, note: '团身：屈髋 140°' }); }
// 常规健身
P.push({ id: 'fit-stand', group: 'fit', q: stand.q, p: stand.p, cam: { p: [0.6, 1.2, 3.4], t: [0, 0.95, 0], f: 32 } });
{ const qq = { ...base(), ...stand.q }; qq.leftThigh = q(-95, 0, 12); qq.rightThigh = q(-95, 0, -12); qq.leftShin = q(105, 0, 0); qq.rightShin = q(105, 0, 0); qq.leftFoot = q(-10, 0, 0); qq.rightFoot = q(-10, 0, 0); qq.spineLower = q(25, 0, 0); qq.leftUpperArm = q(-80, 0, 0); qq.rightUpperArm = q(-80, 0, 0); qq.pelvis = q(15, 0, 0);
  P.push({ id: 'fit-squat', group: 'fit', q: qq, p: [0, 0.55, -0.15], cam: { p: [2.6, 1.0, 2.0], t: [0, 0.7, 0], f: 32 } }); }
{ const qq = { ...base(), ...stand.q }; qq.leftUpperArm = q(0, 0, 80); qq.rightUpperArm = q(0, 0, -80); qq.leftScapula = q(0, 0, 15); qq.rightScapula = q(0, 0, -15);
  P.push({ id: 'fit-overhead', group: 'fit', q: qq, p: stand.p, cam: { p: [0.6, 1.4, 3.4], t: [0, 1.15, 0], f: 32 } }); }
{ const qq = { ...base(), ...stand.q }; qq.leftUpperArm = q(0, 0, -5); qq.rightUpperArm = q(0, 0, 5);
  P.push({ id: 'fit-lateral-raise', group: 'fit', q: qq, p: stand.p, cam: { p: [0.3, 1.3, 3.4], t: [0, 1.15, 0], f: 32 } }); }
{ const qq = { ...base(), ...stand.q }; qq.leftThigh = q(-80, 0, 3); qq.leftShin = q(85, 0, 0); qq.rightThigh = q(15, 0, -3); qq.rightShin = q(95, 0, 0); qq.rightFoot = q(30, 0, 0);
  P.push({ id: 'fit-lunge', group: 'fit', q: qq, p: [0, 0.62, 0.05], cam: { p: [2.8, 1.0, 1.6], t: [0, 0.6, 0], f: 32 } }); }
// 单关节扫描（只给数字，不出图）
for (const z of [-80, 0, 45, 90, 140]) for (const sc of [0, 40]) { const qq = base(); qq.leftUpperArm = q(0, 0, z); qq.leftScapula = q(0, 0, sc); P.push({ id: `sweep-shoulder-abd${z}-scap${sc}`, group: 'sweep', q: qq, p: [0, 0.9633, 0.0082] }); }
for (const x of [-60, -90, -120, -140]) for (const z of [0, 45]) { const qq = base(); qq.leftThigh = q(x, 0, z); P.push({ id: `sweep-hip-flex${-x}-abd${z}`, group: 'sweep', q: qq, p: [0, 0.9633, 0.0082] }); }
fs.writeFileSync(OUT, JSON.stringify(P, null, 0)); console.log(P.length, 'poses →', OUT);
