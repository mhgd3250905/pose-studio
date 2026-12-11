import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { TransformControls } from 'three/addons/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';
import * as ROMJ from './rom.js';
import { captureSupports, solveSupports, supportOptions, supportResiduals } from './support-pins.js';
import { PHOTO_SCENES, PHOTO_SCENE_MAP, createPhotoSceneEngine } from './photo-scenes.js';

// 2026-12-06 rom-r2「生理限位」：开关改为按人体关节活动范围限位（rom.js，swing-twist 判定，替换逐欧拉轴硬夹的「解剖学限位」）。
//   默认开、记在 localStorage ps4-rom（?rom=0 本页强制关，不写入）；底版/动画/预设/分享码原样载入，超限则对该姿势临时关并标红；分享码加 rom:1（lim 保留）。

// 2026-12-03 v4r3-ui：界面重设计（见 docs/v4/UI-REDESIGN.md）——场景背景透明、由 CSS 画渐变；深色主题；人体图选关节；两行式滑块；提示条淡出可关；P / \ 收起面板。3D 行为不变。
// 2026-12-02 v4（预览 v4 分支）：完善工具版——姿势库（IndexedDB）、标注（标签/箭头/关节备注）、参考照片、拖手脚 IK、
//   固定支撑点、贴地、重心/支撑面、角度读数、相机预设/正交、角度吸附、悬停高亮（GPU 拾取）、导出（透明 PNG/拼图/2D 关键点/V5 JSON/发给 Hark）。
//   分享码仍是 PS1 v:1（新增可选字段 ar 箭头、jc 关节备注；旧页面会忽略）；工程码 PSK1 不变；新增资产码 PSA1。
// 2026-12-02 v3r8-bboy：默认底版 Breaking 定格 air chair A；6 个静态底版 + 托马斯。
// 2026-11-15 v3r5 定稿：默认入口 = 新形象（v3r3 模型 + 日漫 toon + 双腿伸直托马斯 + 刺猬头）。旧 r17 用 ?model=r17。
// 2026-12-03 model-joint-r1（候选，预览分支 joint）：人体模型版本 body=v6j（关节优化 r1，默认）| v5（V5 = v3r3 + 腕修复）| v3r3（旧 v3r7 线上模型）。
// 2026-12-04 W-A（手腕第一步）：v6j 腕部驱动换 wristfix-r3.js（前臂旋前旋后由 6 节扭转链从肘到腕分摊，见该文件头）；V5/v3r3 仍是 wristfix-r2.js。
// 2026-12-04 关节根治 r3：v6j 槽位换成 r3g2（髋/裆按关节极角重布线 + 折缝集中，jointfix.js 支持 extras.jointFix.adapt）；描边默认屏幕空间（ssoutline.js），?ssol=0 回反向外壳；?model=v5 切回 V5。
//   都用 v3r3 骨架（20 关节名/静止姿/层级逐值相同），分享码/工程码/底版不用转换；?model=v6j / ?model=v5 是 ?model=v3r3&body=… 的简写。
{ const q = new URLSearchParams(location.search); const m0 = q.get('model'); if (m0 === 'v6j' || m0 === 'v5') { q.set('model', 'v3r3'); q.set('body', m0); if (!q.has('skin')) q.set('skin', 'toon'); if (!q.has('anim')) q.set('anim', 'bboy-airchair-a'); if (!q.has('hair')) q.set('hair', 'spiky'); history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } }
{ const q = new URLSearchParams(location.search); if (!q.has('model')) { q.set('model', 'v3r3'); if (!q.has('skin')) q.set('skin', 'toon'); if (!q.has('anim')) q.set('anim', 'bboy-airchair-a'); if (!q.has('hair')) q.set('hair', 'spiky'); history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } }
const QS = new URLSearchParams(location.search);
const __M = () => { const m = QS.get('model') || ''; return m === 'r17' ? '' : m; };
const MODEL_ID = (QS.get('model') || '').startsWith('v3') ? 'v3-armfix-r2' : 'r17-real2';
const CODE_PREFIX = 'PS1.', ASSET_PREFIX = 'PSA1.', PROJ_PREFIX = 'PSK1.';
const TOON = (QS.get('model') || '').startsWith('v3') && QS.get('skin') === 'toon';
const D = THREE.MathUtils.RAD2DEG, R = THREE.MathUtils.DEG2RAD;
const V3 = THREE.Vector3;
const BG_HEX = TOON ? 0xf4efe6 : 0xe9ecf1;

/* ---------- 关节定义 ----------
 * 模型面朝 +Z，+X 为模型左侧，Y 向上，单位米。静止（T 字站姿）局部旋转为单位四元数。
 * lim 为左侧（或中轴）骨骼的欧拉角 XYZ 范围（度）；右侧自动镜像（Y、Z 取反）。rom-r2 起 lim 只用于欧拉两组等价解的挑选（滑块显示），
 *   限位判定与滑块范围改由 rom.js（生理限位，swing-twist）给出。ax 标签的 (+)/(-) 已按 rom-r1 轴向核对补全。 */
const JOINTS = [
  { g: '躯干', id: 'pelvis', name: '骨盆（整体）', s: '骨盆', lim: null, ax: ['前后倾', '左右转', '侧倾'] },
  { g: '躯干', id: 'spineLower', name: '腰椎', s: '腰椎', lim: [[-30, 50], [-30, 30], [-25, 25]], ax: ['前屈(+)/后伸', '左转(+)/右转', '右侧屈(+)/左侧屈'] },
  { g: '躯干', id: 'spineUpper', name: '胸椎下段', s: '胸椎', lim: [[-20, 35], [-30, 30], [-20, 20]], ax: ['前屈(+)/后伸', '左转(+)/右转', '右侧屈(+)/左侧屈'] },
  { g: '躯干', id: 'torso', name: '胸廓', s: '胸廓', lim: [[-20, 30], [-25, 25], [-20, 20]], ax: ['前屈(+)/后伸', '左转(+)/右转', '右侧屈(+)/左侧屈'] },
  { g: '躯干', id: 'neck', name: '颈', s: '颈', lim: [[-45, 50], [-60, 60], [-35, 35]], ax: ['低头(+)/仰头', '左转(+)/右转', '右侧歪(+)/左侧歪'] },
  { g: '躯干', id: 'head', name: '头', s: '头', lim: [[-30, 30], [-30, 30], [-20, 20]], ax: ['点头(+)/仰', '左转(+)/右转', '右侧歪(+)/左侧歪'] },
  { g: '左臂', id: 'leftScapula', name: '左锁骨/肩胛', s: '左肩胛', lim: [[-15, 15], [-25, 20], [-15, 30]], ax: ['旋转', '前伸(-)/后缩', '耸肩(+)/下沉'] },
  { g: '左臂', id: 'leftUpperArm', name: '左肩', s: '左肩', lim: [[-90, 90], [-135, 50], [-100, 100]], ax: ['内旋(+)/外旋', '前屈(-)/后伸', '上举(+)/放下(-)'] },
  { g: '左臂', id: 'leftForearm', name: '左肘', s: '左肘', lim: [[-90, 90], [-150, 0], [-10, 10]], ax: ['旋前(+)/旋后', '屈肘(-)/过伸', '侧偏'] },
  { g: '左臂', id: 'leftHand', name: '左腕/手', s: '左手', lim: [[-25, 25], [-35, 30], [-75, 75]], ax: ['旋前(+)/旋后', '尺偏(+)/桡偏', '背伸(+)/掌屈'] },
  { g: '右臂', id: 'rightScapula', name: '右锁骨/肩胛', s: '右肩胛', mirror: 'leftScapula' },
  { g: '右臂', id: 'rightUpperArm', name: '右肩', s: '右肩', mirror: 'leftUpperArm' },
  { g: '右臂', id: 'rightForearm', name: '右肘', s: '右肘', mirror: 'leftForearm' },
  { g: '右臂', id: 'rightHand', name: '右腕/手', s: '右手', mirror: 'leftHand' },
  { g: '左腿', id: 'leftThigh', name: '左髋', s: '左髋', lim: [[-125, 30], [-40, 45], [-30, 50]], ax: ['屈髋(-)/后伸', '外旋(+)/内旋', '外展(+)/内收'] },
  { g: '左腿', id: 'leftShin', name: '左膝', s: '左膝', lim: [[0, 150], [-10, 10], [-5, 5]], ax: ['屈膝(+)/反折', '外旋(+)/内旋', '外翻(+)/内翻'] },
  { g: '左腿', id: 'leftFoot', name: '左踝', s: '左脚', lim: [[-25, 50], [-30, 30], [-25, 25]], ax: ['背屈(-)/跖屈(+)', '外展(+)/内收', '外翻(+)/内翻'] },
  { g: '右腿', id: 'rightThigh', name: '右髋', s: '右髋', mirror: 'leftThigh' },
  { g: '右腿', id: 'rightShin', name: '右膝', s: '右膝', mirror: 'leftShin' },
  { g: '右腿', id: 'rightFoot', name: '右踝', s: '右脚', mirror: 'leftFoot' },
];
const LEGACY_JOINTS = JOINTS.slice();
const FOREFOOT = {
  leftToe: { g: '左腿', name: '左前脚掌', foot: 'leftFoot' },
  rightToe: { g: '右腿', name: '右前脚掌', foot: 'rightFoot' },
};
const isForefoot = id => Object.hasOwn(FOREFOOT, id);
let parkedForefoot = {};   // A legacy model can retain angles for the next switch back to v6j.
const J = Object.fromEntries(JOINTS.map(j => [j.id, j]));
const JIDX = Object.fromEntries(JOINTS.map((j, i) => [j.id, i]));
const jointName = id => J[id]?.name ?? FOREFOOT[id]?.name ?? id;
const flipSign = t => t.replace(/\(\+\)/g, '(#)').replace(/\(-\)/g, '(+)').replace(/\(#\)/g, '(-)');
for (const j of JOINTS) if (j.mirror) { const s = J[j.mirror]; j.ax = s.ax.map((t, i) => i === 0 ? t : flipSign(t)); j.lim = s.lim.map((r, i) => i === 0 ? r : [-r[1], -r[0]]); }
const otherSide = id => id.startsWith('left') ? 'right' + id.slice(4) : id.startsWith('right') ? 'left' + id.slice(5) : null;
const PARENT = {
  spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftPatella: 'leftShin', leftFoot: 'leftShin',
  rightThigh: 'pelvis', rightShin: 'rightThigh', rightPatella: 'rightShin', rightFoot: 'rightShin',
};
// V5 腕部辅助骨挂前臂；关节优化 r1 的肩/髋辅助骨（xxShoulderBlendK 挂 xxScapula，xxHipBlendK 挂 pelvis）。都不进关节列表、不进分享码，由 wristfix-r2.js / jointfix.js 在 render 前驱动。
for (const sd of ['left', 'right']) for (let k = 1; k <= 8; k++) { PARENT[sd + 'ForearmTwist' + k] = sd + 'Forearm'; PARENT[sd + 'WristBend' + k] = sd + 'Forearm'; PARENT[sd + 'ShoulderBlend' + k] = sd + 'Scapula'; PARENT[sd + 'HipBlend' + k] = 'pelvis'; PARENT['crotchBlend' + k] = 'pelvis'; }
const jointOf = n => { while (n && !JIDX[n] && JIDX[n] !== 0) n = SKIN_ALIAS[n] || PARENT[n]; return n; };   // 辅助骨 → 所属关节（点选/取样用）
const PIVOT_FIX = {
  spineLower: [0, 1.00, -0.01], spineUpper: [0, 1.14, -0.02], torso: [0, 1.28, -0.02],
  leftScapula: [0.05, 1.36, -0.03], rightScapula: [-0.05, 1.36, -0.03],
};
const TIP = { head: [0, 0.2, 0], leftHand: [0.09, 0, 0], rightHand: [-0.09, 0, 0], leftFoot: [0, -0.04, 0.12], rightFoot: [0, -0.04, 0.12] };
const CHILD = { pelvis: 'spineLower', spineLower: 'spineUpper', spineUpper: 'torso', torso: 'neck', neck: 'head', leftScapula: 'leftUpperArm', rightScapula: 'rightUpperArm', leftUpperArm: 'leftForearm', rightUpperArm: 'rightForearm', leftForearm: 'leftHand', rightForearm: 'rightHand', leftThigh: 'leftShin', rightThigh: 'rightShin', leftShin: 'leftFoot', rightShin: 'rightFoot' };
const SKIN_ALIAS = { leftPatella: 'leftShin', rightPatella: 'rightShin' };
const PIN_OFF = { leftHand: [0.07, -0.01, 0], rightHand: [-0.07, -0.01, 0], leftFoot: [0, -0.07, 0.05], rightFoot: [0, -0.07, 0.05], head: [0, 0.2, 0] };
const PART = { pelvis: '臀', spineLower: '腰', spineUpper: '背', torso: '胸背', neck: '颈', head: '头', leftScapula: '左肩', rightScapula: '右肩', leftUpperArm: '左上臂', rightUpperArm: '右上臂', leftForearm: '左前臂', rightForearm: '右前臂', leftHand: '左手', rightHand: '右手', leftThigh: '左大腿', rightThigh: '右大腿', leftShin: '左小腿', rightShin: '右小腿', leftFoot: '左脚', rightFoot: '右脚' };
const PIN_NAME = { leftHand: '左手', rightHand: '右手', leftFoot: '左脚', rightFoot: '右脚', head: '头顶' };

function registerForefoot(metadata) {
  const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  for (const [id, { g, name, foot }] of Object.entries(FOREFOOT)) {
    const support = metadata?.[id];
    if (!bones[id] || !bones[foot] || !point(support?.pin) || !point(support?.tip)) continue;
    const joint = { g, id, name, s: name, hinge: true, lim: ROMJ.forefootLimit, ax: ['上翘(-)/下扣(+)'] };
    JIDX[id] = JOINTS.length; J[id] = joint; JOINTS.push(joint);
    PARENT[id] = foot; CHILD[foot] = id; TIP[id] = support.tip;
    PIN_NAME[id] = PART[id] = name; PIN_OFF[id] = support.pin;
    LIMBS[foot === 'leftFoot' ? 'leftLeg' : 'rightLeg'].push(id);
    const segment = GHOST_SEG.findIndex(([a, b]) => a === foot && b === `TIP:${foot}`);
    if (segment >= 0) GHOST_SEG.splice(segment, 1, [foot, id], [id, `TIP:${id}`]);
    const select = $('pinSel');
    select.add(new Option(name, id), select.querySelector('[value=head]'));
  }
}

const IKCH = { leftHand: ['leftUpperArm', 'leftForearm', 'leftHand'], rightHand: ['rightUpperArm', 'rightForearm', 'rightHand'], leftFoot: ['leftThigh', 'leftShin', 'leftFoot'], rightFoot: ['rightThigh', 'rightShin', 'rightFoot'] };
const IK_NAME = { leftHand: '左手', rightHand: '右手', leftFoot: '左脚', rightFoot: '右脚', torso: '胸背（顶背/沉胸）' };
const FLEX_AX = { leftForearm: [0, -1, 0], rightForearm: [0, 1, 0], leftShin: [1, 0, 0], rightShin: [1, 0, 0] };
const limbOf = id => (id === 'torso' || id === 'spineUpper') ? 'torso' : (Object.keys(IKCH).find(e => IKCH[e].includes(id)) || null);

/* ---------- 底版 ---------- */
const BASES = [
  ['base-tpose', 'T 字形', 'base', '双臂平展标准初始姿'],
  ['base-apose', 'A 字形', 'base', '双臂斜下、双腿微开'],
  ['base-star', '大字形', 'base', '双臂斜上、双腿分立'],
  ['bboy-stand', '中立站姿', 'base', '自然垂臂自由摆'],
  ['base-sit', '基础坐姿', 'base', '自然屈膝坐姿'],
  ['bboy-airchair-a', 'air chair A', 'bboy', 'Breaking 定格底版'],
  ['bboy-sanjiaocheng', '三角撑', 'bboy', 'Breaking 定格底版'],
  ['bboy-airchair-b', 'air chair B', 'bboy', 'Breaking 定格底版'],
  ['bboy-handstand', '双手倒立', 'bboy', 'Breaking 定格底版'],
  ['bboy-onehand', '单手倒立', 'bboy', 'Breaking 定格底版'],
  ['flare-arm8legs', '托马斯全旋', 'anim', '162 帧动画（会刷新页面）'],
];
const isStaticId = id => id.startsWith('bboy-') || id.startsWith('base-');
const BASE_NAME = Object.fromEntries(BASES.map(([id, lab]) => [id, lab]));
const STATIC_IDS = BASES.filter(b => isStaticId(b[0])).map(b => b[0]);
const MODEL = __M().replace(/[^a-z0-9-]/g, '');
const BODY_DEFAULT = 'v6j';   // 主线人体为关节 r3；V5 对照用 ?body=v5 或界面「模型」按钮
const BODIES = { v6j: { glb: 'coach-v6j', wf: true, wa: true, jf: true, name: '关节优化 r3' }, v5: { glb: 'coach-v3r3-wristfix', wf: true, name: 'V5' }, v3r3: { glb: 'coach-v3r3', name: 'v3r3（v3r7 线上）' } };
const BODY = MODEL === 'v3r3' ? (BODIES[QS.get('body')] ? QS.get('body') : BODY_DEFAULT) : null;
const BODY_CFG = BODY ? BODIES[BODY] : {};
let ANIM_NAME = (QS.get('anim') || 'flare').replace(/[^a-z0-9-]/g, '');
const animUrl = id => MODEL ? fetch('./anim/' + id + '-' + MODEL + '.json').then(r => r.ok ? r : fetch('./anim/' + id + '.json')) : fetch('./anim/' + id + '.json');
const animCache = {};
const fetchAnim = id => animCache[id] ??= animUrl(id).then(r => r.ok ? r.json() : null).catch(() => null);
const animP = fetchAnim(ANIM_NAME);
const staticCache = {};
const IS_V3 = MODEL.startsWith('v3');
const staticP = Promise.all((IS_V3 ? STATIC_IDS : []).map(id => fetchAnim(id).then(j => { if (j?.static) staticCache[id] = j; })));

/* ---------- 场景 ---------- */
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// 避免 Three.js 在每个材质 linkProgram 后同步调用 gl.getProgramInfoLog 阻塞 Windows D3D11 并行编译（调试用 ?gldebug=1）
renderer.debug.checkShaderErrors = QS.get('gldebug') === '1';
stage.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
Object.assign(labelRenderer.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' });
labelRenderer.domElement.className = 'labels';
stage.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9ecf1);
const persp = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
persp.position.set(0, 1.05, 3.6);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100); ortho.userData.hh = 1.2;
let camera = persp;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 4, 3); scene.add(sun);
const rim = new THREE.DirectionalLight(0xffffff, 0.6); rim.position.set(-3, 2, -3); scene.add(rim);
const grid = new THREE.GridHelper(4, 20, 0x8a93a3, 0xc3c8d2); scene.add(grid);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfe3ea, transparent: true, opacity: .5 }));
floor.position.y = -0.001; scene.add(floor);
// v4r3 主题：只换地面圆颜色（toon 画法、圆环、辅助线不变）；导出用浅色（见 hideForExport）
function applySceneTheme() { const L = floor.userData.light; if (!L) return; const dark = document.documentElement.dataset.theme === 'dark'; floor.material.color.setHex(dark ? 0x5c606a : L[0]); floor.material.opacity = dark ? 0.5 : L[1]; }
addEventListener('ps-theme', () => applySceneTheme());
const helpers = new THREE.Group(); scene.add(helpers);
const MOBH = { on: false, frame: null };   // v4r4 手机模式钩子（mobile.js 设置；电脑上始终 off）   // 重心/支撑面/悬停/IK 手柄等辅助，导出时整组隐藏

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.95, 0); orbit.enableDamping = true; orbit.update();
const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.setMode('rotate'); gizmo.setSpace('local'); gizmo.setSize(0.8);
scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed', e => {
  orbit.enabled = !e.value;
  if (e.value) { pause(); beginEdit(); if (tool === 'ik') ikBegin(); if (gizmo.object === sideProxy) invDragBegin(); }
  else { invSnap = null; chestSnap = null; endEdit(); }
  updateSideTint();
});
gizmo.addEventListener('axis-changed', () => updateSideTint());
gizmo.addEventListener('objectChange', () => {
  if (tool === 'ik') { if (ikEnd) solveIK(ikEnd, ikTarget.position); }
  else if (tool === 'move') { if (multiSupportActive()) pinFix(null); }
  else if (gizmo.object === sideProxy) { invDragChange(); if (multiSupportActive()) pinFix(); }
  else if (selected) { applyLimit(selected); pinFix(); }
  refreshUI(true);
});

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  persp.aspect = w / h; persp.updateProjectionMatrix(); updateOrthoFrustum();
}
function updateOrthoFrustum() { const a = (stage.clientWidth / stage.clientHeight) || 1, hh = ortho.userData.hh || 1.2; ortho.left = -hh * a; ortho.right = hh * a; ortho.top = hh; ortho.bottom = -hh; ortho.updateProjectionMatrix(); }
new ResizeObserver(() => { resize(); stage.classList.toggle('narrow', stage.clientWidth < 790); }).observe(stage); resize();

/* ---------- 状态 ---------- */
const bones = {};
let pelvisRest = new V3();
const restWorld = {};
let selected = null, limitsOn = true /* rom 段按偏好重设 */, tool = 'rotate', snapDeg = 0, pin = '', autoGround = false;
const notes = [];   // {bone, p:Vector3(local), text, obj, el, dot}
const arrows = [];  // {a:{b,p}, z:{b,p}, t, line, head, obj, el}
let jc = {};        // 关节备注 {骨骼: 文字}
const undoStack = [], redoStack = [];
const markerMat = new THREE.MeshBasicMaterial({ color: 0x2f6bff, depthTest: false, transparent: true, opacity: .85 });
const markerSelMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, depthTest: false });
const markerOverMat = new THREE.MeshBasicMaterial({ color: 0xe5484d, depthTest: false, transparent: true, opacity: .95 });   // rom-r2：限位关着时超限关节
const markerGeo = new THREE.SphereGeometry(0.018, 12, 8);
let skinned = [], pickSet = new Set(), rigidPick = [];
const preSkin = [];   // CPU 取样前先驱动辅助骨（与 render 前一致）
let anim = null, curFrame = null, playing = false, playT = 0, lastTs = 0;
const base = { q: {}, p: new V3() };
let ready = false;
const listeners = { change: [], base: [] };
const emit = (k, ...a) => { for (const f of listeners[k] || []) try { f(...a); } catch (e) { console.error(e); } };

