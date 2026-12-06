// 全关节扭转体检：关节剖面配置 + 姿势集（左侧/中轴写，右侧镜像 q_R = (x, −y, −z, w)、名字 left→right、x → −x）
import { T } from '../cpu/lib/rig.mjs';
const D = Math.PI / 180;
export const eul = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x * D, y * D, z * D, 'XYZ'));
export const aa = (ax, deg) => new T.Quaternion().setFromAxisAngle(new T.Vector3(...ax).normalize(), deg * D);
// 摆动·扭转：先在骨局部绕静止骨轴扭转 tw，再摆动（右乘 = 局部扭转）
export const swTw = (sw, ax, tw) => sw.clone().multiply(aa(ax, tw));
export const AX = { arm: [0.99413, -0.07164, -0.08112], fore: [0.9972, -0.0573, 0.0705], thigh: [0.00103, -1, 0.00296], shin: [0.0024, -0.998, -0.0625], foot: [0, -1, 0], neck: [0, 1, 0] };
// 剖面：A→B 骨轴；J = 关节枢轴（s 原点）；s 范围（cm）；ring prims；rmax 离轴半径；ref = 参考骨（取其坐标系，扭转相对它）
// reg = 自相交区域（中心骨、半径、prims）；xp = 衣物交叉对 [primA, primB, 中心骨, 半径]；chain = 扭转分摊骨（报告各骨扭转与权重带）
export const PROF = {
  shoulder: { A: 'UpperArm', B: 'Forearm', J: 'UpperArm', s: [-2, 24], prims: [0, 1], rmax: 0.075, ref: 'torso', twAx: 'A', reg: ['UpperArm', 0.13, [0, 1]], xp: [[0, 1, 'UpperArm', 0.16]], chain: ['Scapula', 'ShoulderBlend1', 'ShoulderBlend2', 'ShoulderBlend3', 'UpperArm'] },
  forearm: { A: 'Forearm', B: 'Hand', J: 'Forearm', s: [-8, 28], prims: [0, 4], rmax: 0.06, ref: 'UpperArm', twAx: 'A', reg: ['Forearm', 0.08, [0], 'Hand', 0.07, [0, 4]], xp: [[0, 4, 'Hand', 0.08]], chain: ['Forearm', 'ForearmTwist1', 'ForearmTwist2', 'ForearmTwist3', 'ForearmTwist4', 'ForearmTwist5', 'ForearmTwist6', 'WristBend1', 'WristBend2', 'Hand'] },
  hip: { A: 'Thigh', B: 'Shin', J: 'Thigh', s: [0, 36], prims: [2], rmax: 0.11, ref: 'pelvis', twAx: 'A', side: true, reg: ['Thigh', 0.14, [2]], xp: [[1, 2, 'Thigh', 0.2]], chain: ['HipBlend1', 'HipBlend2', 'HipBlend3', 'HipBlend4', 'HipBlend5', 'Thigh'] },
  knee: { A: 'Shin', B: 'Foot', J: 'Shin', s: [-20, 20], prims: [2], rmax: 0.09, ref: 'Thigh', twAx: 'A', side: true, reg: ['Shin', 0.10, [2]], xp: [], chain: ['Thigh', 'Shin', 'Patella'] },
  ankle: { A: 'Shin', B: 'Foot', J: 'Foot', s: [-20, 1], prims: [2, 3], rmax: 0.07, ref: 'Shin', twAx: 'A', side: true, reg: ['Foot', 0.09, [2, 3]], xp: [[2, 3, 'Foot', 0.12], [3, 5, 'Foot', 0.12], [3, 6, 'Foot', 0.12], [2, 5, 'Foot', 0.14], [2, 6, 'Foot', 0.14]], chain: ['Shin', 'Foot'] },
  neck: { A: 'neck', B: 'head', J: 'neck', s: [-3, 15], prims: [0], rmax: 0.08, ref: 'torso', twAx: 'A', mid: true, reg: ['neck', 0.12, [0, 1]], xp: [[0, 1, 'neck', 0.14]], chain: ['neck', 'head'] },
};
// 姿势：{ id, prof, q: { 骨: Quaternion }（左侧/中轴），grade: 'phys' | 'old' | 'ref' }
const P = []; const add = (prof, id, q, grade) => P.push({ prof, id, q, grade });
// 肩（上臂自转；T 位 X+ = 内旋）
for (const a of [30, -30, 60, -60]) add('shoulder', `SH-T-x${a}`, { leftUpperArm: eul(a, 0, 0) }, 'ref');
add('shoulder', 'SH-T-IR80', { leftUpperArm: eul(80, 0, 0) }, 'phys'); add('shoulder', 'SH-T-ER100', { leftUpperArm: eul(-100, 0, 0) }, 'phys');
add('shoulder', 'SH-T-x90', { leftUpperArm: eul(90, 0, 0) }, 'old'); add('shoulder', 'SH-T-x-90', { leftUpperArm: eul(-90, 0, 0) }, 'old');
// 体侧（Z −85 下垂）：外旋 70 / 内旋 90；前平举（Y −90）：外旋 90 / 内旋 110
add('shoulder', 'SH-dn-IR90', { leftUpperArm: swTw(eul(0, 0, -85), AX.arm, 90) }, 'phys'); add('shoulder', 'SH-dn-ER70', { leftUpperArm: swTw(eul(0, 0, -85), AX.arm, -70) }, 'phys');
add('shoulder', 'SH-fw-IR110', { leftUpperArm: swTw(eul(0, -90, 0), AX.arm, 110) }, 'phys'); add('shoulder', 'SH-fw-ER90', { leftUpperArm: swTw(eul(0, -90, 0), AX.arm, -90) }, 'phys');
add('shoulder', 'SH-dn-x0', { leftUpperArm: eul(0, 0, -85) }, 'ref');
// 肩胛 X（绕臂轴的「旋转」±15）
add('shoulder', 'SC-x15', { leftScapula: eul(15, 0, 0) }, 'phys'); add('shoulder', 'SC-x-15', { leftScapula: eul(-15, 0, 0) }, 'phys');
add('shoulder', 'SC-x15-UA-x90', { leftScapula: eul(15, 0, 0), leftUpperArm: eul(90, 0, 0) }, 'old');
// 肘/前臂旋前旋后（前臂 X；直臂 Euler，屈肘 90 用摆动·扭转）+ 腕（手 X）
for (const a of [45, -45]) add('forearm', `FA-x${a}`, { leftForearm: eul(a, 0, 0) }, 'ref');
add('forearm', 'FA-x90', { leftForearm: eul(90, 0, 0) }, 'phys'); add('forearm', 'FA-x-90', { leftForearm: eul(-90, 0, 0) }, 'phys');
add('forearm', 'FA-f90-p90', { leftForearm: swTw(eul(0, -90, 0), AX.fore, 90) }, 'phys'); add('forearm', 'FA-f90-s90', { leftForearm: swTw(eul(0, -90, 0), AX.fore, -90) }, 'phys');
add('forearm', 'FA-f90', { leftForearm: eul(0, -90, 0) }, 'ref');
add('forearm', 'HD-x25', { leftHand: eul(25, 0, 0) }, 'phys'); add('forearm', 'HD-x-25', { leftHand: eul(-25, 0, 0) }, 'phys');
add('forearm', 'FH-65+25', { leftForearm: eul(65, 0, 0), leftHand: eul(25, 0, 0) }, 'phys'); add('forearm', 'FH-n65-25', { leftForearm: eul(-65, 0, 0), leftHand: eul(-25, 0, 0) }, 'phys');
add('forearm', 'FH-90+25', { leftForearm: eul(90, 0, 0), leftHand: eul(25, 0, 0) }, 'old'); add('forearm', 'FH-n90-25', { leftForearm: eul(-90, 0, 0), leftHand: eul(-25, 0, 0) }, 'old');
add('forearm', 'HD-x25-z60', { leftHand: eul(25, 0, 60) }, 'phys'); add('forearm', 'HD-x-25-z-60', { leftHand: eul(-25, 0, -60) }, 'phys');
// 上臂扭转对肘带（上臂自转 90 → 前臂随上臂整根转，肘带无扭转差，作对照）
add('forearm', 'UA-x90-ref', { leftUpperArm: eul(90, 0, 0) }, 'ref');
// 髋（大腿 Y+ = 外旋）
for (const a of [25, -25]) add('hip', `HP-y${a}`, { leftThigh: eul(0, a, 0) }, 'ref');
add('hip', 'HP-ER50', { leftThigh: eul(0, 50, 0) }, 'phys'); add('hip', 'HP-IR45', { leftThigh: eul(0, -45, 0) }, 'phys');
add('hip', 'HP-old45', { leftThigh: eul(0, 45, 0) }, 'old'); add('hip', 'HP-old-40', { leftThigh: eul(0, -40, 0) }, 'old');
add('hip', 'HP-f90-ER50', { leftThigh: swTw(eul(-90, 0, 0), AX.thigh, 50) }, 'phys'); add('hip', 'HP-f90-IR45', { leftThigh: swTw(eul(-90, 0, 0), AX.thigh, -45) }, 'phys');
add('hip', 'HP-ab40-ER50', { leftThigh: swTw(eul(0, 0, 40), AX.thigh, 50) }, 'phys');
add('hip', 'HP-f90', { leftThigh: eul(-90, 0, 0) }, 'ref');
// 膝（小腿 Y）：伸直 ±2（生理）/ ±10（旧 UI）；屈 90：±35/±20（生理外旋 35 / 内旋 20，两向都测）
add('knee', 'KN-y2', { leftShin: eul(0, 2, 0) }, 'phys'); add('knee', 'KN-y10', { leftShin: eul(0, 10, 0) }, 'old'); add('knee', 'KN-y-10', { leftShin: eul(0, -10, 0) }, 'old');
add('knee', 'KN-f90', { leftShin: eul(90, 0, 0) }, 'ref');
add('knee', 'KN-f90-y35', { leftShin: swTw(eul(90, 0, 0), AX.shin, 35) }, 'phys'); add('knee', 'KN-f90-y-35', { leftShin: swTw(eul(90, 0, 0), AX.shin, -35) }, 'phys');
add('knee', 'KN-f90-y20', { leftShin: swTw(eul(90, 0, 0), AX.shin, 20) }, 'phys'); add('knee', 'KN-f90-y-20', { leftShin: swTw(eul(90, 0, 0), AX.shin, -20) }, 'phys');
add('knee', 'KN-f90-y10', { leftShin: swTw(eul(90, 0, 0), AX.shin, 10) }, 'old');
// 踝（足 Y 绕小腿轴：外展/内收）
add('ankle', 'AN-y15', { leftFoot: eul(0, 15, 0) }, 'phys'); add('ankle', 'AN-y-25', { leftFoot: eul(0, -25, 0) }, 'phys'); add('ankle', 'AN-y25', { leftFoot: eul(0, 25, 0) }, 'phys');
add('ankle', 'AN-y30', { leftFoot: eul(0, 30, 0) }, 'old'); add('ankle', 'AN-y-30', { leftFoot: eul(0, -30, 0) }, 'old');
add('ankle', 'AN-pf40-y25', { leftFoot: swTw(eul(40, 0, 0), AX.foot, 25) }, 'phys');
// 颈/头（nt1 后残留）
add('neck', 'NK-n45', { neck: eul(0, 45, 0) }, 'phys'); add('neck', 'NK-n60', { neck: eul(0, 60, 0) }, 'old');
add('neck', 'NK-h45', { head: eul(0, 45, 0) }, 'phys'); add('neck', 'NK-h30', { head: eul(0, 30, 0) }, 'old');
add('neck', 'NK-n45h45', { neck: eul(0, 45, 0), head: eul(0, 45, 0) }, 'phys'); add('neck', 'NK-n60h30', { neck: eul(0, 60, 0), head: eul(0, 30, 0) }, 'old');
add('neck', 'NK-h45-nod15', { head: eul(15, 45, 0) }, 'phys'); add('neck', 'NK-h45-tilt10', { head: eul(0, 45, 10) }, 'phys');
add('neck', 'NK-h45-ext25', { head: eul(-25, 45, 0) }, 'phys'); add('neck', 'NK-h83-kaige', { head: eul(0, 83.07, 0) }, 'old');
add('neck', 'NK-n20f-h45', { neck: eul(20, 0, 0), head: eul(0, 45, 0) }, 'phys'); add('neck', 'NK-n30side-h45', { neck: eul(0, 0, 30), head: eul(0, 45, 0) }, 'phys');