/* ---------- 加载模型 ---------- */
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const wardrobeRequested = BODY === 'v6j' && QS.get('wardrobe') === '1';
let wardrobe = null, wardrobeError = null;
let armContact = null;
let toonCtrl = null;
const ART_STORE = 'ps4-art-style';
const ART_CATALOG = [
  { id: 'cel',         short: '平涂',     name: '原版平涂',   sub: '干净利落两阶赛璐璐',     sw: 'linear-gradient(135deg,#f8d8c0 0%,#4874dc 62%,#2b2f45 100%)' },
  { id: 'shinkai',     short: '新海诚',   name: '新海诚日漫', sub: '暖阳冷影与日光泛光',     sw: 'linear-gradient(135deg,#ffe7b3 0%,#63a8f2 52%,#34438c 100%)' },
  { id: 'indie',       short: '日系手绘', name: '日系手绘',   sub: '复古低饱和平涂手绘线',   sw: 'linear-gradient(135deg,#fbf5ec 0%,#83acc2 52%,#3d332d 100%)' },
  { id: 'pen',         short: '钢笔画',   name: '钢笔速写',   sub: '白纸松弛草图线轻排线',   sw: 'repeating-linear-gradient(-45deg,#33333a 0 1px,#fcfbf8 1px 5.5px)' },
  { id: 'sketch',      short: '素描',     name: '炭笔素描',   sub: '安格尔色纸炭笔白粉',     sw: 'linear-gradient(135deg,#faf6ed 0%,#bfb29f 52%,#1f1d1d 100%)' },
  { id: 'watercolor',  short: '水彩',     name: '透明水彩',   sub: '铅笔起稿湿画飞白留白',   sw: 'linear-gradient(135deg,#f1efe9 0%,#6089bc 50%,#b86d4b 100%)' },
  { id: 'oil',         short: '厚油画',   name: '厚涂油画',   sub: '无描边刮刀大笔触浮雕',   sw: 'linear-gradient(135deg,#f6c978 0%,#b86544 50%,#2d426c 100%)' },
  { id: 'oil-classic', short: '柔油画',   name: '柔绘油画',   sub: '经典细腻油画亚麻布纹',   sw: 'linear-gradient(135deg,#f3d9a4 0%,#c78962 52%,#46567c 100%)' },
  { id: 'gouache',     short: '水粉',     name: '复古水粉',   sub: '无描边浓郁海报色块',     sw: 'linear-gradient(135deg,#f8e4be 0%,#df785a 52%,#3c396a 100%)' },
];
const ART_MODES = ART_CATALOG.map(x => x.id);
const ART_MAP = Object.fromEntries(ART_CATALOG.map(x => [x.id, x]));
const ART_NAMES = Object.fromEntries(ART_CATALOG.map(x => [x.id, x.name]));
const ART_SHORT = Object.fromEntries(ART_CATALOG.map(x => [x.id, x.short]));
let artStyle = (() => {
  const q = QS.get('art'); if (ART_MODES.includes(q)) return q;
  try { const s = localStorage.getItem(ART_STORE); if (ART_MODES.includes(s)) return s; } catch {}
  return 'cel';
})();
function syncArtUI() {
  const meta = ART_MAP[artStyle] || ART_CATALOG[0];
  const nm = $('artCurName'), dot = $('artDot');
  if (nm) nm.textContent = meta.short;
  if (dot) dot.style.background = meta.sw;
  document.querySelectorAll('#artPop [data-art]').forEach(b => b.classList.toggle('on', b.dataset.art === artStyle));
}
function closeArtPop() {
  const pop = $('artPop'), btn = $('artPickBtn');
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function openArtPop() {
  const pop = $('artPop'), btn = $('artPickBtn');
  if (!pop || !btn) return;
  const open = !pop.hidden;
  if (open) { closeArtPop(); return; }
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  const sr = stage.getBoundingClientRect(), br = btn.getBoundingClientRect();
  const pw = pop.offsetWidth || 340, ph = pop.offsetHeight || 220;
  let left = br.left - sr.left;
  left = Math.max(8, Math.min(sr.width - pw - 8, left));
  const below = br.bottom - sr.top + 8;
  const top = (below + ph <= sr.height - 8) ? below : Math.max(8, br.top - sr.top - ph - 8);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}
function setArtStyle(mode, { silent = false } = {}) {
  artStyle = ART_MODES.includes(mode) ? mode : 'cel';
  stage.dataset.art = artStyle;
  toonCtrl?.setArtStyle?.(artStyle);
  syncArtUI();
  try { localStorage.setItem(ART_STORE, artStyle); } catch {}
  dispatchEvent(new Event('ps-art'));
  if (!silent) toast('画风：' + (ART_NAMES[artStyle] || artStyle));
  return artStyle;
}
if ($('artPop')) {
  $('artPop').innerHTML = ART_CATALOG.map(a => `<button type="button" data-art="${a.id}" class="${a.id === artStyle ? 'on' : ''}" role="menuitem"><i style="background:${a.sw}"></i><span><b>${a.name}</b><small>${a.sub}</small></span></button>`).join('');
  $('artPop').querySelectorAll('[data-art]').forEach(b => { b.onclick = () => { setArtStyle(b.dataset.art); closeArtPop(); }; });
}
if ($('artPickBtn')) $('artPickBtn').onclick = e => { e.stopPropagation(); closeMenus(); openArtPop(); };
addEventListener('click', e => { if (!e.target.closest('#artPop') && !e.target.closest('#artPickBtn')) closeArtPop(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeArtPop(); });
stage.dataset.art = artStyle;
syncArtUI();

const SCENE_STORE = 'ps4-live-scene';
const LIVE_SCENE_IDS = ['none', 'dancehall', 'rooftop', 'court', 'stage'];
const LIVE_SCENE_NAMES = { none: '极简', dancehall: '阳光练舞室', rooftop: '日落天台', court: '街头球场', stage: '聚光舞台' };
let liveScene = (() => {
  const q = QS.get('scene'); if (LIVE_SCENE_IDS.includes(q)) return q;
  try { const s = localStorage.getItem(SCENE_STORE); if (LIVE_SCENE_IDS.includes(s)) return s; } catch {}
  return 'none';
})();
function setLiveScene(id, { silent = false } = {}) {
  liveScene = LIVE_SCENE_IDS.includes(id) ? id : 'none';
  stage.dataset.scene = liveScene;
  document.querySelectorAll('#sceneSeg button').forEach(b => b.classList.toggle('on', b.dataset.sc === liveScene));
  if (liveScene !== 'none') photoOpt.theme = liveScene;
  if (ready) {
    getPhotoEngine().setLiveScene(liveScene, { toonCtrl });
    getPhotoEngine().markLiveShadowDirty(true);
    floor.visible = liveScene === 'none' || !!(ref && ref.url && ref.behind);
  }
  try { localStorage.setItem(SCENE_STORE, liveScene); } catch {}
  dispatchEvent(new Event('ps-scene'));
  if (!silent) toast('场景：' + (LIVE_SCENE_NAMES[liveScene] || liveScene));
  return liveScene;
}
document.querySelectorAll('#sceneSeg button').forEach(b => { b.onclick = () => setLiveScene(b.dataset.sc); });
stage.dataset.scene = liveScene;
document.querySelectorAll('#sceneSeg button').forEach(b => b.classList.toggle('on', b.dataset.sc === liveScene));

const HAND_PRESETS = Object.freeze({ open: '张开', relaxed: '放松', support: '撑地', fist: '握拳' });
const HAND_SIDES = ['left', 'right'];
const HAND_TARGETS = HAND_SIDES.flatMap(side => Object.keys(HAND_PRESETS).filter(preset => preset !== 'open').map(preset => ({
  side, preset, name: side + 'Hand' + preset[0].toUpperCase() + preset.slice(1),
})));
let handPose = { left: 'open', right: 'open' };
const handBindings = [];
const handSideForJoint = id => id === 'leftHand' ? 'left' : id === 'rightHand' ? 'right' : null;
const isHandPreset = preset => typeof preset === 'string' && Object.hasOwn(HAND_PRESETS, preset);
const hasHandPose = () => HAND_SIDES.some(side => handPose[side] !== 'open');

function restoreHandPose(values) {
  handPose = Object.fromEntries(HAND_SIDES.map(side => [side, isHandPreset(values?.[side]) ? values[side] : 'open']));
  for (const { mesh, indices } of handBindings) {
    HAND_TARGETS.forEach(({ side, preset }, i) => { mesh.morphTargetInfluences[indices[i]] = handPose[side] === preset ? 1 : 0; });
  }
}

function chooseHandPose(side, preset) {
  if (!handBindings.length || !HAND_SIDES.includes(side) || !isHandPreset(preset) || handPose[side] === preset) return;
  pause();
  pushUndo();
  restoreHandPose({ ...handPose, [side]: preset });
  refreshUI();
}

const handShapes = {
  presets: HAND_PRESETS,
  sideForJoint: handSideForJoint,
  get available() { return handBindings.length > 0; },
  get pose() { return { ...handPose }; },
  set: chooseHandPose,
};

function bindHandShapes() {
  for (const source of skinned) {
    const indices = HAND_TARGETS.map(({ name }) => source.morphTargetDictionary?.[name]);
    if (indices.some(index => !Number.isInteger(index) || !source.geometry.morphAttributes.position?.[index])) continue;
    handBindings.push({ mesh: source, indices });
    // 外壳描边用同一几何，但拥有自己的 morph 权重。
    for (const mesh of source.children) {
      if (mesh.userData.__outline && mesh.geometry === source.geometry && mesh.morphTargetInfluences) handBindings.push({ mesh, indices });
    }
  }
  if (!handBindings.length) return;
  const label = document.createElement('label'); label.className = 'field'; label.hidden = true;
  const text = document.createElement('span'); text.textContent = '手型';
  const picker = document.createElement('select'); picker.id = 'handShape';
  Object.entries(HAND_PRESETS).forEach(([key, title]) => picker.add(new Option(title, key)));
  picker.onchange = () => chooseHandPose(handSideForJoint(selected), picker.value);
  label.append(text, picker);
  $('sliders').after(label);
  restoreHandPose(handPose);
}

async function initModel(gltf, apparel) {
  wardrobe = apparel?.controller ?? null;
  const root = gltf.scene;
  // Keep the GLB offscreen until jointfix compacts padded zero morph arrays (8x210 targets would OOM GPU if rendered mid-load).
  root.visible = false;
  scene.add(root); root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) { skinned.push(o); o.frustumCulled = false; }
  });
  registerForefoot(gltf.parser.json.extras?.forefoot);
  if (!MODEL) for (const [id, p] of Object.entries(PIVOT_FIX)) {
    const b = bones[id]; if (!b) continue;
    const W = b.matrixWorld.clone();
    const parentInv = b.parent.matrixWorld.clone().invert();
    b.position.copy(new V3(...p).applyMatrix4(parentInv)); b.updateMatrixWorld(true);
    const comp = b.matrixWorld.clone().invert().multiply(W);
    for (const m of skinned) { const i = m.skeleton.bones.indexOf(b); if (i >= 0) m.skeleton.boneInverses[i].premultiply(comp); }
  }
  for (const [c, p] of Object.entries(PARENT)) if (bones[c] && bones[p]) bones[p].attach(bones[c]);
  root.updateMatrixWorld(true);
  for (const b of Object.values(bones)) b.quaternion.identity();
  root.updateMatrixWorld(true);
  for (const j of JOINTS) restWorld[j.id] = bones[j.id].getWorldPosition(new V3()).toArray().map(r4);
  ROMJ.setBoneAxes({ upperArm: bones.leftForearm.position.toArray(), forearm: bones.leftHand.position.toArray(), thigh: bones.leftShin.position.toArray(), shin: bones.leftFoot.position.toArray() });   // rom-r2：无损改写绕真实骨轴转（肘/腕/膝/踝位置逐值不变）
  if (BODY_CFG.wf) { try { const { installWristFix } = await import(BODY_CFG.wa ? './wristfix-r3.js' : './wristfix-r2.js'); window.__wristFix = installWristFix({ bones, renderer }); if (window.__wristFix) preSkin.push(window.__wristFix.update); } catch (e) { console.error('wristfix failed', e); } }
  if (BODY_CFG.jf) { try { const { installJointFix } = await import('./jointfix.js'); window.__jointFix = installJointFix({ bones, renderer, skinned, json: gltf.parser.json, meshCorrectives: apparel?.meshCorrectives }); if (window.__jointFix) preSkin.push(window.__jointFix.update); } catch (e) { console.error('jointfix failed', e); } }
  let toon = null;
  if (TOON || wardrobe) { try { const { applyToon } = await import((QS.get('model') === 'v3r3') ? (BODY_CFG.wf ? './toon-r6.js' : './toon-r5.js') : './toon.js'); toon = applyToon({ scene, root, bones, skinned, grid, floor, renderer, camera }); toonCtrl = toon; if (toon.hairReady) { try { await toon.hairReady; } catch (e) { console.error('hair failed', e); } } window.__toonInfo = { counts: toon.counts, prims: toon.prims, outlines: toon.outlines, hair: toon.hair, outfit: toon.outfit, hairInfo: toon.hairInfo }; if (toon.outlineReady) window.__toonInfo.outline = await toon.outlineReady; window.__setOutline = toon.setOutline; setArtStyle(artStyle, { silent: true }); } catch (e) { console.error('toon skin failed', e); } }
  bindHandShapes();
  pelvisRest.copy(bones.pelvis.position);
  for (const j of JOINTS) {
    j.restQ = bones[j.id].quaternion.clone();
    const m = new THREE.Mesh(markerGeo, markerMat); m.renderOrder = 999; m.userData.joint = j.id; m.userData.helper = true;
    bones[j.id].add(m); j.marker = m;
  }
  setupPicking();
  setupSampling();
  if (wardrobe) {
    const { createArmContact } = await import('./arm-contact.js');
    const palms = supportAvailable().filter(a => a.end.endsWith('Hand'));
    const pad = new THREE.Vector3();
    armContact = createArmContact(bones, {
      enabled: QS.get('armVolume') !== '0',
      applicable: () => wardrobe.selection.top === 'box-tee',
      locks: () => {
        const pinned = side => pin === side+'Hand' || (supportEnabled && supportAnchors.some(a => a.end === side+'Hand'));
        return +pinned('left') | (+pinned('right') << 1);
      },
      grounded: () => {
        let bits = 0;
        for (const a of palms) {
          pad.fromArray(a.offset);
          bones[a.end].localToWorld(pad);
          if (Math.abs(pad.y) < .045) bits |= a.end === 'leftHand' ? 1 : 2;
        }
        return bits;
      },
      changed: () => { refreshUI(); scheduleAnalysis(true); window.dispatchEvent(new Event('pose-wardrobe')); },
    });
  }
  setBaseRest();
  await animP; anim = await animP; await staticP;
  buildBaseBar(); buildNewMenu();
  buildTimeline();
  if (toon && anim && !anim.static && QS.get('fx') !== '0') { try { const { applyFx } = await import('./fx.js'); window.__fxInfo = applyFx({ scene, root, bones, skinned, renderer, anim, getFrame: () => curFrame, getFrames: () => curFrames(), jointIds: JOINTS.map(j => j.id) }); } catch (e) { console.error('fx failed', e); } }
  if (wardrobe) apparel.applyCoverage();
  root.visible = true;
  document.getElementById('loading').remove();
  floor.userData.light = [floor.material.color.getHex(), floor.material.opacity]; applySceneTheme(); applyRefLayer();
  buildJointList();
  select('leftForearm');
  if (anim?.static) { goFrame(0, { silent: true }); fitView('video'); }
  romAfterLoad(); refreshUI();   // rom-r2：底版超限 → 对它临时关（数据原样、标红）
  ready = true;
  if (liveScene !== 'none') setLiveScene(liveScene, { silent: true });
  // 启动顺序：#p= 链接 > 换底版刷新前留下的待载入 > 本地草稿（由姿势库模块恢复）
  let restored = false;
  const pending = sessionStorage.getItem('ps4-pending'); sessionStorage.removeItem('ps4-pending');
  if (location.hash.startsWith('#p=')) { try { await loadCode(decodeURIComponent(location.hash.slice(3)), { undoable: false }); toast('已从链接恢复姿势'); restored = 'link'; } catch (e) { toast('链接里的分享码无法解析：' + e.message); } }
  else if (pending) { try { const pd = JSON.parse(pending); if (pd.code) await loadCode(pd.code, { undoable: false }); restored = pd; } catch (e) { console.error(e); } }
  updateUndoBtns(); refreshUI(); scheduleAnalysis(true); setHint();
  try { const { initLibrary } = await import('./lib.js'); await initLibrary(PS, restored); } catch (e) { console.error('library failed', e); toast('姿势库加载失败：' + e.message); }
  window.__poseStudio.ready = true;
  if ((!localStorage.getItem('ps4-welcome') && !QS.has('clean') && !navigator.webdriver) || QS.get('welcome') === '1') { localStorage.setItem('ps4-welcome', '1'); showWelcome(); }
  else if (!localStorage.getItem('ps4-ui3') && !QS.has('clean') && !navigator.webdriver) { localStorage.setItem('ps4-ui3', '1'); setTimeout(() => toast('界面焕新：P 收起右侧面板 · \\ 专注模式 · 顶栏月亮切深色', { label: '看快捷键', fn: showHelp }), 1200); }
}
async function loadModel() {
  let apparel = null;
  if (wardrobeRequested) {
    try {
      const { prepareWardrobe } = await import('./wardrobe.js');
      apparel = await prepareWardrobe({ loader, onChange: () => { armContact?.update(); photoEngine?.markLiveShadowDirty(true); scheduleAnalysis(true); } });
    } catch (error) {
      console.warn('wardrobe load failed', error);
      wardrobeError = '换装资源暂时无法加载，已显示原版人体';
      window.dispatchEvent(new CustomEvent('pose-wardrobe', { detail: { error: wardrobeError } }));
    }
  }
  const legacy = BODY ? './model/' + BODY_CFG.glb + '.glb' : MODEL ? './model/coach-' + MODEL + '.glb' : './model/coach.glb';
  await initModel(apparel?.body ?? await loader.loadAsync(legacy), apparel);
  if (wardrobeRequested) window.dispatchEvent(new CustomEvent('pose-wardrobe', { detail: { error: wardrobeError } }));
}
loadModel().catch(err => {
  const loading = $('loading');
  if (loading) loading.textContent = '模型加载失败：' + err.message;
  console.error('model setup failed', err);
});

/* ---------- 限位 ---------- */
const _e = new THREE.Euler();
/* v4r5 滑块修复：XYZ 欧拉的 Y 只能读回 [-90°,90°]，|Y|>90° 时读回会翻成 (X±180, ±180−Y, Z±180)。
   旧版每次 input 都从四元数重新分解 → 滑块被拉回、X/Z 跳 180°。现在：
   ① 每个关节缓存「上次写入/读出的欧拉角」；四元数没变就原样返回（拖一个轴时另两轴逐字不变）；
   ② 四元数变了（IK、拖圆环、载入）才重新分解，在两组等价解里挑：先不越限位，再离上次最近（连续不翻转）；
   ③ 万向锁附近（|Y|≈90°，只有 X±Z 有意义）保持上次的 X，把差额给 Z；
   ④ 限位：直接按滑块值夹紧写入；已在范围内就不回写四元数（不引入往返误差）。 */
const eulC = {};
const _wrap = a => { a = ((a + 180) % 360 + 360) % 360 - 180; return a === -180 ? 180 : a; };
const _adist = (a, b) => Math.abs(_wrap(a - b));
function _limOver(e, lim) { if (!lim) return 0; let o = 0; for (let i = 0; i < 3; i++) o += Math.max(0, lim[i][0] - e[i], e[i] - lim[i][1]); return o; }
function _qSame(a, b) { return Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) > 1 - 1e-12; }
function decompose(id) {
  const q = bones[id].quaternion, c = eulC[id], j = J[id], lim = limitsOn && j?.lim ? j.lim : null;
  _e.setFromQuaternion(q, 'XYZ'); const a = [_e.x * D, _e.y * D, _e.z * D];
  const b2 = [_wrap(a[0] + 180), (a[1] >= 0 ? 180 : -180) - a[1], _wrap(a[2] + 180)];
  const cands = [a, b2];
  if (c && Math.abs(Math.cos(a[1] * R)) < 2e-3) {   // 万向锁：Y≈+90 时只有 X+Z 定，Y≈−90 时只有 X−Z 定 → 保留上次 X
    const s = a[1] > 0 ? 1 : -1, sum = a[0] + s * a[2];
    cands.push([c.e[0], a[1], _wrap(s * (sum - c.e[0]))]);
  }
  const ref = c ? c.e : [0, 0, 0];
  // 没有缓存（刚载入）时挑绝对值之和最小的写法（(0,120,0) 而不是 (180,60,180)），平手取 three 原解
  const score = e => _limOver(e, lim) * 1e3 + (c ? e.reduce((t, v, i) => t + _adist(v, ref[i]), 0) : e.reduce((t, v) => t + Math.abs(v), 0) + (e === a ? 0 : 1e-6));
  let best = cands[0], bs = score(best); for (const e of cands.slice(1)) { const s = score(e); if (s < bs - 1e-9) { best = e; bs = s; } }
  // 与缓存连续：若缓存值与所选解只差整圈（±360），沿用缓存的写法（滑块在 ±180 边上不来回跳）
  if (c) best = best.map((v, i) => { const d = v - ref[i]; return Math.abs(Math.abs(d) - 360) < 1e-6 ? ref[i] : v; });
  eulC[id] = { q: q.clone(), e: best.slice() }; return best.slice();
}
function jointEuler(id) { const c = eulC[id]; if (c && _qSame(c.q, bones[id].quaternion)) return c.e.slice(); return decompose(id); }
/* ---------- rom-r2 生理限位（rom.js） ----------
 * romPref = 用户的总开关偏好（localStorage ps4-rom，默认开）；limitsOn = 当前是否在夹；romTemp = 本姿势超限而临时关（不改偏好）。
 * 写入路径（滑块/数字框、圆环、手机拖转、IK、转下身、支撑点补偿）开着时都过 applyLimit：正在改的关节投影回范围（让步），
 * 依赖它的关节（膝→髋/踝、肩胛→肩、手→前臂旋前合计）保持合规（沿上一合规值二分）。底版/动画/预设/分享码原样载入，不夹。 */
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
const ROM_FORCE_OFF = QS.get('rom') === '0';
const ROM_PROFS = ['guard', 'trainer', 'normal'];
let romPref = !ROM_FORCE_OFF && lsGet('ps4-rom', '1') !== '0';
let romProf = (() => { const v = lsGet('ps4-rom-prof2', 'guard'); return ROM_PROFS.includes(v) ? v : 'guard'; })();
let romHam = lsGet('ps4-rom-ham', '1') !== '0';
let romTable = ROMJ.makeTable({ prof: romProf, ham: romHam });
let romTemp = false;
limitsOn = romPref;
const romLast = {};
function poseQ() { const P = {}; for (const j of JOINTS) P[j.id] = bones[j.id].quaternion; return P; }
function romSnap() { for (const j of JOINTS) if (bones[j.id]) romLast[j.id] = bones[j.id].quaternion.clone(); }
const romSetQ = (id, q) => { bones[id].quaternion.set(q.x, q.y, q.z, q.w).normalize(); };
const _romSaid = {};
function romItemText(id, it) {
  if (it.k === 'pin') return `${J[id].name}到生理极限，撑地朝向保持不住`;
  if (it.k === 'ik') return `${J[id].name}已到生理极限：拖手脚够不到的地方停在最近点`;
  const n = ROMJ.ITEM_NAME[it.k] || '范围';
  if (it.dep) return `${J[id].name}：再转会让相邻关节超限（${n}），已停在边界`;
  return `${J[id].name}：已到${n}极限${it.lim != null && it.k !== 'reach' && !/^box/.test(it.k) ? ` ${Math.round(Math.abs(it.lim))}°` : ''}`;
}
function romNotify(id, items) {
  const it = items?.find(i => i.k !== 'dep') || items?.[0]; if (!it) return;
  const key = id + ':' + it.k, now = performance.now(); if (_romSaid[key] && now - _romSaid[key] < 2000) return; _romSaid[key] = now;
  toast(romItemText(id, it));
}
function applyLimit(id, { quiet } = {}) {
  if (!limitsOn || !ROMJ.isLimited(id) || !bones[id]) return false;
  const cur = bones[id].quaternion, prev = romLast[id] && !_qSame(romLast[id], cur) ? romLast[id] : null;
  const r = ROMJ.clampActive(id, poseQ(), romTable, prev);
  if (r.changed) romSetQ(id, r.q);
  if (r.fixDeps) for (const d of r.fixDeps) { const c = ROMJ.clampJoint(d, poseQ(), romTable, 'pose'); if (c) { romSetQ(d, c.q); romLast[d] = bones[d].quaternion.clone(); } }
  romLast[id] = bones[id].quaternion.clone();
  if (r.changed && !quiet) romNotify(id, r.items);
  return r.changed;
}
function romRanges(id, e) { const P = poseQ(); return [0, 1, 2].map(i => ROMJ.axisRange(id, e, i, P, romTable)); }
function setJointEuler(id, deg) {
  const lim = limitsOn && ROMJ.isLimited(id);
  const e = deg.map(v => THREE.MathUtils.clamp(+v || 0, -180, 180));
  if (J[id].hinge) { e[1] = 0; e[2] = 0; }
  let said = null;
  if (lim) {
    const c = jointEuler(id), ch = [0, 1, 2].filter(i => Math.abs(_wrap(e[i] - c[i])) > 1e-9);
    if (ch.length === 1) { const i = ch[0], rg = ROMJ.axisRange(id, c, i, poseQ(), romTable), v = THREE.MathUtils.clamp(e[i], rg[0], rg[1]);
      if (Math.abs(v - e[i]) > 0.05) { const P = { ...poseQ(), [id]: ROMJ.eulerToQ(e) }; const cj = ROMJ.clampJoint(id, P, romTable, 'active'); said = cj?.items || [{ k: 'dep', dep: true, over: 0 }]; e[i] = v; } }
    romLast[id] = bones[id].quaternion.clone();   // 写之前的值（开着时合规）= 二分的起点
  }
  bones[id].quaternion.setFromEuler(new THREE.Euler(e[0] * R, e[1] * R, e[2] * R, 'XYZ'));
  eulC[id] = { q: bones[id].quaternion.clone(), e: e.slice() };
  if (lim) { applyLimit(id, { quiet: true }); if (said) romNotify(id, said); }
}
const isMoved = id => bones[id].quaternion.angleTo(base.q[id] || new THREE.Quaternion()) > 1e-3 || (id === 'pelvis' && bones.pelvis.position.distanceTo(base.p) > 1e-4);
function setBaseRest() { for (const j of JOINTS) base.q[j.id] = new THREE.Quaternion(); base.p.copy(pelvisRest); }
function setBaseFrame(f) { const fr = curFrames()[f]; for (const j of JOINTS) base.q[j.id] = new THREE.Quaternion().fromArray(fr.q[j.id] || [0, 0, 0, 1]).normalize(); base.p.fromArray(fr.p); }
function applyBase({ preview = false, rebase = !preview } = {}) {
  if (!preview) parkedForefoot = {};
  for (const j of JOINTS) bones[j.id].quaternion.copy(base.q[j.id]);
  bones.pelvis.position.copy(base.p);
  if (rebase) rebaseSupport();
}
const anyEdited = () => JOINTS.some(j => isMoved(j.id));
const r4 = x => Math.round(x * 1e4) / 1e4;

/* ---------- 编辑过程：撤销点 + 固定支撑点 + 自动贴地 ---------- */
let editing = false;
function beginEdit() { pushUndo(); pinBegin(); romSnap(); supportAuthored = null; supportEditStart = multiSupportActive() ? bones.pelvis.position.clone() : null; editing = true; }
function endEdit() { editing = false; finishSupportEdit(); if (autoGround && !multiSupportActive() && !isForefoot(pin)) groundNow(true); photoEngine?.markLiveShadowDirty(true); refreshUI(); scheduleAnalysis(true); }
let supportEnabled = false, supportSelected = null, supportAnchors = [], supportErrors = [];
let supportAuthored = null, supportEditStart = null;
const supportAvailable = () => supportOptions(bones, PIN_OFF);
const multiSupportActive = () => supportEnabled && supportAnchors.length > 0;
function supportState() {
  return { enabled: supportEnabled, selected: supportSelected?.slice() ?? null, anchors: supportAnchors.map(a => ({
    id: a.id, target: a.target.toArray(), rotation: a.rotation.toArray(), endRotation: a.endRotation.toArray(),
  })) };
}
function restoreSupport(saved) {
  if (!saved) { rebaseSupport(); return; }
  supportEnabled = !!saved.enabled;
  supportSelected = Array.isArray(saved.selected) ? saved.selected.slice() : null;
  const finite = (v, length) => Array.isArray(v) && v.length === length && v.every(Number.isFinite);
  const options = new Map(supportAvailable().map(o => [o.id, o]));
  supportAnchors = supportEnabled && Array.isArray(saved.anchors) ? saved.anchors.flatMap(a => {
    const option = options.get(a?.id);
    if (!option || !finite(a.target, 3) || !finite(a.rotation, 4) || !finite(a.endRotation, 4)) return [];
    return [{ ...option, target: new V3(...a.target), rotation: new THREE.Quaternion(...a.rotation),
      endRotation: new THREE.Quaternion(...a.endRotation) }];
  }) : [];
  if (supportAnchors.length) window.__jointFix?.update?.();
  supportErrors = supportResiduals(bones, supportAnchors);
  syncSupportControls();
}
function rebaseSupport() {
  if (!bones.pelvis) return;
  if (supportEnabled) window.__jointFix?.update?.();
  supportAnchors = supportEnabled ? captureSupports(bones, supportAvailable().filter(o => !supportSelected || supportSelected.includes(o.id))) : [];
  supportErrors = [];
  syncSupportControls();
}
function supportUI() {
  const options = supportAvailable().map(({ id, label }) => ({ id, label }));
  const selected = supportSelected ?? options.map(option => option.id);
  const far = supportErrors.reduce((f, e) => !f || e.metres > f.metres ? e : f, null);
  const warn = !!far && far.metres > 0.002;
  const text = !supportAnchors.length ? '选择要保留的撑地点' : warn
    ? `${far.label}距目标 ${Math.round(far.metres * 1000)} 毫米，当前姿势够不到该点`
    : `已固定 ${supportAnchors.length} 个支撑点`;
  return { enabled: supportEnabled, options, selected, text, warn };
}
function syncSupportControls() {
  const state = supportUI();
  $('multiSupportToggle').checked = state.enabled;
  $('multiSupportChoices').hidden = !state.enabled;
  $('pinSel').disabled = state.enabled;
  const allowed = new Set(state.options.map(option => option.id));
  for (const input of $('multiSupportChoices').querySelectorAll('input')) {
    input.checked = state.selected.includes(input.value);
    input.closest('label').hidden = !allowed.has(input.value);
  }
  const status = $('multiSupportStatus');
  if (status.textContent !== state.text) status.textContent = state.text;
  status.classList.toggle('warn', state.warn);
  dispatchEvent(new Event('pose-supports'));
}
function setSupportEnabled(enabled) {
  if (supportEnabled === enabled || !bones.pelvis) return;
  pushUndo();
  supportEnabled = enabled;
  rebaseSupport();
}
function setSupportSelected(ids) {
  if (!bones.pelvis) return;
  const options = supportAvailable().filter(o => ids.includes(o.id));
  const next = options.map(o => o.id);
  if (next.join() === supportUI().selected.join()) return;
  pushUndo();
  supportSelected = next;
  const byId = new Map(supportAnchors.map(a => [a.id, a]));
  const added = supportEnabled ? captureSupports(bones, options.filter(o => !byId.has(o.id))) : [];
  supportAnchors = supportEnabled ? next.map(id => byId.get(id) ?? added.find(a => a.id === id)) : [];
  supportErrors = supportResiduals(bones, supportAnchors);
  syncSupportControls();
}
function fixMultiSupport(authoredJoint) {
  // Shoulder glide changes a real bone pivot and must be current before finding the hand targets.
  window.__jointFix?.update?.();
  bones.pelvis.updateWorldMatrix(true, true);
  supportErrors = solveSupports(supportAnchors, { bones, chains: IKCH, selected: authoredJoint, pelvisStart: supportEditStart,
    solveLimb: (end, target, rotation) => solveLimbIK(end, target, rotation, { forceKeep: true, quiet: true }),
    limit: id => { if (limitsOn) applyLimit(id, { quiet: true }); },
  });
  supportAuthored = authoredJoint;
  if (limitsOn) romSnap();
  syncSupportControls();
}
function finishSupportEdit() {
  const balancedHeel = supportEditStart?.distanceToSquared(bones.pelvis.position) > 1e-8
    && supportAnchors.some(a => a.id !== a.end && supportAuthored === a.end);
  if (supportAuthored) for (const a of supportAnchors) {
    if (supportErrors.find(e => e.id === a.id)?.metres > 0.002) continue;
    if (supportAuthored === a.end || (balancedHeel && a.id !== a.end)) a.endRotation.copy(wq(a.end));
    if (supportAuthored === a.id || (balancedHeel && a.id !== a.end)) a.rotation.copy(wq(a.id));
  }
  supportAuthored = null;
  supportEditStart = null;
}
const support = { state: supportUI, saved: supportState, setEnabled: setSupportEnabled, setSelected: setSupportSelected,
  residuals: () => supportResiduals(bones, supportAnchors),
};
let pinRef = null;
function pinWorld() { bones.pelvis.updateWorldMatrix(true, true); return new V3(...PIN_OFF[pin]).applyMatrix4(bones[pin].matrixWorld); }
let pinQ = null;
function pinBegin() { pinRef = pin ? pinWorld() : null; pinQ = pin && pin !== 'head' ? bones[pin].getWorldQuaternion(new THREE.Quaternion()) : null; }
function pinFix(authoredJoint = tool === 'rotate' ? selected : null) {
  if (supportEnabled) { if (multiSupportActive()) fixMultiSupport(authoredJoint); return; }
  if (!pin || !pinRef || (tool === 'ik' && ikEnd === pin)) return;
  if (tool === 'rotate' && invOn()) return;   // 转下身：固定的是上身，支撑点在上身一侧时本来就不动
  if (pinQ && selected !== pin) {
    const joint = bones[pin];
    const before = isForefoot(pin) ? joint.quaternion.clone() : null;
    setWorldQ(pin, pinQ);
    if (before) {
      // A planted forefoot can compensate for ankle pitch around its hinge.
      const q = joint.quaternion, length = Math.hypot(q.x, q.w);
      if (length > 1e-9) q.set(q.x / length, 0, 0, q.w / length);
      else q.copy(before);
    }
    if (limitsOn && applyLimit(pin, { quiet: true })) romNotify(pin, [{ k: 'pin', lim: null }]);
    joint.updateWorldMatrix(false, true);
  }
  const d = pinRef.clone().sub(pinWorld()); if (d.lengthSq() < 1e-12) return;
  const P = bones.pelvis, w = P.getWorldPosition(new V3()).add(d); P.position.copy(P.parent.worldToLocal(w)); P.updateWorldMatrix(false, true);
}
function poseOp(fn) { beginEdit(); fn(); pinFix(); endEdit(); }

/* ---------- 固定哪一侧（v4r2）：默认「转上身」= 父侧不动、子侧转；「转下身」= 子侧（上身/远端）在世界里不动，父侧绕关节转 ----------
 * 实现：子侧根骨 k 的世界朝向 Wk 与关节点 pivot 记下不变；转的是骨盆（根）的世界朝向，链上 k 的局部旋转反向补偿，
 * 再整体平移骨盆让 k 的关节点回到 pivot。存储仍是局部四元数 + 骨盆位置，分享码格式不变。 */
let invMode = false, altFlip = false;
const invOn = () => invMode !== altFlip;
const invKey = id => id === 'pelvis' ? 'spineLower' : id;          // 选骨盆时：绕骨盆–腰椎交界，摆骨盆+双腿
const TRUNK_IDS = ['pelvis', 'spineLower', 'spineUpper', 'torso'];
function subtree(k) { const out = new Set([k]); let grow = true; while (grow) { grow = false; for (const j of JOINTS) if (!out.has(j.id) && out.has(PARENT[j.id])) { out.add(j.id); grow = true; } } return out; }
function sideNames(id) {   // [默认会动的一侧, 反向时会动的一侧]
  if (id === 'pelvis') return ['全身', '下身'];
  if (TRUNK_IDS.includes(id)) return ['上身', '下身'];
  if (id === 'neck' || id === 'head') return ['头', '身体'];
  if (/Scapula|UpperArm|Forearm|Hand/.test(id)) return ['手臂', '身体'];
  if (isForefoot(id)) return ['前脚掌', '身体'];
  return ['腿', '身体'];
}
function movingSet(id = selected, inv = invOn()) {
  if (!id) return new Set();
  if (!inv) return id === 'pelvis' ? new Set(JOINTS.map(j => j.id)) : subtree(id);
  const fixed = subtree(invKey(id)); return new Set(JOINTS.map(j => j.id).filter(x => !fixed.has(x)));
}
function chainQ(k) { const ids = []; let p = PARENT[k]; while (p && p !== 'pelvis') { ids.unshift(p); p = PARENT[p]; } const q = new THREE.Quaternion(); for (const id of ids) q.multiply(bones[id].quaternion); return q.multiply(bones[k].quaternion); }
function invSnapOf(id) { const k = invKey(id); bones.pelvis.updateWorldMatrix(true, true); return { k, Wk: wq(k), pivot: wp(k) }; }
function invHold(S) {   // k 的局部旋转已定：反解骨盆朝向，让 k 的世界朝向 = Wk，再平移让关节点 = pivot
  setWorldQ('pelvis', S.Wk.clone().multiply(chainQ(S.k).invert()));
  bones.pelvis.updateWorldMatrix(true, true);
  const P = bones.pelvis, w = P.getWorldPosition(new V3()).add(S.pivot.clone().sub(wp(S.k)));
  P.position.copy(P.parent.worldToLocal(w)); P.updateWorldMatrix(false, true);
}
function invFromPelvis(S) {   // 骨盆朝向已定：反算 k 的局部旋转（受限位时再反解骨盆，保证上身不动）
  bones.pelvis.updateWorldMatrix(true, true); setWorldQ(S.k, S.Wk); applyLimit(S.k); invHold(S);
}
let invSnap = null;
const sideProxy = new THREE.Object3D(); scene.add(sideProxy);
function syncProxy() { if (!selected || !bones.pelvis) return; bones.pelvis.updateWorldMatrix(true, true); wp(invKey(selected)).toArray().forEach((v, i) => sideProxy.position.setComponent(i, v)); sideProxy.quaternion.copy(wq(selected)); sideProxy.updateMatrixWorld(true); }
function invDragBegin() { syncProxy(); invSnap = { ...invSnapOf(selected), Qp0: wq('pelvis'), X0: sideProxy.quaternion.clone() }; invPinWarn(); }
function invDragChange() {
  if (!invSnap) return; const S = invSnap;
  const d = sideProxy.quaternion.clone().multiply(S.X0.clone().invert());   // 圆环转了多少（世界）→ 下身跟着同方向转
  setWorldQ('pelvis', d.multiply(S.Qp0)); invFromPelvis(S);
}
function invPinWarn() { if (pin && movingSet().has(pin)) toast(`固定支撑点「${PIN_NAME[pin]}」在会动的一侧，转${sideNames(selected)[1]}时不保持它`); }
function attachGizmo() {
  if (!selected || !(tool === 'rotate' || tool === 'note' || tool === 'arrow')) return;
  const hinge = !!J[selected].hinge;
  gizmo.setSpace(hinge ? 'local' : $('spaceSel').value);
  gizmo.showY = gizmo.showZ = !hinge;
  if (invOn()) { syncProxy(); if (gizmo.object !== sideProxy) gizmo.attach(sideProxy); } else if (gizmo.object !== bones[selected]) gizmo.attach(bones[selected]);
}
function setInv(v, { temp } = {}) {
  if (gizmo.dragging) return;
  if (temp) altFlip = v; else invMode = v;
  attachGizmo(); updateSideUI(); tintFlash();
  if (!temp) toast(invOn() ? `转${sideNames(selected)[1]}：${PART[invKey(selected)] || ''}以上不动，绕关节点摆${sideNames(selected)[1]}` : `转${sideNames(selected)[0]}（默认）`);
}
function updateSideUI() {
  const box = $('sideTg'); if (!box || !selected) return;
  const [a, b] = sideNames(selected), inv = invOn();
  box.hidden = tool !== 'rotate';
  box.querySelector('[data-side=child]').textContent = '转' + a; box.querySelector('[data-side=parent]').textContent = '转' + b;
  box.querySelector('[data-side=child]').classList.toggle('on', !inv); box.querySelector('[data-side=parent]').classList.toggle('on', inv);
  box.classList.toggle('inv', inv);
  if (selected === 'pelvis') $('axisHint').textContent = inv ? '骨盆（转下身）：绕骨盆与腰椎的交界摆骨盆和双腿，腰以上在空间里不动；滑块数值仍是骨盆朝向。' : '骨盆整体：转动整个身体；用「平移」工具或下面的滑块移动位置。';
  if (tool === 'rotate') setHint();
  const ms = $('sideMsg'); if (ms) ms.hidden = tool !== 'rotate'; if (ms) { const fx = [...subtree(invKey(selected))].map(x => PART[x]); ms.textContent = inv ? `现在拖圆环/滑块：动「${b}」，${selected === 'pelvis' ? '腰椎' : J[invKey(selected)].s}及以上（${fx.length > 4 ? fx.slice(0, 4).join('、') + '…' : fx.join('、')}）在空间里不动` : `现在拖圆环/滑块：动「${a}」，其余不动（Tab 切换，按住 Alt 临时反过来）`; ms.classList.toggle('inv', inv); }
}
// 会动的一侧淡黄高亮：反向模式常显；默认模式在悬停/拖圆环时显示
const tintMat = new THREE.MeshBasicMaterial({ color: 0xf2b705, transparent: true, opacity: .26, depthTest: false });
const tintGroup = new THREE.Group(); helpers.add(tintGroup); let tintUntil = 0;
function tintFlash() { tintUntil = performance.now() + 1500; updateSideTint(); }
function updateSideTint() {
  const show = !!selected && !!bones.pelvis && tool === 'rotate' && (invOn() || gizmo.dragging || gizmo.axis || performance.now() < tintUntil);
  tintGroup.visible = show; if (!show) return;
  const ms = [...movingSet()];
  while (tintGroup.children.length < ms.length) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), tintMat); m.renderOrder = 997; tintGroup.add(m); }
  tintGroup.children.forEach((m, i) => { m.visible = i < ms.length; if (!m.visible) return; const [a, b] = segOf(ms[i]); const L = a.distanceTo(b) || 0.05; m.position.copy(a).add(b).multiplyScalar(.5); m.scale.set(/Thigh|pelvis|spine|torso/.test(ms[i]) ? .07 : .045, L, /Thigh|pelvis|spine|torso/.test(ms[i]) ? .07 : .045); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); });
}

/* ---------- 撤销/重做 ---------- */
function restoreForefoot(q) {
  parkedForefoot = {};
  for (const id of Object.keys(FOREFOOT)) {
    const angle = q[id];
    if (J[id]) {
      if (!angle) bones[id].quaternion.identity();
    } else if (Array.isArray(angle) && angle.length === 4 && angle.every(Number.isFinite) && Math.hypot(...angle.slice(0, 3)) > 1e-6) {
      parkedForefoot[id] = angle.slice();
    }
  }
}
function getState(authored = false) {
  const q = Object.fromEntries(JOINTS.map(j => [j.id, bones[j.id].quaternion.toArray()]));
  if (authored === true) armContact?.copyAuthored(q);
  for (const id of Object.keys(FOREFOOT)) if (!J[id]) q[id] = parkedForefoot[id]?.slice() ?? [0, 0, 0, 1];
  return {
    b: ANIM_NAME,
    q,
    p: bones.pelvis.position.toArray(), f: curFrame,
    hands: { ...handPose }, support: supportState(),
    n: notes.map(n => ({ b: n.bone, p: n.p.toArray(), t: n.text })),
    ar: arrows.map(a => ({ a: { b: a.a.b, p: a.a.p.toArray() }, z: { b: a.z.b, p: a.z.p.toArray() }, t: a.t })),
    jc: { ...jc },
    lim: limitsOn, lt: romTemp,   // rom-r2：撤销能恢复开关状态（打开开关那次夹回一步撤销 = 原姿势 + 原开关）
  };
}
function setState(s) {
  armContact?.reset();
  for (const k in eulC) delete eulC[k];   // v4r5：整姿势替换后欧拉缓存作废
  if (s.b && s.b !== ANIM_NAME && staticCache[s.b] && anim?.static) switchBaseSync(s.b, { keepPose: true });
  if (anim && s.f != null) { curFrame = s.f; setBaseFrame(s.f); } else { curFrame = null; setBaseRest(); }
  updateTimeline();
  restoreForefoot(s.q);
  for (const [id, q] of Object.entries(s.q)) if (bones[id] && (!isForefoot(id) || J[id])) bones[id].quaternion.fromArray(q);
  bones.pelvis.position.fromArray(s.p);
  restoreHandPose(s.hands);
  restoreSupport(s.support);
  clearNotes(); for (const n of s.n || []) addNote(n.b, new V3(...n.p), n.t);
  clearArrows(); for (const a of s.ar || []) addArrow(a.a.b, new V3(...a.a.p), a.z.b, new V3(...a.z.p), a.t);
  jc = { ...(s.jc || {}) }; renderJc();
  if ('lim' in s) { limitsOn = !!s.lim; romTemp = !!s.lt; if (limitsOn && romOverList().length) { limitsOn = false; romTemp = romPref; } romSnap(); syncRomUI(); } else romAfterLoad();
  refreshUI(); scheduleAnalysis(true);
}
function pushUndo() { undoStack.push(JSON.stringify(getState())); if (undoStack.length > 300) undoStack.shift(); redoStack.length = 0; updateUndoBtns(); }
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(getState())); setState(JSON.parse(undoStack.pop())); updateUndoBtns(); toast('已撤销'); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(getState())); setState(JSON.parse(redoStack.pop())); updateUndoBtns(); toast('已重做'); }
function updateUndoBtns() { $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; }

/* ---------- UI：关节 ---------- */
function $(id) { return document.getElementById(id); }
// 精致人体剪影骨架选关节图（画面左边是模型右侧）；比例 340×200，悬停显示全名，选中高亮骨段
const BM_W = 340, BM_H = 200;
const BM_POS = {
  head: [170, 19], neck: [170, 38], torso: [170, 56], spineUpper: [170, 76], spineLower: [170, 96], pelvis: [170, 116],
  rightScapula: [142, 51], rightUpperArm: [114, 56], rightForearm: [74, 68], rightHand: [34, 80],
  leftScapula: [198, 51], leftUpperArm: [226, 56], leftForearm: [266, 68], leftHand: [306, 80],
  rightThigh: [148, 128], rightShin: [141, 158], rightFoot: [134, 187],
  leftThigh: [192, 128], leftShin: [199, 158], leftFoot: [206, 187],
  rightToe: [118, 191], leftToe: [222, 191],
};
const BM_SEGS = [
  ['head', 'neck', 'head'], ['neck', 'torso', 'neck'], ['torso', 'spineUpper', 'torso'],
  ['spineUpper', 'spineLower', 'spineUpper'], ['spineLower', 'pelvis', 'spineLower'],
  ...['right', 'left'].flatMap(s => [
    ['torso', s + 'Scapula', s + 'Scapula'], [s + 'Scapula', s + 'UpperArm', s + 'Scapula'],
    [s + 'UpperArm', s + 'Forearm', s + 'UpperArm'], [s + 'Forearm', s + 'Hand', s + 'Forearm'],
    ['pelvis', s + 'Thigh', s + 'Thigh'], [s + 'Thigh', s + 'Shin', s + 'Thigh'], [s + 'Shin', s + 'Foot', s + 'Shin'], [s + 'Foot', s + 'Toe', s + 'Foot'],
  ]),
];
const BM_SIL = 'M163 34 C156 39 149 41 140 42 C127 43 116 44 109 47 L71 59 L32 71 C24 74 17 77 17 81 C17 85 24 88 35 87 L76 77 L115 67 C124 65 131 66 135 69 C137 78 139 89 141 101 C138 111 132 119 132 129 L128 158 L124 184 C121 186 113 188 114 192 C115 196 126 196 136 195 C142 194 145 191 146 185 L153 158 L161 134 C164 130 167 129 170 129 C173 129 176 130 179 134 L187 158 L194 185 C195 191 198 194 204 195 C214 196 225 196 226 192 C227 188 219 186 216 184 L212 158 L208 129 C208 119 202 111 199 101 C201 89 203 78 205 69 C209 66 216 65 225 67 L264 77 L305 87 C316 88 323 85 323 81 C323 77 316 74 308 71 L269 59 L231 47 C224 44 213 43 200 42 C191 41 184 39 177 34 Z';
function buildJointList() {
  const box = $('jointList'); box.innerHTML = '';
  const card = document.createElement('div'); card.className = 'bm-card';
  const bm = document.createElement('div'); bm.className = 'bm';
  const P = BM_POS;
  const lines = BM_SEGS.filter(([a, b]) => J[a] && J[b]).map(([a, b, seg]) => {
    const p = P[a], q = P[b], spine = a === 'head' || a === 'neck' || a === 'torso' || a === 'spineUpper' || a === 'spineLower';
    return `<line class="bone${spine ? ' spine' : ''}" data-seg="${seg}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`;
  }).join('');
  bm.innerHTML = `<svg class="bones" viewBox="0 0 ${BM_W} ${BM_H}" aria-hidden="true">
    <line class="axis" x1="170" y1="6" x2="170" y2="194"/>
    <ellipse class="sil" cx="170" cy="19" rx="11.5" ry="13.5"/>
    <path class="sil" d="${BM_SIL}"/>
    <g class="bone-grp">${lines}</g>
  </svg><span class="side r" title="模型的右侧（正面看在左边）">右</span><span class="side l" title="模型的左侧（正面看在右边）">左</span>`;
  for (const j of JOINTS) {
    const [x, y] = P[j.id], b = document.createElement('button');
    b.className = 'jp' + (/Scapula|neck/.test(j.id) || j.hinge ? ' sm' : ''); b.dataset.id = j.id; b.title = j.name; b.setAttribute('aria-label', j.name);
    b.style.left = (x / BM_W * 100) + '%'; b.style.top = (y / BM_H * 100) + '%';
    b.onclick = () => select(j.id); bm.appendChild(b); j.btn = b;
  }
  card.appendChild(bm);
  box.appendChild(card);
  const leg = document.createElement('div'); leg.className = 'bm-leg'; leg.innerHTML = '<span><i></i>原样</span><span><i class="mv"></i>已改</span><span><i class="sl"></i>选中</span><span><i class="nt"></i>备注</span><span title="生理限位关着（或对这个姿势临时关）时，超出生理活动范围的关节"><i class="ov"></i>超限</span>'; box.appendChild(leg);
}
function select(id) {
  if (!bones[id]) return;
  selected = id;
  if (tool === 'ik') { const e = limbOf(id); if (e) { setIkEnd(e); } else setTool('rotate'); }
  if (tool === 'move' && id !== 'pelvis') setTool('rotate');
  if (tool === 'rotate' || tool === 'note' || tool === 'arrow') attachGizmo();
  for (const j of JOINTS) j.marker.material = j.id === id ? markerSelMat : markerMat;
  buildSliders(); refreshUI(); updateSideUI(); if (invOn()) tintFlash();
}
const axSet = [];   // v4r6：当前选中关节三轴的写入函数（手机滑条用）
function buildSliders() {
  const j = J[selected]; $('selName').textContent = j.name;
  $('axisHint').textContent = j.hinge ? '脚踝抬起脚跟，前脚掌上翘贴地。可在「固定支撑点」选前脚掌。' : j.lim ? (/Forearm/.test(selected) ? '屈着肘时 X 轴会把前臂绕上臂甩出铰链平面（生理限位只放 ±8°）；旋前/旋后请用「腕/手」的 X 轴，或先伸直肘。' : '') : '骨盆整体：转动整个身体；用「平移」工具或下面的滑块移动位置。';
  $('copySide').hidden = !otherSide(selected);
  const box = $('sliders'); box.innerHTML = ''; axSet.length = 0;
  j.ax.forEach((_, i) => {
    const a = 'XYZ'[i];
    const row = document.createElement('div'); row.className = 'sl ax-' + a.toLowerCase();
    row.innerHTML = `<div class="sl-top"><label title="${j.ax[i]}"><b>${a}</b>${j.ax[i]}</label><div class="stepper"><button class="nud" title="减（吸附角度，没开吸附时 5°）" aria-label="减">−</button><input type="number" aria-label="${a} ${j.ax[i]}"><span class="unit">°</span><button class="nud" title="加" aria-label="加">+</button></div></div><input type="range" aria-label="${a} ${j.ax[i]}">`;
    const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]'), [minus, plus] = row.querySelectorAll('button'); let ed = false;
    const set = v => { if (!ed) { pause(); beginEdit(); ed = true; } if (snapDeg) v = Math.round(v / snapDeg) * snapDeg; const e = jointEuler(selected); e[i] = +v;
      if (invOn()) { const S = invSnapOf(selected); setJointEuler(selected, e); if (selected === 'pelvis') invFromPelvis(S); else invHold(S); } else setJointEuler(selected, e);
      pinFix(); refreshUI(true); updateSideTint(); };
    rng.addEventListener('input', () => set(+rng.value)); rng.addEventListener('change', () => { ed = false; endEdit(); });
    num.addEventListener('change', () => { set(+num.value); ed = false; endEdit(); });
    const nudge = s => { set(jointEuler(selected)[i] + s * (snapDeg || 5)); ed = false; endEdit(); };
    minus.onclick = () => nudge(-1); plus.onclick = () => nudge(1);
    axSet[i] = { set, end() { if (ed) { ed = false; endEdit(); } } };   // v4r6：手机滑条直接调用（不经电脑端 range 的 0.5° 步进）
    box.appendChild(row);
  });
  const mb = $('moveBox'); mb.hidden = selected !== 'pelvis';
  if (selected === 'pelvis') {
    const mbox = $('moveSliders'); mbox.innerHTML = '';
    ['X 左右', 'Y 上下', 'Z 前后'].forEach((lab, i) => {
      const row = document.createElement('div'); row.className = 'sl ax-' + 'xyz'[i];
      row.innerHTML = `<div class="sl-top"><label><b>${lab[0]}</b>${lab.slice(2)}</label><div class="stepper"><button class="nud" title="减 1 cm" aria-label="减">−</button><input type="number" step="1" aria-label="${lab}"><span class="unit">cm</span><button class="nud" title="加 1 cm" aria-label="加">+</button></div></div><input type="range" min="-120" max="120" step="0.5" aria-label="${lab}">`;
      const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]'), [minus, plus] = row.querySelectorAll('button'); let ed = false;
      const set = v => { if (!ed) { pause(); pushUndo(); ed = true; } bones.pelvis.position.setComponent(i, base.p.getComponent(i) + v / 100); if (multiSupportActive()) pinFix(null); refreshUI(true); };
      rng.addEventListener('input', () => set(+rng.value)); rng.addEventListener('change', () => { ed = false; endEdit(); });
      num.addEventListener('change', () => { set(+num.value); ed = false; endEdit(); });
      const nudge = s => { set((bones.pelvis.position.getComponent(i) - base.p.getComponent(i)) * 100 + s); ed = false; endEdit(); };
      minus.onclick = () => nudge(-1); plus.onclick = () => nudge(1);
      mbox.appendChild(row);
    });
  }
  const cb = $('chestBox');
  if (cb) {
    const showChest = selected === 'torso' || selected === 'spineUpper';
    cb.hidden = !showChest;
    if (showChest) {
      const cbox = $('chestSliders'); cbox.innerHTML = '';
      const row = document.createElement('div'); row.className = 'sl ax-z';
      row.innerHTML = `<div class="sl-top"><label><b>↕</b>沉胸 (−) / 顶背 (+)</label><div class="stepper"><button class="nud" title="下沉 15%" aria-label="沉胸">−</button><input type="number" step="5" min="-100" max="100" value="0" aria-label="胸背顶起幅度"><span class="unit">%</span><button class="nud" title="顶起 15%" aria-label="顶背">+</button></div></div><input type="range" min="-100" max="100" step="1" value="0" aria-label="胸背顶起或下沉">`;
      const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]'), [minus, plus] = row.querySelectorAll('button');
      let ed = false;
      const start = () => { if (!ed) { pause(); beginEdit(); chestBegin(); ed = true; } };
      const apply = v => { const cl = Math.max(-100, Math.min(100, +v || 0)); rng.value = cl; if (document.activeElement !== num) num.value = Math.round(cl); applyChestDelta(cl / 100); refreshUI(true); };
      const done = () => { if (ed) { ed = false; chestSnap = null; endEdit(); rng.value = 0; num.value = 0; } };
      rng.addEventListener('input', () => { start(); apply(rng.value); });
      rng.addEventListener('change', done);
      num.addEventListener('change', () => { start(); apply(num.value); done(); });
      const nudge = dv => { pause(); beginEdit(); chestBegin(); applyChestDelta(dv / 100); chestSnap = null; endEdit(); refreshUI(true); rng.value = 0; num.value = 0; };
      minus.onclick = () => nudge(-18);
      plus.onclick = () => nudge(18);
      cbox.appendChild(row);
      const ikb = $('chestIkBtn');
      if (ikb) ikb.onclick = () => { setTool('ik'); setIkEnd('torso'); };
    }
  }
  const jn = $('jointNote'); jn.value = jc[selected] || ''; jn.placeholder = `给「${j.name}」写一句备注（例如：肘要再锁直一点）`;
}
$('jointNote').addEventListener('focus', () => { $('jointNote')._before = JSON.stringify(getState()); });
$('jointNote').addEventListener('change', () => {
  const v = $('jointNote').value.trim(); if ((jc[selected] || '') === v) return;
  if ($('jointNote')._before) { undoStack.push($('jointNote')._before); redoStack.length = 0; updateUndoBtns(); }
  if (v) jc[selected] = v; else delete jc[selected]; renderJc(); refreshUI(); toast(v ? `已记下「${J[selected].name}」的备注` : '已删除关节备注');
});
function refreshUI(live) {
  if (!selected || !bones.pelvis) return;
  armContact?.update();
  photoEngine?.markLiveShadowDirty(false);
  const j = J[selected], e = jointEuler(selected);
  const handShape = $('handShape'), handSide = handSideForJoint(selected);
  if (handShape) {
    handShape.parentElement.hidden = !handSide;
    if (handSide) handShape.value = handPose[handSide];
  }
  const rgs = limitsOn && ROMJ.isLimited(selected) ? romRanges(selected, e) : null;   // rom-r2：滑块范围 = 另两轴固定时这一轴的生理可达段（随另两轴实时变）
  $('sliders').querySelectorAll('.sl').forEach((row, i) => {
    const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]');
    const lim = rgs ? [Math.min(rgs[i][0], e[i]), Math.max(rgs[i][1], e[i])] : [-180, 180];
    rng.min = lim[0]; rng.max = lim[1]; rng.step = snapDeg || 0.5; num.step = snapDeg || 1; rng.value = e[i].toFixed(1);
    if (document.activeElement !== num) num.value = e[i].toFixed(1);
  });
  if (selected === 'pelvis') $('moveSliders').querySelectorAll('.sl').forEach((row, i) => {
    const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]'); const v = (bones.pelvis.position.getComponent(i) - base.p.getComponent(i)) * 100;
    rng.value = v.toFixed(1); if (document.activeElement !== num) num.value = v.toFixed(1);
  });
  if (!live) {
    for (const jj of JOINTS) { jj.btn.classList.toggle('sel', jj.id === selected); jj.btn.classList.toggle('moved', isMoved(jj.id)); jj.btn.classList.toggle('hasnote', !!jc[jj.id]); }
    romMarks();
    $('jointList').querySelectorAll('line.bone').forEach(ln => ln.classList.toggle('sel', ln.dataset.seg === selected));
    if (document.activeElement !== $('jointNote')) $('jointNote').value = jc[selected] || '';
  } else { j.btn.classList.toggle('moved', isMoved(selected)); if (!limitsOn) romMarks(); }
  updateInfo(); scheduleAnalysis(!live);
  if (gizmo.object === sideProxy && !gizmo.dragging) syncProxy();
  if (tintGroup.visible) updateSideTint();
  emit('change', live);
}