const MIR = q => new T.Quaternion(q.x, -q.y, -q.z, q.w);
export function sidePose(p, side) { const q = {}; for (const [k, v] of Object.entries(p.q)) { if (side === 'R' && k.startsWith('left')) q['right' + k.slice(4)] = MIR(v); else q[k] = v.clone(); } return q; }
export const bn = (n, side) => (/^(pelvis|spine|torso|neck|head)/.test(n) ? n : (side === 'R' ? 'right' : 'left') + n);
// 对照（同摆动、扭转 = 0）
add('shoulder', 'SH-fw-x0', { leftUpperArm: eul(0, -90, 0) }, 'ref');
add('forearm', 'HD-z60', { leftHand: eul(0, 0, 60) }, 'ref'); add('forearm', 'HD-z-60', { leftHand: eul(0, 0, -60) }, 'ref');
add('hip', 'HP-ab40', { leftThigh: eul(0, 0, 40) }, 'ref');
add('ankle', 'AN-pf40', { leftFoot: eul(40, 0, 0) }, 'ref');
add('neck', 'NK-nod15', { head: eul(15, 0, 0) }, 'ref'); add('neck', 'NK-tilt10', { head: eul(0, 0, 10) }, 'ref'); add('neck', 'NK-ext25', { head: eul(-25, 0, 0) }, 'ref');
add('neck', 'NK-n20f', { neck: eul(20, 0, 0) }, 'ref'); add('neck', 'NK-n30side', { neck: eul(0, 0, 30) }, 'ref');
// nt2 验收补充（颈自身扭转）
add('neck', 'NK-n30', { neck: eul(0, 30, 0) }, 'phys'); add('neck', 'NK-n-45', { neck: eul(0, -45, 0) }, 'phys'); add('neck', 'NK-n-60', { neck: eul(0, -60, 0) }, 'old');
add('neck', 'NK-n45h-15', { neck: eul(0, 45, 0), head: eul(0, -15, 0) }, 'phys'); add('neck', 'NK-n45-nod15', { neck: eul(0, 45, 0), head: eul(15, 0, 0) }, 'phys');
add('neck', 'NK-n45-f20', { neck: eul(20, 45, 0) }, 'phys');
// twist-fix2 at1 补充：足自转 + 屈膝/小腿扭转/踝屈伸组合；膝剖面看同一批足自转姿势（膝带收到的扭转）
add('ankle', 'AN-y-15', { leftFoot: eul(0, -15, 0) }, 'phys'); add('ankle', 'AN-k30-y25', { leftShin: eul(30, 0, 0), leftFoot: eul(0, 25, 0) }, 'phys');
add('ankle', 'AN-k90-y25', { leftShin: eul(90, 0, 0), leftFoot: eul(0, 25, 0) }, 'phys'); add('ankle', 'AN-sh10-y25', { leftShin: eul(0, 10, 0), leftFoot: eul(0, 25, 0) }, 'old');
add('ankle', 'AN-sh-10-y25', { leftShin: eul(0, -10, 0), leftFoot: eul(0, 25, 0) }, 'old'); add('ankle', 'AN-df20-y25', { leftFoot: swTw(eul(-20, 0, 0), AX.foot, 25) }, 'phys');
add('ankle', 'AN-pf40-y-25', { leftFoot: swTw(eul(40, 0, 0), AX.foot, -25) }, 'phys'); add('ankle', 'AN-inv20-y25', { leftFoot: eul(0, 25, 20) }, 'phys');
for (const [id, q, gr] of [['KA-y25', { leftFoot: eul(0, 25, 0) }, 'phys'], ['KA-y-25', { leftFoot: eul(0, -25, 0) }, 'phys'], ['KA-y30', { leftFoot: eul(0, 30, 0) }, 'old'], ['KA-k30-y25', { leftShin: eul(30, 0, 0), leftFoot: eul(0, 25, 0) }, 'phys'],
  ['KA-sh10-y25', { leftShin: eul(0, 10, 0), leftFoot: eul(0, 25, 0) }, 'old'], ['KA-sh-10-y25', { leftShin: eul(0, -10, 0), leftFoot: eul(0, 25, 0) }, 'old'], ['KA-pf40-y25', { leftFoot: swTw(eul(40, 0, 0), AX.foot, 25) }, 'phys']]) add('knee', id, q, gr);