/* ---------- 工具 ---------- */
function setTool(t) {
  const prev = tool; tool = t;
  document.querySelectorAll('#toolbar [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  ikHandles.visible = t === 'ik';
  if (t === 'move') { gizmo.showX = gizmo.showY = gizmo.showZ = true; if (selected !== 'pelvis') { selected = 'pelvis'; for (const j of JOINTS) j.marker.material = j.id === 'pelvis' ? markerSelMat : markerMat; buildSliders(); refreshUI(); } gizmo.setMode('translate'); gizmo.setSpace('world'); gizmo.attach(bones.pelvis); }
  else if (t === 'ik') { gizmo.setMode('translate'); setIkEnd(limbOf(selected) || ikEnd || 'rightHand'); }
  else { gizmo.showX = gizmo.showY = gizmo.showZ = true; gizmo.setMode('rotate'); gizmo.setSpace($('spaceSel').value); if (selected) attachGizmo(); }
  updateSideUI(); updateSideTint();
  if (t !== 'arrow') arrowStart = null;
  tempDot.visible = false;
  setHint();
  if (prev !== t && (t === 'note' || t === 'arrow')) toast(t === 'note' ? '在身上点一下要标注的位置' : '先点箭头起点，再点终点（都要点在身上）');
}
function setHint() {
  const H = {
    rotate: (selected && invOn()) ? `转${sideNames(selected)[1]}：黄色部分会动，其余在空间里不动 · Tab 切回转${sideNames(selected)[0]} · 按住 Alt 临时反过来` : '点身体选关节 · 拖彩色圆环旋转 · 拖空白处转视角 · 右键平移 · 滚轮缩放 · Tab 转上身/下身',
    ik: ikEnd === 'torso' ? '拖胸背：沿蓝箭头上下拖即可顶背拱起或下沉夹背，支撑姿双手双脚自动贴地' : `拖手脚：拖箭头移动「${IK_NAME[ikEnd] || ''}」，肩肘/髋膝自动跟随；点手/脚或胸背切换`,
    move: '平移：拖箭头整体移动身体',
    note: '加标签：在身上点一下要标注的位置（Esc 取消）',
    arrow: arrowStart ? '加箭头：再点终点' : '加箭头：先点起点（Esc 取消）',
  };
  showHint(H[tool] || '');
}
let hintTimer = 0, hintLast = '';
function hintOff() { try { return localStorage.getItem('ps4-hint-off') === '1'; } catch (e) { return false; } }
function showHint(t, force) {
  const el = $('hint'); el.querySelector('.tx').textContent = t; el.classList.toggle('off', hintOff() || !t);
  if (hintOff() || !t || (t === hintLast && !force)) return; hintLast = t;
  el.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), 6000);
}
$('hint').querySelector('.hx').onclick = () => { try { localStorage.setItem('ps4-hint-off', '1'); } catch (e) { } $('hint').classList.add('off'); toast('已关闭操作提示；在「?」帮助里可以重新打开'); };
$('hint').addEventListener('pointerenter', () => clearTimeout(hintTimer));
$('hint').addEventListener('pointerleave', () => { hintTimer = setTimeout(() => $('hint').classList.remove('show'), 2500); });
document.querySelectorAll('#toolbar [data-tool]').forEach(b => b.onclick = () => setTool(tool === b.dataset.tool && (tool === 'note' || tool === 'arrow') ? 'rotate' : b.dataset.tool));
$('undo').onclick = undo; $('redo').onclick = redo; updateUndoBtns();
document.querySelectorAll('#sideTg [data-side]').forEach(b => b.onclick = () => { altFlip = false; setInv(b.dataset.side === 'parent'); });
$('resetOne').onclick = () => { if (!selected) return; poseOp(() => {
  bones[selected].quaternion.copy(base.q[selected]);
  if (selected === 'pelvis') bones.pelvis.position.copy(base.p);
  const side = handSideForJoint(selected);
  if (side) restoreHandPose({ ...handPose, [side]: 'open' });
}); if (limitsOn && romOverList().length) { romAfterLoad(); refreshUI(); } updateTimeline(); toast(`「${J[selected].name}」已复位`); };
$('resetAll').onclick = () => { pushUndo(); restoreHandPose(); applyBase(); romAfterLoad(); refreshUI(); updateTimeline(); scheduleAnalysis(true); toast(curFrame == null ? '已全部复位' : anim?.static ? `已复位到底版「${anim.short}」原样` : `已复位到第 ${curFrame} 帧原样`); };
const LIMBS = { leftArm: ['leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand'], rightArm: ['rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand'], leftLeg: ['leftThigh', 'leftShin', 'leftFoot'], rightLeg: ['rightThigh', 'rightShin', 'rightFoot'], trunk: ['spineLower', 'spineUpper', 'torso', 'neck', 'head'] };
const LIMB_NAME = { leftArm: '左臂', rightArm: '右臂', leftLeg: '左腿', rightLeg: '右腿', trunk: '躯干（腰到头）' };
const limbKey = id => Object.keys(LIMBS).find(k => LIMBS[k].includes(id)) || null;
$('copyLimb').onclick = () => { const k = limbKey(selected); if (!k) { toast('骨盆没有肢体可复制，选手臂、腿或躯干的关节'); return; } const hand = handPose[handSideForJoint(LIMBS[k].at(-1))]; localStorage.setItem('ps4-clip', JSON.stringify({ k, hand, q: Object.fromEntries(LIMBS[k].map(id => [id, bones[id].quaternion.toArray()])) })); toast(`已复制${LIMB_NAME[k]}的姿势；打开别的姿势后选同一肢体（或另一侧）点「粘贴肢体」`); };
$('pasteLimb').onclick = () => {
  let c; try { c = JSON.parse(localStorage.getItem('ps4-clip') || 'null'); } catch (e) { } if (!c) { toast('还没复制过肢体'); return; }
  const k = limbKey(selected) || c.k, same = k === c.k, okPair = same || (k.replace(/^(left|right)/, '') === c.k.replace(/^(left|right)/, '') && k !== 'trunk');
  if (!okPair) { toast(`剪贴板里是${LIMB_NAME[c.k]}，请先选中${LIMB_NAME[c.k]}或另一侧对应的关节`); return; }
  poseOp(() => { const done = []; for (const [id, q] of Object.entries(c.q)) { const t = same ? id : otherSide(id); if (!bones[t]) continue; if (same) bones[t].quaternion.fromArray(q); else bones[t].quaternion.set(q[0], -q[1], -q[2], q[3]); done.push(t); }
    const side = handSideForJoint(LIMBS[k].at(-1));
    if (side && isHandPreset(c.hand)) restoreHandPose({ ...handPose, [side]: c.hand });
    if (limitsOn) for (let k = 0; k < 2; k++) for (const t of done) { const cj = ROMJ.clampJoint(t, poseQ(), romTable, 'pose'); if (cj) romSetQ(t, cj.q); } });   // rom-r2：剪贴板来自超限姿势时按限位收回
  toast(same ? `已粘贴${LIMB_NAME[k]}` : `已把${LIMB_NAME[c.k]}镜像粘贴到${LIMB_NAME[k]}`);
};
$('copySide').onclick = () => { const o = otherSide(selected); if (!o) return; poseOp(() => {
  const q = bones[selected].quaternion; bones[o].quaternion.set(q.x, -q.y, -q.z, q.w);
  const side = handSideForJoint(o);
  if (side) restoreHandPose({ ...handPose, [side]: handPose[handSideForJoint(selected)] });
}); toast(`已把「${J[selected].name}」镜像复制到「${J[o].name}」`); };
$('limitToggle').onchange = e => setLimits(e.target.checked, { user: true });
/* rom-r2：开关 / 档位 / 联动 */
function romOverList() { return ROMJ.poseOver(poseQ(), romTable); }
function romClampAll() {   // 打开开关 / 「按生理限位收回」：先无损改写（肘膝侧弯转给肩髋扭转、手臂扭转链重分配），再夹剩余
  const r = ROMJ.clampPose(poseQ(), romTable);
  for (const id of r.changed) romSetQ(id, r.P[id]);
  for (const k in eulC) delete eulC[k]; romSnap(); return r;
}
const romTxt = o => `${J[o.id].s}${o.items.map(i => ROMJ.ITEM_NAME[i.k]).filter((v, i, a) => a.indexOf(v) === i).join('/')} ${o.worst.toFixed(0)}°`;
function setLimits(on, { user } = {}) {
  if (user && !ROM_FORCE_OFF) { romPref = on; lsSet('ps4-rom', on ? '1' : '0'); }
  if (on) {
    if (!limitsOn) { pushUndo(); limitsOn = true; romTemp = false; const r = romClampAll(); refreshUI(); updateTimeline(); scheduleAnalysis(true);
      if (r.before.length) toast(`已按${ROMJ.PROFILES[romProf]}限位收回 ${r.before.length} 个关节：${r.before.slice(0, 3).map(romTxt).join('、')}${r.before.length > 3 ? '…' : ''}${r.repaired.length ? '（扭转先挪到肩/髋，手脚位置不变）' : ''}`, { label: '撤销', fn: undo });
      else toast(romProf === 'guard' ? '防反折限位：开（拦住肘/膝反折与反人类角度，其余动作自由摆）' : `生理限位：开（${ROMJ.PROFILES[romProf]}档）`); }
  } else { limitsOn = false; romTemp = false; refreshUI(); toast('生理限位：关（完全自由摆；超限关节在人体图上标红点）'); }
  syncRomUI();
}
function romAfterLoad() {   // 底版/动画帧/预设/分享码/复位/撤销后：数据原样；偏好开且姿势超限 → 对这个姿势临时关
  const over = romOverList();
  if (romPref && over.length) { limitsOn = false; romTemp = true; } else { limitsOn = romPref; romTemp = false; }
  romSnap(); syncRomUI(over);
}
function syncRomUI(over) {
  $('limitToggle').checked = limitsOn;
  if ($('romProf')) $('romProf').value = romProf;
  if ($('romHamRow')) $('romHamRow').hidden = romProf === 'guard';
  const el = $('romNote'); if (!el || !bones.pelvis) return;
  over ??= limitsOn ? [] : romOverList();
  el.hidden = limitsOn || !over.length;
  if (!el.hidden) { el.querySelector('.tx').textContent = (romTemp ? `这个姿势有 ${over.length} 个关节超出「${ROMJ.PROFILES[romProf]}」范围（红点），限位已对它临时关闭，数据保持原样` : `限位已关 · ${over.length} 个关节超出「${ROMJ.PROFILES[romProf]}」范围（红点）`); el.title = over.map(romTxt).join('\n'); }
  const st = $('romState'); if (st) st.textContent = limitsOn ? (ROMJ.PROFILES[romProf] + '档') : romTemp ? '本姿势临时关' : '关';
}
function romMarks() {   // 人体图红点 + 3D 关节球变红：只在限位关着（含临时关）时显示超限关节
  if (!bones.pelvis || !JOINTS[0].btn) return;
  const bad = limitsOn ? new Set() : new Set(romOverList().map(o => o.id));
  for (const jj of JOINTS) { jj.btn.classList.toggle('over', bad.has(jj.id)); if (jj.marker && jj.id !== selected && (jj.marker.material === markerMat || jj.marker.material === markerOverMat)) jj.marker.material = bad.has(jj.id) ? markerOverMat : markerMat; }
  if (!limitsOn) syncRomUI();
}
function setRomTable({ prof = romProf, ham = romHam } = {}) {
  prof = ROM_PROFS.includes(prof) ? prof : 'guard';
  romProf = prof; romHam = ham; lsSet('ps4-rom-prof2', prof); lsSet('ps4-rom-ham', ham ? '1' : '0'); romTable = ROMJ.makeTable({ prof, ham }); romFramesDirty = true;
  if ($('romProf')) $('romProf').value = prof; if ($('romHam')) $('romHam').checked = ham;
  if ($('romHamRow')) $('romHamRow').hidden = prof === 'guard';
  const pname = ROMJ.PROFILES[prof];
  if (limitsOn) { const over = romOverList(); if (over.length) { pushUndo(); const r = romClampAll(); toast(`换成「${pname}」档：已收回 ${r.before.length} 个关节（可撤销）`, { label: '撤销', fn: undo }); } else toast(prof === 'guard' ? '已切到「防反折」档：只拦肘/膝反折与反人类角度' : `生理限位：「${pname}」档${ham ? '' : '，直腿屈髋不联动'}`); }
  else if (romTemp && !romOverList().length) { limitsOn = true; romTemp = false; toast(`切到「${pname}」档后姿势合规，限位已自动打开`); }
  else toast(`限位档位已切到「${pname}」`);
  refreshUI(); updateTimeline(); syncRomUI();
}
if ($('romProf')) { $('romProf').value = romProf; $('romProf').onchange = e => setRomTable({ prof: e.target.value }); }
if ($('romHam')) { $('romHam').checked = romHam; $('romHam').onchange = e => setRomTable({ ham: e.target.checked }); }
if ($('romHamRow')) $('romHamRow').hidden = romProf === 'guard';
if ($('romFix')) $('romFix').onclick = () => setLimits(true, { user: true });
$('limitToggle').checked = limitsOn;
const setMarkers = on => { for (const j of JOINTS) j.marker.visible = on; $('tgMarkers').classList.toggle('on', on); };
$('tgMarkers').onclick = () => setMarkers(!$('tgMarkers').classList.contains('on'));
$('snapSel').onchange = e => { snapDeg = +e.target.value; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); refreshUI(); toast(snapDeg ? `角度吸附 ${snapDeg}°` : '角度吸附：关'); };
$('spaceSel').onchange = () => { if (tool === 'rotate') attachGizmo(); };
$('pinSel').onchange = e => { pin = e.target.value; toast(pin ? `已固定「${PIN_NAME[pin]}」：转关节时它不动，身体绕它转` : '支撑点：不固定'); scheduleAnalysis(true); };
$('multiSupportToggle').onchange = e => setSupportEnabled(e.target.checked);
$('multiSupportChoices').onchange = e => {
  if (e.target.matches('input')) setSupportSelected([...$('multiSupportChoices').querySelectorAll('input:checked')].map(input => input.value));
};
$('autoGround').onchange = e => { autoGround = e.target.checked; if (autoGround && !multiSupportActive() && !isForefoot(pin)) { pushUndo(); groundNow(true); refreshUI(); } };
$('ikKeep').onchange = () => { };
function mirror(mode) {
  poseOp(() => {
    const m = q => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
    const snap = Object.fromEntries(JOINTS.map(j => [j.id, bones[j.id].quaternion.clone()]));
    for (const j of JOINTS) {
      const o = otherSide(j.id);
      if (mode === 'all') bones[j.id].quaternion.copy(m(snap[o || j.id]));
      else if (o && j.id.startsWith(mode === 'LR' ? 'right' : 'left')) bones[j.id].quaternion.copy(m(snap[o]));
    }
    restoreHandPose({ left: mode === 'LR' ? handPose.left : handPose.right, right: mode === 'RL' ? handPose.right : handPose.left });
    if (mode === 'all') {
      const p = bones.pelvis.position; p.x = 2 * pelvisRest.x - p.x;
      for (const n of notes) { const o = otherSide(n.bone); n.p.x = -n.p.x; if (o) moveNote(n, o); }
      for (const a of arrows) for (const k of ['a', 'z']) { a[k].p.x = -a[k].p.x; const o = otherSide(a[k].b); if (o) a[k].b = o; }
      const njc = {}; for (const [k, v] of Object.entries(jc)) njc[otherSide(k) || k] = v; jc = njc; renderJc();
    }
  });
  toast(mode === 'LR' ? '已把左侧镜像到右侧' : mode === 'RL' ? '已把右侧镜像到左侧' : '已左右互换');
}
$('mirrorLR').onclick = () => mirror('LR'); $('mirrorRL').onclick = () => mirror('RL'); $('mirrorAll').onclick = () => mirror('all');
$('groundBtn').onclick = () => { pushUndo(); const d = groundNow(); if (d != null && multiSupportActive()) rebaseSupport(); refreshUI(); toast(d == null ? '没算出最低点' : Math.abs(d) < 0.0005 ? '已经贴地' : `已贴地（身体${d > 0 ? '下移' : '上移'} ${Math.abs(d * 100).toFixed(1)} cm）`); };
document.querySelectorAll('#tabs [data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(t) { document.querySelectorAll('#tabs [data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === t)); for (const n of ['joint', 'anno', 'asset']) $('tab-' + n).hidden = n !== t; }

/* ---------- 采样：最低点、触地点、重心 ---------- */
let samples = [];   // [{mesh, idx:Int32Array, jid:Int8Array, rigid}]
function setupSampling() {
  const STRIDE = 3;
  for (const m of [...skinned, ...rigidPick]) {
    const P = m.geometry.attributes.position, pj = m.geometry.attributes.pickJ; const idx = [], jid = [];
    for (let i = 0; i < P.count; i += STRIDE) { idx.push(i); jid.push(pj ? pj.getX(i) : JIDX.head); }
    samples.push({ mesh: m, idx: Int32Array.from(idx), jid: Int8Array.from(jid), rigid: !m.isSkinnedMesh });
  }
}
const _v = new V3();
function sampleBody() {
  armContact?.update();
  for (const f of preSkin) try { f(); } catch (e) { }
  bones.pelvis.updateWorldMatrix(true, true);
  let n = 0; for (const s of samples) n += s.idx.length;
  const pos = new Float32Array(n * 3), jid = new Int8Array(n); let k = 0;
  for (const s of samples) {
    const m = s.mesh; if (!m.visible && !s.rigid) continue;
    if (!s.rigid) { m.skeleton.update(); }
    else m.updateWorldMatrix(true, false);
    for (let t = 0; t < s.idx.length; t++) {
      const i = s.idx[t];
      if (s.rigid) _v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
      else { m.getVertexPosition(i, _v); _v.applyMatrix4(m.matrixWorld); }
      pos[k * 3] = _v.x; pos[k * 3 + 1] = _v.y; pos[k * 3 + 2] = _v.z; jid[k] = s.jid[t]; k++;
    }
  }
  return { pos: pos.subarray(0, k * 3), jid: jid.subarray(0, k), n: k };
}
function groundNow(silent) {
  const S = sampleBody(); if (!S.n) return null;
  let minY = Infinity; for (let i = 0; i < S.n; i++) minY = Math.min(minY, S.pos[i * 3 + 1]);
  const P = bones.pelvis, w = P.getWorldPosition(new V3()); w.y -= minY; P.position.copy(P.parent.worldToLocal(w));
  if (!silent) scheduleAnalysis(true);
  return minY;
}
// 人体分段质量（de Leva 1996 男性，合计 1）：[名称, 质量比, 起点, 终点, 质心位置比例]
const SEGS = [['head', .0694, 'head', 'TIP:head', .5], ['trunk', .4346, 'neck', 'HIP', .55],
  ['lua', .0271, 'leftUpperArm', 'leftForearm', .577], ['rua', .0271, 'rightUpperArm', 'rightForearm', .577],
  ['lfa', .0162, 'leftForearm', 'leftHand', .457], ['rfa', .0162, 'rightForearm', 'rightHand', .457],
  ['lh', .0061, 'leftHand', 'TIP:leftHand', .8], ['rh', .0061, 'rightHand', 'TIP:rightHand', .8],
  ['lth', .1416, 'leftThigh', 'leftShin', .4095], ['rth', .1416, 'rightThigh', 'rightShin', .4095],
  ['lsh', .0433, 'leftShin', 'leftFoot', .4459], ['rsh', .0433, 'rightShin', 'rightFoot', .4459],
  ['lf', .0137, 'leftFoot', 'TIP:leftFoot', .6], ['rf', .0137, 'rightFoot', 'TIP:rightFoot', .6]];
function jointPts() {
  bones.pelvis.updateWorldMatrix(true, true);
  const P = {}; for (const j of JOINTS) P[j.id] = bones[j.id].getWorldPosition(new V3());
  for (const [id, t] of Object.entries(TIP)) P['TIP:' + id] = new V3(...t).applyMatrix4(bones[id].matrixWorld);
  P.HIP = P.leftThigh.clone().add(P.rightThigh).multiplyScalar(.5);
  return P;
}
function centerOfMass(P = jointPts()) { const c = new V3(); for (const [, m, a, b, t] of SEGS) c.addScaledVector(P[a].clone().lerp(P[b], t), m); return c; }
function hull2(pts) { // 单调链凸包，pts = [[x,z],…]
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (pts.length < 3) return pts;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
function distToSeg(p, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); }
function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
const CONTACT_H = 0.025;
let lastAnalysis = null;
function analyze() {
  const S = sampleBody(), P = jointPts(), com = centerOfMass(P);
  let minY = Infinity; for (let i = 0; i < S.n; i++) minY = Math.min(minY, S.pos[i * 3 + 1]);
  const pts = [], parts = new Set();
  if (minY < CONTACT_H) for (let i = 0; i < S.n; i++) if (S.pos[i * 3 + 1] < CONTACT_H) { pts.push([S.pos[i * 3], S.pos[i * 3 + 2]]); parts.add(S.jid[i]); }
  const hull = hull2(pts), c2 = [com.x, com.z];
  let inside = null, margin = null;
  if (hull.length >= 3) { inside = inPoly(c2, hull); let d = Infinity; for (let i = 0; i < hull.length; i++) d = Math.min(d, distToSeg(c2, hull[i], hull[(i + 1) % hull.length])); margin = inside ? d : -d; }
  else if (hull.length) { let d = Infinity; for (let i = 0; i < hull.length; i++) d = Math.min(d, distToSeg(c2, hull[i], hull[(i + 1) % hull.length])); inside = d < 0.01; margin = -d; }
  const ORDER = JOINTS.map(j => j.id); const partNames = [...parts].sort((a, b) => a - b).map(i => PART[ORDER[i]]).filter(Boolean);
  // 合并同一肢体的部位名（例如 右肘+右手 → 保留全部，但去重）
  lastAnalysis = { com: com.toArray().map(r4), minY: r4(minY), floating: minY >= CONTACT_H, hull, inside, margin, contacts: [...new Set(partNames)], angles: limbAngles(P) };
  return lastAnalysis;
}
let anTimer = 0, anLast = 0;
function scheduleAnalysis(now) {
  if (!ready && !now) return;
  clearTimeout(anTimer);
  const go = () => { anLast = performance.now(); try { analyze(); drawBalance(); updateHud(); drawGhost(); } catch (e) { console.error(e); } };
  if (now) anTimer = setTimeout(go, 0); else anTimer = setTimeout(go, performance.now() - anLast > 250 ? 30 : 160);
}
/* 重心/支撑面绘制 */
const balGroup = new THREE.Group(); helpers.add(balGroup);
const GREEN = 0x2fa24a, RED = 0xe0464b, AMBER = 0xe0a800;
const comBall = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshBasicMaterial({ color: GREEN, depthTest: false, transparent: true, opacity: .9 }));
comBall.renderOrder = 1001; balGroup.add(comBall);
const comRing = new THREE.Mesh(new THREE.RingGeometry(0.028, 0.045, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GREEN, depthTest: false, transparent: true, opacity: .9, side: THREE.DoubleSide }));
comRing.renderOrder = 1001; balGroup.add(comRing);
const comLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]), new THREE.LineDashedMaterial({ color: GREEN, dashSize: 0.03, gapSize: 0.02, depthTest: false, transparent: true }));
comLine.renderOrder = 1000; balGroup.add(comLine);
const hullLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: GREEN, depthTest: false, transparent: true, opacity: .95 }));
hullLine.renderOrder = 1000; balGroup.add(hullLine);
const hullFill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }));
hullFill.renderOrder = 2; balGroup.add(hullFill);
function drawBalance() {
  const a = lastAnalysis; if (!a) return;
  balGroup.visible = $('tgBalance').classList.contains('on');
  const col = a.floating ? AMBER : a.inside ? GREEN : RED;
  for (const m of [comBall, comRing, comLine, hullLine, hullFill]) m.material.color.setHex(col);
  const c = new V3(...a.com); comBall.position.copy(c); comRing.position.set(c.x, 0.003, c.z);
  comLine.geometry.setFromPoints([c, new V3(c.x, 0.003, c.z)]); comLine.computeLineDistances();
  if (a.hull.length >= 2) {
    hullLine.geometry.dispose(); hullLine.geometry = new THREE.BufferGeometry().setFromPoints(a.hull.map(([x, z]) => new V3(x, 0.004, z))); hullLine.visible = true;
    if (a.hull.length >= 3) { const sh = new THREE.Shape(a.hull.map(([x, z]) => new THREE.Vector2(x, -z))); const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); g.translate(0, 0.003, 0); hullFill.geometry.dispose(); hullFill.geometry = g; hullFill.visible = true; } else hullFill.visible = false;
  } else { hullLine.visible = false; hullFill.visible = false; }
}
$('tgBalance').onclick = () => { $('tgBalance').classList.toggle('on'); drawBalance(); updateHud(); };
$('tgHud').onclick = () => { $('tgHud').classList.toggle('on'); updateHud(); };
const _p3 = [new V3(), new V3(), new V3()];
function angP(P, a, b, c) { return _p3[0].subVectors(P[a], P[b]).angleTo(_p3[1].subVectors(P[c], P[b])) * D; }
function limbAngles(P = jointPts()) {
  return { leftElbow: angP(P, 'leftUpperArm', 'leftForearm', 'leftHand'), rightElbow: angP(P, 'rightUpperArm', 'rightForearm', 'rightHand'),
    leftKnee: angP(P, 'leftThigh', 'leftShin', 'leftFoot'), rightKnee: angP(P, 'rightThigh', 'rightShin', 'rightFoot'),
    leftHip: angP(P, 'torso', 'leftThigh', 'leftShin'), rightHip: angP(P, 'torso', 'rightThigh', 'rightShin'),
    leftShoulder: angP(P, 'leftThigh', 'leftUpperArm', 'leftForearm'), rightShoulder: angP(P, 'rightThigh', 'rightUpperArm', 'rightForearm'),
    trunkTilt: _p3[2].subVectors(P.neck, P.HIP).angleTo(new V3(0, 1, 0)) * D };
}
function updateHud() {
  const el = $('hud'), a = lastAnalysis; if (!a) return;
  const showH = $('tgHud').classList.contains('on'), showB = $('tgBalance').classList.contains('on');
  el.hidden = !showH && !showB; const r = x => Math.round(x), A = a.angles; let h = '';
  if (showB) {
    const st = a.floating ? `<i class="dot amber"></i>悬空：最低点离地 ${(a.minY * 100).toFixed(1)} cm`
      : a.inside ? `<i class="dot green"></i>重心在支撑面内 · 离边缘 ${(a.margin * 100).toFixed(1)} cm`
        : `<i class="dot red"></i>重心偏出支撑面 ${(-a.margin * 100).toFixed(1)} cm`;
    h += `<div class="hb">${st}</div>`;
    if (!a.floating) h += `<div class="muted">触地：${a.contacts.join('、') || '—'}${pin ? ` · 固定：${PIN_NAME[pin]}` : ''}</div>`;
  }
  if (showH) h += `<table title="关节夹角：180° = 伸直；肩 = 上臂与躯干侧线夹角（0° 贴身，180° 举过头）"><tr><th></th><th>肘</th><th>膝</th><th>髋</th><th>肩</th></tr><tr><td>左</td><td>${r(A.leftElbow)}°</td><td>${r(A.leftKnee)}°</td><td>${r(A.leftHip)}°</td><td>${r(A.leftShoulder)}°</td></tr><tr><td>右</td><td>${r(A.rightElbow)}°</td><td>${r(A.rightKnee)}°</td><td>${r(A.rightHip)}°</td><td>${r(A.rightShoulder)}°</td></tr></table><div class="muted small">180° = 伸直 · 躯干与竖直夹角 ${r(A.trunkTilt)}°</div>`;
  el.innerHTML = h;
}

/* ---------- 底版对照：细线画出底版原样骨架 ---------- */
const GHOST_SEG = [['pelvis', 'spineLower'], ['spineLower', 'spineUpper'], ['spineUpper', 'torso'], ['torso', 'neck'], ['neck', 'head'], ['head', 'TIP:head'], ['pelvis', 'leftThigh'], ['pelvis', 'rightThigh'],
  ...['left', 'right'].flatMap(s => [['torso', s + 'Scapula'], [s + 'Scapula', s + 'UpperArm'], [s + 'UpperArm', s + 'Forearm'], [s + 'Forearm', s + 'Hand'], [s + 'Hand', 'TIP:' + s + 'Hand'], [s + 'Thigh', s + 'Shin'], [s + 'Shin', s + 'Foot'], [s + 'Foot', 'TIP:' + s + 'Foot']])];
const ghost = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x7a5cff, depthTest: false, transparent: true, opacity: .85 }));
ghost.renderOrder = 996; ghost.frustumCulled = false; ghost.visible = false; scene.add(ghost);
function drawGhost() {
  if (!ghost.visible || !bones.pelvis) return;
  const save = JOINTS.map(j => bones[j.id].quaternion.clone()), pp = bones.pelvis.position.clone();
  applyBase({ preview: true }); const P = jointPts();
  JOINTS.forEach((j, i) => bones[j.id].quaternion.copy(save[i])); bones.pelvis.position.copy(pp); bones.pelvis.updateWorldMatrix(true, true);
  const arr = []; for (const [a, b] of GHOST_SEG) arr.push(P[a], P[b]); ghost.geometry.setFromPoints(arr);
}
$('tgGhost').onclick = () => { ghost.visible = !ghost.visible; $('tgGhost').classList.toggle('on', ghost.visible); drawGhost(); toast(ghost.visible ? '紫色细线 = 底版原样，方便看改了多少' : '已关闭底版对照'); };

/* ---------- 拖手脚（两骨解析 IK） ---------- */
const ikTarget = new THREE.Object3D(); scene.add(ikTarget);
const ikHandles = new THREE.Group(); ikHandles.visible = false; helpers.add(ikHandles);
const ikHandleMat = new THREE.MeshBasicMaterial({ color: 0x1fb57a, depthTest: false, transparent: true, opacity: .9 }), ikHandleSel = new THREE.MeshBasicMaterial({ color: 0xff7a1a, depthTest: false }), ikChestMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, depthTest: false, transparent: true, opacity: .92 });
for (const e of Object.keys(IKCH)) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), ikHandleMat); m.renderOrder = 1002; m.userData.ik = e; ikHandles.add(m); }
{ const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.044), ikChestMat); m.renderOrder = 1002; m.userData.ik = 'torso'; ikHandles.add(m); }
let ikEnd = null, ikEndQ0 = null, chestSnap = null;
function setIkEnd(e) {
  ikEnd = e;
  const inLimb = IKCH[e] ? IKCH[e].includes(selected) : (selected === e || (e === 'torso' && selected === 'spineUpper'));
  if (!inLimb) { selected = e; for (const j of JOINTS) j.marker.material = j.id === e ? markerSelMat : markerMat; buildSliders(); refreshUI(); }
  bones.pelvis.updateWorldMatrix(true, true); bones[e].getWorldPosition(ikTarget.position);
  if (e === 'torso') {
    bones.torso.getWorldQuaternion(ikTarget.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI));
    gizmo.setSpace('local'); gizmo.showX = false; gizmo.showY = false; gizmo.showZ = true;
  } else {
    ikTarget.quaternion.identity();
    gizmo.setSpace('world'); gizmo.showX = true; gizmo.showY = true; gizmo.showZ = true;
  }
  gizmo.attach(ikTarget);
  ikHandles.children.forEach(m => m.material = m.userData.ik === e ? ikHandleSel : (m.userData.ik === 'torso' ? ikChestMat : ikHandleMat));
  setHint(); updateSideUI();
}
function chestBegin() {
  bones.pelvis.updateWorldMatrix(true, true);
  const q0 = {}; for (const j of JOINTS) q0[j.id] = bones[j.id].quaternion.clone();
  const torsoPos0 = wp('torso'), torsoQ0 = wq('torso');
  // 局部 -Z 指向背部正外方向（俯卧撑/猫牛式里即竖直向上）
  const backAxis0 = new V3(0, 0, -1).applyQuaternion(torsoQ0).normalize();
  const pins = [], T0 = {}, Q0 = {};
  if (!supportEnabled) {
    const ys = { leftHand: wp('leftHand').y, rightHand: wp('rightHand').y, leftFoot: wp('leftFoot').y, rightFoot: wp('rightFoot').y };
    const minY = Math.min(ys.leftHand, ys.rightHand, ys.leftFoot, ys.rightFoot);
    const handsBelow = Math.min(ys.leftHand, ys.rightHand) < torsoPos0.y - 0.14;
    const feetBelow = Math.min(ys.leftFoot, ys.rightFoot) < wp('pelvis').y - 0.14;
    for (const e of ['leftHand', 'rightHand']) if (handsBelow && ys[e] < minY + 0.28) { pins.push(e); T0[e] = wp(e); Q0[e] = wq(e); }
    for (const e of ['leftFoot', 'rightFoot']) if (feetBelow && ys[e] < minY + 0.28) { pins.push(e); T0[e] = wp(e); Q0[e] = wq(e); }
  }
  const handsPinned = pins.some(e => e.endsWith('Hand')) || supportAnchors.some(a => a.id.endsWith('Hand'));
  chestSnap = { pelvisPos0: bones.pelvis.position.clone(), q0, torsoPos0, torsoQ0, backAxis0, pins, T0, Q0, handsPinned };
}
function mulLocalDeg(id, dx, dy, dz) {
  const b = bones[id]; if (!b) return;
  b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dx * R, dy * R, dz * R, 'XYZ'))).normalize();
  if (limitsOn) applyLimit(id, { quiet: true });
}
function solveLimbIK(end, T, endQ0, { forceKeep = false, quiet = false } = {}) {
  const [u, m, e] = IKCH[end];
  bones.pelvis.updateWorldMatrix(true, true);
  const A = wp(u), a = A.distanceTo(wp(m)), b = wp(m).distanceTo(wp(e));
  const d = THREE.MathUtils.clamp(A.distanceTo(T), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const want = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  for (let it = 0; it < 4; it++) {
    const B = wp(m), C = wp(e), cur = _p3[0].subVectors(A, B).angleTo(_p3[1].subVectors(C, B));
    const diff = cur - want; if (Math.abs(diff) < 1e-4) break;
    const ax = new V3(...FLEX_AX[m]).applyQuaternion(wq(m)).normalize();
    setWorldQ(m, new THREE.Quaternion().setFromAxisAngle(ax, diff).multiply(wq(m)));
  }
  const C1 = wp(e); const sw = new THREE.Quaternion().setFromUnitVectors(C1.sub(A).normalize(), T.clone().sub(A).normalize());
  setWorldQ(u, sw.multiply(wq(u)));
  const prevQ0 = ikEndQ0; ikEndQ0 = endQ0;
  const keep = !!endQ0 && (forceKeep || $('ikKeep').checked);
  if (limitsOn) romIK(end, T, keep, quiet);
  if (keep) setWorldQ(e, endQ0.clone());
  if (limitsOn) applyLimit(e, { quiet: true });
  ikEndQ0 = prevQ0;
}
function applyChestDelta(uRaw) {
  if (!chestSnap) chestBegin();
  const S = chestSnap;
  const u = THREE.MathUtils.clamp(uRaw, -1.0, 1.0);
  bones.pelvis.position.copy(S.pelvisPos0);
  for (const j of JOINTS) bones[j.id].quaternion.copy(S.q0[j.id]);
  const pos = u >= 0;
  // 顶背：停在 corrP 最顺滑的 ±25° 甜点区 + 柔和三段脊柱圆弧（零胸前剪切折痕、零领口拉扯）；沉胸：保留清晰下沉夹背感
  if (S.handsPinned) {
    bones.pelvis.position.addScaledVector(S.backAxis0, (pos ? 0.022 : 0.028) * u * 0.7);
    mulLocalDeg('pelvis', (pos ? -10 : -5) * u, 0, 0);
    mulLocalDeg('spineLower', (pos ? 5 : 2) * u, 0, 0);
    mulLocalDeg('spineUpper', (pos ? 9 : 4) * u, 0, 0);
    mulLocalDeg('torso', (pos ? 10 : 5) * u, 0, 0);
    mulLocalDeg('neck', (pos ? -7 : -3) * u, 0, 0);
    mulLocalDeg('leftScapula', 0, (pos ? -25 : -24) * u, 0);
    mulLocalDeg('rightScapula', 0, (pos ? 25 : 24) * u, 0);
  } else {
    mulLocalDeg('pelvis', (pos ? -3 : -2) * u, 0, 0);
    mulLocalDeg('spineLower', (pos ? 5 : 3) * u, 0, 0);
    mulLocalDeg('spineUpper', (pos ? 10 : 6) * u, 0, 0);
    mulLocalDeg('torso', (pos ? 11 : 8) * u, 0, 0);
    mulLocalDeg('neck', (pos ? -6 : -4) * u, 0, 0);
    mulLocalDeg('leftScapula', 0, (pos ? -25 : -24) * u, 0);
    mulLocalDeg('rightScapula', 0, (pos ? 25 : 24) * u, 0);
  }
  window.__jointFix?.update?.();
  bones.pelvis.updateWorldMatrix(true, true);
  if (S.pins.length) {
    // 2 轮松弛投影：双肩向前推/向后收后，用 IK 把贴地手脚钉回原位，同时让平直的躯干顺势整体抬高或下沉
    for (let pass = 0; pass < 2; pass++) {
      for (const e of S.pins) solveLimbIK(e, S.T0[e], S.Q0[e]);
      bones.pelvis.updateWorldMatrix(true, true);
      const corr = new V3(); let cnt = 0;
      for (const e of S.pins) {
        const w = e.endsWith('Hand') ? 2.0 : 1.0;
        corr.addScaledVector(S.T0[e].clone().sub(wp(e)), w); cnt += w;
      }
      if (cnt > 0 && corr.lengthSq() > 1e-7) {
        bones.pelvis.position.addScaledVector(corr, 1 / cnt);
        bones.pelvis.updateWorldMatrix(true, true);
      } else break;
    }
    for (const e of S.pins) solveLimbIK(e, S.T0[e], S.Q0[e]);
  }
  if (pin || multiSupportActive()) pinFix(null);
}
function ikBegin() { if (ikEnd === 'torso') { chestBegin(); ikEndQ0 = null; } else { chestSnap = null; ikEndQ0 = bones[ikEnd].getWorldQuaternion(new THREE.Quaternion()); } }
const wq = id => bones[id].getWorldQuaternion(new THREE.Quaternion());
const wp = id => bones[id].getWorldPosition(new V3());
function setWorldQ(id, q) { const pq = bones[id].parent.getWorldQuaternion(new THREE.Quaternion()); bones[id].quaternion.copy(pq.invert().multiply(q)).normalize(); bones[id].updateWorldMatrix(false, true); }
function solveIK(end, T) {
  if (end === 'torso') {
    if (!chestSnap) chestBegin();
    const dist = T.clone().sub(chestSnap.torsoPos0).dot(chestSnap.backAxis0);
    applyChestDelta(dist / 0.16);
    return;
  }
  const [u, m, e] = IKCH[end];
  bones.pelvis.updateWorldMatrix(true, true);
  const A = wp(u), a = A.distanceTo(wp(m)), b = wp(m).distanceTo(wp(e));
  const d = THREE.MathUtils.clamp(A.distanceTo(T), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const want = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  for (let it = 0; it < 4; it++) {  // 中间关节沿解剖屈曲轴转，直到肩-腕（髋-踝）距离合适
    const B = wp(m), C = wp(e), cur = _p3[0].subVectors(A, B).angleTo(_p3[1].subVectors(C, B));
    const diff = cur - want; if (Math.abs(diff) < 1e-4) break;
    const ax = new V3(...FLEX_AX[m]).applyQuaternion(wq(m)).normalize();
    setWorldQ(m, new THREE.Quaternion().setFromAxisAngle(ax, diff).multiply(wq(m)));
  }
  const C1 = wp(e); const sw = new THREE.Quaternion().setFromUnitVectors(C1.sub(A).normalize(), T.clone().sub(A).normalize());
  setWorldQ(u, sw.multiply(wq(u)));
  if (limitsOn) romIK(end, T);
  if ($('ikKeep').checked && ikEndQ0) { setWorldQ(e, ikEndQ0.clone()); if (limitsOn) applyLimit(e); } else if (limitsOn) applyLimit(e);
  pinFix();
}
/* rom-r2：IK 解完若肩/髋、肘/膝超限——① 绕「肩→目标」轴转肘（swivel，手仍在目标上）找合规解（离当前最近）；
 * ② 找不到就夹肩肘后再解一次两骨 IK（中间关节屈角 + 上臂摆向，再夹），最多 3 轮（够不到就停在最近点）。 */
function romIK(end, T, keep = $('ikKeep').checked && ikEndQ0, quiet = false) {
  const [u, m, e] = IKCH[end];
  const over = () => { bones.pelvis.updateWorldMatrix(true, true); let hq = null; if (keep) { hq = bones[e].quaternion.clone(); setWorldQ(e, ikEndQ0.clone()); }
    const P = poseQ(); const o = ROMJ.measureJoint(u, P, romTable).worst + ROMJ.measureJoint(m, P, romTable).worst + (keep ? ROMJ.measureJoint(e, P, romTable).worst : 0); if (hq) bones[e].quaternion.copy(hq); return o; };
  let o0 = over(); if (o0 <= ROMJ.TOL) return;
  bones.pelvis.updateWorldMatrix(true, true);
  const A = wp(u), ax = T.clone().sub(A); if (ax.lengthSq() > 1e-10) {
    ax.normalize(); const W0 = wq(u); let best = 0, bo = o0;
    for (let k = 1; k <= 36 && bo > ROMJ.TOL; k++) for (const s of [k * 5, -k * 5]) { setWorldQ(u, new THREE.Quaternion().setFromAxisAngle(ax, s * R).multiply(W0)); const o = over(); if (o < bo - 1e-6) { bo = o; best = s; if (o <= ROMJ.TOL) break; } }
    setWorldQ(u, new THREE.Quaternion().setFromAxisAngle(ax, best * R).multiply(W0));
    if (bo <= ROMJ.TOL) { romLast[u] = bones[u].quaternion.clone(); return; }
  }
  for (let it = 0; it < 3; it++) {
    applyLimit(m, { quiet: true }); applyLimit(u, { quiet: true }); if (over() <= ROMJ.TOL) break;
    bones.pelvis.updateWorldMatrix(true, true);
    const A2 = wp(u), C2 = wp(e); const s2 = new THREE.Quaternion().setFromUnitVectors(C2.sub(A2).normalize(), T.clone().sub(A2).normalize()); setWorldQ(u, s2.multiply(wq(u)));
  }
  const cu = applyLimit(u, { quiet: true }), cm = applyLimit(m, { quiet: true });
  if ((cu || cm) && !quiet) romNotify(cm ? m : u, [{ k: 'ik', lim: null }]);
}

/* ---------- GPU 拾取（悬停与点选） ---------- */
const pickMat = new THREE.ShaderMaterial({
  vertexShader: `attribute float pickJ; varying float vJ;
#include <common>
#include <skinning_pars_vertex>
void main(){ vJ = pickJ;
#include <skinbase_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
}`,
  fragmentShader: `varying float vJ; void main(){ gl_FragColor = vec4((floor(vJ + 0.5) + 1.0) / 255.0, 0.0, 0.0, 1.0); }`,
});
const pickRT = new THREE.WebGLRenderTarget(1, 1), pickBuf = new Uint8Array(4);
function setupPicking() {
  for (const m of skinned) {
    const g = m.geometry, Sk = g.attributes.skinIndex, Sw = g.attributes.skinWeight, arr = new Float32Array(Sk.count);
    const boneJoints = m.skeleton.bones.map(b => {
      let id = jointOf(b.name);
      if (wardrobe) for (let parent = b.parent; !id && parent?.isBone; parent = parent.parent) id = jointOf(parent.name);
      return JIDX[id] ?? 0;
    });
    for (let i = 0; i < Sk.count; i++) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = Sw.getComponent(i, k); if (w > bw) { bw = w; bi = Sk.getComponent(i, k); } } arr[i] = boneJoints[bi] ?? 0; }
    g.setAttribute('pickJ', new THREE.BufferAttribute(arr, 1)); pickSet.add(m);
  }
  bones.head.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.__outline && !o.userData.helper && o.geometry?.attributes?.position) { const n = o.geometry.attributes.position.count; o.geometry.setAttribute('pickJ', new THREE.BufferAttribute(new Float32Array(n).fill(JIDX.head), 1)); pickSet.add(o); rigidPick.push(o); } });
}
function gpuPick(cx, cy) {
  const r = renderer.domElement.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
  if (x < 0 || y < 0 || x >= r.width || y >= r.height) return null;
  const hidden = []; scene.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.visible && !pickSet.has(o)) { o.visible = false; hidden.push(o); } });
  const bg = scene.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  scene.background = null; scene.overrideMaterial = pickMat; camera.setViewOffset(r.width, r.height, x, y, 1, 1);
  renderer.setRenderTarget(pickRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
  camera.clearViewOffset(); scene.overrideMaterial = null; scene.background = bg; renderer.setClearColor(cc, ca);
  for (const o of hidden) o.visible = true;
  renderer.readRenderTargetPixels(pickRT, 0, 0, 1, 1, pickBuf);
  return pickBuf[3] && pickBuf[0] ? JOINTS[pickBuf[0] - 1]?.id || null : null;
}
const hl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .28, depthTest: false }));
hl.renderOrder = 997; hl.visible = false; helpers.add(hl);
let hoverJ = null;
function segOf(id) { const a = wp(id), b = CHILD[id] ? wp(CHILD[id]) : TIP[id] ? new V3(...TIP[id]).applyMatrix4(bones[id].matrixWorld) : a.clone().add(new V3(0, 0.08, 0)); return [a, b]; }
function updateHl() {
  if (!hoverJ || !bones[hoverJ]) { hl.visible = false; return; }
  const [a, b] = segOf(hoverJ), d = b.clone().sub(a), L = Math.max(d.length(), 0.05);
  hl.position.copy(a).addScaledVector(d, .5); hl.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); hl.scale.set(hoverJ === 'pelvis' || hoverJ.startsWith('spine') || hoverJ === 'torso' ? 0.11 : 0.045, L, hoverJ === 'pelvis' || hoverJ.startsWith('spine') || hoverJ === 'torso' ? 0.11 : 0.045); hl.visible = true;
}

/* ---------- 指针：点选 / 悬停 / 标注 / 照片拖动 ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downXY = null, hoverPending = null, refDrag = null;
const cvs = renderer.domElement;
cvs.addEventListener('pointerdown', e => {
  downXY = [e.clientX, e.clientY];
  if (refMoving && ref) { refDrag = { x: e.clientX, y: e.clientY, ox: ref.x, oy: ref.y }; orbit.enabled = false; cvs.setPointerCapture(e.pointerId); }
});
cvs.addEventListener('pointermove', e => {
  if (refDrag) { const r = stage.getBoundingClientRect(); ref.x = refDrag.ox + (e.clientX - refDrag.x) / r.width; ref.y = refDrag.oy + (e.clientY - refDrag.y) / r.height; layoutRef(); return; }
  if (e.buttons || gizmo.dragging || !ready || e.pointerType === 'touch') { if (hoverJ) { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; } return; }
  if (hoverPending) { hoverPending = [e.clientX, e.clientY]; return; }
  hoverPending = [e.clientX, e.clientY];
  setTimeout(() => { const [x, y] = hoverPending; hoverPending = null; doHover(x, y); }, 50);
});
cvs.addEventListener('pointerleave', () => { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; });
function doHover(x, y) {
  if (gizmo.axis) { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; return; }
  let id = null;
  ndcFrom(x, y); ray.setFromCamera(ndc, camera);
  if (tool === 'ik' && ikHandles.visible) { const h = ray.intersectObjects(ikHandles.children, false); if (h.length) id = h[0].object.userData.ik; }
  if (!id) id = gpuPick(x, y);
  hoverJ = id; const tip = $('hoverTip');
  if (id) { const r = stage.getBoundingClientRect(); tip.hidden = false; tip.textContent = (tool === 'ik' && limbOf(id) ? '拖：' + IK_NAME[limbOf(id)] : J[id].name) + (jc[id] ? ' · 有备注' : ''); tip.style.left = (x - r.left + 14) + 'px'; tip.style.top = (y - r.top + 10) + 'px'; }
  else tip.hidden = true;
  cvs.style.cursor = id ? 'pointer' : (tool === 'note' || tool === 'arrow') ? 'crosshair' : '';
}
function ndcFrom(x, y) { const r = cvs.getBoundingClientRect(); ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); }
cvs.addEventListener('pointerup', e => {
  if (refDrag) { refDrag = null; orbit.enabled = true; emit('change'); return; }
  if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5 || gizmo.dragging || !ready) return;
  if (gizmo.axis && tool !== 'note' && tool !== 'arrow') return;
  ndcFrom(e.clientX, e.clientY); ray.setFromCamera(ndc, camera);
  if (tool === 'note' || tool === 'arrow') {
    const visibleSkin = wardrobe ? skinned.filter(m => m.visible) : skinned;
    for (const m of visibleSkin) m.computeBoundingSphere();
    const hits = ray.intersectObjects([...visibleSkin, ...rigidPick], false); if (!hits.length) { toast('要点在身体上'); return; }
    const pt = hits[0].point, id = nearestJoint(pt), local = bones[id].worldToLocal(pt.clone());
    if (tool === 'note') {
      openModal('添加标签', `钉在「${J[id].name}」上，会跟着关节一起动。`, '', '例如：这里肘应该微弯', text => {
        text = text.trim(); if (!text) return;
        pushUndo(); addNote(id, local, text); setTool('rotate'); showTab('anno'); emit('change');
      });
    } else if (!arrowStart) { arrowStart = { b: id, p: local }; tempDot.position.copy(pt); tempDot.visible = true; setHint(); }
    else {
      const st = arrowStart; arrowStart = null; tempDot.visible = false;
      openModal('箭头说明（可不填）', `从「${J[st.b].name}」指向「${J[id].name}」。`, '', '例如：膝盖往这边收', text => {
        pushUndo(); addArrow(st.b, st.p, id, local, text.trim()); setTool('rotate'); showTab('anno'); emit('change');
      }, [], () => { setHint(); });
    }
    return;
  }
  if (tool === 'ik') { const h = ray.intersectObjects(ikHandles.children, false); if (h.length) { setIkEnd(h[0].object.userData.ik); return; } }
  if ($('tgMarkers').classList.contains('on')) { const hm = ray.intersectObjects(JOINTS.map(j => j.marker), false); if (hm.length) { select(hm[0].object.userData.joint); return; } }
  const id = gpuPick(e.clientX, e.clientY); if (id) select(id);
});
const _a = new V3(), _b = new V3(), _l = new THREE.Line3(), _c = new V3();
function nearestJoint(pt) {
  let best = null, bd = 1e9;
  for (const j of JOINTS) {
    bones[j.id].getWorldPosition(_a);
    if (CHILD[j.id]) bones[CHILD[j.id]].getWorldPosition(_b); else _b.copy(new V3(...TIP[j.id])).applyMatrix4(bones[j.id].matrixWorld);
    _l.set(_a, _b); _l.closestPointToPoint(pt, true, _c);
    let d = _c.distanceTo(pt); if (j.id.includes('Scapula') || j.id === 'pelvis') d += 0.03;
    if (d < bd) { bd = d; best = j.id; }
  }
  return best;
}

/* ---------- 标注：标签、箭头、关节备注 ---------- */
let arrowStart = null;
const tempDot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe0464b, depthTest: false })); tempDot.renderOrder = 1003; tempDot.visible = false; helpers.add(tempDot);
const noteDotGeo = new THREE.SphereGeometry(0.012, 10, 8), noteDotMat = new THREE.MeshBasicMaterial({ color: 0xe0a800, depthTest: false });
let annoOn = true;
function addNote(bone, p, text) {
  const el = document.createElement('div'); el.className = 'note-label';
  const obj = new CSS2DObject(el); obj.position.copy(p); bones[bone].add(obj);
  const dot = new THREE.Mesh(noteDotGeo, noteDotMat); dot.renderOrder = 998; dot.position.copy(p); dot.userData.anno = true; bones[bone].add(dot);
  notes.push({ bone, p, text, obj, el, dot }); renderNotes();
}
function moveNote(n, bone) { bones[bone].add(n.obj); bones[bone].add(n.dot); n.bone = bone; n.obj.position.copy(n.p); n.dot.position.copy(n.p); }
function dropNote(n) { n.obj.removeFromParent(); n.dot.removeFromParent(); n.el.remove(); }
function clearNotes() { for (const n of notes) dropNote(n); notes.length = 0; renderNotes(); }
const arrowHeadMat = new THREE.MeshBasicMaterial({ color: 0xe0464b, depthTest: false });
const arrowHeadGeo = new THREE.ConeGeometry(0.022, 0.06, 14).translate(0, -0.03, 0), arrowShaftGeo = new THREE.CylinderGeometry(0.0065, 0.0065, 1, 10).translate(0, 0.5, 0);
function addArrow(ab, ap, zb, zp, t) {
  const line = new THREE.Mesh(arrowShaftGeo, arrowHeadMat); line.renderOrder = 998; line.frustumCulled = false; line.userData.anno = true;
  const head = new THREE.Mesh(arrowHeadGeo, arrowHeadMat); head.renderOrder = 998; head.userData.anno = true;
  scene.add(line); scene.add(head);
  const el = document.createElement('div'); el.className = 'note-label arrow-label'; const obj = new CSS2DObject(el); bones[ab].add(obj); obj.position.copy(ap);
  arrows.push({ a: { b: ab, p: ap }, z: { b: zb, p: zp }, t: t || '', line, head, obj, el }); renderNotes(); updateArrows();
}
function dropArrow(a) { a.line.removeFromParent(); a.head.removeFromParent(); a.obj.removeFromParent(); a.el.remove(); }
function clearArrows() { for (const a of arrows) dropArrow(a); arrows.length = 0; renderNotes(); }
function arrowEnds(a) { bones.pelvis.updateWorldMatrix(true, true); return [a.a.p.clone().applyMatrix4(bones[a.a.b].matrixWorld), a.z.p.clone().applyMatrix4(bones[a.z.b].matrixWorld)]; }
function updateArrows() {
  for (const a of arrows) {
    const [s, t] = arrowEnds(a), dv = t.clone().sub(s), L = Math.max(dv.length() - 0.05, 0.001), qd = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dv.clone().normalize());
    a.line.position.copy(s); a.line.quaternion.copy(qd); a.line.scale.set(1, L, 1);
    a.head.position.copy(t); a.head.quaternion.copy(qd);
    a.line.visible = a.head.visible = annoOn; a.obj.visible = annoOn && !!a.t;
  }
}
function editText(title, cur, cb) { openModal(title, '', cur, '', t => { cb(t.trim()); }); }
function renderNotes() {
  const ol = $('noteList'); ol.innerHTML = '';
  notes.forEach((n, i) => {
    n.obj.position.copy(n.p); n.dot.position.copy(n.p); n.obj.visible = n.dot.visible = annoOn;
    n.el.innerHTML = `<i>${i + 1}</i>`; n.el.append(n.text);
    const li = document.createElement('li'); const tx = document.createElement('span'); tx.className = 'tx'; tx.textContent = n.text; tx.title = '点击修改'; li.append(tx);
    tx.onclick = () => editText('修改标签', n.text, t => { if (!t || t === n.text) return; pushUndo(); n.text = t; renderNotes(); emit('change'); });
    const s = document.createElement('span'); s.className = 'muted small'; s.textContent = ` ${J[n.bone]?.name || n.bone}`; li.append(s);
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '删除';
    del.onclick = () => { pushUndo(); dropNote(n); notes.splice(i, 1); renderNotes(); emit('change'); };
    li.append(del); ol.appendChild(li);
  });
  if (!notes.length) ol.innerHTML = '<li class="empty muted small">还没有标签。点上面「加标签」（N）后在身上点一下。</li>';
  const al = $('arrowList'); al.innerHTML = '';
  arrows.forEach((a, i) => {
    a.el.innerHTML = `<i>➚</i>`; a.el.append(a.t);
    const li = document.createElement('li'); const tx = document.createElement('span'); tx.className = 'tx'; tx.textContent = a.t || '（无文字）'; tx.title = '点击修改'; li.append(tx);
    tx.onclick = () => editText('修改箭头说明', a.t, t => { if (t === a.t) return; pushUndo(); a.t = t; renderNotes(); updateArrows(); emit('change'); });
    const s = document.createElement('span'); s.className = 'muted small'; s.textContent = ` ${J[a.a.b]?.s} → ${J[a.z.b]?.s}`; li.append(s);
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '删除';
    del.onclick = () => { pushUndo(); dropArrow(a); arrows.splice(i, 1); renderNotes(); emit('change'); };
    li.append(del); al.appendChild(li);
  });
  if (!arrows.length) al.innerHTML = '<li class="empty muted small">还没有箭头。点上面「加箭头」（A），先点起点再点终点。</li>';
  updateAnnoCount();
}
function renderJc() {
  const ul = $('jcList'); ul.innerHTML = '';
  for (const j of JOINTS) if (jc[j.id]) {
    const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = j.name + '：'; li.append(b);
    const tx = document.createElement('span'); tx.className = 'tx'; tx.textContent = jc[j.id]; tx.title = '点击选中这个关节'; tx.onclick = () => { select(j.id); showTab('joint'); $('jointNote').focus(); }; li.append(tx);
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '删除'; del.onclick = () => { pushUndo(); delete jc[j.id]; renderJc(); refreshUI(); }; li.append(del);
    ul.appendChild(li);
  }
  if (!ul.children.length) ul.innerHTML = '<li class="empty muted small">选中关节后，在「关节」页下方写备注。</li>';
  updateAnnoCount();
}
function updateAnnoCount() { const n = notes.length + arrows.length + Object.keys(jc).length; $('annoCount').textContent = n ? n : ''; }
function setAnno(on) { annoOn = on; $('tgAnno').classList.toggle('on', on); renderNotes(); updateArrows(); }
$('tgAnno').onclick = () => setAnno(!annoOn);
$('addNoteBtn').onclick = () => setTool('note'); $('addArrowBtn').onclick = () => setTool('arrow');

/* ---------- 参考照片 ---------- */
let ref = null, refMoving = false;   // {src, op, s, x, y, flip, behind}
const refImg = $('refImg');
function setRef(r, { silent } = {}) {
  ref = r; refMoving = false; $('refMove').classList.remove('on');
  if (!r) { refImg.hidden = true; refImg.removeAttribute('src'); $('refPanel').hidden = true; $('refBtn').classList.remove('on'); applyRefLayer(); if (!silent) emit('change'); return; }
  refImg.src = r.src; refImg.hidden = false; $('refBtn').classList.add('on'); layoutRef(); applyRefLayer(); if (!silent) emit('change');
}
function layoutRef() {
  if (!ref) return; const r = stage.getBoundingClientRect(), iw = refImg.naturalWidth || 1, ih = refImg.naturalHeight || 1;
  const fit = Math.min(r.width / iw, r.height / ih) * ref.s, w = iw * fit, h = ih * fit;
  Object.assign(refImg.style, { width: w + 'px', height: h + 'px', left: (r.width / 2 - w / 2 + ref.x * r.width) + 'px', top: (r.height / 2 - h / 2 + ref.y * r.height) + 'px', opacity: ref.op, transform: ref.flip ? 'scaleX(-1)' : '' });
  $('refOp').value = ref.op; $('refScale').value = ref.s;
  $('refBehind').textContent = ref.behind ? '盖到上面' : '放到后面'; $('refFlip').classList.toggle('on', !!ref.flip);
}
refImg.onload = layoutRef;
function applyRefLayer() {
  const behind = !!(ref && ref.behind);
  refImg.classList.toggle('behind', behind);
  scene.background = null;   // v4r3：画面底色由 CSS 渐变画（随主题），照片在后面时同样透出
  stage.classList.toggle('ref-behind', behind);
}
let sceneBg = 0xe9ecf1;
async function loadRefFile(file) {
  if (!file || !file.type.startsWith('image/')) { toast('请选一张图片'); return; }
  const url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode();
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const src = c.toDataURL('image/jpeg', 0.85);
  setRef({ src, op: ref?.op ?? 0.5, s: 1, x: 0, y: 0, flip: false, behind: ref?.behind ?? false, name: file.name || '' });
  $('refPanel').hidden = false; toast('已放上参考照片：可调透明度、缩放，或放到模型后面');
}
$('refBtn').onclick = () => { if (!ref) $('refFile').click(); else $('refPanel').hidden = !$('refPanel').hidden; };
$('refReplace').onclick = () => $('refFile').click();
$('refFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadRefFile(f); };
$('refClose').onclick = () => { $('refPanel').hidden = true; refMoving = false; $('refMove').classList.remove('on'); };
$('refOp').oninput = e => { ref.op = +e.target.value; layoutRef(); }; $('refOp').onchange = () => emit('change');
$('refScale').oninput = e => { ref.s = +e.target.value; layoutRef(); }; $('refScale').onchange = () => emit('change');
$('refBehind').onclick = () => { ref.behind = !ref.behind; layoutRef(); applyRefLayer(); emit('change'); };
$('refFlip').onclick = () => { ref.flip = !ref.flip; layoutRef(); emit('change'); };
$('refMove').onclick = () => { refMoving = !refMoving; $('refMove').classList.toggle('on', refMoving); toast(refMoving ? '在画面上拖动照片；再点一次「拖动照片」结束' : '照片位置已固定'); };
$('refReset').onclick = () => { Object.assign(ref, { s: 1, x: 0, y: 0 }); layoutRef(); emit('change'); };
$('refRemove').onclick = () => { setRef(null); toast('已移除参考照片'); };
new ResizeObserver(layoutRef).observe(stage);
stage.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); $('dropMask').hidden = false; } });
stage.addEventListener('dragleave', e => { if (e.target === $('dropMask')) $('dropMask').hidden = true; });
stage.addEventListener('drop', e => { e.preventDefault(); $('dropMask').hidden = true; const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) loadRefFile(f); });
addEventListener('paste', e => { if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return; const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (it) { e.preventDefault(); loadRefFile(it.getAsFile()); } });