for (const k of [15, 20, 25, 35, 45]) { add('ankle', `AN-k${k}-y25`, { leftShin: eul(k, 0, 0), leftFoot: eul(0, 25, 0) }, 'phys'); add('knee', `KA-k${k}-y25`, { leftShin: eul(k, 0, 0), leftFoot: eul(0, 25, 0) }, 'phys'); add('knee', `KA-k${k}`, { leftShin: eul(k, 0, 0) }, 'ref'); }
// twist-fix2 ft1 补充：旋前 + 小角度屈肘（门过渡区）、60°、旋前 + 屈腕
for (const f of [15, 25, 35, 50]) { add('forearm', `FA-f${f}-p90`, { leftForearm: swTw(eul(0, -f, 0), AX.fore, 90) }, 'phys'); add('forearm', `FA-f${f}`, { leftForearm: eul(0, -f, 0) }, 'ref'); }
add('forearm', 'FA-x60', { leftForearm: eul(60, 0, 0) }, 'phys'); add('forearm', 'FA-x-60', { leftForearm: eul(-60, 0, 0) }, 'phys');
add('forearm', 'FA-x90-HDz60', { leftForearm: eul(90, 0, 0), leftHand: eul(0, 0, 60) }, 'phys'); add('forearm', 'FA-x-90-HDz-60', { leftForearm: eul(-90, 0, 0), leftHand: eul(0, 0, -60) }, 'phys');
export const POSES = P;