/* ---------- 视角 ---------- */
const VIEW_DIR = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0.0001], q34: [-0.62, 0.42, 0.66] };
const VIEW_NAME = { front: '正面', back: '背面', left: '左侧', right: '右侧', top: '俯视', q34: '3/4', video: '视频机位' };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => fitView(b.dataset.view));
function bodyBox() {
  const P = jointPts(), box = new THREE.Box3(); for (const v of Object.values(P)) box.expandByPoint(v);
  box.min.y = Math.min(box.min.y, 0); return box.expandByScalar(0.12);
}
function fitParams(dirV, aspect, fov, isOrtho) {   // 按身体包围盒算取景：返回 {target, dist, hh}
  const box = bodyBox(), c = box.getCenter(new V3()), dir = dirV.clone().normalize();
  const up = Math.abs(dir.y) > 0.99 ? new V3(0, 0, -1) : new V3(0, 1, 0), right = new V3().crossVectors(up, dir).normalize(), up2 = new V3().crossVectors(dir, right);
  // 按关节点（含手脚尖）投影到画面平面求范围，再加身体厚度 0.13 m；比用包围盒的 8 个角更贴（斜视角不会太远）
  const P = jointPts(), pts = Object.values(P); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ez = 0;
  for (const v of pts) { const d = v.clone().sub(c); const a = d.dot(right), b2 = d.dot(up2); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b2); y1 = Math.max(y1, b2); ez = Math.max(ez, Math.abs(d.dot(dir))); }
  const PAD = 0.13; x0 -= PAD; x1 += PAD; y0 -= PAD; y1 += PAD;
  c.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up2, (y0 + y1) / 2);
  const ex = (x1 - x0) / 2, ey = (y1 - y0) / 2; ez += PAD;
  const hh = Math.max(ey, ex / aspect) * 1.08;
  const dist = isOrtho ? 6 : hh / Math.tan(fov * R / 2) + ez * 0.6;
  return { target: c, dist, hh, up };
}
let curView = 'video';
function fitView(v, { animate } = {}) {
  curView = v || curView;
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === curView));
  if (curView === 'video') {
    if (anim?.cams?.v0 && curFrame != null) { setCam(anim.cams.v0); return; }
    curView = 'q34';
  }
  const dir = new V3(...VIEW_DIR[curView]);
  const f = fitParams(dir, persp.aspect || 1, persp.fov, camera === ortho);
  orbit.target.copy(f.target);
  persp.position.copy(f.target).addScaledVector(dir.clone().normalize(), camera === ortho ? f.hh / Math.tan(persp.fov * R / 2) : f.dist);
  persp.up.set(0, 1, 0);
  if (camera === ortho) { ortho.position.copy(f.target).addScaledVector(dir.clone().normalize(), f.dist); ortho.userData.hh = f.hh; ortho.zoom = 1; updateOrthoFrustum(); }
  orbit.update();
}
function fitCurrent() { const dir = camera.position.clone().sub(orbit.target); const keep = curView; VIEW_DIR.__cur = dir.toArray(); curView = '__cur'; fitView('__cur'); curView = keep; document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on')); delete VIEW_DIR.__cur; }
$('fitBtn').onclick = fitCurrent;
function setCam(c) {
  persp.position.fromArray(c.p); orbit.target.fromArray(c.t);
  if (persp.aspect < 1) persp.position.sub(orbit.target).multiplyScalar(Math.min(1.8, 1 / persp.aspect)).add(orbit.target);
  if (c.f) { persp.fov = c.f; persp.updateProjectionMatrix(); }
  if (camera === ortho) syncOrthoFromPersp();
  orbit.update();
}
function syncOrthoFromPersp() { const t = orbit.target, d = persp.position.distanceTo(t); ortho.userData.hh = d * Math.tan(persp.fov * R / 2); ortho.zoom = 1; ortho.position.copy(t).add(persp.position.clone().sub(t).normalize().multiplyScalar(6)); updateOrthoFrustum(); }
function setOrtho(on, silent) {
  if ((camera === ortho) === on) return;
  const t = orbit.target;
  if (on) { persp.position.copy(camera.position); syncOrthoFromPersp(); camera = ortho; }
  else { const hh = ortho.userData.hh / ortho.zoom, d = hh / Math.tan(persp.fov * R / 2); persp.position.copy(t).add(ortho.position.clone().sub(t).normalize().multiplyScalar(d)); camera = persp; }
  orbit.object = camera; gizmo.camera = camera; orbit.update(); resize();
  $('orthoBtn').classList.toggle('on', on); if (!silent) toast(on ? '正交视图：没有透视变形' : '透视视图');
}
$('orthoBtn').onclick = () => setOrtho(camera !== ortho);
function camState() { const c = camera === ortho ? (() => { const t = orbit.target, d = (ortho.userData.hh / ortho.zoom) / Math.tan(persp.fov * R / 2); return t.clone().add(ortho.position.clone().sub(t).normalize().multiplyScalar(d)); })() : camera.position; return { p: c.toArray().map(r4), t: orbit.target.toArray().map(r4), f: persp.fov, ...(camera === ortho ? { o: 1 } : {}) }; }
function applyCamState(c) { if (!c) return; setOrtho(false, true); persp.position.fromArray(c.p); orbit.target.fromArray(c.t); if (c.f) { persp.fov = c.f; persp.updateProjectionMatrix(); } orbit.update(); if (c.o) setOrtho(true, true); document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on')); }

/* ---------- 分享码 / 资产码 ----------
 * PS1.<lz(JSON)>：{ v:1, m, a?, b?, f?, lim, rom?（rom-r2：1 = 按生理限位判定；旧页面忽略）, q:{骨骼:[x,y,z,w]}（非单位的关节）, p:[骨盆相对静止位移], c:{p,t,f,o?}, n:[{b,p,t}],
 *                   ar?:[{a:{b,p},z:{b,p},t}]（v4 箭头）, jc?:{骨骼:文字}（v4 关节备注）, h?:{left,right}（手型，默认张开） }
 * PSA1.<lz(JSON)>：{ v:1, kind:'asset', name, tags, note, base, created, updated, pose:<PS1 内层对象> } */
function poseObj() {
  const q = { ...parkedForefoot };
  for (const j of JOINTS) { const b = bones[j.id]; if (b.quaternion.angleTo(new THREE.Quaternion()) > 1e-4) q[j.id] = b.quaternion.toArray().map(r4); }
  const d = bones.pelvis.position.clone().sub(pelvisRest);
  const o = { v: 1, m: MODEL_ID, ...(curFrame != null ? { a: anim.id, b: ANIM_NAME, f: curFrame } : {}), lim: limitsOn ? 1 : 0, rom: 1, q, p: d.toArray().map(r4), c: camState(), n: notes.map(n => ({ b: n.bone, p: n.p.toArray().map(r4), t: n.text })) };
  if (arrows.length) o.ar = arrows.map(a => ({ a: { b: a.a.b, p: a.a.p.toArray().map(r4) }, z: { b: a.z.b, p: a.z.p.toArray().map(r4) }, t: a.t }));
  if (Object.keys(jc).length) o.jc = { ...jc };
  if (hasHandPose()) o.h = { ...handPose };
  return o;
}
function exportCode() { return CODE_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(poseObj())); }
function parseCode(code) {
  code = String(code).trim().replace(/^.*#p=/, '').replace(/\s+/g, '');
  try { code = decodeURIComponent(code); } catch (e) { }
  const m = code.match(/(PSA1\.|PS1\.|PSK1\.)[A-Za-z0-9+\-$_]+/); if (m) code = m[0];
  if (code.startsWith(ASSET_PREFIX)) { const o = JSON.parse(LZString.decompressFromEncodedURIComponent(code.slice(ASSET_PREFIX.length)) || 'null'); if (!o || o.v !== 1 || !o.pose) throw new Error('资产码无法解析'); return { kind: 'asset', meta: o, pose: o.pose }; }
  if (code.startsWith(PROJ_PREFIX)) return { kind: 'project', code };
  if (!code.startsWith(CODE_PREFIX)) throw new Error('不是有效的分享码（应以 PS1. / PSA1. / PSK1. 开头）');
  const json = LZString.decompressFromEncodedURIComponent(code.slice(CODE_PREFIX.length)); if (!json) throw new Error('分享码解压失败');
  const o = JSON.parse(json); if (o.v !== 1) throw new Error('不支持的分享码版本');
  return { kind: 'pose', pose: o };
}
function codeBase(o) { if (o.f == null) return null; if (o.b) return o.b; return o.a && /^flare/.test(o.a) ? (o.a === 'flare' ? 'flare' : o.a) : null; }
async function loadCode(code, { undoable = true, pend = {} } = {}) {
  const P = parseCode(code);
  if (P.kind === 'project') { if (anim?.static) throw new Error('工程码（PSK1）是托马斯关键帧工程，请先切到「托马斯全旋」底版再导入'); return { kind: 'project', msg: importProject(P.code) }; }
  const o = P.pose, b = codeBase(o);
  if (b && b !== ANIM_NAME) {
    if (staticCache[b] && anim?.static) { if (undoable) pushUndo(); switchBaseSync(b, { keepPose: true }); undoable = false; }
    else { reloadWithBase(b, { ...pend, code: P.kind === 'asset' ? code : exportFromObj(o) }); return { kind: 'reload' }; }
  }
  importObj(o, undoable);
  return P;
}
function exportFromObj(o) { return CODE_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(o)); }
function importObj(o, undoable = true) {
  if (undoable) pushUndo();
  pause();
  if (o.f != null) { if (!anim) throw new Error('动画数据未加载'); curFrame = Math.max(0, Math.min(anim.count - 1, o.f | 0)); setBaseFrame(curFrame); }
  else { curFrame = null; setBaseRest(); }
  updateTimeline();
  armContact?.reset();
  for (const j of JOINTS) bones[j.id].quaternion.identity();
  restoreForefoot(o.q || {});
  for (const [id, q] of Object.entries(o.q || {})) if (bones[id] && (!isForefoot(id) || J[id])) bones[id].quaternion.fromArray(q).normalize();
  bones.pelvis.position.copy(pelvisRest).add(new V3(...(o.p || [0, 0, 0])));
  restoreHandPose(o.h);
  rebaseSupport();
  if (o.c) applyCamState(o.c);
  clearNotes(); for (const n of o.n || []) if (bones[n.b]) addNote(n.b, new V3(...n.p), n.t);
  clearArrows(); for (const a of o.ar || []) if (bones[a.a?.b] && bones[a.z?.b]) addArrow(a.a.b, new V3(...a.a.p), a.z.b, new V3(...a.z.p), a.t);
  jc = { ...(o.jc || {}) }; renderJc();
  romAfterLoad();   // rom-r2：分享码/资产原样载入（新旧码都不夹）；偏好开且超限 → 对这个姿势临时关、标红
  refreshUI(); scheduleAnalysis(true); updateBaseBar();
  return o;
}
function importCode(code, undoable = true) { const P = parseCode(code); if (P.kind !== 'pose' && P.kind !== 'asset') throw new Error('不是姿势分享码'); return importObj(P.pose, undoable); }
function sig() {   // 用于判断「有没有未保存改动」：姿势 + 标注 + 底版（不含相机）
  const o = poseObj(); delete o.c; delete o.m; return JSON.stringify(o);
}
// model-joint-r1：一键切换人体模型（v6j ⇄ V5）。先触发姿势库的草稿保存，再带新 body 参数刷新；刷新后由草稿恢复姿势/相机/标注/当前文档
function switchBody(to) {
  if (!BODY || !BODIES[to] || to === BODY) return;
  emit('beforeReload');
  const q = new URLSearchParams(location.search); q.set('body', to); location.href = location.pathname + '?' + q.toString();
}
if (BODY) { const b = $('bodyBtn'); if (b) { b.hidden = false; $('bodyName').textContent = BODY === 'v6j' ? '模型 关节r3' : BODY === 'v5' ? '模型 V5' : '模型 v3r3'; b.title = `人体模型：当前「${BODY_CFG.name}」。点一下切到「${BODY === 'v6j' ? BODIES.v5.name : BODIES.v6j.name}」对比（姿势、相机、标注保留）`; b.onclick = () => switchBody(BODY === 'v6j' ? 'v5' : 'v6j'); } }
function reloadWithBase(b, pend) {
  sessionStorage.setItem('ps4-pending', JSON.stringify(pend || {}));
  emit('beforeReload');
  const q = new URLSearchParams(location.search); q.set('anim', b); location.href = location.pathname + '?' + q.toString();
}

/* ---------- 底版切换 ---------- */
function switchBaseSync(id, { keepPose } = {}) {
  const A = staticCache[id]; if (!A) return false;
  anim = A; ANIM_NAME = id; curFrame = 0; setBaseFrame(0);
  if (!keepPose) { restoreHandPose(); applyBase(); }
  const q = new URLSearchParams(location.search); q.set('anim', id); history.replaceState(null, '', location.pathname + '?' + q.toString());
  updateBaseBar(); updateTimeline(); emit('base', id);
  return true;
}
function changeBase(id, { fresh, silent } = {}) {   // 用户点底版：换成该底版原样（可撤销）
  if (id === ANIM_NAME && !fresh) { fitView('video'); return; }
  if (staticCache[id] && anim?.static) {
    pushUndo(); switchBaseSync(id); clearNotes(); clearArrows(); jc = {}; renderJc();
    romAfterLoad();
    refreshUI(); fitView('video'); scheduleAnalysis(true);
    if (!silent) toast(`底版换成「${BASE_NAME[id]}」（可撤销）`);
    return true;
  }
  reloadWithBase(id, { fresh: true });
  return false;
}
function buildBaseBar() {
  const row = $('baseRow'); row.innerHTML = '';
  const list = IS_V3 ? BASES : [[ANIM_NAME, '托马斯全旋（' + ANIM_NAME + '）', 'anim']];
  let prevGrp = null;
  for (const [id, lab, grp] of list) {
    if (prevGrp && prevGrp !== grp && (prevGrp === 'base' || grp === 'anim')) { const sep = document.createElement('i'); sep.className = 'bsep'; row.appendChild(sep); }
    prevGrp = grp;
    const b = document.createElement('button'); b.textContent = lab; b.dataset.base = id;
    b.title = isStaticId(id) ? `换成底版「${lab}」原样（当前姿势可撤销找回）` : '托马斯全旋：162 帧动画，逐帧改关键帧（会刷新页面）';
    b.onclick = () => { if (id === ANIM_NAME) { fitView('video'); return; } if (anyEdited() || hasHandPose() || notes.length || arrows.length) { dialog({ title: `换成底版「${lab}」？`, desc: '当前姿势会被底版原样替换。没保存的话，可以用「撤销」找回' + (isStaticId(id) && anim?.static ? '。' : '；托马斯会刷新页面，撤销找不回，建议先保存。'), buttons: [{ label: '取消' }, { label: '先保存', fn: async () => { await PS.lib?.save(); changeBase(id); } }, { label: '直接换', primary: true, fn: () => changeBase(id) }] }); } else changeBase(id); };
    row.appendChild(b);
  }
  updateBaseBar();
}
function updateBaseBar() {
  $('baseRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.base === ANIM_NAME));
  $('timeline').hidden = !anim || !!anim.static;
  updateInfo();
}
function buildNewMenu() {
  const m = $('newMenu'); m.innerHTML = '';
  const list = IS_V3 ? BASES : BASES.filter(x => !isStaticId(x[0]));
  const groups = [['基础人体姿态', list.filter(x => x[2] === 'base')], ['Breaking 定格与动画', list.filter(x => x[2] !== 'base')]];
  for (const [gh, items] of groups) {
    if (!items.length) continue;
    const h = document.createElement('div'); h.className = 'mh'; h.textContent = gh; m.appendChild(h);
    for (const [id, lab, grp, sub] of items) {
      const b = document.createElement('button'); b.dataset.grp = grp;
      b.innerHTML = `<svg class="i"><use href="#i-${grp === 'anim' ? 'rotate' : 'person'}"/></svg><span><b>${lab}</b><small>${sub || ''}</small></span>`;
      b.onclick = () => { closeMenus(); PS.lib?.newDoc(id); };
      m.appendChild(b);
    }
  }
}

/* ---------- 导出渲染 ---------- */
function hideForExport(transparent) {
  const st = [];
  const hide = o => { if (o && o.visible) { o.visible = false; st.push(o); } };
  for (const j of JOINTS) hide(j.marker); hide(gizmo.getHelper()); hide(helpers); hide(grid);
  for (const n of notes) hide(n.dot); for (const a of arrows) { hide(a.line); hide(a.head); }
  hide(ghost);
  const hadLive = liveScene !== 'none' && !!photoEngine;
  if (hadLive) photoEngine.setLiveScene('none', { toonCtrl });
  if (transparent) hide(floor);
  const bg = scene.background; if (transparent) scene.background = null; else scene.background = new THREE.Color(sceneBg);
  const fc = floor.material.color.getHex(), fo = floor.material.opacity, fv = floor.visible;
  if (!transparent) floor.visible = true;
  if (floor.userData.light) { floor.material.color.setHex(floor.userData.light[0]); floor.material.opacity = floor.userData.light[1]; }   // 导出/缩略图固定浅色底
  return () => {
    for (const o of st) o.visible = true;
    scene.background = bg;
    floor.material.color.setHex(fc); floor.material.opacity = fo; floor.visible = fv;
    if (hadLive) { photoEngine.setLiveScene(liveScene, { toonCtrl }); photoEngine.markLiveShadowDirty(true); }
  };
}
function hideLiveAux() {
  const st = [];
  const hide = o => { if (o && o.visible) { o.visible = false; st.push(o); } };
  for (const j of JOINTS) hide(j.marker); hide(gizmo.getHelper()); hide(helpers); hide(grid); hide(floor);
  for (const n of notes) hide(n.dot); for (const a of arrows) { hide(a.line); hide(a.head); }
  hide(ghost);
  return () => { for (const o of st) o.visible = true; };
}
function bodyCenterAndRadius() {
  if (!bones.pelvis) return { center: new V3(0, 0.85, 0), radius: 1.1 };
  const P = jointPts(), pts = Object.values(P);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const v of pts) {
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
    y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
  }
  const center = isFinite(x0) ? new V3((x0 + x1) / 2, Math.max(0.25, (y0 + y1) / 2), (z0 + z1) / 2) : new V3(0, 0.85, 0);
  const radius = isFinite(x0) ? Math.max(0.85, Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 0.62) : 1.1;
  return { center, radius };
}
function makeCam(dir, w, h, { ortho: isO = camera === ortho } = {}) {
  const f = fitParams(dir, w / h, persp.fov, isO);
  let cam;
  if (isO) { cam = new THREE.OrthographicCamera(-f.hh * w / h, f.hh * w / h, f.hh, -f.hh, -50, 100); }
  else { cam = new THREE.PerspectiveCamera(persp.fov, w / h, 0.05, 50); }
  cam.up.copy(f.up); cam.position.copy(f.target).addScaledVector(dir.clone().normalize(), f.dist); cam.lookAt(f.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return cam;
}
function renderView({ w = 1024, h = 1024, dir = null, view = null, transparent = true, anno = true, cam = null } = {}) {
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  const d = dir || (view && view !== 'video' ? new V3(...VIEW_DIR[view]) : camera.position.clone().sub(orbit.target));
  if (!cam) cam = view === 'video' && anim?.cams?.v0 ? (() => { const c = new THREE.PerspectiveCamera(anim.cams.v0.f || 32, w / h, 0.05, 50); c.position.fromArray(anim.cams.v0.p); c.lookAt(new V3(...anim.cams.v0.t)); c.updateMatrixWorld(); return c; })() : makeCam(d, w, h);
  const restore = hideForExport(transparent);
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); if (transparent) renderer.setClearColor(0, 0);
  renderer.render(scene, cam);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(renderer.domElement, 0, 0, w, h);
  renderer.setClearColor(cc, ca); restore(); renderer.setPixelRatio(pr); resize(); renderer.render(scene, camera);
  if (anno && annoOn) drawAnno(g, cam, w, h);
  return { canvas: c, cam };
}
function proj(v, cam, w, h) { const p = v.clone().project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h, p.z]; }
function drawAnno(g, cam, w, h) {
  const k = Math.max(1, w / 800); g.save(); g.font = `${13 * k}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`; g.textBaseline = 'middle';
  const label = (x, y, t, bg, bd, fg) => { const tw = g.measureText(t).width + 12 * k; x = Math.min(x, w - tw - 4); g.fillStyle = bg; g.strokeStyle = bd; g.lineWidth = 1.2 * k; g.beginPath(); g.roundRect ? g.roundRect(x, y - 11 * k, tw, 22 * k, 6 * k) : g.rect(x, y - 11 * k, tw, 22 * k); g.fill(); g.stroke(); g.fillStyle = fg; g.fillText(t, x + 6 * k, y); };
  for (const a of arrows) {
    const [s, t] = arrowEnds(a), [x1, y1] = proj(s, cam, w, h), [x2, y2] = proj(t, cam, w, h), ang = Math.atan2(y2 - y1, x2 - x1);
    g.strokeStyle = '#e0464b'; g.fillStyle = '#e0464b'; g.lineWidth = 3 * k; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(ang) * 10 * k, y2 - Math.sin(ang) * 10 * k); g.stroke();
    g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - Math.cos(ang - .45) * 16 * k, y2 - Math.sin(ang - .45) * 16 * k); g.lineTo(x2 - Math.cos(ang + .45) * 16 * k, y2 - Math.sin(ang + .45) * 16 * k); g.closePath(); g.fill();
    g.beginPath(); g.arc(x1, y1, 4 * k, 0, 7); g.fill();
    if (a.t) label(x1 + 8 * k, y1, '➚ ' + a.t, '#ffe9e9', '#e0464b', '#5a1010');
  }
  notes.forEach((n, i) => {
    const v = n.p.clone().applyMatrix4(bones[n.bone].matrixWorld), [x, y] = proj(v, cam, w, h);
    g.fillStyle = '#e0a800'; g.beginPath(); g.arc(x, y, 4.5 * k, 0, 7); g.fill();
    label(x + 10 * k, y, `${i + 1} ${n.text}`, '#fff8d6', '#e8c547', '#3b2f00');
  });
  g.restore();
}
function download(name, href) { const a = document.createElement('a'); a.download = name; a.href = href; document.body.appendChild(a); a.click(); a.remove(); }
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
const safeName = s => (s || 'pose').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
function downloadText(name, text, type = 'application/json') { const u = URL.createObjectURL(new Blob([text], { type })); download(name, u); setTimeout(() => URL.revokeObjectURL(u), 4000); }
function contactSheet(meta = {}) {
  const C = 480, views = ['front', 'right', 'back', 'left', 'q34', 'top'], cells = views.map(v => ({ v, cv: renderView({ w: C, h: C, view: v, transparent: false }).canvas }));
  if (ref) { const img = refImg, c = document.createElement('canvas'); c.width = C; c.height = C; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, C, C); const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.min(C / iw, C / ih); g.save(); if (ref.flip) { g.translate(C, 0); g.scale(-1, 1); } g.drawImage(img, (C - iw * k) / 2, (C - ih * k) / 2, iw * k, ih * k); g.restore(); cells.unshift({ v: 'ref', cv: c }); }
  const cols = cells.length > 6 ? 4 : 3, rows = Math.ceil(cells.length / cols), head = 92, foot = 150, W = cols * C + (cols + 1) * 16, H = head + rows * (C + 40) + foot;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const F = s => `${s}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;
  g.fillStyle = '#fbf8f3'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#2a1d33'; g.font = 'bold ' + F(30); g.textBaseline = 'top'; g.fillText(meta.name || '未命名姿势', 16, 18);
  g.font = F(16); g.fillStyle = '#7a6f80'; g.fillText([`底版：${BASE_NAME[ANIM_NAME] || ANIM_NAME}`, meta.tags?.length ? '标签：' + meta.tags.join('、') : '', new Date().toLocaleString('zh-CN', { hour12: false })].filter(Boolean).join('    '), 16, 58);
  cells.forEach((x, i) => {
    const cx = 16 + (i % cols) * (C + 16), cy = head + Math.floor(i / cols) * (C + 40);
    g.drawImage(x.cv, cx, cy); g.strokeStyle = '#e7dfd2'; g.lineWidth = 2; g.strokeRect(cx, cy, C, C);
    g.fillStyle = '#2a1d33'; g.font = F(17); g.fillText(x.v === 'ref' ? '参考照片' : VIEW_NAME[x.v], cx, cy + C + 8);
  });
  const a = analyze(), A = a.angles, r = Math.round, fy = head + rows * (C + 40) + 6;
  g.font = F(16); g.fillStyle = '#2a1d33';
  g.fillText(`肘 左${r(A.leftElbow)}° 右${r(A.rightElbow)}°   膝 左${r(A.leftKnee)}° 右${r(A.rightKnee)}°   髋 左${r(A.leftHip)}° 右${r(A.rightHip)}°   肩 左${r(A.leftShoulder)}° 右${r(A.rightShoulder)}°   ` + (a.floating ? `悬空 ${(a.minY * 100).toFixed(1)} cm` : (a.inside ? '重心在支撑面内' : `重心偏出 ${(-a.margin * 100).toFixed(1)} cm`) + `（触地：${a.contacts.join('、')}）`), 16, fy);
  const lines = []; if (meta.note) lines.push(...meta.note.split('\n')); notes.forEach((n, i) => lines.push(`标签${i + 1}：${n.text}`)); arrows.forEach(x => x.t && lines.push(`箭头：${x.t}`)); for (const [k, v] of Object.entries(jc)) lines.push(`${jointName(k)}：${v}`);
  g.fillStyle = '#4a3f52'; g.font = F(15); let yy = fy + 30;
  for (const ln of lines) { let s = ln; while (s && yy < H - 18) { let n = s.length; while (g.measureText(s.slice(0, n)).width > W - 32 && n > 1) n--; g.fillText(s.slice(0, n), 16, yy); s = s.slice(n); yy += 22; } }
  return c;
}
const EXPORT_SIZE = 1600;
function keypoints2D(w = EXPORT_SIZE, h = EXPORT_SIZE) {
  const { cam } = renderView({ w, h, transparent: true, anno: false });
  const P = jointPts(), out = {};
  for (const [k, v] of Object.entries(P)) { const [x, y, z] = proj(v, cam, w, h), dv = v.clone().applyMatrix4(cam.matrixWorldInverse); out[k.replace('TIP:', 'tip_')] = { x: +x.toFixed(2), y: +y.toFixed(2), depth: +(-dv.z).toFixed(4), inFrame: x >= 0 && y >= 0 && x <= w && y <= h && z <= 1 }; }
  return { format: 'pose-studio-keypoints2d@1', image: { width: w, height: h, note: '与同一视角下「透明背景 PNG」导出（1600×1600、自动取景）逐像素对应；原点左上，y 向下' }, camera: { type: cam.isOrthographicCamera ? 'orthographic' : 'perspective', position: cam.position.toArray().map(r4), quaternion: cam.quaternion.toArray().map(r4), fov: cam.fov, projectionMatrix: cam.projectionMatrix.elements.map(r4) }, joints: out, depthNote: 'depth = 相机前方距离（米），数值小的在前面，可用来判断遮挡', jointNames: Object.fromEntries(JOINTS.map(j => [j.id, j.name])) };
}
function v5Pose(meta = {}) {
  bones.pelvis.updateWorldMatrix(true, true);
  const local = {}, eul = {}, world = {};
  for (const j of LEGACY_JOINTS) { local[j.id] = bones[j.id].quaternion.toArray().map(x => +x.toFixed(6)); eul[j.id] = jointEuler(j.id).map(x => +x.toFixed(3)); world[j.id] = { pos: wp(j.id).toArray().map(x => +x.toFixed(5)), quat: wq(j.id).toArray().map(x => +x.toFixed(6)) }; }
  const a = analyze();
  const joints = LEGACY_JOINTS.map(j => j.id);
  return { format: 'pose-studio-v5pose@1', name: meta.name || '', tags: meta.tags || [], note: meta.note || '', base: ANIM_NAME, baseName: BASE_NAME[ANIM_NAME] || ANIM_NAME, frame: curFrame,
    rig: { model: 'coach-v3r3（= V5 coach-v3r3-wristfix 的 20 关节静止骨架，逐值相同，可 1:1 写入 Pose-Hub V5 spec）', joints, parent: Object.fromEntries(joints.filter(id => PARENT[id]).map(id => [id, PARENT[id]])), restWorld: Object.fromEntries(joints.map(id => [id, restWorld[id]])), restPose: '所有关节静止局部旋转 = 单位四元数（T 字站姿）', axes: '+Z 面朝前，+X 模型左侧，+Y 向上，单位米', quatOrder: '[x,y,z,w]', euler: 'XYZ（three.js），度' },
    pose: { pelvisWorld: bones.pelvis.position.toArray().map(x => +x.toFixed(5)), pelvisOffsetFromRest: bones.pelvis.position.clone().sub(pelvisRest).toArray().map(x => +x.toFixed(5)), local, eulerXYZdeg: eul, world },
    analysis: { centerOfMass: a.com, lowestPointY: a.minY, contacts: a.contacts, comInsideSupport: a.inside, comMarginM: a.margin == null ? null : +a.margin.toFixed(4), angles: Object.fromEntries(Object.entries(a.angles).map(([k, v]) => [k, +v.toFixed(1)])) },
    annotations: { notes: notes.filter(n => !isForefoot(n.bone)).map(n => ({ joint: n.bone, local: n.p.toArray().map(r4), text: n.text })), arrows: arrows.filter(x => !isForefoot(x.a.b) && !isForefoot(x.z.b)).map(x => ({ from: { joint: x.a.b, local: x.a.p.toArray().map(r4) }, to: { joint: x.z.b, local: x.z.p.toArray().map(r4) }, text: x.t })), jointComments: Object.fromEntries(Object.entries(jc).filter(([id]) => !isForefoot(id))) },
    code: exportCode(), exported: new Date().toISOString() };
}
function assetCode(meta = {}) { return ASSET_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, kind: 'asset', name: meta.name || '', tags: meta.tags || [], note: meta.note || '', base: ANIM_NAME, created: meta.created || null, updated: meta.updated || null, pose: poseObj() })); }
function harkText(meta = {}) {
  const a = analyze(), lines = [`【Pose Studio 姿势】${meta.name || '未命名姿势'}`, `底版：${BASE_NAME[ANIM_NAME] || ANIM_NAME}${curFrame != null && !anim?.static ? ` 第 ${curFrame} 帧` : ''}`];
  if (meta.tags?.length) lines.push('标签：' + meta.tags.join('、'));
  if (meta.note) lines.push('备注：' + meta.note.replace(/\n+/g, ' / '));
  if (notes.length) lines.push('标签标注：' + notes.map((n, i) => `${i + 1}.${n.text}（${J[n.bone].name}）`).join('；'));
  if (arrows.length) lines.push('箭头：' + arrows.map(x => `${J[x.a.b].s}→${J[x.z.b].s}${x.t ? ' ' + x.t : ''}`).join('；'));
  if (Object.keys(jc).length) lines.push('关节备注：' + Object.entries(jc).map(([k, v]) => `${jointName(k)}：${v}`).join('；'));
  lines.push(a.floating ? '状态：悬空' : `重心：${a.inside ? '在支撑面内' : '偏出 ' + (-a.margin * 100).toFixed(1) + ' cm'}，触地 ${a.contacts.join('、')}`);
  lines.push('资产码：' + assetCode(meta));
  return lines.join('\n');
}

/* ---------- 弹窗 / 提示 ---------- */
let modalOnClose = null;
function dialog({ title, desc = '', body = null, buttons = [{ label: '好', primary: true }], onClose = null, wide = false }) {
  $('modalTitle').textContent = title; const d = $('modalDesc'); d.textContent = ''; if (desc instanceof Node) d.append(desc); else d.textContent = desc;
  const mb = $('modalBody'); mb.innerHTML = ''; if (body) mb.append(body); $('modalMsg').textContent = '';
  const bb = $('modalBtns'); bb.innerHTML = '';
  for (const bt of buttons) { const b = document.createElement('button'); b.textContent = bt.label; if (bt.primary) b.className = 'primary'; if (bt.danger) b.className = 'danger'; if (bt.title) b.title = bt.title; b.onclick = async () => { const r = bt.fn ? await bt.fn() : undefined; if (r !== false) closeModal(true); }; bb.appendChild(b); }
  $('modal').querySelector('.box').classList.toggle('wide', wide); $('modal').querySelector('.box').classList.remove('xwide', 'photo-box');
  modalOnClose = onClose; $('modal').hidden = false;
  setTimeout(() => { const f = mb.querySelector('input,textarea'); if (f) { f.focus(); if (f.readOnly) f.select(); } else bb.lastChild?.focus(); }, 30);
}
function closeModal(ok) { if ($('modal').hidden) return; $('modal').hidden = true; const f = modalOnClose; modalOnClose = null; if (!ok && f) f(); }
$('modal').addEventListener('pointerdown', e => { if (e.target === $('modal')) closeModal(false); });
function openModal(title, desc, text, placeholder, cb, extra = [], onCancel = null) {
  const t = document.createElement('textarea'); t.value = text; t.placeholder = placeholder || ''; t.readOnly = !cb; t.spellcheck = false; t.rows = cb && !text && /标签|箭头|备注/.test(title) ? 2 : 5;
  if (cb) t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || t.rows === 2) && !e.shiftKey) { e.preventDefault(); $('modalBtns').lastChild.click(); } });
  const buttons = [...extra.map(([label, fn]) => ({ label, fn: () => { fn(); return false; } })), { label: cb ? '取消' : '关闭', fn: () => { if (onCancel) onCancel(); } }, cb ? { label: '确定', primary: true, fn: () => { const r = cb(t.value); if (r === false) return false; } } : { label: '复制', primary: true, fn: () => { copy(t.value, '已复制'); return false; } }];
  dialog({ title, desc, body: t, buttons, onClose: onCancel });
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { const t = $('modalBody').querySelector('textarea'); if (t) { t.focus(); t.select(); } try { document.execCommand('copy'); toast(msg); } catch (_) { toast('请手动选中复制'); } }
}
function toast(msg, action) {
  const t = $('toast'); t.querySelector('span').textContent = msg; const b = t.querySelector('button');
  if (action) { b.hidden = false; b.textContent = action.label; b.onclick = () => { t.classList.remove('show'); action.fn(); }; } else b.hidden = true;
  { const r = stage.getBoundingClientRect(); if (r.width > 200 && innerWidth > 760) { t.style.left = (r.left + r.width / 2) + 'px'; t.style.bottom = Math.max(16, innerHeight - r.bottom + 64) + 'px'; } else { t.style.left = ''; t.style.bottom = ''; } }   // v4r3：吐司在画面里居中、在提示条上方
  t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2200);
}

/* ---------- 菜单（新建/导出） ---------- */
function closeMenus() { document.querySelectorAll('.dd.open').forEach(d => d.classList.remove('open')); }
document.querySelectorAll('.dd > button').forEach(b => b.onclick = e => { e.stopPropagation(); const d = b.parentElement, o = d.classList.contains('open'); closeMenus(); if (!o) d.classList.add('open'); });
addEventListener('click', e => { if (!e.target.closest('.dd')) closeMenus(); });
document.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { closeMenus(); doExport(b.dataset.ex); });
const PHOTO_THEMES = PHOTO_SCENES;
const PHOTO_LEGACY = { dark: 'stage', sunset: 'rooftop', slate: 'dancehall', studio: 'dancehall', gallery: 'dancehall' };
const PHOTO_RATIOS = { '3:4': [1440, 1920, 600, 800], '1:1': [1600, 1600, 720, 720], '16:9': [1920, 1080, 880, 495] };
const photoOpt = { theme: 'dancehall', ratio: innerWidth < 820 ? '3:4' : '1:1', keepCam: false, shadow: true, frame: true, anno: false };
let photoEngine = null;
const getPhotoEngine = () => (photoEngine ||= createPhotoSceneEngine({ renderer, scene }));
function cloneCurCam(w, h) {
  const asp = w / h;
  if (camera === ortho) {
    const c = ortho.clone(); const hh = (ortho.top - ortho.bottom) / 2;
    c.left = -hh * asp; c.right = hh * asp; c.top = hh; c.bottom = -hh;
    c.zoom = ortho.zoom; c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
  }
  const c = persp.clone(); c.aspect = asp; c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
}
function renderPhoto({ theme = 'dancehall', ratio = '1:1', keepCam = false, shadow = true, frame = true, anno = false, hiRes = false, art = null } = {}) {
  const sceneId = PHOTO_SCENE_MAP[theme] ? theme : (PHOTO_LEGACY[theme] || 'dancehall');
  const sceneCfg = PHOTO_SCENE_MAP[sceneId];
  const useArt = ART_MODES.includes(art) ? art : artStyle;
  const [hw, hh, pw, ph] = PHOTO_RATIOS[ratio] || PHOTO_RATIOS['1:1'];
  const w = hiRes ? hw : pw, h = hiRes ? hh : ph;
  const transparent = sceneId === 'transparent';
  const showFrame = frame && !transparent;
  const footH = showFrame ? Math.round(h * 0.086) : 0;
  const renH = h - footH;
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);

  const { center, radius } = bodyCenterAndRadius();

  let cam;
  if (keepCam) cam = cloneCurCam(w, renH);
  else {
    const dir = camera.position.clone().sub(orbit.target);
    const f = fitParams(dir, w / renH, persp.fov, camera === ortho);
    const pad = transparent ? 1.08 : 1.18;
    if (camera === ortho) { cam = new THREE.OrthographicCamera(-f.hh * pad * w / renH, f.hh * pad * w / renH, f.hh * pad, -f.hh * pad, -50, 100); }
    else { cam = new THREE.PerspectiveCamera(persp.fov, w / renH, 0.05, 60); }
    cam.up.copy(f.up); cam.position.copy(f.target).addScaledVector(dir.clone().normalize(), f.dist * pad); cam.lookAt(f.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  }

  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const prevArt = artStyle;
  if (useArt !== prevArt) toonCtrl?.setArtStyle?.(useArt);

  try {
    if (transparent) {
      const { canvas: fg } = renderView({ w, h: renH, transparent: true, anno: false, cam });
      g.drawImage(fg, 0, 0, w, renH);
    } else {
      const eng = getPhotoEngine();
      const restoreVis = hideForExport(true);
      const pr = renderer.getPixelRatio();
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      const artIdx = Math.max(0, ART_MODES.indexOf(useArt));
      let restoreScene = null;
      try {
        restoreScene = eng.begin({ sceneId, artIdx, cam, center, radius, shadow, keepWorld: keepCam && sceneId === liveScene, toonCtrl });
        renderer.setPixelRatio(1);
        renderer.setSize(w, renH, false);
        renderer.setClearColor(0x000000, 1);
        renderer.render(scene, cam);
        g.drawImage(renderer.domElement, 0, 0, w, renH);
      } finally {
        restoreScene?.();
        renderer.setClearColor(cc, ca);
        restoreVis();
        renderer.setPixelRatio(pr);
        resize();
        renderer.render(scene, camera);
      }
      eng.postFinish(g, w, renH, { sceneId, artStyle: useArt });
    }
  } finally {
    if (useArt !== prevArt) toonCtrl?.setArtStyle?.(prevArt);
  }

  if (anno && annoOn) drawAnno(g, cam, w, renH);
  if (showFrame) {
    const dark = !!sceneCfg?.dark, meta = PS.lib?.meta() || {};
    const title = meta.name || BASE_NAME[ANIM_NAME] || 'Pose Studio';
    const d = new Date(), dt = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    const px = Math.round(w * 0.045), cy = renH + footH * 0.52;
    g.fillStyle = sceneCfg?.frameBg || (dark ? 'rgba(16,18,24,0.92)' : 'rgba(255,253,249,0.92)');
    g.fillRect(0, renH, w, footH);
    g.fillStyle = dark ? 'rgba(255,255,255,0.11)' : 'rgba(28,26,23,0.09)';
    g.fillRect(px, renH, w - px * 2, Math.max(1, Math.round(h / 1200)));
    const f1 = Math.max(18, Math.round(footH * 0.34)), f2 = Math.max(12, Math.round(footH * 0.21));
    g.textBaseline = 'middle';
    g.font = `600 ${f1}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;
    g.fillStyle = sceneCfg?.frameInk || (dark ? '#f0f1f4' : '#1c1a17');
    g.fillText(title, px, cy);
    g.font = `500 ${f2}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;
    g.fillStyle = sceneCfg?.frameSub || (dark ? 'rgba(235,237,242,0.58)' : 'rgba(88,83,76,0.72)');
    const rightTxt = `${ART_NAMES[useArt] || useArt}  ·  ${sceneCfg?.name || ''}  ·  ${dt}`;
    const tw = g.measureText(rightTxt).width;
    g.fillText(rightTxt, w - px - tw, cy);
  }
  return c;
}
function openPhotoStudio() {
  if (liveScene !== 'none' && PHOTO_SCENE_MAP[liveScene]) photoOpt.theme = liveScene;
  else if (!PHOTO_SCENE_MAP[photoOpt.theme]) photoOpt.theme = 'dancehall';
  const wrap = document.createElement('div'); wrap.className = 'ps-photo';
  const hasAnno = notes.length > 0 || arrows.length > 0;
  wrap.innerHTML = `<div class="ps-ph-stage"><img id="psPhotoImg" alt="姿势拍照预览"><div class="ps-ph-tip">长按图片可直接保存到相册</div></div>
    <div class="ps-ph-ctrl">
      <div class="ps-ph-row"><span class="ps-ph-lab">画风</span><div class="ps-swatches ps-art-sw">${ART_CATALOG.map(a => `<button type="button" data-pa="${a.id}" class="${artStyle === a.id ? 'on' : ''}" title="${a.name}：${a.sub}"><i style="background:${a.sw}"></i><span>${a.short}</span></button>`).join('')}</div></div>
      <div class="ps-ph-row"><span class="ps-ph-lab">场景</span><div class="ps-swatches">${PHOTO_THEMES.map(t => `<button type="button" data-pt="${t.id}" class="${photoOpt.theme === t.id ? 'on' : ''}" title="${t.name}"><i style="background:${t.sw}"></i><span>${t.name}</span></button>`).join('')}</div></div>
      <div class="ps-ph-row split">
        <div class="ps-ph-grp"><span class="ps-ph-lab">画幅</span><div class="ps-rseg">${['3:4', '1:1', '16:9'].map(r => `<button type="button" data-pr="${r}" class="${photoOpt.ratio === r ? 'on' : ''}">${r}</button>`).join('')}</div></div>
        <div class="ps-ph-tgs">
          <button type="button" data-po="keepCam" class="${photoOpt.keepCam ? 'on' : ''}">当前机位</button>
          <button type="button" data-po="shadow" class="${photoOpt.shadow ? 'on' : ''}">物理投影</button>
          <button type="button" data-po="frame" class="${photoOpt.frame ? 'on' : ''}">海报脚签</button>
          ${hasAnno ? `<button type="button" data-po="anno" class="${photoOpt.anno ? 'on' : ''}">含标注</button>` : ''}
        </div>
      </div>
    </div>`;
  const img = wrap.querySelector('#psPhotoImg');
  const redraw = () => {
    const tr = photoOpt.theme === 'transparent';
    wrap.querySelector('[data-po="shadow"]').disabled = tr;
    wrap.querySelector('[data-po="frame"]').disabled = tr;
    const cv = renderPhoto({ ...photoOpt, hiRes: false });
    img.src = cv.toDataURL('image/png');
  };
  wrap.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => { setArtStyle(b.dataset.pa, { silent: true }); wrap.querySelectorAll('[data-pa]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { photoOpt.theme = b.dataset.pt; wrap.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { photoOpt.ratio = b.dataset.pr; wrap.querySelectorAll('[data-pr]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-po]').forEach(b => b.onclick = () => { const k = b.dataset.po; photoOpt[k] = !photoOpt[k]; b.classList.toggle('on', photoOpt[k]); redraw(); });
  const meta = PS.lib?.meta() || {}, nm = safeName(meta.name || BASE_NAME[ANIM_NAME]);
  dialog({
    title: '实景棚拍出图', body: wrap, wide: true,
    buttons: [
      { label: '关闭' },
      { label: '复制图片', fn: async () => {
        try {
          if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('浏览器不支持直接复制图片');
          const cv = renderPhoto({ ...photoOpt, hiRes: true });
          const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          toast('高清图片已复制，可直接粘贴发送');
        } catch (e) { toast('无法直接复制图片，请点「保存高清图」或长按图片'); }
        return false;
      } },
      { label: '保存高清图', primary: true, fn: () => {
        const cv = renderPhoto({ ...photoOpt, hiRes: true });
        download(`${nm}-${artStyle}-${photoOpt.theme}-${photoOpt.ratio.replace(':', 'x')}-${stamp()}.png`, cv.toDataURL('image/png'));
        toast(`已保存高清图（${cv.width}×${cv.height}）`);
        return false;
      } },
    ],
  });
  $('modal').querySelector('.box').classList.add('photo-box');
  requestAnimationFrame(redraw);
}
function doExport(k) {
  const meta = PS.lib?.meta() || {}, nm = safeName(meta.name || BASE_NAME[ANIM_NAME]);
  if (k === 'photo') { openPhotoStudio(); return; }
  if (k === 'png' || k === 'pngbg') { const { canvas } = renderView({ w: EXPORT_SIZE, h: EXPORT_SIZE, transparent: k === 'png' }); download(`${nm}-${stamp()}.png`, canvas.toDataURL('image/png')); toast(k === 'png' ? '已下载透明背景 PNG（1600×1600）' : '已下载 PNG'); }
  else if (k === 'png6') { const vs = ['front', 'back', 'left', 'right', 'top', 'q34']; vs.forEach((v, i) => setTimeout(() => { const { canvas } = renderView({ w: EXPORT_SIZE, h: EXPORT_SIZE, view: v, transparent: true }); download(`${nm}-${VIEW_NAME[v].replace('/', '-')}-${stamp()}.png`, canvas.toDataURL('image/png')); if (i === vs.length - 1) toast('已下载 6 个视角的透明 PNG'); }, i * 400)); }
  else if (k === 'sheet') { const c = contactSheet(meta); download(`${nm}-拼图-${stamp()}.png`, c.toDataURL('image/png')); toast('已下载多视图拼图'); }
  else if (k === 'kp2d') { downloadText(`${nm}-keypoints2d-${stamp()}.json`, JSON.stringify(keypoints2D(), null, 1)); toast('已下载 2D 关键点 JSON'); }
  else if (k === 'v5') { downloadText(`${nm}-v5pose-${stamp()}.json`, JSON.stringify(v5Pose(meta), null, 1)); toast('已下载 V5 姿势 JSON'); }
  else if (k === 'share') {
    const code = exportCode(), link = location.origin + location.pathname + location.search + '#p=' + code;
    openModal('分享码', `${curFrame != null ? (anim.static ? `底版「${anim.short}」` : `托马斯全旋第 ${curFrame} 帧`) + (anyEdited() ? '（含你的改动）' : '（未改动）') + '。' : ''}整段发给 Hark 即可（${code.length} 个字符）。也可以复制链接，打开就是同一个姿势。`, code, '', null, [['复制链接', () => copy(link, '已复制链接')]]);
    copy(code, '分享码已复制');
  }
  else if (k === 'hark') { const t = harkText(meta); openModal('发给 Hark', '已复制到剪贴板，直接粘贴到和 Hark 的对话里。资产码里有完整姿势、名称、标签、备注和标注。', t, '', null); copy(t, '已复制，粘贴给 Hark 即可'); }
}
$('photoBtn').onclick = () => openPhotoStudio();
$('importBtn').onclick = () => openModal('导入', '粘贴分享码（PS1.）、资产码（PSA1.）、托马斯工程码（PSK1.）或带 #p= 的链接。', '', 'PS1.… / PSA1.… / 链接', text => {
  loadCode(text).then(r => {
    if (r.kind === 'asset') { PS.lib?.adoptImported(r.meta); toast(`已载入「${r.meta.name || '未命名'}」，点保存即可存进姿势库`); }
    else if (r.kind === 'project') toast(r.msg);
    else if (r.kind === 'pose') toast('姿势已载入');
  }).catch(e => { dialog({ title: '导入失败', desc: e.message }); });
});
$('helpBtn').onclick = showHelp;
function showWelcome() {
  const d = document.createElement('div'); d.className = 'help welcome';
  d.innerHTML = `<p>这一版把 Pose Studio 做成了能长期用的工具，主要变化：</p><ul>
<li><b>姿势库</b>（左边）：摆好按 <kbd>Ctrl</kbd>+<kbd>S</kbd> 存成资产，带名字、标签、备注、缩略图；随时打开继续改，每次保存自动留历史版本；删除先进回收站。你的第一个作品「air chair A 宽分腿」已经放进去了。</li>
<li><b>参考照片</b>：把照片直接拖进画面（或 Ctrl+V），半透明对照着摆，可放到模型后面，跟着姿势一起保存。</li>
<li><b>更顺手</b>：点身体任意部位选关节（悬停会高亮）；<b>拖手脚</b>（I）直接拖手腕、脚踝；<b>固定支撑点</b>让撑地的手不动；<b>贴地</b>（G）；角度吸附；正/背/左/右/俯/3/4 视角（1–6）和正交（O）。</li>
<li><b>重心与支撑面</b>：地上的绿色区域是触地范围，球是重心，左下角写着在不在支撑面内、离边缘多少厘米。</li>
<li><b>标注</b>：身上钉标签、箭头，关节写备注；截图、拼图、分享码都带着。</li>
<li><b>新界面（v4r3）</b>：画面是主角；左侧竖排是工具、右侧竖排是显示开关；右边「关节」页用人体图点选关节；<kbd>P</kbd> 收起右侧面板、<kbd>\\</kbd> 专注模式；顶栏月亮按钮切深色。</li>
<li><b>导出</b>：透明背景 PNG、多视图拼图、2D 关键点、V5 姿势 JSON，以及「发给 Hark」一键复制。</li></ul>
<p class="muted small">姿势库存在这个浏览器里；顶栏右边的小圆点会提醒你备份（导出库文件或绑定自动备份文件）。按 <kbd>?</kbd> 随时看快捷键。</p>`;
  dialog({ title: 'Pose Studio v4 · 新版说明', body: d, wide: true, buttons: [{ label: '看快捷键', fn: () => { setTimeout(showHelp, 0); } }, { label: '开始使用', primary: true }] });
}
function showHelp() {
  const d = document.createElement('div'); d.className = 'help';
  d.innerHTML = `<div class="cols"><div><h4>常用</h4><table>
<tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td><td>保存到姿势库</td></tr><tr><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd></td><td>另存为新姿势</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>撤销</td></tr><tr><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>重做（也可 Ctrl+Y）</td></tr>
<tr><td><kbd>L</kbd></td><td>显示/收起姿势库</td></tr><tr><td><kbd>P</kbd></td><td>显示/收起右侧面板</td></tr><tr><td><kbd>\\</kbd></td><td>专注模式（收起两侧，只留画面）</td></tr><tr><td><kbd>PgUp</kbd> <kbd>PgDn</kbd></td><td>打开库里上一个/下一个姿势</td></tr><tr><td><kbd>?</kbd></td><td>本说明</td></tr><tr><td><kbd>Esc</kbd></td><td>取消标注 / 关闭弹窗</td></tr></table></div>
<div><h4>工具</h4><table><tr><td><kbd>R</kbd></td><td>旋转关节</td></tr><tr><td><kbd>I</kbd></td><td>拖手脚（IK）</td></tr><tr><td><kbd>T</kbd></td><td>平移身体</td></tr><tr><td><kbd>N</kbd></td><td>加标签</td></tr><tr><td><kbd>A</kbd></td><td>加箭头</td></tr><tr><td><kbd>G</kbd></td><td>贴地</td></tr><tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>上一个/下一个关节</td></tr><tr><td><kbd>Backspace</kbd></td><td>复位选中关节</td></tr><tr><td>按住 <kbd>Shift</kbd> 拖圆环</td><td>每次跳 15°（拖箭头每次 1 cm）</td></tr><tr><td><kbd>Tab</kbd></td><td>转上身 ⇄ 转下身（固定哪一侧）</td></tr><tr><td>按住 <kbd>Alt</kbd> 拖圆环</td><td>临时反过来（松开恢复）</td></tr></table></div>
<div><h4>视角</h4><table><tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>正 / 背 / 左 / 右 / 俯 / 3/4</td></tr><tr><td><kbd>7</kbd></td><td>视频机位</td></tr><tr><td><kbd>F</kbd></td><td>对准（自动取景）</td></tr><tr><td><kbd>O</kbd></td><td>正交 / 透视</td></tr><tr><td><kbd>B</kbd></td><td>重心与支撑面</td></tr><tr><td><kbd>V</kbd></td><td>底版对照（细线）</td></tr><tr><td>鼠标</td><td>左键拖空白处转视角 · 右键拖平移 · 滚轮缩放</td></tr></table>
<h4>托马斯底版</h4><table><tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>上一帧/下一帧</td></tr><tr><td><kbd>空格</kbd></td><td>播放/暂停</td></tr><tr><td><kbd>K</kbd></td><td>存为关键帧</td></tr></table>
</div></div><div class="tips"><h4>小技巧</h4><ul><li>照片可以直接拖进画面，或复制后 Ctrl+V。</li><li>单手撑地的定格：先在「关节」页把支撑手设为「固定支撑点」，再转躯干和腿，手不会离地。</li><li>手脚位置不对时用「拖手脚」，比一个个转关节快。</li><li>想上身不动、只摆下身（骨盆+双腿）：选骨盆或腰椎，点画面左上「转下身」（或按 Tab），再拖圆环。膝/肘同理：选膝盖切「转身体」，脚不动、身体绕膝转。</li><li>姿势库存在本浏览器里，记得偶尔点顶栏的备份状态做备份。</li><li>顶栏月亮/太阳按钮切换深色/浅色界面（导出图片和缩略图始终是暖白底）。</li></ul></div>`;
  const bt = [{ label: '新版说明', fn: () => { setTimeout(showWelcome, 0); } }, { label: '好', primary: true }];
  if (window.__psMobile) bt.unshift({ label: '手机操作模式', fn: () => { setTimeout(() => window.__psMobile.set(true), 0); } });
  if (hintOff()) bt.unshift({ label: '重新显示操作提示', fn: () => { try { localStorage.removeItem('ps4-hint-off'); } catch (e) { } hintLast = ''; setHint(); toast('操作提示已恢复'); } });
  dialog({ title: '快捷键与使用说明', body: d, wide: true, buttons: bt }); $('modal').querySelector('.box').classList.add('xwide');
}

/* ---------- 键盘 ---------- */
let shiftSnap = false;
addEventListener('keydown', e => { if (e.key === 'Shift' && !shiftSnap && !snapDeg) { shiftSnap = true; gizmo.setRotationSnap(15 * R); gizmo.setTranslationSnap(0.01); } });
addEventListener('keyup', e => { if (e.key === 'Shift' && shiftSnap) { shiftSnap = false; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); gizmo.setTranslationSnap(null); } });
addEventListener('blur', () => { if (shiftSnap) { shiftSnap = false; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); gizmo.setTranslationSnap(null); } });
addEventListener('keydown', e => { if (e.key === 'Alt' && !e.repeat) { e.preventDefault(); if (!altFlip) setInv(true, { temp: true }); } });
addEventListener('keyup', e => { if (e.key === 'Alt') { e.preventDefault(); if (altFlip) setInv(false, { temp: true }); } });
addEventListener('blur', () => { if (altFlip) setInv(false, { temp: true }); });
addEventListener('keydown', e => {
  const tag = e.target.tagName, typing = tag === 'TEXTAREA' || (tag === 'INPUT' && !['range', 'checkbox'].includes(e.target.type)) || tag === 'SELECT';
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); e.shiftKey ? PS.lib?.saveAs() : PS.lib?.save(); return; }
  if (e.key === 'Escape') { if (!$('modal').hidden) { closeModal(false); return; } closeMenus(); if (tool === 'note' || tool === 'arrow') setTool('rotate'); return; }
  if (typing || !$('modal').hidden) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;
  if (e.key === 'Tab' && !e.shiftKey && tool === 'rotate') { e.preventDefault(); setInv(!invMode); return; }
  if (anim && !anim.static && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (anim && !anim.static && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (anim && !anim.static && e.key === ' ' && !['BUTTON'].includes(tag)) { e.preventDefault(); togglePlay(); }
  else if (k === 'k' && anim && !anim.static) { e.preventDefault(); saveKey(); }
  else if ('1234567'.includes(e.key) && e.key.length === 1) fitView(['front', 'back', 'left', 'right', 'top', 'q34', 'video'][+e.key - 1]);
  else if (k === 'f') fitCurrent();
  else if (k === 'o') setOrtho(camera !== ortho);
  else if (k === 'r') setTool('rotate'); else if (k === 'i') setTool('ik'); else if (k === 't') setTool('move');
  else if (k === 'n') setTool('note'); else if (k === 'a') setTool('arrow');
  else if (k === 'g') $('groundBtn').click();
  else if (k === 'b') $('tgBalance').click();
  else if (k === 'l') $('libToggle').click();
  else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); PS.lib?.openRel(e.key === 'PageDown' ? 1 : -1); }
  else if (k === 'v') $('tgGhost').click();
  else if (k === 'p') $('panelToggle').click();
  else if (k === 'c') openPhotoStudio();
  else if (e.key === '\\') $('focusBtn').click();
  else if (e.key === '?' || (e.shiftKey && e.key === '/')) showHelp();
  else if (e.key === '[' || e.key === ']') { const i = JIDX[selected] ?? 0; select(JOINTS[(i + (e.key === ']' ? 1 : -1) + JOINTS.length) % JOINTS.length].id); }
  else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); $('resetOne').click(); }
});

/* ---------- 渲染循环 ---------- */
renderer.setAnimationLoop(ts => {
  tickPlay(ts); armContact?.update(); orbit.update();
  if (arrows.length) updateArrows(); if (hoverJ) updateHl();
  if (gizmo.object === sideProxy && !gizmo.dragging) syncProxy();
  if (tintGroup.visible || tintUntil) { if (tintUntil && performance.now() > tintUntil) tintUntil = 0; updateSideTint(); }
  if (tool === 'ik' && ikHandles.visible && bones.pelvis) { bones.pelvis.updateWorldMatrix(true, true); ikHandles.children.forEach(m => bones[m.userData.ik].getWorldPosition(m.position)); if (ikEnd && !gizmo.dragging) { bones[ikEnd].getWorldPosition(ikTarget.position); if (ikEnd === 'torso') bones.torso.getWorldQuaternion(ikTarget.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI)); } }
  if (MOBH.on) { gizmo.getHelper().visible = false; MOBH.frame?.(); }   // v4r4 手机模式：不画圆环，由 mobile.js 接管触摸
  if (ready && liveScene !== 'none') {
    const refBehind = !!(ref && ref.url && ref.behind);
    floor.visible = refBehind;
    const { center, radius } = bodyCenterAndRadius();
    getPhotoEngine().updateLive({ cam: camera, artIdx: Math.max(0, ART_MODES.indexOf(artStyle)), center, radius, toonCtrl, hideAux: hideLiveAux, supressed: refBehind });
  }
  renderer.render(scene, camera); labelRenderer.render(scene, camera);
});

/* ---------- 托马斯：时间轴 ---------- */
function buildTimeline() {
  if (!anim) { $('timeline').hidden = true; return; }
  if (TOON) { sceneBg = 0xf4efe6; } scene.background && applyRefLayer();
  if (anim.static) { $('timeline').hidden = true; return; }
  $('timeline').hidden = false;
  $('tlSlider').max = anim.count - 1;
  const row = $('phaseRow');
  for (const ph of anim.phases) { const b = document.createElement('button'); b.textContent = `${ph.n}·${ph.f}`; b.dataset.f = ph.f; b.onclick = () => { pause(); goFrame(ph.f); }; row.appendChild(b); }
  $('tlSlider').addEventListener('input', () => { pause(); goFrame(+$('tlSlider').value, { scrub: true }); });
  $('tlSlider').addEventListener('change', () => { scrubUndo = false; });
  $('tlPrev').onclick = () => step(-1); $('tlNext').onclick = () => step(1);
  $('tlPlay').onclick = togglePlay;
  $('tlExit').onclick = () => { pause(); if (curFrame == null) return; pushUndo(); curFrame = null; setBaseRest(); applyBase(); romAfterLoad(); fitView('front'); refreshUI(); updateTimeline(); toast('已回到 T 字站姿（可撤销）'); };
  buildKeyUI();
  updateTimeline();
}
let scrubUndo = false;
function goFrame(f, { scrub = false, play = false, silent = false } = {}) {
  for (const k in eulC) delete eulC[k];
  if (!anim) return;
  f = ((f % anim.count) + anim.count) % anim.count;
  const entering = curFrame == null;
  if (!play && !silent && !(scrub && scrubUndo)) { pushUndo(); if (scrub) scrubUndo = true; }
  if (!play && !entering && curFrame !== f && anyEdited() && $('kfAuto')?.checked) saveKey(true);
  const edited = !play && anyEdited();
  curFrame = f; setBaseFrame(f); applyBase({ rebase: !play });
  if (entering) {
    setCam(anim.cams.v0);
  }
  romAfterLoad();   // rom-r2：动画帧/底版原样；超限则对这一帧临时关（时间轴红刻度 = 超限帧）
  if (entering && !limitsOn && romTemp && !silent) toast(anim.static ? `已载入底版「${anim.short}」：有关节超出生理范围（红点），限位对它临时关闭` : '已进入托马斯动画：超限帧（时间轴红刻度）原样显示，限位对这些帧临时关闭');
  if (!entering && edited && !scrub && !anim.static) toast(`已跳到第 ${f} 帧（之前的改动可用「撤销」找回）`);
  refreshUI(); updateTimeline();
}
function step(d) { pause(); goFrame((curFrame ?? -1) + d + (curFrame == null && d < 0 ? 1 : 0)); }
function togglePlay() { if (playing) pause(); else { if (curFrame != null && anyEdited() && $('kfAuto')?.checked) saveKey(true); if (curFrame == null) goFrame(0); else pushUndo(); playing = true; playT = curFrame; lastTs = 0; $('tlPlay').textContent = '⏸'; } }
function pause() { if (!playing) return; playing = false; $('tlPlay').textContent = '▶'; if (supportEnabled) rebaseSupport(); romAfterLoad(); refreshUI(); updateTimeline(); }
function tickPlay(ts) {
  if (!playing || !anim) return;
  if (lastTs) { playT += (ts - lastTs) / 1000 * anim.fps * +$('tlSpeed').value; }
  lastTs = ts;
  const f = Math.floor(playT) % anim.count;
  if (f !== curFrame) { curFrame = f; setBaseFrame(f); applyBase(); updateTimeline(); }
}
let romFramesDirty = true, romFramesKey = null;
function updateRomFrames() {   // 时间轴红刻度：当前显示的帧序列（原版/修改版）里超出生理范围的帧
  const box = $('romFr'); if (!box || !anim || anim.static) return;
  const fr = curFrames(); if (!romFramesDirty && romFramesKey === fr) return; romFramesDirty = false; romFramesKey = fr;
  const bad = []; fr.forEach((f, i) => { const P = {}; for (const [k, v] of Object.entries(f.q)) P[k] = { x: v[0], y: v[1], z: v[2], w: v[3] }; if (ROMJ.poseOver(P, romTable).length) bad.push(i); });
  box.innerHTML = ''; box.title = bad.length ? `超出生理范围的帧：${bad.length} / ${fr.length}（这些帧原样显示，限位对它们临时关闭）` : '';
  const N = (anim.count - 1) || 1; let s0 = null;
  const seg = (a, b) => { const e = document.createElement('i'); e.style.left = (a / N * 100) + '%'; e.style.width = Math.max(0.35, (b - a) / N * 100) + '%'; box.appendChild(e); };
  bad.forEach((f, k) => { if (s0 == null) s0 = f; if (bad[k + 1] !== f + 1) { seg(s0, f); s0 = null; } });
  window.__romFrames = bad;
}
function updateTimeline() {
  if (!anim || anim.static) { updateInfo(); return; }
  updateRomFrames();
  $('tlSlider').value = curFrame ?? 0;
  $('tlFrame').textContent = curFrame == null ? 'T 姿' : `${curFrame} / ${anim.count - 1}`;
  $('tlExit').disabled = curFrame == null;
  $('phaseRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.f === curFrame));
  updateKeyUI(); updateInfo();
}
function updateInfo() {
  if (!bones.pelvis) return;
  const ed = JOINTS.filter(j => isMoved(j.id)).map(j => j.s);
  $('editInfo').textContent = playing ? '' : ed.length ? `相对底版改了：${ed.join('、')}` : '和底版一样';
  const el = $('tlInfo'); if (!el || !anim || anim.static) return;
  if (curFrame != null) {
    const fr = anim.frames[curFrame], L = fr.lock, kf = keys[curFrame], r = Math.round;
    const sup = L[0] && L[1] ? '双手撑地' : L[0] ? '左手撑地' : L[1] ? '右手撑地' : '腾空';
    const ph = anim.phases.filter(p => p.f === curFrame).map(p => p.n).join('、');
    el.innerHTML = `第 <b>${curFrame}</b> 帧${kf ? ' <span class="kfTag">◆关键帧</span>' : ''} · ${sup}${ph ? ' · ' + ph : ''}（视频肘膝角：${r(fr.a[0])}/${r(fr.a[1])}/${r(fr.a[2])}/${r(fr.a[3])}）`;
  } else el.textContent = 'T 字站姿（自由摆）';
}

/* ---------- 托马斯：关键帧编辑（与 v3r8 相同） ---------- */
let KEY_STORE = 'ps-keys-' + ANIM_NAME + (__M() ? '-' + __M().replace(/[^a-z0-9-]/g, '') : '');
let keys = {}, edFrames = null, showEdited = true, blendR = 8, linkGap = 24;
const CLEAN = QS.get('clean') === '1';
const IS_STATIC_START = STATIC_IDS.includes(ANIM_NAME);
if (!CLEAN && !IS_STATIC_START) try { const s = JSON.parse(localStorage.getItem(KEY_STORE) || 'null'); if (s) { keys = s.k || {}; blendR = s.R || 8; linkGap = s.G || 24; } } catch (e) { }
function curFrames() { return (showEdited && edFrames && !anim.static) ? edFrames : anim.frames; }
const ssm = t => t * t * (3 - 2 * t);
function recompute() {
  if (!anim || anim.static) { edFrames = null; return; }
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  if (!kfs.length) { edFrames = null; return; }
  const F = anim.frames, N = anim.count;
  const out = F.map(fr => ({ ...fr, q: { ...fr.q }, p: fr.p.slice() }));
  const chans = [...JOINTS.map(j => j.id), '__p'];
  for (const ch of chans) {
    const ks = kfs.filter(f => ch === '__p' ? keys[f].p : keys[f].q?.[ch]);
    if (!ks.length) continue;
    const dAt = f => { if (ch === '__p') return new V3().fromArray(keys[f].p).sub(new V3().fromArray(F[f].p));
      return new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().invert().multiply(new THREE.Quaternion().fromArray(keys[f].q[ch]).normalize()); };
    const D0 = ks.map(dAt);
    const zero = () => ch === '__p' ? new V3() : new THREE.Quaternion();
    const mix = (a, b, t) => ch === '__p' ? a.clone().lerp(b, t) : a.clone().slerp(b, t);
    for (let f = 0; f < N; f++) {
      let d = null;
      const i = ks.findIndex(k => k >= f);
      if (i >= 0 && ks[i] === f) d = D0[i];
      else {
        const nI = i < 0 ? -1 : i, pI = i < 0 ? ks.length - 1 : i - 1;
        if (pI >= 0 && nI >= 0 && ks[nI] - ks[pI] <= linkGap) d = mix(D0[pI], D0[nI], ssm((f - ks[pI]) / (ks[nI] - ks[pI])));
        else {
          let best = null, bw = 0;
          for (const [I, kk] of [[pI, ks[pI]], [nI, ks[nI]]]) { if (I < 0 || kk == null) continue; const w = 1 - Math.abs(f - kk) / blendR; if (w > bw) { bw = w; best = I; } }
          if (best != null) d = mix(zero(), D0[best], ssm(bw));
        }
      }
      if (!d) continue;
      if (ch === '__p') out[f].p = new V3().fromArray(F[f].p).add(d).toArray();
      else out[f].q[ch] = new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().multiply(d).toArray();
    }
  }
  edFrames = out;
}
function persist() { if (CLEAN || anim?.static) return; try { localStorage.setItem(KEY_STORE, JSON.stringify({ k: keys, R: blendR, G: linkGap, t: Date.now() })); } catch (e) { toast('浏览器不允许本地保存，记得导出工程码'); } }
function keysChanged(msg) { romFramesDirty = true; recompute(); persist(); if (curFrame != null && !playing) { setBaseFrame(curFrame); } updateKeyUI(); refreshUI(); if (msg) toast(msg); }
const _q1 = new THREE.Quaternion();
function saveKey(auto) {
  if (!anim || anim.static) return;
  if (curFrame == null) { toast('先在时间轴上选一帧'); return; }
  pause();
  const o = anim.frames[curFrame], k = { q: {} };
  for (const j of JOINTS) { const cur = bones[j.id].quaternion, oq = _q1.fromArray(o.q[j.id] || [0, 0, 0, 1]).normalize(); if (cur.angleTo(oq) > 0.3 * R) k.q[j.id] = cur.toArray().map(r4); }
  if (bones.pelvis.position.distanceTo(new V3().fromArray(o.p)) > 1e-3) k.p = bones.pelvis.position.toArray().map(r4);
  if (!Object.keys(k.q).length && !k.p) { if (keys[curFrame]) { delete keys[curFrame]; keysChanged(`第 ${curFrame} 帧和原版一样，已移除关键帧`); } else toast('这一帧和原版一样，没有可保存的改动'); return; }
  keys[curFrame] = k; showEdited = true;
  const names = Object.keys(k.q).map(id => J[id].name).concat(k.p ? ['骨盆位置'] : []);
  keysChanged(`${auto === true ? '离开前自动' : '已'}保存第 ${curFrame} 帧关键帧（${names.join('、')}）`);
}
function delKey() {
  if (curFrame == null || !keys[curFrame]) { toast('这一帧不是关键帧'); return; }
  dialog({ title: `删除第 ${curFrame} 帧的关键帧？`, buttons: [{ label: '取消' }, { label: '删除', danger: true, fn: () => { delete keys[curFrame]; keysChanged(`已删除第 ${curFrame} 帧关键帧`); } }] });
}
function setShowEdited(v) { showEdited = v; if (curFrame != null) { setBaseFrame(curFrame); if (!playing) applyBase(); } updateKeyUI(); refreshUI(); }
function exportProject() {
  const k = {}, forefoot = {};
  for (const [frame, key] of Object.entries(keys)) {
    const entries = Object.entries(key.q || {});
    const toe = entries.filter(([id]) => isForefoot(id));
    k[frame] = toe.length ? { ...key, q: Object.fromEntries(entries.filter(([id]) => !isForefoot(id))) } : key;
    if (toe.length) forefoot[frame] = Object.fromEntries(toe);
  }
  return PROJ_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, m: MODEL_ID, a: anim.id, b: ANIM_NAME, R: blendR, G: linkGap, k, ...(Object.keys(forefoot).length ? { forefoot } : {}) }));
}
function importProject(code) {
  code = code.trim().replace(/\s+/g, '');
  if (code.startsWith(CODE_PREFIX)) { const o = importCode(code); if (o.f == null) throw new Error('这个分享码不带帧号，不能当关键帧'); saveKey(); return '已把分享码存为第 ' + o.f + ' 帧关键帧'; }
  if (!code.startsWith(PROJ_PREFIX)) throw new Error('应以 PSK1.（工程码）或 PS1.（单帧分享码）开头');
  const o = JSON.parse(LZString.decompressFromEncodedURIComponent(code.slice(PROJ_PREFIX.length)) || 'null');
  if (!o || o.v !== 1 || !o.k) throw new Error('工程码无法解析');
  for (const [frame, q] of Object.entries(o.forefoot || {})) {
    if (!Object.hasOwn(o.k, frame)) continue;
    const toe = Object.entries(q || {}).filter(([id, v]) => isForefoot(id) && Array.isArray(v) && v.length === 4 && v.every(Number.isFinite));
    o.k[frame].q = { ...o.k[frame].q, ...Object.fromEntries(toe) };
  }
  keys = o.k; blendR = o.R || 8; linkGap = o.G || 24; if ($('kfR')) { $('kfR').value = blendR; $('kfG').value = linkGap; } showEdited = true;
  keysChanged(); return `已导入 ${Object.keys(keys).length} 个关键帧`;
}
function buildKeyUI() {
  if (ANIM_NAME !== 'flare') { const lab = $('phaseRow').querySelector('.lab'); lab.textContent = '托马斯全旋（' + (ANIM_NAME === 'flare-arm8legs' ? '双腿伸直版' : ANIM_NAME) + '）· 关键阶段：'; }
  const tl = $('timeline'), row = document.createElement('div'); row.className = 'kf-row'; row.id = 'kfRow';
  row.innerHTML = `<span class="seg"><button id="kfOrig">${ANIM_NAME === 'flare' ? '原版' : '底版'}</button><button id="kfEd">修改版</button></span>
    <button id="kfSave" class="primary">◆ 存为关键帧</button><button id="kfDel">删除本帧关键帧</button><label class="small" title="改了某一帧后直接切到别的帧，也会自动存成关键帧"><input type="checkbox" id="kfAuto" checked> 切帧自动保存</label>
    <label class="small">过渡 <select id="kfR"><option>4</option><option>8</option><option>12</option><option>20</option><option>30</option></select> 帧</label>
    <label class="small" title="同一关节两个关键帧相距不超过这个帧数时，中间连成一条平滑轨迹">连接 ≤<select id="kfG"><option>12</option><option>24</option><option>40</option><option>80</option></select> 帧</label>
    <button id="kfExport">导出工程码</button><button id="kfImport">导入</button><button id="kfClear">清空</button>`;
  const marks = document.createElement('div'); marks.id = 'kfMarks';
  const romFr = document.createElement('div'); romFr.id = 'romFr';   // rom-r2：超出生理范围的帧（红刻度）
  const chips = document.createElement('div'); chips.id = 'kfChips';
  const sl = $('tlSlider'), wrap = document.createElement('span'); wrap.className = 'sl-wrap'; sl.before(wrap); wrap.append(sl, romFr, marks); tl.insertBefore(row, $('tlInfo')); tl.insertBefore(chips, $('tlInfo'));
  $('kfR').value = blendR; $('kfG').value = linkGap;
  $('kfOrig').onclick = () => setShowEdited(false); $('kfEd').onclick = () => setShowEdited(true);
  $('kfSave').onclick = () => saveKey(); $('kfDel').onclick = delKey;
  $('kfR').onchange = e => { blendR = +e.target.value; keysChanged('过渡帧数：' + blendR); };
  $('kfG').onchange = e => { linkGap = +e.target.value; keysChanged('连接帧数：' + linkGap); };
  $('kfExport').onclick = () => { if (!Object.keys(keys).length) { toast('还没有关键帧'); return; } const c = exportProject(); openModal('工程码', `共 ${Object.keys(keys).length} 个关键帧（过渡 ${blendR} 帧、连接 ≤${linkGap} 帧）。整段发给 Hark，我就能按你的修改版出视频、烘焙资产。`, c, '', null); copy(c, '工程码已复制'); };
  $('kfImport').onclick = () => openModal('导入关键帧', '粘贴 PSK1. 开头的工程码（会替换当前全部关键帧），或 PS1. 开头的单帧分享码（存为那一帧的关键帧）。', '', 'PSK1.… 或 PS1.…', t => { try { toast(importProject(t)); return true; } catch (e) { $('modalMsg').textContent = e.message; return false; } });
  $('kfClear').onclick = () => { if (!Object.keys(keys).length) return; dialog({ title: '清空全部关键帧？', desc: '建议先导出工程码备份。', buttons: [{ label: '取消' }, { label: '清空', danger: true, fn: () => { keys = {}; keysChanged('已清空关键帧'); } }] }); };
  recompute(); if (curFrame != null) setBaseFrame(curFrame); updateKeyUI();
  if (!CLEAN && !localStorage.getItem(KEY_STORE)) (ANIM_NAME === 'flare' ? fetch('./anim/flare-keys-seed.json') : Promise.resolve({ ok: false })).then(r => r.ok ? r.json() : null).then(s => { if (s && !Object.keys(keys).length) { keys = s.k; keysChanged(`已载入你标的 ${Object.keys(keys).length} 个关键帧（${Object.keys(keys).join('、')} 帧）`); } }).catch(() => { });
}
function updateKeyUI() {
  if (!$('kfRow') || anim?.static) return;
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  $('kfOrig').classList.toggle('on', !showEdited); $('kfEd').classList.toggle('on', showEdited);
  $('kfDel').disabled = curFrame == null || !keys[curFrame];
  const m = $('kfMarks'); m.innerHTML = '';
  for (const f of kfs) { const s = document.createElement('i'); s.style.left = (f / ((anim.count - 1) || 1) * 100) + '%'; s.title = '关键帧 ' + f; if (f === curFrame) s.className = 'on'; m.appendChild(s); }
  const c = $('kfChips'); c.innerHTML = kfs.length ? '<span class="lab">关键帧：</span>' : '<span class="lab">还没有关键帧：选一帧 → 摆姿势 → 点「◆ 存为关键帧」（快捷键 K）。</span>';
  for (const f of kfs) { const b = document.createElement('button'); b.textContent = f; b.title = Object.keys(keys[f].q || {}).map(jointName).join('、'); if (f === curFrame) b.className = 'on'; b.onclick = () => { pause(); if (!showEdited) setShowEdited(true); goFrame(f); }; c.appendChild(b); }
}

/* ---------- 供姿势库模块与测试使用的接口 ---------- */
const PS = {
  get base() { return ANIM_NAME; }, get baseName() { return BASE_NAME[ANIM_NAME] || ANIM_NAME; }, BASES, BASE_NAME, STATIC_IDS,
  get isStatic() { return !!anim?.static; }, get ref() { return ref; }, setRef, get edited() { return anyEdited() || hasHandPose(); },
  exportCode, loadCode, importObj, parseCode, sig, poseObj, assetCode, harkText, changeBase, reloadWithBase, fitView,
  renderView, contactSheet, keypoints2D, v5Pose, analyze, groundNow, toast, dialog, openModal, copy, download, downloadText, stamp, safeName,
  getState, setState, pushUndo, clearAnno() { clearNotes(); clearArrows(); jc = {}; renderJc(); }, showTab, closeMenus,
  on(k, f) { listeners[k] ??= []; listeners[k].push(f); }, emit,
  snapThumb(size = 256) { return renderView({ w: size, h: size, transparent: false, anno: false }).canvas.toDataURL('image/webp', 0.86); },
  withCode(code, fn) { // 临时载入某个分享码做事（如生成缩略图），之后恢复当前状态
    const st = JSON.stringify(getState(true)), cam = camState(), r0 = ref, lim0 = limitsOn, lt0 = romTemp;
    try { const P = parseCode(code), b = codeBase(P.pose); if (b && b !== ANIM_NAME) { if (!(staticCache[b] && anim?.static)) return null; switchBaseSync(b, { keepPose: true }); } importObj(P.pose, false); return fn(); }
    finally { limitsOn = lim0; romTemp = lt0; $('limitToggle').checked = lim0; setState(JSON.parse(st)); applyCamState(cam); if (r0 !== ref) setRef(r0, { silent: true }); }
  },
  canRender(code) { try { const P = parseCode(code), b = codeBase(P.pose); return !b || b === ANIM_NAME || (staticCache[b] && anim?.static); } catch (e) { return false; } },
};
window.__poseStudio = { ready: false, PS, setOutline: v => window.__setOutline?.(v), get outlineMode() { return window.__toonInfo?.outline || 'hull'; }, body: BODY, switchBody, setInv: v => setInv(!!v), get inv() { return invOn(); }, movingSet: id => [...movingSet(id)], get gizmoAxis() { return gizmo.axis; }, get gizmoTarget() { return gizmo.object === sideProxy ? 'proxy' : gizmo.object?.name; }, sideProxy, wq: id => wq(id).toArray(), get keys() { return keys; }, setKeys(k) { keys = k; recompute(); }, useEdited(v) { setShowEdited(v); }, bones, exportCode, importCode, loadCode, getState, setState, setJointEuler, jointEuler, select, goFrame, limbAngles: () => limbAngles(), setCam, get frame() { return curFrame; }, get anim() { return anim; }, get edFrames() { return edFrames; },
  setTool, solveIK, get ikTarget() { return ikTarget; }, setIkEnd, ikBegin, analyze, groundNow, setOrtho, fitView, gpuPick, pinSet(v) { $('pinSel').value = v; $('pinSel').onchange({ target: $('pinSel') }); }, beginEdit, endEdit, pinFix, addNote, addArrow, get notes() { return notes; }, get arrows() { return arrows; }, get jc() { return jc; }, setJc(id, t) { jc[id] = t; renderJc(); refreshUI(); }, renderView, contactSheet, keypoints2D, v5Pose, harkText, assetCode, get ref() { return ref; }, setRef, wp: id => wp(id).toArray(), pinPoint: () => pin ? pinWorld().toArray() : null, get camera() { return camera; }, mirror, switchBaseSync, changeBase, snapDeg: v => { $('snapSel').value = String(v); $('snapSel').onchange({ target: $('snapSel') }); }, applyCamState, camState,
  rom: { ROMJ, get on() { return limitsOn; }, get temp() { return romTemp; }, get pref() { return romPref; }, get prof() { return romProf; }, get ham() { return romHam; }, get table() { return romTable; },
    over: () => romOverList(), check: () => ROMJ.checkPose(poseQ(), romTable), set: (on, user = true) => setLimits(!!on, { user }), setTable: setRomTable, applyLimit, ranges: id => romRanges(id, jointEuler(id)), get frames() { return window.__romFrames || null; } },
  art: { get style() { return artStyle; }, set: setArtStyle, modes: ART_MODES, names: ART_NAMES, catalog: ART_CATALOG },
  scene: { get id() { return liveScene; }, set: setLiveScene, ids: LIVE_SCENE_IDS, names: LIVE_SCENE_NAMES },
  photo: { render: renderPhoto, open: openPhotoStudio, scenes: PHOTO_SCENES, opt: photoOpt },
  handShapes,
  support,
  get wardrobe() { return wardrobe; },
  get armContact() { return armContact; },
  get wardrobeError() { return wardrobeError; },
  snap(w, h) { return renderView({ w, h, transparent: false, anno: false, cam: (() => { const c = camera.clone(); if (c.isPerspectiveCamera) { c.aspect = w / h; } c.updateProjectionMatrix(); return c; })() }).canvas.toDataURL('image/png'); } };
// v4r4 手机模式（mobile.js）用的内部接口：只调用现有函数，不改电脑端逻辑
window.__poseStudio.mob = {
  MOBH, THREE, bones, JOINTS, J, IKCH, IK_NAME, markerMat, markerSelMat, helpers, renderer, stage, cvs, orbit, gizmo, sideProxy, ikTarget, handShapes, support,
  get camera() { return camera; }, get selected() { return selected; }, get tool() { return tool; }, get ikEnd() { return ikEnd; }, get anim() { return anim; },
  get invOn() { return invOn(); }, get invMode() { return invMode; }, get limitsOn() { return limitsOn; },
  select, setTool, setIkEnd, ikBegin, solveIK, chestBegin, applyChestDelta, chestEnd() { chestSnap = null; }, segOf, wq, wp, setWorldQ, applyLimit, pinFix, jointEuler, beginEdit, endEdit, pause, refreshUI, updateSideTint, tintFlash,
  sideNames, movingSet, invKey, invDragBegin, invApply(D) { if (!invSnap) return; setWorldQ('pelvis', D.clone().multiply(invSnap.Qp0)); invFromPelvis(invSnap); if (multiSupportActive()) pinFix(); }, invEnd() { invSnap = null; },
  gpuPick, fitView, fitCurrent, setOrtho, updateOrthoFrustum, exportCode, loadCode, toast, openModal, dialog, copy, doExport, closeModal, undo, redo, attachGizmo,
  unmark() { for (const j of JOINTS) j.marker.material = markerMat; },
  axisSet(i, v) { axSet[i]?.set(v); }, axisEnd(i) { axSet[i]?.end(); }, get snapDeg() { return snapDeg; },
};
