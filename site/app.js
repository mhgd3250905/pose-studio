import * as THREE from 'three';
import { isNextStudio, localStorage, sessionStorage, savedStudioBase, feltTrial } from './studio-state.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { TransformControls } from 'three/addons/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';
import * as ROMJ from './rom.js';
import { applyGlide, captureGlide, glideValue, glideFlex } from './scapula03.js';
import { captureSupports, solveSupports, supportOptions, supportResiduals } from './support-pins.js';
import { PHOTO_SCENES, PHOTO_SCENE_MAP, createPhotoSceneEngine, isRetiredScene } from './photo-scenes.js';
import { ART_CATALOG as ALL_ART, ART_MODES, NEXT_ART_CATALOG, NEXT_ART_MODES, artIndex, restoreArtId } from './art-catalog.js';
import { FACE_EYES, FACE_MOUTHS, FACE_BROWS, FACE_PRESETS, DEFAULT_FACE, normalizeFace, isDefaultFace, matchFacePreset, faceMiniSvg } from './face-expr.js';
import { HAIR_STYLES, HAIR_COLORS, CAP_COLORS, CAP_COLOR_STYLES, capColorLabel } from './hair-catalog.js';
import { isValidSlotColor } from './wardrobe-palettes.js';
import * as Fingers from './finger-rig.js';
import { padOffsets04 } from './footwork.js';
import { createFingerPanel } from './finger-panel.js';
import { createFingerFocus } from './finger-focus.js';
import { createGroundContact } from './ground-contact.js';
import { createSmplxImporter, looksLikeSmplxJson } from './smplx-import.js';
import { createCameraRig, LENS_CATALOG, LENS_MAP, DEFAULT_LENS_ID } from './camera-rig.js';
import { createAgentWorld, worldSchema } from './agent-world.js';
import { createCameraTrack, cameraTrackSchema } from './camera-track.js';
import {
  FELT04_MATERIALS, FELT04_MAT_IDS, FELT04_MAT_MAP, FELT04_LOOKS,
  FELT04_SUITS, FELT04_SUIT_IDS, FELT04_SUIT_MAP,
  FELT04_TOPS, FELT04_TOP_IDS, FELT04_TOP_MAP,
  FELT04_BOTTOMS, FELT04_BOTTOM_IDS, FELT04_BOTTOM_MAP,
  FELT04_DEFAULT_TOP_COLOR, FELT04_DEFAULT_BOTTOM_COLOR,
  FELT04_TOP_SWATCHES, FELT04_BOTTOM_SWATCHES,
  FELT04_FACE_IDS,
  FELT04_HAIRS, FELT04_HAIR_IDS, FELT04_HAIR_MAP,
  FELT04_DEFAULT_HAIR_COLOR, FELT04_HAIR_SWATCHES,
  FELT04_SHOE_STYLES, FELT04_SHOE_STYLE_IDS, FELT04_SHOE_STYLE_MAP,
  FELT04_SHOE_COLORWAYS, FELT04_DEFAULT_SHOE_STYLE,
  normalizeFelt04Material, normalizeFelt04Suit,
  normalizeFelt04Top, normalizeFelt04Bottom, normalizeFelt04Hex,
  normalizeFelt04Face, normalizeFelt04Hair, normalizeFelt04HairColor,
  normalizeFelt04ShoeStyle, resolveFelt04ShoePalette,
} from './felt04-materials.js';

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
//   都用 v3r3 骨架（20 关节名/静止姿/层级逐值相同），分享码/工程码/底版不用转换；?model=v6j / ?model=v5 仍可直接解析。
const QS = new URLSearchParams(location.search);
if (isNextStudio) {
  QS.set('body', 'next3');
  QS.delete('model'); QS.delete('skin'); QS.delete('wardrobe');
  if (!QS.has('inspect')) QS.set('inspect', '0');
  if (!QS.has('expr')) {
    if (!QS.has('mouth')) QS.set('mouth', 'smile');
    if (!QS.has('brow')) QS.set('brow', 'up');
  }
}
const RAW_MODEL = QS.get('model') || '';
const IS_R17 = RAW_MODEL === 'r17';
const MODEL = IS_R17 ? '' : (!RAW_MODEL || RAW_MODEL === 'v6j' || RAW_MODEL === 'v5') ? 'v3r3' : RAW_MODEL.replace(/[^a-z0-9-]/g, '');
const __M = () => MODEL;
const MODEL_ID = MODEL.startsWith('v3') ? 'v3-armfix-r2' : 'r17-real2';
const CODE_PREFIX = 'PS1.', ASSET_PREFIX = 'PSA1.', PROJ_PREFIX = 'PSK1.';
const TOON = MODEL.startsWith('v3') && (QS.get('skin') || 'toon') === 'toon';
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
const BASE_TIP = structuredClone(TIP);
const BASE_PIN_OFF = structuredClone(PIN_OFF);
let activeDisabledJoints = new Set();
let activeMergedInto = {};
let activePalmOffsets = null;
const isJointEditable = id => Boolean(bones[id] && J[id] && !activeDisabledJoints.has(id));
const activeJointOf = id => activeMergedInto[id] || id;

function syncForefootRegistry(metadata) {
  const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  // Idempotently reset forefoot entries before registering the active character's toes.
  for (let i = JOINTS.length - 1; i >= LEGACY_JOINTS.length; i--) {
    const removed = JOINTS.pop();
    delete J[removed.id];
    delete JIDX[removed.id];
  }
  const select = $('pinSel');
  for (const [id, { foot }] of Object.entries(FOREFOOT)) {
    delete PARENT[id];
    delete CHILD[foot];
    delete TIP[id];
    delete PIN_OFF[id];
    delete PIN_NAME[id];
    delete PART[id];
    const legKey = foot === 'leftFoot' ? 'leftLeg' : 'rightLeg';
    const li = LIMBS[legKey].indexOf(id);
    if (li >= 0) LIMBS[legKey].splice(li, 1);
    const segIdx = GHOST_SEG.findIndex(([a, b]) => a === foot && b === id);
    if (segIdx >= 0) GHOST_SEG.splice(segIdx, 2, [foot, `TIP:${foot}`]);
    if (select) {
      const opt = select.querySelector(`option[value="${id}"]`);
      if (opt) opt.remove();
    }
  }
  for (const [id, { g, name, foot }] of Object.entries(FOREFOOT)) {
    const support = metadata?.[id];
    if (!bones[id] || !bones[foot] || !point(support?.pin) || !point(support?.tip)) continue;
    const joint = { g, id, name, s: name, hinge: true, lim: ROMJ.forefootLimit, ax: ['上翘(-)/下扣(+)'] };
    JIDX[id] = JOINTS.length; J[id] = joint; JOINTS.push(joint);
    PARENT[id] = foot; CHILD[foot] = id; TIP[id] = support.tip.slice();
    PIN_NAME[id] = PART[id] = name; PIN_OFF[id] = support.pin.slice();
    LIMBS[foot === 'leftFoot' ? 'leftLeg' : 'rightLeg'].push(id);
    const segment = GHOST_SEG.findIndex(([a, b]) => a === foot && b === `TIP:${foot}`);
    if (segment >= 0) GHOST_SEG.splice(segment, 1, [foot, id], [id, `TIP:${id}`]);
    if (select) select.add(new Option(name, id), select.querySelector('[value=head]'));
  }
}
function registerForefoot(metadata) { syncForefootRegistry(metadata); }

const IKCH = { leftHand: ['leftUpperArm', 'leftForearm', 'leftHand'], rightHand: ['rightUpperArm', 'rightForearm', 'rightHand'], leftFoot: ['leftThigh', 'leftShin', 'leftFoot'], rightFoot: ['rightThigh', 'rightShin', 'rightFoot'] };
const IK_NAME = { leftHand: '左手', rightHand: '右手', leftFoot: '左脚', rightFoot: '右脚', torso: '胸背（顶背/沉胸）' };
const FLEX_AX = { leftForearm: [0, -1, 0], rightForearm: [0, 1, 0], leftShin: [1, 0, 0], rightShin: [1, 0, 0] };
const limbOf = id => ((id === 'torso' || id === 'spineUpper') && isJointEditable('torso')) ? 'torso' : (Object.keys(IKCH).find(e => IKCH[e].includes(id)) || null);

/* ---------- 底版 ---------- */
const STATIC_ONLY = !!window.__STUDIO_ONLINE__?.staticOnly;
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
  ['flare-arm8legs', '托马斯全旋', 'anim', '162 帧动画 · 正面循环 R2（会刷新页面）'],
].filter(([, , group]) => !STATIC_ONLY || group !== 'anim');
const isStaticId = id => id.startsWith('bboy-') || id.startsWith('base-');
const BASE_NAME = Object.fromEntries(BASES.map(([id, lab]) => [id, lab]));
const STATIC_IDS = BASES.filter(b => isStaticId(b[0])).map(b => b[0]);
if (STATIC_ONLY && QS.has('anim') && !STATIC_IDS.includes(QS.get('anim'))) {
  QS.delete('anim');
  const url = new URL(location.href);
  url.searchParams.delete('anim');
  history.replaceState(history.state, '', url);
}
const BODY_DEFAULT = 'v6j';   // 主线人体为关节 r3；V5 对照用 ?body=v5 或界面「模型」按钮
const BODIES = { v6j: { glb: 'coach-v6j', wf: true, wa: true, jf: true, name: '关节优化 r3' }, v5: { glb: 'coach-v3r3-wristfix', wf: true, name: 'V5' }, v3r3: { glb: 'coach-v3r3', name: 'v3r3（v3r7 线上）' } };
const RAW_BODY = (RAW_MODEL === 'v6j' || RAW_MODEL === 'v5') ? RAW_MODEL : QS.get('body');
const previewVersions = { next: 1, next2: 2, next3: 3, next4: 4 };
const previewBodies = Object.keys(previewVersions);
const previewName = id => 'Next 0' + previewVersions[id];
const BODY = MODEL === 'v3r3' ? (previewBodies.includes(RAW_BODY) ? 'v6j' : BODIES[RAW_BODY] ? RAW_BODY : BODY_DEFAULT) : null;
const BODY_CFG = BODY ? BODIES[BODY] : {};
let ANIM_NAME = (QS.get('anim') || (IS_R17 ? 'flare' : isNextStudio ? savedStudioBase() || 'bboy-stand' : 'bboy-airchair-a')).replace(/[^a-z0-9-]/g, '');
if (STATIC_ONLY && !STATIC_IDS.includes(ANIM_NAME)) ANIM_NAME = 'bboy-stand';
const animUrl = id => MODEL ? fetch('./anim/' + id + '-' + MODEL + '.json').then(r => r.ok ? r : fetch('./anim/' + id + '.json')) : fetch('./anim/' + id + '.json');
const animCache = {};
const fetchAnim = id => animCache[id] ??= animUrl(id).then(r => r.ok ? r.json() : null).catch(() => null);
const animP = fetchAnim(ANIM_NAME);
const staticCache = {};
const IS_V3 = MODEL.startsWith('v3');
const staticP = Promise.all((IS_V3 ? STATIC_IDS : []).map(id => fetchAnim(id).then(j => { if (j?.static) staticCache[id] = j; })));

/* ---------- 场景 ---------- */
const stage = document.getElementById('stage');
const ecoPreview = isNextStudio && QS.get('quality') === 'eco';
const fastEdits = isNextStudio && QS.get('quality') !== 'full';
const liveStageOrigin = isNextStudio ? [0, 0, 0] : null;
function showWebGLRecovery(message) {
  window.__studioLoad?.finish();
  const loading = $('loading');
  if (loading) loading.hidden = true;
  let host = $('webglRecovery');
  if (!host) {
    host = document.createElement('div');
    host.id = 'webglRecovery';
    (stage || document.body).appendChild(host);
  }
  host.hidden = false;
  if (isNextStudio) {
    host.innerHTML = document.documentElement.lang==='en' ? `<div class="webgl-rec-card"><strong>3D preview unavailable</strong>
      <p>Try a lower preview resolution. Your outfit, library and export size will stay the same.</p>
      <button type="button" id="webglEcoBtn" class="primary">Use lightweight preview</button>
      <button type="button" id="webglReloadBtn">Reload</button></div>` :
    `<div class="webgl-rec-card"><strong>${message}</strong>
      <p>可降低预览分辨率再试。角色造型、作品库和导出尺寸都会保留。</p>
      <button type="button" id="webglEcoBtn" class="primary">使用轻量预览</button>
      <button type="button" id="webglReloadBtn">重新加载</button></div>`;
    $('webglEcoBtn').onclick = () => {
      const url = new URL(location.href);
      url.searchParams.set('quality','eco');
      location.assign(url);
    };
    $('webglReloadBtn').onclick = () => location.reload();
    return;
  }
  host.innerHTML = `<div class="webgl-rec-card">
    <div style="font-weight:700;margin-bottom:6px">${message}</div>
    <div style="font-size:12px;color:var(--text-3,#666);margin-bottom:12px">若浏览器刚发生过显存崩溃，请先完全关闭所有浏览器窗口后重新打开；也可重置为默认轻量服装后刷新。</div>
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
      <button type="button" id="webglResetWardrobeBtn" style="padding:7px 14px;border-radius:8px;border:0;background:var(--accent,#e86a24);color:#fff;font-weight:600;cursor:pointer">重置默认服装并重试</button>
      <button type="button" id="webglReloadBtn" style="padding:7px 14px;border-radius:8px;border:1px solid var(--border,#ccc);background:transparent;color:inherit;cursor:pointer">仅刷新页面</button>
    </div>
  </div>`;
  $('webglResetWardrobeBtn')?.addEventListener('click', () => {
    try { localStorage.removeItem('ps4-wardrobe'); } catch {}
    location.reload();
  });
  $('webglReloadBtn')?.addEventListener('click', () => location.reload());
}
function hideWebGLRecovery() {
  $('webglRecovery')?.remove();
}
function createRenderer() {
  for (const antialias of ecoPreview ? [false] : [true, false]) {
    try {
      return new THREE.WebGLRenderer({ antialias, preserveDrawingBuffer: true, alpha: true });
    } catch {}
  }
  showWebGLRecovery('WebGL 图形上下文创建失败');
  throw new Error('WEBGL_UNAVAILABLE');
}
const renderer = createRenderer();
const rawRender = renderer.render.bind(renderer);
let redraw = true, exporting = false, contextLost = false;
function invalidateStage() { redraw = true; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// 避免 Three.js 在每个材质 linkProgram 后同步调用 gl.getProgramInfoLog 阻塞 Windows D3D11 并行编译（调试用 ?gldebug=1）
renderer.debug.checkShaderErrors = QS.get('gldebug') === '1';
stage.appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  contextLost = true;
  if (isNextStudio && window.__poseStudio?.ready) emit('beforeReload');
  showWebGLRecovery('WebGL 图形上下文已丢失');
});
renderer.domElement.addEventListener('webglcontextrestored', () => { hideWebGLRecovery(); location.reload(); });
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
const hemi = new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 4, 3); scene.add(sun);
const rim = new THREE.DirectionalLight(0xffffff, 0.6); rim.position.set(-3, 2, -3); scene.add(rim);
const grid = new THREE.GridHelper(4, 20, 0x8a93a3, 0xc3c8d2); scene.add(grid);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfe3ea, transparent: true, opacity: .5 }));
floor.position.y = -0.001; scene.add(floor);
// v4r3 主题：只换地面圆颜色（toon 画法、圆环、辅助线不变）；导出用浅色（见 hideForExport）
// On paper the regular grey ground disc cuts across the illustration.
const paperModes = new Set(['indie','pen','oil-classic','arcane','ghibli','cel-anime','court-ink','pop-noir','risograph','concept-paint','fashion-ink','wool-felt','vinyl-toy']);
const lightPaper = new THREE.Color(0xf4efe6), darkPaper = new THREE.Color(0x262933);
function applySceneTheme() {
  const L = floor.userData.light;
  if (!L) return;
  const dark = document.documentElement.dataset.theme === 'dark';
  floor.material.color.setHex(dark ? 0x5c606a : L[0]);
  floor.material.opacity = paperModes.has(artStyle) ? 0 : dark ? .5 : L[1];
}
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

function resize(pixelRatio) {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  if (pixelRatio == null) {
    // Bound the six screen-space targets on large/high-DPI displays.
    // Printed images set their own drawing buffer and keep full resolution.
    const scale = Math.min(devicePixelRatio, ecoPreview ? 1 : 2);
    pixelRatio = isNextStudio && QS.get('quality') !== 'full'
      ? Math.min(scale, Math.sqrt((ecoPreview ? 1200000 : 3200000) / (w * h)), 4096 / Math.max(w,h)) : scale;
  }
  const canvas = renderer.domElement;
  if (canvas.width !== Math.floor(w * pixelRatio) || canvas.height !== Math.floor(h * pixelRatio) || renderer.getPixelRatio() !== pixelRatio) {
    renderer.setDrawingBufferSize(w, h, pixelRatio);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    labelRenderer.setSize(w, h);
  }
  invalidateStage();
  persp.aspect = w / h; persp.updateProjectionMatrix(); updateOrthoFrustum();
}
function updateOrthoFrustum() { const a = (stage.clientWidth / stage.clientHeight) || 1, hh = ortho.userData.hh || 1.2; ortho.left = -hh * a; ortho.right = hh * a; ortho.top = hh; ortho.bottom = -hh; ortho.updateProjectionMatrix(); }
new ResizeObserver(() => { resize(); stage.classList.toggle('narrow', stage.clientWidth < 790); clampRigFloat(); clampCamPad(); clampArtBar(); }).observe(stage); resize();

/* ---------- 状态 ---------- */
const bones = {};
const agentWorld = createAgentWorld(scene,bones,()=>{
  photoEngine?.markLiveShadowDirty(true);
  invalidateStage();
});
let pelvisRest = new V3();
const nativePelvisRest = new V3();
let charRootScale = 1;
const studioAbsToCharPelvis = (v, out = new V3()) => out.copy(v).sub(nativePelvisRest).multiplyScalar(charRootScale).add(pelvisRest);
const charPelvisToStudioAbs = (v, out = new V3()) => out.copy(v).sub(pelvisRest).divideScalar(charRootScale || 1).add(nativePelvisRest);
const studioOffsetToCharPelvis = (v, out = new V3()) => out.copy(v).multiplyScalar(charRootScale).add(pelvisRest);
const charPelvisToStudioOffset = (v, out = new V3()) => out.copy(v).sub(pelvisRest).divideScalar(charRootScale || 1);
let nativeChar = null, activeChar = null, pendingCharRef = null, nativeOutlineState = null, vrmBusy = false;
const activeCharCaps = () => activeChar?.caps || {
  wardrobe: !!wardrobe,
  hair: !!toonCtrl?.setHair,
  face: !!toonCtrl?.face,
  fingers: !!fingerRig || handBindings.length > 0,
  scapula03: nextBody === 'next3',
  artStyles: !!toonCtrl,
  tissue: !!tissue,
};
function syncActiveCharacter() {
  if (activeChar && activeChar.kind !== 'native') activeChar.sync();
}
function syncCharacterLod() {
  if (!activeChar?.setInteractive) return;
  const interactive = !exporting && !!(playing || editing || gizmo.dragging || mocapPlayer?.playing);
  activeChar.setInteractive(interactive);
}
const restWorld = {};
let selected = null, limitsOn = true /* rom 段按偏好重设 */, tool = 'rotate', snapDeg = 0, pin = '', autoGround = false;
let gizmoVisible = true, cleanPreview = false, cleanBackup = null;
let camPanMode = false, spacePan = false;
const isPanActive = () => camPanMode || spacePan;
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
const base = { q: {}, p: new V3(), scapula03: 0 };
let ready = false;
const listeners = { change: [], base: [] };
const emit = (k, ...a) => { for (const f of listeners[k] || []) try { f(...a); } catch (e) { console.error(e); } };

/* ---------- 加载模型 ---------- */
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const wardrobeRequested = BODY === 'v6j' && (RAW_BODY === 'next4' || QS.get('wardrobe') !== '0');
// Next shares r3's pose format and rig, and is selected only for this URL.
const nextBody = wardrobeRequested && previewBodies.includes(RAW_BODY) ? RAW_BODY : null;
// The third candidate starts on the full skin. An explicit inspect=0
// keeps the restored outfit visible across reloads and base changes.
const inspectOnLoad = nextBody === 'next4' || (nextBody === 'next3' ? QS.get('inspect') !== '0' : QS.get('inspect') === '1');
let tissue = null;
let wardrobe = null, wardrobeError = null;
let bodyShape = null, garmentFit = null, layerAO = null;
const BODY_SHAPE_STORE = 'ps4-body-shape';
function readStoredBodyShape() {
  if (QS.get('clean') === '1') return null;
  try {
    const raw = localStorage.getItem(BODY_SHAPE_STORE);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveStoredBodyShape(state) {
  if (QS.get('clean') === '1') return;
  try { localStorage.setItem(BODY_SHAPE_STORE, JSON.stringify(state)); } catch {}
}
let armContact = null;
let toonCtrl = null;
const STUDIO_POPS = [
  ['artPop', 'artPickBtn'],
  ['scenePop', 'scenePickBtn'],
  ['wardrobePop', 'wardrobePickBtn'],
  ['hairPop', 'hairPickBtn'],
  ['facePop', 'facePickBtn'],
];
function closeStudioPops(exceptPop = '') {
  for (const [pid, bid] of STUDIO_POPS) {
    if (pid === exceptPop) continue;
    const pop = $(pid), btn = $(bid);
    if (pop) pop.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
}
function toggleStudioPop(pid, bid) {
  const pop = $(pid), btn = $(bid);
  if (!pop || !btn) return;
  const wasOpen = !pop.hidden;
  closeStudioPops();
  if (wasOpen) return;
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  const sr = stage.getBoundingClientRect(), br = btn.getBoundingClientRect();
  const pw = pop.offsetWidth || 340, ph = pop.offsetHeight || 240;
  let left = br.left - sr.left;
  left = Math.max(8, Math.min(sr.width - pw - 8, left));
  const below = br.bottom - sr.top + 8;
  const top = (below + ph <= sr.height - 8) ? below : Math.max(8, br.top - sr.top - ph - 8);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}
addEventListener('click', e => { if (!e.target.closest('.art-pick, .art-pop, .scene-pop, .studio-pop, .face-pop')) closeStudioPops(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeStudioPops(); });
if (!wardrobeRequested) {
  if ($('wardrobePickBtn')) $('wardrobePickBtn').hidden = true;
  const ws = document.querySelector('#artBar [data-sep="wardrobe"]'); if (ws) ws.hidden = true;
}

const ARTBAR_POS_STORE = 'ps4-artbar-pos';
let artBarDragReady = false;
function clampArtBar(nx, ny, { persist = false } = {}) {
  const ab = $('artBar');
  if (!ab || !ab.classList.contains('artbar-custom') || !stage) return;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  const bw = ab.offsetWidth || 320, bh = ab.offsetHeight || 34;
  if (!sw || !sh) return;
  const curX = Number.isFinite(nx) ? nx : (parseFloat(ab.style.left) || 8);
  const curY = Number.isFinite(ny) ? ny : (parseFloat(ab.style.top) || 56);
  const x = Math.round(Math.max(8, Math.min(Math.max(8, sw - bw - 8), curX)));
  const y = Math.round(Math.max(8, Math.min(Math.max(8, sh - bh - 8), curY)));
  ab.style.left = x + 'px';
  ab.style.top = y + 'px';
  if (persist) { try { localStorage.setItem(ARTBAR_POS_STORE, JSON.stringify({ x, y })); } catch {} }
}
function resetArtBar({ silent = false } = {}) {
  const ab = $('artBar');
  if (!ab) return;
  ab.classList.remove('artbar-custom', 'artbar-arming', 'dragging');
  ab.style.left = '';
  ab.style.top = '';
  try { localStorage.removeItem(ARTBAR_POS_STORE); } catch {}
  if (!silent) toast('快捷控制条已回到顶部默认位置');
}
function initArtBarDrag() {
  const ab = $('artBar'), grip = $('abGrip');
  if (!ab || artBarDragReady) return;
  artBarDragReady = true;
  if (QS.get('clean') !== '1') {
    try {
      const saved = JSON.parse(localStorage.getItem(ARTBAR_POS_STORE) || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        ab.classList.add('artbar-custom');
        requestAnimationFrame(() => clampArtBar(saved.x, saved.y));
      }
    } catch {}
  }

  let drag = null, holdTimer = 0, suppressNextClick = false;
  const clearTimer = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } };
  const startDrag = e => {
    if (!drag || drag.startedDrag) return;
    clearTimer();
    drag.startedDrag = true;
    suppressNextClick = true;
    closeStudioPops();
    const sr = stage.getBoundingClientRect(), br = ab.getBoundingClientRect();
    drag.ox = br.left - sr.left;
    drag.oy = br.top - sr.top;
    ab.classList.remove('artbar-arming');
    ab.classList.add('artbar-custom', 'dragging');
    clampArtBar(drag.ox, drag.oy);
    try { ab.setPointerCapture(e.pointerId); } catch {}
  };

  ab.addEventListener('click', e => {
    if (!suppressNextClick) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    suppressNextClick = false;
  }, true);

  ab.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTimer();
    const isGrip = !!e.target.closest('#abGrip');
    if (isGrip) e.preventDefault();
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastEvent: e, startedDrag: false, isGrip };
    ab.classList.add('artbar-arming');
    holdTimer = setTimeout(() => {
      if (drag && !drag.startedDrag) startDrag(drag.lastEvent || e);
    }, isGrip ? 90 : 260);
  });

  ab.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    drag.lastEvent = e;
    if (drag.startedDrag) {
      e.preventDefault();
      e.stopPropagation();
      clampArtBar(drag.ox + e.clientX - drag.x0, drag.oy + e.clientY - drag.y0);
      return;
    }
    const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    if (drag.isGrip && dist > 3) {
      startDrag(e);
    } else if (!drag.isGrip && dist > 7) {
      clearTimer();
      ab.classList.remove('artbar-arming');
      drag = null;
    }
  });

  const endDrag = e => {
    if (!drag || (e.pointerId != null && drag.id !== e.pointerId)) return;
    clearTimer();
    const wasDragging = drag.startedDrag;
    drag = null;
    ab.classList.remove('artbar-arming', 'dragging');
    if (wasDragging) {
      clampArtBar(undefined, undefined, { persist: true });
      setTimeout(() => { suppressNextClick = false; }, 0);
    }
  };
  ab.addEventListener('pointerup', endDrag);
  ab.addEventListener('pointercancel', endDrag);
  ab.addEventListener('lostpointercapture', endDrag);
  ab.addEventListener('dblclick', e => {
    if (e.target.closest('#abGrip') || !e.target.closest('.art-pick')) {
      resetArtBar();
    }
  });
}

const ART_STORE = 'ps4-art-style';
const ART_CATALOG = isNextStudio ? NEXT_ART_CATALOG : ALL_ART;
const AVAILABLE_ART = isNextStudio ? NEXT_ART_MODES : ART_MODES;
const restoreArt = id => restoreArtId(id, isNextStudio);
const ART_MAP = Object.fromEntries(ART_CATALOG.map(x => [x.id, x]));
const ART_NAMES = Object.fromEntries(ART_CATALOG.map(x => [x.id, x.name]));
let artStyle = (() => {
  const q = restoreArt(QS.get('art')); if (AVAILABLE_ART.includes(q)) return q;
  try { const s = restoreArt(localStorage.getItem(ART_STORE)); if (AVAILABLE_ART.includes(s)) return s; } catch {}
  return isNextStudio ? 'court-ink' : 'cel';
})();
function syncArtUI() {
  const meta = ART_MAP[artStyle] || ART_CATALOG[0];
  const nm = $('artCurName'), dot = $('artDot');
  if (nm) nm.textContent = meta.short;
  if (dot) dot.style.background = meta.sw;
  document.querySelectorAll('#artPop [data-art]').forEach(b => b.classList.toggle('on', b.dataset.art === artStyle));
}
function closeArtPop() { closeStudioPops(); }
let artPending = null;
function setArtStyle(mode, { silent = false, interactive = false } = {}) {
  const id = restoreArt(mode);
  artStyle = AVAILABLE_ART.includes(id) ? id : 'cel';
  stage.dataset.art = artStyle;
  if (activeCharCaps().artStyles) toonCtrl?.setArtStyle?.(artStyle);
  applySceneTheme();
  syncArtUI();
  try { localStorage.setItem(ART_STORE, artStyle); } catch {}
  artPending = null;
  stage.removeAttribute('aria-busy');
  if (isNextStudio && interactive && ready && activeCharCaps().artStyles) {
    try {
      const job = window.__ssOutline?.prepareViewport?.(camera, liveScene === 'none' && paperModes.has(artStyle));
      if (job) {
        stage.setAttribute('aria-busy', 'true');
        const done = job.catch(error => console.warn('Style warmup',error)).finally(() => {
          if (artPending === done) {
            artPending = null;
            stage.removeAttribute('aria-busy');
            invalidateStage();
          }
        });
        artPending = done;
      }
    } catch (error) { console.warn('Style warmup',error); }
  }
  dispatchEvent(new Event('ps-art'));
  if (!silent) toast('画风：' + (ART_NAMES[artStyle] || artStyle));
  return artStyle;
}
if (!isNextStudio && $('artPop')) {
  $('artPop').innerHTML = ART_CATALOG.map(a => `<button type="button" data-art="${a.id}" class="${a.id === artStyle ? 'on' : ''}" role="menuitem"><i style="background:${a.sw}"></i><span><b>${a.name}</b><small>${a.sub}</small></span></button>`).join('');
  $('artPop').querySelectorAll('[data-art]').forEach(b => { b.onclick = () => { setArtStyle(b.dataset.art); closeStudioPops(); }; });
}
if ($('artPickBtn')) {
  $('artPickBtn').title = `切换 ${ART_CATALOG.length} 种美学画风`;
  $('artPickBtn').onclick = e => {
    e.stopPropagation();
    closeMenus();
    toggleStudioPop('artPop', 'artPickBtn');
    $('artPop')?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
}
stage.dataset.art = artStyle;
syncArtUI();

const SCENE_STORE = 'ps4-live-scene';
const LIVE_SCENE_CATALOG = [
  { id: 'none',      short: '极简',   name: '极简 · 画风底图', sub: '跟随画风切换背景',     sw: 'linear-gradient(135deg,#f6f1e8 0%,#e5ddd0 100%)' },
  { id: 'dancehall', short: '练舞室', name: '阳光练舞室', sub: '橡木地板、窗格日光与镜壁', sw: 'linear-gradient(135deg,#ffe9c4 0%,#d8b07b 55%,#7d6247 100%)' },
  { id: 'rooftop',   short: '天台',   name: '日落天台',   sub: '水泥天台、矮栏与晚霞天空', sw: 'linear-gradient(135deg,#ffbe7a 0%,#e27664 52%,#4c4b6e 100%)' },
  { id: 'court',     short: '球场',   name: '街头球场',   sub: '复古涂装球场地面与晴空',   sw: 'linear-gradient(135deg,#8ec9f5 0%,#4f80a8 52%,#b96548 100%)' },
  { id: 'stage',       short: '舞台',     name: '聚光舞台',   sub: 'Cypher 发光圆环与顶聚光', sw: 'linear-gradient(135deg,#5a78b8 0%,#26304c 55%,#121521 100%)' },
  { id: 'battle-stage',    short: '决战台', name: '街舞决战台', sub: '灯光桁架、体积射灯与街舞竞技台', sw: 'linear-gradient(135deg,#00e5ff 0%,#151b2d 42%,#ff2e7a 72%,#ffb020 100%)' },
  { id: 'graffiti-cypher', short: '涂鸦墙', name: '嘻哈涂鸦墙', sub: '街头狂野涂鸦壁画、音响堆与涂鸦圆场', sw: 'linear-gradient(135deg,#ff3b5c 0%,#ffb820 34%,#00d4ff 68%,#262936 100%)' },
  { id: 'neon-block',      short: '霓虹台', name: '霓虹涂鸦台', sub: '赛博霓虹光管、潮酷涂鸦台与湿地面反光', sw: 'linear-gradient(135deg,#ff2a85 0%,#4e24a8 45%,#00e5ff 80%,#ffe02e 100%)' },
  { id: 'felt-stage',      short: '毛毡台', name: '毛毡小舞台', sub: '拼布缝线毛毡地垫、深色羊毛幕布、毛毡迷你音箱与暖光吊灯', sw: 'linear-gradient(135deg,#2a2630 0%,#453832 38%,#e5cba8 74%,#d5896c 100%)' },
  { id: 'suede-dohyo',     short: '麂皮台', name: '国技馆麂皮台', sub: '红牛国技馆方座圆台、粉雾麂皮舞池、四角桧木行灯与对称音箱立旗', sw: 'linear-gradient(135deg,#172448 0%,#9e242a 42%,#c8b296 74%,#2258b0 100%)' },
  { id: 'zaun',        short: '祖安',     name: '祖安底城',   sub: '铁桥涂鸦、青绿迷雾与暖琥珀光', sw: 'linear-gradient(135deg,#2ce6c8 0%,#16464f 48%,#b65a34 84%,#111622 100%)' },
].filter(s => feltTrial ? s.id === 'none' : !isRetiredScene(s.id));
const LIVE_SCENE_IDS = LIVE_SCENE_CATALOG.map(x => x.id);
const DEFAULT_SCENE = LIVE_SCENE_IDS[0];
const restoreSceneId = id => isRetiredScene(id) ? DEFAULT_SCENE : id;
const LIVE_SCENE_MAP = Object.fromEntries(LIVE_SCENE_CATALOG.map(x => [x.id, x]));
const LIVE_SCENE_NAMES = Object.fromEntries(LIVE_SCENE_CATALOG.map(x => [x.id, x.name]));
let liveScene = (() => {
  const q = restoreSceneId(QS.get('scene')); if (LIVE_SCENE_IDS.includes(q)) return q;
  try { const s = localStorage.getItem(SCENE_STORE); if (LIVE_SCENE_IDS.includes(s)) return s; } catch {}
  return DEFAULT_SCENE;
})();
function syncSceneUI() {
  const meta = LIVE_SCENE_MAP[liveScene] || LIVE_SCENE_CATALOG[0];
  if ($('sceneCurName')) $('sceneCurName').textContent = meta.short;
  if ($('sceneDot')) $('sceneDot').style.background = meta.sw;
  if ($('scenePop')) $('scenePop').querySelectorAll('[data-sc]').forEach(b => b.classList.toggle('on', b.dataset.sc === liveScene));
}
function setLiveScene(id, { silent = false } = {}) {
  liveScene = LIVE_SCENE_IDS.includes(id) ? id : DEFAULT_SCENE;
  stage.dataset.scene = liveScene;
  syncSceneUI();
  if (liveScene !== 'none') photoOpt.theme = liveScene;
  if (ready) {
    const pe = getPhotoEngine();
    pe.setLiveScene(liveScene, { toonCtrl: activeCharCaps().artStyles ? toonCtrl : null });
    pe.markLiveShadowDirty(true);
    floor.visible = liveScene === 'none' || !!(ref && ref.url && ref.behind);
    const targetId = liveScene;
    pe.ensureStageReady?.(targetId, () => {
      if (liveScene === targetId) { pe.markLiveShadowDirty(true); invalidateStage(); }
    });
  }
  try { localStorage.setItem(SCENE_STORE, liveScene); } catch {}
  dispatchEvent(new Event('ps-scene'));
  if (!silent) toast('场景：' + (LIVE_SCENE_NAMES[liveScene] || liveScene));
  return liveScene;
}
if (!isNextStudio && $('scenePop')) {
  $('scenePop').innerHTML = LIVE_SCENE_CATALOG.map(s => `<button type="button" data-sc="${s.id}" class="${s.id === liveScene ? 'on' : ''}" role="menuitem"><i style="background:${s.sw}"></i><span><b>${s.name}</b><small>${s.sub}</small></span></button>`).join('');
  $('scenePop').querySelectorAll('[data-sc]').forEach(b => { b.onclick = () => { setLiveScene(b.dataset.sc); closeStudioPops(); }; });
}
if ($('scenePickBtn')) $('scenePickBtn').onclick = e => { e.stopPropagation(); closeMenus(); toggleStudioPop('scenePop', 'scenePickBtn'); };
stage.dataset.scene = liveScene;
syncSceneUI();

if ($('wardrobePickBtn')) $('wardrobePickBtn').onclick = e => { e.stopPropagation(); closeMenus(); toggleStudioPop('wardrobePop', 'wardrobePickBtn'); };

// ---------- 发型 / 发色 / 帽色（运行时即时切换） ----------
const HAIR_STORE = 'ps4-hair';
let hairState = (() => {
  const def = { style: 'spiky', color: 'black', cap: 'red' };
  let st = { ...def };
  if (QS.get('clean') !== '1') {
    try {
      const saved = JSON.parse(localStorage.getItem(HAIR_STORE) || 'null');
      if (saved && typeof saved === 'object') st = { ...st, ...saved };
    } catch {}
  }
  const qStyle = QS.get('hair'); if (HAIR_STYLES.some(x => x.id === qStyle)) st.style = qStyle;
  const qColor = QS.get('hairc'); if (HAIR_COLORS.some(x => x.id === qColor)) st.color = qColor;
  const qCap = QS.get('cap'); if (CAP_COLORS.some(x => x.id === qCap) || /^[0-9a-f]{6}$/i.test(qCap || '')) st.cap = qCap;
  if (!HAIR_STYLES.some(x => x.id === st.style)) st.style = 'spiky';
  if (!HAIR_COLORS.some(x => x.id === st.color)) st.color = 'black';
  if (!CAP_COLORS.some(x => x.id === st.cap) && !/^#?[0-9a-f]{6}$/i.test(st.cap || '')) st.cap = 'red';
  return st;
})();
function syncHairUI() {
  const sMeta = HAIR_STYLES.find(x => x.id === hairState.style) || HAIR_STYLES[0];
  const cMeta = HAIR_COLORS.find(x => x.id === hairState.color) || HAIR_COLORS[0];
  const pMeta = CAP_COLORS.find(x => x.id === hairState.cap);
  if ($('hairCurName')) $('hairCurName').textContent = sMeta.name;
  if ($('hairDot')) $('hairDot').style.background = hairState.style === 'none'
    ? 'transparent'
    : (hairState.style === 'beanie' || hairState.style === 'cap' ? (pMeta?.hex || hairState.cap) : cMeta.hex);
  const pop = $('hairPop');
  if (pop) {
    const more = pop.querySelector('.hair-more');
    if (more && !sMeta.featured) more.open = true;
    pop.querySelectorAll('[data-hs]').forEach(b => b.classList.toggle('on', b.dataset.hs === hairState.style));
    pop.querySelectorAll('[data-hc]').forEach(b => b.classList.toggle('on', b.dataset.hc === hairState.color));
    pop.querySelectorAll('[data-cap]').forEach(b => b.classList.toggle('on', b.dataset.cap === hairState.cap));
    const capSec = pop.querySelector('.hp-cap-sec');
    if (capSec) {
      capSec.hidden = !CAP_COLOR_STYLES.has(hairState.style);
      const lbl = capSec.querySelector('b');
      if (lbl) lbl.textContent = capColorLabel(hairState.style);
    }
    const colSec = pop.querySelector('.hp-color-sec');
    if (colSec) colSec.classList.toggle('dim', hairState.style === 'none');
  }
}
function setHairStyle(patch, { silent = false } = {}) {
  const retry = STATIC_ONLY && toonCtrl?.hairFailed && patch?.style === hairState.style;
  hairState = {
    style: HAIR_STYLES.some(x => x.id === patch?.style) ? patch.style : hairState.style,
    color: HAIR_COLORS.some(x => x.id === patch?.color) ? patch.color : hairState.color,
    cap: patch?.cap ? patch.cap : hairState.cap,
  };
  const info = toonCtrl?.setHair?.(hairState);
  if (window.__toonInfo && info) window.__toonInfo.hair = info.style;
  photoEngine?.markLiveShadowDirty(true);
  syncHairUI();
  if (QS.get('clean') !== '1') { try { localStorage.setItem(HAIR_STORE, JSON.stringify(hairState)); } catch {} }
  dispatchEvent(new Event('ps-hair'));
  // A retry has the same look signature, so it won't trigger onLookChange.
  if (retry) emit('change');
  if (!silent) {
    const sMeta = HAIR_STYLES.find(x => x.id === hairState.style);
    toast('发型：' + (sMeta?.name || hairState.style));
  }
  return { ...hairState };
}
if (!isNextStudio && $('hairPop')) {
  const hairButtons = featured => HAIR_STYLES.filter(s => !!s.featured === featured).map(s =>
    `<button type="button" data-hs="${s.id}"><b>${s.name}</b><small>${s.sub}</small></button>`).join('');
  $('hairPop').innerHTML = `
    <div class="fp-sec"><b>发型款式</b><div class="hp-styles">${hairButtons(true)}</div>
      <details class="hair-more"><summary>更多发型</summary><div class="hp-styles">${hairButtons(false)}</div></details>
    </div>
    <div class="fp-sec hp-color-sec"><b>发色</b><div class="hp-colors">${HAIR_COLORS.map(c => `<button type="button" data-hc="${c.id}" title="${c.name}"><i style="background:${c.hex}"></i><span>${c.name}</span></button>`).join('')}</div></div>
    <div class="fp-sec hp-cap-sec" hidden><b>毛线帽配色</b><div class="hp-colors hp-caps">${CAP_COLORS.map(c => `<button type="button" data-cap="${c.id}" title="${c.name}"><i style="background:${c.hex}"></i><span>${c.name}</span></button>`).join('')}</div></div>
  `;
  $('hairPop').querySelectorAll('[data-hs]').forEach(b => { b.onclick = () => setHairStyle({ style: b.dataset.hs }); });
  $('hairPop').querySelectorAll('[data-hc]').forEach(b => { b.onclick = () => setHairStyle({ color: b.dataset.hc }); });
  $('hairPop').querySelectorAll('[data-cap]').forEach(b => { b.onclick = () => setHairStyle({ cap: b.dataset.cap }); });
}
if ($('hairPickBtn')) $('hairPickBtn').onclick = e => { e.stopPropagation(); closeMenus(); toggleStudioPop('hairPop', 'hairPickBtn'); };
syncHairUI();

// ---------- 漫画表情（豆豆眼眼型 / 嘴型 / 眉型 / 快捷预设） ----------
let faceExpr = (() => {
  const pId = QS.get('expr');
  const p = FACE_PRESETS.find(x => x.id === pId);
  return normalizeFace({
    eye: QS.get('eye') || p?.eye || DEFAULT_FACE.eye,
    mouth: QS.get('mouth') || p?.mouth || DEFAULT_FACE.mouth,
    brow: QS.get('brow') || p?.brow || DEFAULT_FACE.brow,
  });
})();
const FACE_EYE_MAP = Object.fromEntries(FACE_EYES.map(x => [x.id, x]));
const FACE_MOUTH_MAP = Object.fromEntries(FACE_MOUTHS.map(x => [x.id, x]));
const FACE_BROW_MAP = Object.fromEntries(FACE_BROWS.map(x => [x.id, x]));
const FACE_PRESET_MAP = Object.fromEntries(FACE_PRESETS.map(x => [x.id, x]));
function faceSummaryName(v = faceExpr) {
  const pid = matchFacePreset(v);
  if (pid) return FACE_PRESET_MAP[pid].name;
  return `${FACE_EYE_MAP[v.eye]?.name || ''}${v.mouth !== 'none' ? ' · ' + (FACE_MOUTH_MAP[v.mouth]?.name || '') : ''}`.replace(/^ · /, '');
}
function syncFaceUI() {
  const cur = normalizeFace(faceExpr);
  const pid = matchFacePreset(cur);
  const ico = $('faceBtnIco'), nm = $('faceCurName');
  if (ico) ico.innerHTML = faceMiniSvg(cur);
  if (nm) nm.textContent = pid ? FACE_PRESET_MAP[pid].name : (FACE_EYE_MAP[cur.eye]?.name || '自定义');
  if (!isNextStudio && $('facePop')) {
    $('facePop').querySelectorAll('[data-fp]').forEach(b => b.classList.toggle('on', b.dataset.fp === pid));
    $('facePop').querySelectorAll('[data-fe]').forEach(b => b.classList.toggle('on', b.dataset.fe === cur.eye));
    $('facePop').querySelectorAll('[data-fm]').forEach(b => b.classList.toggle('on', b.dataset.fm === cur.mouth));
    $('facePop').querySelectorAll('[data-fb]').forEach(b => b.classList.toggle('on', b.dataset.fb === cur.brow));
  }
  if ($('faceBoxPresets')) $('faceBoxPresets').querySelectorAll('[data-fp]').forEach(b => b.classList.toggle('on', b.dataset.fp === pid));
  if ($('faceEyeSel')) $('faceEyeSel').value = cur.eye;
  if ($('faceMouthSel')) $('faceMouthSel').value = cur.mouth;
  if ($('faceBrowSel')) $('faceBrowSel').value = cur.brow;
}
function applyActiveFaceExpr(expr) {
  if (!activeCharCaps().face) return;
  if (activeChar?.kind === 'felt04') activeChar.setFaceExpr?.(expr);
  else toonCtrl?.setFaceExpr?.(expr);
}
function restoreFaceExpr(next) {
  faceExpr = normalizeFace(next);
  applyActiveFaceExpr(faceExpr);
  syncFaceUI();
  dispatchEvent(new Event('ps-face'));
  return { ...faceExpr };
}
function setFaceExpr(patch, { undoable = true, silent = false, autoShow = false } = {}) {
  const next = normalizeFace({ ...faceExpr, ...(patch || {}) });
  const needShow = activeChar?.kind === 'felt04' && feltFace === 'none' && (autoShow || !silent);
  if (!needShow && next.eye === faceExpr.eye && next.mouth === faceExpr.mouth && next.brow === faceExpr.brow) return { ...faceExpr };
  if (undoable && ready) pushUndo();
  if (needShow) setFeltFace('bead', { silent: true });
  restoreFaceExpr(next);
  if (ready) emit('change');
  if (!silent) toast('表情：' + faceSummaryName(faceExpr));
  return { ...faceExpr };
}
function setFacePreset(id, opt = {}) {
  const p = FACE_PRESET_MAP[id];
  if (!p) return { ...faceExpr };
  return setFaceExpr({ eye: p.eye, mouth: p.mouth, brow: p.brow }, opt);
}
function closeFacePop() { closeStudioPops(); }
if (!isNextStudio && $('facePop')) {
  $('facePop').innerHTML = `
    <div class="fp-sec"><b>快捷表情</b><div class="fp-grid fp-presets">${FACE_PRESETS.map(p => `<button type="button" data-fp="${p.id}" title="${p.name}">${faceMiniSvg(p)}<span>${p.name}</span></button>`).join('')}</div></div>
    <div class="fp-sec"><b>眼型</b><div class="fp-grid fp-parts">${FACE_EYES.map(e => `<button type="button" data-fe="${e.id}" title="${e.name}"><svg viewBox="0 0 36 16" aria-hidden="true">${e.svg}</svg><span>${e.name}</span></button>`).join('')}</div></div>
    <div class="fp-sec"><b>嘴型</b><div class="fp-grid fp-parts">${FACE_MOUTHS.map(m => `<button type="button" data-fm="${m.id}" title="${m.name}"><svg viewBox="0 0 36 18" aria-hidden="true">${m.svg}</svg><span>${m.name}</span></button>`).join('')}</div></div>
    <div class="fp-sec"><b>眉型</b><div class="fp-brow-row">${FACE_BROWS.map(b => `<button type="button" data-fb="${b.id}">${b.name}</button>`).join('')}</div></div>
  `;
  $('facePop').querySelectorAll('[data-fp]').forEach(b => { b.onclick = () => { setFacePreset(b.dataset.fp); closeStudioPops(); }; });
  $('facePop').querySelectorAll('[data-fe]').forEach(b => { b.onclick = () => setFaceExpr({ eye: b.dataset.fe }); });
  $('facePop').querySelectorAll('[data-fm]').forEach(b => { b.onclick = () => setFaceExpr({ mouth: b.dataset.fm }); });
  $('facePop').querySelectorAll('[data-fb]').forEach(b => { b.onclick = () => setFaceExpr({ brow: b.dataset.fb }); });
}
if ($('facePickBtn')) $('facePickBtn').onclick = e => { e.stopPropagation(); closeMenus(); toggleStudioPop('facePop', 'facePickBtn'); };
if ($('faceBoxPresets')) {
  $('faceBoxPresets').innerHTML = FACE_PRESETS.map(p => `<button type="button" data-fp="${p.id}" title="${p.name}">${faceMiniSvg(p)}<span>${p.name}</span></button>`).join('');
  $('faceBoxPresets').querySelectorAll('[data-fp]').forEach(b => { b.onclick = () => setFacePreset(b.dataset.fp); });
}
if ($('faceEyeSel')) {
  FACE_EYES.forEach(x => $('faceEyeSel').add(new Option(x.name, x.id)));
  $('faceEyeSel').onchange = () => setFaceExpr({ eye: $('faceEyeSel').value });
}
if ($('faceMouthSel')) {
  FACE_MOUTHS.forEach(x => $('faceMouthSel').add(new Option(x.name, x.id)));
  $('faceMouthSel').onchange = () => setFaceExpr({ mouth: $('faceMouthSel').value });
}
if ($('faceBrowSel')) {
  FACE_BROWS.forEach(x => $('faceBrowSel').add(new Option(x.name, x.id)));
  $('faceBrowSel').onchange = () => setFaceExpr({ brow: $('faceBrowSel').value });
}
if ($('faceBoxMore')) $('faceBoxMore').onclick = e => { e.stopPropagation(); closeMenus(); toggleStudioPop('facePop', 'facePickBtn'); };
syncFaceUI();

const HAND_SHAPES = { open: '张开', relaxed: '放松', support: '撑地', fist: '握拳' };
const HAND_PRESETS = Object.freeze({ ...HAND_SHAPES, ...(isNextStudio ? Fingers.labels : {}) });
const HAND_SIDES = ['left', 'right'];
const HAND_TARGETS = HAND_SIDES.flatMap(side => Object.keys(HAND_SHAPES).filter(preset => preset !== 'open').map(preset => ({
  side, preset, name: side + 'Hand' + preset[0].toUpperCase() + preset.slice(1),
})));
let handPose = { left: 'open', right: 'open' };
const handBindings = [];
const handSideForJoint = id => id === 'leftHand' ? 'left' : id === 'rightHand' ? 'right' : null;
const isHandPreset = preset => typeof preset === 'string' && Object.hasOwn(HAND_PRESETS, preset);
let fingerRig, fingerPanel, fingerFocus, customFingers = {};
const currentHand = side => customFingers[side] ? 'custom' : handPose[side];
const hasHandPose = () => HAND_SIDES.some(side => currentHand(side) !== 'open');
const fingerPreset = name => activeChar?.handPresets?.[name] ?? Fingers.poses[name];
const fingerAngles = side => customFingers[side] ?? fingerPreset(handPose[side]);
const fingerState = () => Object.keys(customFingers).length ? { fingers: structuredClone(customFingers) } : {};
const readFingers = () => structuredClone({ left:fingerAngles('left'), right:fingerAngles('right') });

function restoreHandPose(values, fingers = {}) {
  if (fingerRig) Fingers.checkFingers(fingers);
  handPose = Object.fromEntries(HAND_SIDES.map(side => [side, isHandPreset(values?.[side]) ? values[side] : 'open']));
  customFingers = {};
  if (fingerRig) for (const side of HAND_SIDES) {
    const preset = fingerPreset(handPose[side]);
    if (fingers[side]) {
      const pose = { ...preset, ...fingers[side] };
      if (Fingers.digits.some(d => pose[d].some((v,i)=>v!==preset[d][i]))) customFingers[side] = structuredClone(pose);
    }
    if (activeChar?.kind === 'native') fingerRig.apply(side, fingerAngles(side));
  }
  if (activeChar?.kind === 'native') {
    const weights = HAND_TARGETS.map(({side,preset})=>fingerRig
      ? Fingers.correction(fingerAngles(side),preset) : Number(handPose[side]===preset));
    for (const { mesh, indices } of handBindings) {
      indices.forEach((index,i)=>{ mesh.morphTargetInfluences[index] = weights[i]; });
    }
  } else if (activeChar?.applyHands) {
    activeChar.applyHands(handPose, customFingers);
  }
}

function patchHands(hands = {}, fingers = {}) {
  const overrides = { ...customFingers };
  for (const side of HAND_SIDES) {
    if (hands[side]) delete overrides[side];
    if (fingers[side]) overrides[side] = { ...overrides[side], ...fingers[side] };
  }
  restoreHandPose({ ...handPose, ...hands }, overrides);
  syncHandAnchors();
}
function copyHands(left, right) {
  const fingers = {};
  if (customFingers[left]) fingers.left = customFingers[left];
  if (customFingers[right]) fingers.right = customFingers[right];
  restoreHandPose({ left:handPose[left], right:handPose[right] }, fingers);
  syncHandAnchors();
}
function chooseHandPose(side, preset) {
  const seat = preset === 'footwork' && activeChar?.kind === 'felt04';
  if (!handShapes.available || !HAND_SIDES.includes(side) || !isHandPreset(preset) || (!seat && currentHand(side) === preset)) return;
  pause();
  pushUndo();
  patchHands({ [side]: preset });
  if (seat) return groundContact.plantFlat(side+'Hand', { undo:false });
  refreshUI();
}

function initFingerEditor() {
  const update = (side, change) => {
    patchHands({}, { [side]:change });
    refreshUI();
  };
  const api = {
    limits:Fingers.limits, presets:HAND_PRESETS, current:currentHand, get:fingerAngles,
    levels:side=>Fingers.levels(fingerAngles(side),fingerPreset('fist')),
    begin:pushUndo, update, preset:chooseHandPose,
    grip:(side,v)=>update(side,Fingers.adjust(fingerAngles(side),'grip',v,fingerPreset('fist'))),
    spread:(side,v)=>update(side,Fingers.adjust(fingerAngles(side),'spread',v)),
    mirror(side) {
      pushUndo();
      copyHands(side,side);
      refreshUI();
      toast(side==='left'?'已复制到右手':'已复制到左手');
    },
    enter(side) {
      pause();
      groundContact?.exitFocus({ restoreCamera: false });
      hoverJ = null; hl.visible = false; $('hoverTip').hidden = true;
      if (activeChar?.kind === 'native' || activeChar?.fingerFocusRig) fingerFocus.enter(side);
      syncGizmoVisibility();
    },
    exit() { fingerFocus.exit(); syncGizmoVisibility(); },
    profile:() => fingerFocus.profile(),
    highlight:(digit,index)=>fingerFocus.highlight(digit,index),
  };
  fingerFocus = createFingerFocus({stage,cvs,getCamera:()=>camera,camState,
    applyCamState(c) {
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      applyCamState(c);
      orbit.enableDamping = damping;
    },
    rig:() => activeChar?.fingerFocusRig || fingerRig, api, select:(d,i)=>fingerPanel.select(d,i), redraw:invalidateStage });
  fingerPanel = createFingerPanel(api);
}

const handShapes = {
  presets: HAND_PRESETS,
  sideForJoint: handSideForJoint,
  get available() { return (handBindings.length > 0 && activeChar?.kind === 'native') || (activeChar?.kind === 'felt04' && !!activeCharCaps().fingers); },
  get pose() { return { left:currentHand('left'),right:currentHand('right') }; },
  get panel() { return fingerPanel; },
  get savedCamera() { return fingerFocus?.savedCamera; },
  get fingers() { return fingerRig ? readFingers() : null; },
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
  if (isNextStudio) {
    const custom = new Option('自定义','custom');
    custom.disabled = true;
    picker.add(custom);
  }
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
  if (BODY_CFG.jf) {
    try {
      const { installJointFix } = await import('./jointfix.js');
      window.__jointFix = installJointFix({ bones, renderer, skinned, json: gltf.parser.json,
        neckYaw: QS.get('yawSolver') !== 'original',
        meshCorrectives: apparel?.meshCorrectives,
        afterPose: () => {
          tissue?.update();
          const drag = !!(fastEdits && drawingEditPreview && !exporting);
          garmentFit?.update({ interactive: drag });
          layerAO?.update({ interactive: drag });
        } });
      if (window.__jointFix) preSkin.push(window.__jointFix.update);
    } catch (e) { console.error('jointfix failed', e); }
  }
  let toon = null;
  if (TOON || wardrobe) { try {
    const { applyToon } = await import((MODEL === 'v3r3') ? (BODY_CFG.wf ? './toon-r6.js' : './toon-r5.js') : './toon.js');
    toon = applyToon({ scene, root, bones, skinned, grid, floor, renderer, camera,
      hairByStyle: STATIC_ONLY,
      onHairLoaded() { photoEngine?.markLiveShadowDirty(true); invalidateStage(); },
    });
    toonCtrl = toon;
    if (wardrobe) toon.setWardrobeColors?.(wardrobe.colors);
    if (toon.hairReady) { try { await toon.hairReady; } catch (e) { console.error('hair failed', e); } }
    // Let the cloud project or local draft choose its first cut.
    if (!STATIC_ONLY) toon.setHair?.(hairState);
    syncHairUI();
    window.__toonInfo = { counts: toon.counts, prims: toon.prims, outlines: toon.outlines, hair: STATIC_ONLY ? hairState.style : toon.hair, outfit: toon.outfit, get hairInfo() { return toon.hairInfo; }, toonN: toon.toonN, faceFix: toon.faceFix };
    if (toon.outlineReady) window.__toonInfo.outline = await toon.outlineReady;
    window.__setOutline = toon.setOutline; setArtStyle(artStyle, { silent: true }); toon.setFaceExpr?.(faceExpr); syncFaceUI();
  } catch (e) { console.error('toon skin failed', e); } }
  if ($('facePickBtn')) $('facePickBtn').hidden = !toonCtrl?.face;
  const fs = document.querySelector('#artBar [data-sep="face"]'); if (fs) fs.hidden = !toonCtrl?.face;
  if ($('hairPickBtn')) $('hairPickBtn').hidden = !toonCtrl?.setHair;
  const hs = document.querySelector('#artBar [data-sep="hair"]'); if (hs) hs.hidden = !toonCtrl?.setHair;
  bindHandShapes();
  if (isNextStudio && handBindings.length) {
    // Next 03's third skin primitive is the paired hand mesh (see tissue-foot).
    const handMesh = skinned.filter(m=>!m.userData.wardrobe && !m.userData.__outline)[2];
    fingerRig = Fingers.createFingerRig(handMesh,bones);
  }
  pelvisRest.copy(bones.pelvis.position);
  nativePelvisRest.copy(pelvisRest);
  for (const j of JOINTS) {
    j.restQ = bones[j.id].quaternion.clone();
    const m = new THREE.Mesh(markerGeo, markerMat); m.renderOrder = 999; m.userData.joint = j.id; m.userData.helper = true;
    bones[j.id].add(m); j.marker = m;
  }
  setupPicking();
  setupSampling();
  nativeChar = {
    kind: 'native',
    id: 'native',
    name: nextBody ? previewName(nextBody) : (BODY_CFG.name || 'Next 03'),
    root,
    bones: { ...bones },
    pelvisRest: nativePelvisRest.clone(),
    restWorld: structuredClone(restWorld),
    rootScale: 1,
    boneAxes: {
      upperArm: bones.leftForearm.position.toArray(),
      forearm: bones.leftHand.position.toArray(),
      thigh: bones.leftShin.position.toArray(),
      shin: bones.leftFoot.position.toArray(),
    },
    tip: structuredClone(BASE_TIP),
    pinOff: structuredClone(BASE_PIN_OFF),
    palmOffsets: null,
    forefootMeta: gltf.parser.json.extras?.forefoot || null,
    disabledJoints: new Set(),
    mergedInto: {},
    preSkin: preSkin.slice(),
    skinned,
    samples,
    pickSet,
    rigidPick,
    caps: {
      wardrobe: !!wardrobe,
      hair: !!toonCtrl?.setHair,
      face: !!toonCtrl?.face,
      fingers: !!fingerRig || handBindings.length > 0,
      scapula03: nextBody === 'next3',
      artStyles: !!toonCtrl,
      tissue: !!tissue,
      forefoot: { leftToe: !!J.leftToe, rightToe: !!J.rightToe },
    },
  };
  activeChar = nativeChar;
  if (wardrobe && previewVersions[nextBody] >= 2) {
    const version = previewVersions[nextBody];
    if (!window.__jointFix || gltf.parser.json.extras?.nextBody?.version !== version) throw new Error(previewName(nextBody) + ' 模型与关节数据不匹配');
    const { createTissue } = version === 4 ? await import('./tissue-next4.js') : await import('./tissue.js');
    root.updateMatrixWorld(true);
    tissue = createTissue({ version, bones, skinned, model: gltf.parser.json.extras.nextBody,
      interactive: fastEdits ? () => drawingEditPreview && !exporting : null,
      staticPose: isNextStudio && STATIC_IDS.includes(ANIM_NAME) && QS.get('quality') !== 'full' ? () => anim?.static && curFrame === 0 && !exporting ? anim.frames[0] : null : null,
      playback: isNextStudio && QS.get('quality') !== 'full' && ANIM_NAME === 'flare-arm8legs'
        ? () => playing && !exporting && anim && curFrames() === anim.frames ? curFrame : null : null,
      hipSlide: QS.get('hipSolver') !== 'legacy',
      hipRoll: QS.get('hipSolver') !== 'original',
      hipPlane: QS.get('hipSolver') !== 'sagittal',
      pelvicBend: QS.get('pelvisSolver') !== 'original',
      kneeFold: QS.get('kneeSolver') !== 'original',
      neckBend: QS.get('neckSolver') !== 'original',
      neckYaw: QS.get('yawSolver') !== 'original',
      enabled: QS.get('tissue') !== '0',
      onChange: () => {
        photoEngine?.markLiveShadowDirty(true);
        scheduleAnalysis(true);
        window.dispatchEvent(new Event('pose-wardrobe'));
      } });
  } else if (wardrobe) {
    const { createArmContact } = await import('./arm-contact.js');
    const palms = supportAvailable().filter(a => a.end.endsWith('Hand'));
    const pad = new THREE.Vector3();
    armContact = createArmContact(bones, {
      enabled: QS.get('armVolume') !== '0',
      applicable: () => activeChar?.kind === 'native' && wardrobe.selection.top === 'box-tee',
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
  if (wardrobe && previewVersions[nextBody] >= 3) {
    try {
      const [{ createBodyColliderSurface }, { createBodyShapeController }, { createLatticeBind, createGarmentFitController }, { createLayerAOController }] = await Promise.all([
        import('./cloth-contact.js'),
        import('./body-shape.js'),
        import('./garment-fit.js'),
        import('./layer-ao.js'),
      ]);
      const baseSkinMeshes = skinned.filter(m => !m.userData?.wardrobe && !m.userData?.__outline);
      const bodyCollider = createBodyColliderSurface(baseSkinMeshes);
      const clothFitEnabled = QS.get('clothfit') !== '0';
      const layerAoEnabled = QS.get('layerao') !== '0';
      bodyShape = createBodyShapeController({
        root, bones, skinned, jointFix: window.__jointFix, toonCtrl, fingerRig,
        createLatticeBind, bodyCollider,
        onShapeApplied: ({ state, pelvisRestLocal, heightScale, silent }) => {
          pelvisRest.copy(pelvisRestLocal);
          if (nativeChar) {
            nativeChar.pelvisRest.copy(pelvisRestLocal);
            nativeChar.rootScale = heightScale;
          }
          if (activeChar === nativeChar) charRootScale = heightScale;
          saveStoredBodyShape(state);
          garmentFit?.invalidate();
          layerAO?.invalidate();
          if (ready && activeChar === nativeChar) {
            // Re-run contact tissue & garment fit cleanly and keep grounded poses flush on Y = 0
            window.__jointFix?.update?.();
            garmentFit?.update({ force: true });
            layerAO?.update({ force: true });
            if (autoGround && !multiSupportActive() && !isForefoot(pin) && (!lastAnalysis || !lastAnalysis.floating)) {
              groundNow(true);
            }
            photoEngine?.markLiveShadowDirty(true);
            scheduleAnalysis(true);
          }
          if (!silent) window.dispatchEvent(new CustomEvent('ps-body-shape', { detail: state }));
        },
      });
      const onClothVisualChange = () => {
        if (!ready) return;
        photoEngine?.markLiveShadowDirty(true);
        invalidateStage();
      };
      garmentFit = createGarmentFitController({
        bones, skinned, bodyCollider, bodyShape, enabled: clothFitEnabled, onUpdated: onClothVisualChange,
      });
      layerAO = createLayerAOController({
        bones, skinned, bodyShape, enabled: layerAoEnabled, onUpdated: onClothVisualChange,
      });
      if (nativeChar) nativeChar.caps.bodyShape = true;
      const storedShape = readStoredBodyShape();
      if (storedShape && !STATIC_ONLY) bodyShape.set(storedShape, { silent: true });
    } catch (e) { console.error('body-shape/garment-fit init failed', e); }
  }
  if (fingerRig) { restoreHandPose(); initFingerEditor(); }
  if (nativeChar) {
    nativeChar.caps.tissue = !!tissue;
    nativeChar.caps.fingers = !!fingerRig || handBindings.length > 0;
  }
  setBaseRest();
  anim = await animP; await staticP;
  if (STATIC_ONLY && (!anim?.static || anim.count !== 1)) throw new Error('静态底版加载失败');
  loadStoredKeys();
  buildBaseBar(); buildNewMenu();
  buildTimeline();
  if (toon && anim && !anim.static && QS.get('fx') !== '0') { try { const { applyFx } = await import('./fx.js'); window.__fxInfo = applyFx({ scene, root, bones, skinned, renderer, anim, getFrame: () => curFrame, getFrames: () => curFrames(), jointIds: JOINTS.map(j => j.id) }); } catch (e) { console.error('fx failed', e); } }
  if (wardrobe) apparel.applyCoverage();
  if (wardrobe && nextBody && inspectOnLoad) inspectBody(true);
  root.visible = true;
  if (isNextStudio) $('loading').lastChild.textContent = document.documentElement.lang==='en' ? 'Preparing scene…' : '正在准备画面…';
  else $('loading').remove();
  floor.userData.light = [floor.material.color.getHex(), floor.material.opacity]; applySceneTheme(); applyRefLayer();
  buildJointList();
  select(JOINTS.find(j => j.id === QS.get('joint'))?.id ?? 'leftForearm');
  if (anim?.static) { goFrame(0, { silent: true }); fitView('video'); }
  romAfterLoad(); refreshUI();   // rom-r2：底版超限 → 对它临时关（数据原样、标红）
  ready = true;
  if (liveScene !== 'none') setLiveScene(liveScene, { silent: true });
  // 启动顺序：#p= 链接 > 换底版刷新前留下的待载入 > 本地草稿（由姿势库模块恢复）
  let restored = false;
  const pending = sessionStorage.getItem('ps4-pending'); sessionStorage.removeItem('ps4-pending');
  if (location.hash.startsWith('#p=')) {
    try {
      const loaded = await loadCode(decodeURIComponent(location.hash.slice(3)), { undoable: false });
      if (isNextStudio && loaded.kind === 'reload') return;
      restored = 'link';
      // A shared pose is a one-time import. Reload should resume subsequent edits.
      if (isNextStudio) history.replaceState(history.state, '', location.pathname + location.search);
      toast('已从链接恢复姿势');
    } catch (e) { toast('链接里的分享码无法解析：' + e.message); }
  } else if (pending) {
    try {
      const pd = JSON.parse(pending);
      if (!isNextStudio || pd.anim === ANIM_NAME) {
        const loaded = pd.code ? await loadCode(pd.code, { undoable: false }) : null;
        if (isNextStudio && loaded?.kind === 'reload') return;
        if (isNextStudio && !loaded?.pose?.look && pd.look) await restoreLook(pd.look);
        restored = pd;
      }
    } catch (e) { console.error(e); }
  }
  updateUndoBtns(); refreshUI(); scheduleAnalysis(true); setHint();
  try { const { initLibrary } = await import('./lib.js'); await initLibrary(PS, restored); } catch (e) { console.error('library failed', e); toast('姿势库加载失败：' + e.message); }
  const urlChar = (QS.get('char') || QS.get('character') || '').toLowerCase();
  if (isNextStudio && !window.__STUDIO_ONLINE__ && urlChar==='next06') {
    try {
      await activateNext06(QS.get('variant')==='black'?'black':'yellow', {persistActive:false,silent:true});
      if (['original','court-ink'].includes(QS.get('style06')))
        setNext06Look({style:QS.get('style06')},{silent:true});
      if (!restored && !location.hash && anim?.static) fitView('front');
    } catch (e) { console.error(e); toast('加载 Next 06 失败：'+e.message); }
  }
  const urlFeltMat = QS.get('feltMat') || QS.get('feltMaterial') || '';
  const urlFeltSuit = QS.get('feltSuit') || '';
  const urlFeltTop = QS.get('feltTop') || '';
  const urlFeltBottom = QS.get('feltBottom') || '';
  const urlFeltTopColor = QS.get('feltTopColor') || '';
  const urlFeltBottomColor = QS.get('feltBottomColor') || '';
  const hasUrlShoes = QS.has('feltShoes');
  const urlFeltShoeStyle = QS.get('feltShoeStyle') || '';
  const urlFeltShoeColor = QS.get('feltShoeColor') || '';
  const hasUrlFace = QS.has('feltFace');
  if (!feltTrial && !window.__STUDIO_ONLINE__ && (urlChar === 'felt04' || urlChar === 'next04')) {
    try {
      await activateFelt04({ preservePose: true, persistActive: false, silent: true });
      if (urlFeltMat) setFeltMaterial(urlFeltMat, { silent: true });
      if (urlFeltSuit) setFeltSuit(urlFeltSuit, { silent: true, syncDefaults: !hasUrlShoes && !urlFeltShoeStyle && !urlFeltShoeColor && !hasUrlFace });
      if (urlFeltTop) setFeltTop(urlFeltTop, { silent: true });
      if (urlFeltBottom) setFeltBottom(urlFeltBottom, { silent: true });
      if (urlFeltTopColor) setFeltTopColor(urlFeltTopColor, { silent: true });
      if (urlFeltBottomColor) setFeltBottomColor(urlFeltBottomColor, { silent: true });
      const rawUrlShoes = hasUrlShoes ? String(QS.get('feltShoes')).trim().toLowerCase() : '';
      const urlShoesIsStyle = rawUrlShoes && !/^(0|1|true|false|yes|no|on|off)$/i.test(rawUrlShoes);
      if (urlFeltShoeStyle || urlShoesIsStyle) {
        setFeltShoeStyle(urlFeltShoeStyle || rawUrlShoes, { color: urlFeltShoeColor || null, autoEnable: true, silent: true });
      } else if (urlFeltShoeColor) {
        setFeltShoeColor(urlFeltShoeColor, { autoEnable: true, silent: true });
      }
      if (hasUrlShoes && !urlShoesIsStyle) setFeltShoes(/^(1|true|yes|on)$/i.test(rawUrlShoes), { silent: true });
      if (hasUrlFace) setFeltFace(QS.get('feltFace'), { silent: true });
      const urlFeltHair = QS.get('feltHair') || QS.get('hair') || '';
      const urlFeltHairColor = QS.get('feltHairColor') || QS.get('hairc') || '';
      if (urlFeltHair) setFeltHair(urlFeltHair, { silent: true });
      if (urlFeltHairColor) setFeltHairColor(urlFeltHairColor, { autoEnable: !urlFeltHair, silent: true });
    }
    catch (e) { console.error('felt04 url init failed', e); toast('Next 04 毛毡加载失败：' + e.message); }
  }
  if (isNextStudio) observedLook = currentLook();
  invalidateStage();
  window.__poseStudio.ready = true;
  if (feltTrial) {
    import('./felt04/lab.js').then(({ mount }) => mount(window.__poseStudio, {
      scene, root, pickSet, JIDX, grid, floor, samples, rigidPick, registerSampleMesh, preSkin,
      isExport: () => exporting, restored: restored || localStorage.getItem('ps4-draft'),
    }))
      .catch(error => { console.error(error); toast('毛毡人偶加载失败：' + error.message); });
  }
  toonCtrl?.warmIdleNormals?.();
  if (isNextStudio) { dispatchEvent(new Event('studio-ready')); return; }
  if ((!localStorage.getItem('ps4-welcome') && !QS.has('clean') && !navigator.webdriver) || QS.get('welcome') === '1') { localStorage.setItem('ps4-welcome', '1'); showWelcome(); }
  else if (!localStorage.getItem('ps4-ui3') && !QS.has('clean') && !navigator.webdriver) { localStorage.setItem('ps4-ui3', '1'); setTimeout(() => toast('界面焕新：P 收起右侧面板 · \\ 专注模式 · 顶栏月亮切深色', { label: '看快捷键', fn: showHelp }), 1200); }
}
async function loadModel() {
  if (BODY_CFG.wf) import(BODY_CFG.wa ? './wristfix-r3.js' : './wristfix-r2.js').catch(() => {});
  if (BODY_CFG.jf) import('./jointfix.js').catch(() => {});
  if (TOON || BODY === 'v6j') {
    import((MODEL === 'v3r3') ? (BODY_CFG.wf ? './toon-r6.js' : './toon-r5.js') : './toon.js').catch(() => {});
    if (QS.get('ol') !== '0' && QS.get('ssol') !== '0' && MODEL === 'v3r3') import('./ssoutline.js').catch(() => {});
  }
  if (isNextStudio) import('./tissue.js').catch(() => {});
  else if (wardrobeRequested) import('./arm-contact.js').catch(() => {});
  let apparel = null;
  if (wardrobeRequested) {
    try {
      // Older cached modules predate Next 03 and cannot bind its presets.
      const { prepareWardrobe } = await import('./wardrobe.js?v=next3');
      apparel = await prepareWardrobe({
        loader, nextBody, inspectOnLoad,
        onChange: () => {
          toonCtrl?.ensureMeshNormals?.(skinned.filter(m => m.visible));
          armContact?.update();
          garmentFit?.invalidate();
          layerAO?.invalidate();
          photoEngine?.markLiveShadowDirty(true);
          scheduleAnalysis(true);
        },
        onGarmentLoaded: ({ meshes, correctives }) => {
          for (const m of meshes) { m.frustumCulled = false; skinned.push(m); }
          window.__jointFix?.registerMeshes?.(meshes, correctives);
          toonCtrl?.registerMeshes?.(meshes);
          for (const m of meshes) {
            bodyShape?.registerMesh?.(m);
            registerPickingMesh(m); registerSampleMesh(m);
          }
          garmentFit?.invalidate();
          layerAO?.invalidate();
        },
        onGarmentUnloaded: ({ meshes }) => {
          if (!meshes?.length) return;
          const set = new Set(meshes);
          for (let i = skinned.length - 1; i >= 0; i--) {
            if (set.has(skinned[i])) skinned.splice(i, 1);
          }
          for (let i = samples.length - 1; i >= 0; i--) {
            if (set.has(samples[i].mesh)) samples.splice(i, 1);
          }
          for (const m of meshes) {
            pickSet.delete(m);
            bodyShape?.unregisterMesh?.(m);
          }
          window.__jointFix?.unregisterMeshes?.(meshes);
          toonCtrl?.unregisterMeshes?.(meshes);
          garmentFit?.invalidate();
          layerAO?.invalidate();
        },
        onColorChange: colors => {
          toonCtrl?.setWardrobeColors?.(colors);
          photoEngine?.markLiveShadowDirty(true);
        },
      });
    } catch (error) {
      console.warn('wardrobe load failed', error);
      if (STATIC_ONLY) throw error; // Never substitute an older rig for an online project.
      wardrobeError = nextBody ? 'Next 候选模型加载失败，已回退到原版 r3' : '换装资源暂时无法加载，已显示原版人体';
      window.dispatchEvent(new CustomEvent('pose-wardrobe', { detail: { error: wardrobeError } }));
    }
  }
  const legacy = BODY ? './model/' + BODY_CFG.glb + '.glb' : MODEL ? './model/coach-' + MODEL + '.glb' : './model/coach.glb';
  await initModel(apparel?.body ?? await loader.loadAsync(legacy), apparel);
  if (nextBody) {
    if ($('bodyName')) $('bodyName').textContent = apparel ? '模型 ' + previewName(nextBody) : '模型 r3（回退）';
    if (!apparel) toast(wardrobeError);
  }
  if (wardrobeRequested) window.dispatchEvent(new CustomEvent('pose-wardrobe', { detail: { error: wardrobeError } }));
}
loadModel().catch(err => {
  window.__studioLoad?.fail(err);
  const loading = $('loading');
  if (loading) loading.textContent = document.documentElement.lang==='en' ? 'Could not load the model. Reload to try again.' : '模型加载失败：' + err.message;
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
let romTable = ROMJ.makeTable({ prof: romProf, ham: romHam, nextBody });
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
  const e = deg.map(v => !J[id]?.lim ? (+v || 0) : THREE.MathUtils.clamp(+v || 0, -180, 180));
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
  syncActiveCharacter();
}
// Optional scalar accompanies the already posed joints. Carry it across
// model switches, but only Next 03 interprets it as shoulder translation.
const scapulaValue = () => bones.torso?.userData.scapula03 ?? 0;
function updateGlide(value) {
  if (!bones.torso) return;
  bones.torso.userData.scapula03 = glideValue(value);
  if (activeCharCaps().scapula03) window.__jointFix?.updateScapula?.();
}
const isMoved = id => (id === 'torso' && activeCharCaps().scapula03 && scapulaValue() !== base.scapula03) || bones[id].quaternion.angleTo(base.q[id] || new THREE.Quaternion()) > 1e-3 || (id === 'pelvis' && bones.pelvis.position.distanceTo(base.p) > 5e-4);
function supportClip(frames) {
  // Keep the R2 correction independent of user keys. Editing a hip or shoulder
  // must not change the inverse used to serialize that very same edit.
  const source = anim.id === 'flare-arm8legs-front-r2' ? anim.frames : frames;
  return activeChar?.adaptSupportAnimClip?.(source, studioAbsToCharPelvis, anim.id);
}
function animFrameAdaptation(f = curFrame, frames = curFrames()) {
  if (!anim || anim.static || f == null || !frames?.[f]) return null;
  return supportClip(frames)?.[f] ?? null;
}
const _canonInvQ = new THREE.Quaternion();
function livePoseToCanonical(f = curFrame) {
  const ad = animFrameAdaptation(f);
  const q = {};
  for (const j of JOINTS) {
    const bq = bones[j.id].quaternion.clone();
    if (ad?.qDelta?.[j.id]) bq.multiply(_canonInvQ.copy(ad.qDelta[j.id]).invert()).normalize();
    q[j.id] = bq;
  }
  const charP = bones.pelvis.position.clone();
  if (ad?.pShift) charP.sub(ad.pShift);
  return {
    q,
    pAbs: charPelvisToStudioAbs(charP),
    pOffset: charPelvisToStudioOffset(charP),
  };
}
function setBaseRest() { for (const j of JOINTS) base.q[j.id] = new THREE.Quaternion(); base.p.copy(pelvisRest); base.scapula03 = 0; }
function setBaseFrame(f) {
  const frames = curFrames();
  const fr = frames[f];
  const adapted = !anim?.static && supportClip(frames)?.[f];
  for (const j of JOINTS) {
    base.q[j.id] = new THREE.Quaternion().fromArray(fr.q[j.id] || [0, 0, 0, 1]).normalize();
    if (adapted?.qDelta?.[j.id]) base.q[j.id].multiply(adapted.qDelta[j.id]).normalize();
  }
  studioAbsToCharPelvis(new V3().fromArray(fr.p), base.p);
  if (adapted?.pShift) base.p.add(adapted.pShift);
  base.scapula03 = glideValue(fr.scapula03);
}
const _playQ0 = new THREE.Quaternion(), _playQ1 = new THREE.Quaternion();
const _playP0 = new V3(), _playP1 = new V3();
const _playShadowBounds = { center: new V3(0, 0.72, 0), radius: 1.48 };
function applyInterpolatedFrame(f0, u) {
  const frames = curFrames();
  const N = frames.length;
  const f1 = (f0 + 1) % N;
  const fr0 = frames[f0], fr1 = frames[f1];
  const clip = !anim?.static && supportClip(frames);
  const ad0 = clip?.[f0], ad1 = clip?.[f1];
  for (const j of JOINTS) {
    _playQ0.fromArray(fr0.q[j.id] || [0, 0, 0, 1]).normalize();
    if (ad0?.qDelta?.[j.id]) _playQ0.multiply(ad0.qDelta[j.id]).normalize();
    _playQ1.fromArray(fr1.q[j.id] || [0, 0, 0, 1]).normalize();
    if (ad1?.qDelta?.[j.id]) _playQ1.multiply(ad1.qDelta[j.id]).normalize();
    bones[j.id].quaternion.copy(_playQ0).slerp(_playQ1, u);
  }
  studioAbsToCharPelvis(_playP0.fromArray(fr0.p), _playP0);
  studioAbsToCharPelvis(_playP1.fromArray(fr1.p), _playP1);
  if (ad0?.pShift) _playP0.add(ad0.pShift);
  if (ad1?.pShift) _playP1.add(ad1.pShift);
  bones.pelvis.position.copy(_playP0).lerp(_playP1, u);
  updateGlide(THREE.MathUtils.lerp(glideValue(fr0.scapula03), glideValue(fr1.scapula03), u));
  cueStudio06(f0+u);
  syncActiveCharacter();
  if (supportEnabled) rebaseSupport();
}
function applyBase({ preview = false, rebase = !preview } = {}) {
  if (!preview) parkedForefoot = {};
  for (const j of JOINTS) bones[j.id].quaternion.copy(base.q[j.id]);
  bones.pelvis.position.copy(base.p);
  updateGlide(base.scapula03);
  cueStudio06(curFrame);
  syncActiveCharacter();
  // Scale alone cannot predict the lowest hand/shoe in a static break pose.
  // Settle only a fresh preset. Authored offsets and motion tracks stay free.
  if(anim?.static && curFrame!=null && activeChar?.kind==='next06'){
    const low=new THREE.Box3().setFromObject(activeChar.root,true).min.y;
    if(Number.isFinite(low)){
      bones.pelvis.position.y-=low;
      base.p.copy(bones.pelvis.position);
      syncActiveCharacter();
    }
  }
  if (rebase) rebaseSupport();
}
const anyEdited = () => JOINTS.some(j => isMoved(j.id));
const r4 = x => Math.round(x * 1e4) / 1e4;

/* ---------- 编辑过程：撤销点 + 固定支撑点 + 自动贴地 ---------- */
let editing = false, drawingEditPreview = false;
function beginEdit() { pushUndo(); pinBegin(); romSnap(); supportAuthored = null; supportEditStart = multiSupportActive() ? bones.pelvis.position.clone() : null; editing = true; }
function endEdit() { editing = false; finishSupportEdit(); if (autoGround && !multiSupportActive() && !isForefoot(pin)) groundNow(true); photoEngine?.markLiveShadowDirty(true); refreshUI(); scheduleAnalysis(true); }
let supportEnabled = false, supportSelected = null, supportAnchors = [], supportErrors = [];
let supportAuthored = null, supportEditStart = null;
function padOffset(id) {
  const side = handSideForJoint(id);
  return side && activeChar?.kind === 'felt04' && currentHand(side) === 'footwork' ? padOffsets04[id] : null;
}
const supportAvailable = () => supportOptions(bones, PIN_OFF, activePalmOffsets).map(o => {
  const offset = padOffset(o.id);
  return offset ? { ...o, offset } : o;
});
const multiSupportActive = () => supportEnabled && supportAnchors.length > 0;
function syncHandAnchors(plantedId) {
  // Editing or mirroring fingers may switch between a palm and a pad.
  // A successful IK placement also moves an existing pad without changing its offset.
  if (!multiSupportActive() || activeChar?.kind !== 'felt04') return;
  const changed = supportAvailable().filter(o => handSideForJoint(o.id) &&
    supportAnchors.some(a => a.id === o.id && (plantedId ? o.id === plantedId : a.offset !== o.offset)));
  if (!changed.length) return;
  const fresh = captureSupports(bones, changed);
  supportAnchors = supportAnchors.map(a => fresh.find(o => o.id === a.id) ?? a);
  supportErrors = supportResiduals(bones, supportAnchors);
  syncSupportControls();
}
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
function pinWorld() { bones.pelvis.updateWorldMatrix(true, true); return new V3(...(padOffset(pin) ?? PIN_OFF[pin])).applyMatrix4(bones[pin].matrixWorld); }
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
function syncGizmoVisibility() {
  const show = gizmoVisible && !MOBH.on && !fingerFocus?.active;
  const allowDrag = show && !isPanActive();
  gizmo.getHelper().visible = show;
  gizmo.enabled = allowDrag;
  ikHandles.visible = tool === 'ik' && show;
  if (!allowDrag) {
    gizmo.axis = null;
    hl.visible = false;
    tintGroup.visible = false;
  }
}
function attachGizmo() {
  if (!selected || !(tool === 'rotate' || tool === 'note' || tool === 'arrow')) { syncGizmoVisibility(); return; }
  const hinge = !!J[selected].hinge;
  gizmo.setSpace(hinge ? 'local' : $('spaceSel').value);
  gizmo.showY = gizmo.showZ = !hinge;
  if (invOn()) { syncProxy(); if (gizmo.object !== sideProxy) gizmo.attach(sideProxy); } else if (gizmo.object !== bones[selected]) gizmo.attach(bones[selected]);
  syncGizmoVisibility();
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
  box.hidden = tool !== 'rotate' || cleanPreview || !gizmoVisible;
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
  const show = gizmoVisible && !cleanPreview && !!selected && !!bones.pelvis && tool === 'rotate' && (invOn() || (gizmo.enabled && (gizmo.dragging || gizmo.axis)) || performance.now() < tintUntil);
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
    ...(activeChar?.calibratedClip ? {next06Frame:activeChar.frame06()} : {}),
    q,
    p: charPelvisToStudioAbs(bones.pelvis.position).toArray(), f: curFrame,
    ...(scapulaValue() ? { scapula03: scapulaValue() } : {}),
    hands: { ...handPose }, ...fingerState(), ...agentWorld.snapshot(), face: { ...faceExpr }, support: supportState(),
    // Consecutive undo/redo clicks can arrive while a previous mesh is loading.
    ...(isNextStudio ? { look: restoringLook || currentLook() } : {}),
    n: notes.map(n => ({ b: n.bone, p: n.p.toArray(), t: n.text })),
    ar: arrows.map(a => ({ a: { b: a.a.b, p: a.a.p.toArray() }, z: { b: a.z.b, p: a.z.p.toArray() }, t: a.t })),
    jc: { ...jc },
    lim: limitsOn, lt: romTemp,   // rom-r2：撤销能恢复开关状态（打开开关那次夹回一步撤销 = 原姿势 + 原开关）
  };
}
function setState(s, { preview = false } = {}) {
  checkStill(s);
  armContact?.reset();
  for (const k in eulC) delete eulC[k];   // v4r5：整姿势替换后欧拉缓存作废
  if (s.b && s.b !== ANIM_NAME && staticCache[s.b] && anim?.static) switchBaseSync(s.b, { keepPose: true, preview });
  if (anim && s.f != null) { curFrame = s.f; setBaseFrame(s.f); } else { curFrame = null; setBaseRest(); }
  updateTimeline();
  restoreForefoot(s.q);
  for (const [id, q] of Object.entries(s.q)) if (bones[id] && (!isForefoot(id) || J[id])) bones[id].quaternion.fromArray(q);
  if (isNextStudio && !preview && s.look) restoreLook(s.look,s.next06Frame);
  studioAbsToCharPelvis(new V3().fromArray(s.p), bones.pelvis.position);
  updateGlide(s.scapula03);
  restoreFrame06(s.next06Frame);
  syncActiveCharacter();
  restoreHandPose(s.hands,s.fingers);
  if (isNextStudio && !preview) agentWorld.load(s.world ?? null).catch(e=>toast('场景恢复失败：'+e.message));
  if ('face' in s) restoreFaceExpr(s.face);
  restoreSupport(s.support);
  clearNotes(); for (const n of s.n || []) addNote(n.b, new V3(...n.p), n.t);
  clearArrows(); for (const a of s.ar || []) addArrow(a.a.b, new V3(...a.a.p), a.z.b, new V3(...a.z.p), a.t);
  jc = { ...(s.jc || {}) }; renderJc();
  if ('lim' in s) { limitsOn = !!s.lim; romTemp = !!s.lt; if (limitsOn && romOverList().length) { limitsOn = false; romTemp = romPref; } romSnap(); syncRomUI(); } else romAfterLoad();
  refreshUI(); scheduleAnalysis(true);
}
function rememberUndo(state) { undoStack.push(JSON.stringify(state)); if (undoStack.length > 300) undoStack.shift(); redoStack.length = 0; updateUndoBtns(); }
function pushUndo() { rememberUndo(getState()); }
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(getState())); setState(JSON.parse(undoStack.pop())); updateUndoBtns(); toast('已撤销'); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(getState())); setState(JSON.parse(redoStack.pop())); updateUndoBtns(); toast('已重做'); }
function updateUndoBtns() { $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; }

/* ---------- UI：关节 ---------- */
function $(id) { return document.getElementById(id); }
// 左侧悬浮竖版人体剪影骨架选关节图（画面左边是模型右侧）；比例 184×296，自然修长，悬停显示全名，选中高亮骨段
const BM_W = 184, BM_H = 296;
const BM_POS = {
  head: [92, 22], neck: [92, 44], torso: [92, 64], spineUpper: [92, 88], spineLower: [92, 114], pelvis: [92, 140],
  rightScapula: [72, 58], rightUpperArm: [54, 68], rightForearm: [37, 108], rightHand: [24, 148],
  leftScapula: [112, 58], leftUpperArm: [130, 68], leftForearm: [147, 108], leftHand: [160, 148],
  rightThigh: [72, 156], rightShin: [65, 214], rightFoot: [59, 268], rightToe: [42, 279],
  leftThigh: [112, 156], leftShin: [119, 214], leftFoot: [125, 268], leftToe: [142, 279],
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
const BM_SIL = 'M85 34 C79 43 66 48 51 57 C46 60 44 65 42 71 L29 106 L17 145 C15 152 17 157 21 158 C26 159 30 154 32 147 L45 110 L60 79 C64 76 68 78 69 84 C70 96 71 106 70 117 C66 129 61 142 61 156 L55 214 L50 264 C44 269 37 274 37 280 C37 285 45 286 55 284 C63 283 68 278 69 269 L76 215 L84 162 C87 158 90 156 92 156 C94 156 97 158 100 162 L108 215 L115 269 C116 278 121 283 129 284 C139 286 147 285 147 280 C147 274 140 269 134 264 L129 214 L123 156 C123 142 118 129 114 117 C113 106 114 96 115 84 C116 78 120 76 124 79 L139 110 L152 147 C154 154 158 159 163 158 C167 157 169 152 167 145 L155 106 L142 71 C140 65 138 60 133 57 C118 48 105 43 99 34 Z';
const RIG_POS_STORE = 'ps4-rig-pos';
const RIG_OPEN_STORE = 'ps4-rig-open';
let rigFloatReady = false;
function rigDefaultPos() {
  return { x: 64, y: 100 };
}
function clampRigFloat(nx, ny, { persist = false } = {}) {
  const rf = $('rigFloat');
  if (!rf || rf.hidden || !stage) return;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  const rw = rf.offsetWidth || 184, rh = rf.offsetHeight || 320;
  if (!sw || !sh) return;
  const curX = Number.isFinite(nx) ? nx : (parseFloat(rf.style.left) || rigDefaultPos().x);
  const curY = Number.isFinite(ny) ? ny : (parseFloat(rf.style.top) || rigDefaultPos().y);
  const x = Math.round(Math.max(8, Math.min(Math.max(8, sw - rw - 8), curX)));
  const y = Math.round(Math.max(8, Math.min(Math.max(8, sh - rh - 8), curY)));
  rf.style.left = x + 'px';
  rf.style.top = y + 'px';
  if (persist) { try { localStorage.setItem(RIG_POS_STORE, JSON.stringify({ x, y })); } catch {} }
}
function setRigOpen(on, { persist = true, silent = false } = {}) {
  const rf = $('rigFloat'), btn = $('tgRig');
  const open = !!on;
  if (rf) rf.hidden = !open;
  if (btn) btn.classList.toggle('on', open);
  if (persist) { try { localStorage.setItem(RIG_OPEN_STORE, open ? '1' : '0'); } catch {} }
  if (open) requestAnimationFrame(() => clampRigFloat());
  if (!silent) toast(open ? '已显示悬浮骨架图（标题栏可拖拽）' : '已收起悬浮骨架图（按 M 恢复）');
  return open;
}
function initRigFloat() {
  const rf = $('rigFloat'), head = $('rfHandle'), closeBtn = $('rfClose');
  if (!rf || !head || rigFloatReady) return;
  rigFloatReady = true;
  let pos = rigDefaultPos();
  if (QS.get('clean') !== '1') {
    try {
      const saved = JSON.parse(localStorage.getItem(RIG_POS_STORE) || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) pos = saved;
    } catch {}
  }
  const openPref = QS.get('clean') === '1' ? true : (lsGet(RIG_OPEN_STORE, '1') !== '0');
  setRigOpen(openPref, { persist: false, silent: true });
  requestAnimationFrame(() => clampRigFloat(pos.x, pos.y));
  if (closeBtn) closeBtn.onclick = e => { e.stopPropagation(); setRigOpen(false); };
  if ($('tgRig')) $('tgRig').onclick = () => setRigOpen(!!rf.hidden);
  let drag = null;
  head.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('#rfClose')) return;
    e.preventDefault(); e.stopPropagation();
    try { head.setPointerCapture(e.pointerId); } catch {}
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: parseFloat(rf.style.left) || pos.x, oy: parseFloat(rf.style.top) || pos.y };
    rf.classList.add('dragging');
  });
  head.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    e.stopPropagation();
    clampRigFloat(drag.ox + e.clientX - drag.x0, drag.oy + e.clientY - drag.y0);
  });
  const endDrag = e => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null;
    rf.classList.remove('dragging');
    clampRigFloat(undefined, undefined, { persist: true });
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
  head.addEventListener('lostpointercapture', endDrag);
  head.addEventListener('dblclick', e => {
    if (e.target.closest('#rfClose')) return;
    const d = rigDefaultPos();
    clampRigFloat(d.x, d.y, { persist: true });
    toast('骨架图已回到左侧默认位置');
  });
}
function buildJointList() {
  const box = $('jointList'); box.innerHTML = '';
  const card = document.createElement('div'); card.className = 'bm-card';
  const bm = document.createElement('div'); bm.className = 'bm';
  const P = BM_POS;
  const lines = BM_SEGS.filter(([a, b]) => J[a] && J[b]).map(([a, b, seg]) => {
    const p = P[a], q = P[b], spine = a === 'head' || a === 'neck' || a === 'torso' || a === 'spineUpper' || a === 'spineLower';
    const actSeg = activeJointOf(seg);
    return `<line class="bone${spine ? ' spine' : ''}" data-seg="${actSeg}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`;
  }).join('');
  bm.innerHTML = `<svg class="bones" viewBox="0 0 ${BM_W} ${BM_H}" aria-hidden="true">
    <line class="axis" x1="92" y1="6" x2="92" y2="288"/>
    <ellipse class="sil" cx="92" cy="22" rx="11.5" ry="13.5"/>
    <path class="sil" d="${BM_SIL}"/>
    <g class="bone-grp">${lines}</g>
  </svg><span class="side r" title="模型的右侧（正面看在左边）">右</span><span class="side l" title="模型的左侧（正面看在右边）">左</span>`;
  for (const j of JOINTS) {
    if (activeDisabledJoints.has(j.id)) { j.btn = null; continue; }
    const [x, y] = P[j.id], b = document.createElement('button');
    b.className = 'jp' + (/Scapula|neck/.test(j.id) || j.hinge ? ' sm' : ''); b.dataset.id = j.id; b.title = j.name; b.setAttribute('aria-label', j.name);
    b.style.left = (x / BM_W * 100) + '%'; b.style.top = (y / BM_H * 100) + '%';
    b.onclick = () => select(j.id); bm.appendChild(b); j.btn = b;
  }
  card.appendChild(bm);
  box.appendChild(card);
  const leg = document.createElement('div'); leg.className = 'bm-leg'; leg.innerHTML = '<span><i></i>原样</span><span><i class="mv"></i>已改</span><span><i class="sl"></i>选中</span><span><i class="nt"></i>备注</span><span title="生理限位关着（或对这个姿势临时关）时，超出生理活动范围的关节"><i class="ov"></i>超限</span>'; box.appendChild(leg);
  initRigFloat();
  initCamPad();
  if (!isNextStudio) initArtBarDrag();
}
function select(id) {
  id = activeJointOf(id);
  if (!bones[id] || !J[id]) return;
  selected = id;
  if (tool === 'ik') { const e = limbOf(id); if (e) { setIkEnd(e); } else setTool('rotate'); }
  if (tool === 'move' && id !== 'pelvis') setTool('rotate');
  if (tool === 'rotate' || tool === 'note' || tool === 'arrow') attachGizmo();
  for (const j of JOINTS) if (j.marker) j.marker.material = j.id === id ? markerSelMat : markerMat;
  buildSliders(); refreshUI(); updateSideUI(); if (invOn()) tintFlash();
}
const axSet = [];   // v4r6：当前选中关节三轴的写入函数（手机滑条用）
function bindEditEnd(range, done) {
  for (const name of ['change', 'pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    range.addEventListener(name, done);
  }
}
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
    const done = () => { if (ed) { ed = false; endEdit(); } };
    rng.addEventListener('input', () => set(+rng.value)); bindEditEnd(rng, done);
    num.addEventListener('change', () => { set(+num.value); done(); });
    const nudge = s => { set(jointEuler(selected)[i] + s * (snapDeg || 5)); done(); };
    minus.onclick = () => nudge(-1); plus.onclick = () => nudge(1);
    axSet[i] = { set, end: done };   // 手机滑条直接调用（不经电脑端 range 的 0.5° 步进）
    box.appendChild(row);
  });
  const mb = $('moveBox'); mb.hidden = selected !== 'pelvis';
  if (selected === 'pelvis') {
    const mbox = $('moveSliders'); mbox.innerHTML = '';
    ['X 左右', 'Y 上下', 'Z 前后'].forEach((lab, i) => {
      const row = document.createElement('div'); row.className = 'sl ax-' + 'xyz'[i];
      row.innerHTML = `<div class="sl-top"><label><b>${lab[0]}</b>${lab.slice(2)}</label><div class="stepper"><button class="nud" title="减 1 cm" aria-label="减">−</button><input type="number" step="1" aria-label="${lab}"><span class="unit">cm</span><button class="nud" title="加 1 cm" aria-label="加">+</button></div></div><input type="range" min="-120" max="120" step="0.5" aria-label="${lab}">`;
      const rng = row.querySelector('input[type=range]'), num = row.querySelector('input[type=number]'), [minus, plus] = row.querySelectorAll('button'); let ed = false;
      const set = v => { if (!ed) { pause(); beginEdit(); ed = true; } bones.pelvis.position.setComponent(i, base.p.getComponent(i) + v / 100); if (multiSupportActive()) pinFix(null); refreshUI(true); };
      const done = () => { if (ed) { ed = false; endEdit(); } };
      rng.addEventListener('input', () => set(+rng.value)); bindEditEnd(rng, done);
      num.addEventListener('change', () => { set(+num.value); done(); });
      const nudge = s => { set((bones.pelvis.position.getComponent(i) - base.p.getComponent(i)) * 100 + s); done(); };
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
      bindEditEnd(rng, done);
      num.addEventListener('change', () => { start(); apply(num.value); done(); });
      const nudge = dv => { pause(); beginEdit(); chestBegin(); applyChestDelta(dv / 100); chestSnap = null; endEdit(); refreshUI(true); rng.value = 0; num.value = 0; };
      minus.onclick = () => nudge(-18);
      plus.onclick = () => nudge(18);
      cbox.appendChild(row);
      const ikb = $('chestIkBtn');
      if (ikb) ikb.onclick = () => { setTool('ik'); setIkEnd('torso'); };
    }
  }
  $('scapulaBox').hidden = !activeCharCaps().scapula03 || !['torso', 'spineUpper', 'leftScapula', 'rightScapula'].includes(selected);
  groundContact?.syncPanelUI();
  const fb = $('faceBox');
  if (fb) fb.hidden = selected !== 'head' || !activeCharCaps().face;
  const jn = $('jointNote'); jn.value = jc[selected] || ''; jn.placeholder = `给「${j.name}」写一句备注（例如：肘要再锁直一点）`;
}
$('jointNote').addEventListener('focus', () => { $('jointNote')._before = JSON.stringify(getState()); });
$('jointNote').addEventListener('change', () => {
  const v = $('jointNote').value.trim(); if ((jc[selected] || '') === v) return;
  if ($('jointNote')._before) { undoStack.push($('jointNote')._before); redoStack.length = 0; updateUndoBtns(); }
  if (v) jc[selected] = v; else delete jc[selected]; renderJc(); refreshUI(); toast(v ? `已记下「${J[selected].name}」的备注` : '已删除关节备注');
});
function syncScapulaUI() {
  if ($('scapulaBox').hidden) return;
  const pct = Math.round(scapulaValue() * 100);
  $('scapulaRange').value = pct;
  $('scapulaPercent').value = pct;
  $('scapulaReset').disabled = pct === 0;
  $('scapulaDown').disabled = pct === -100;
  $('scapulaUp').disabled = pct === 100;
}
if (nextBody === 'next3') {
  const range = $('scapulaRange'), num = $('scapulaPercent');
  const input = value => {
    if (!scapulaSnap) { pause(); beginEdit(); scapulaBegin(); }
    applyScapula(value / 100);
    refreshUI(true);
  };
  const finish = () => {
    if (!scapulaSnap) return;
    scapulaEnd();
    endEdit();
  };
  const step = value => { input(value); finish(); };
  range.addEventListener('input', () => input(+range.value));
  for (const event of ['change', 'pointerup', 'lostpointercapture', 'blur']) range.addEventListener(event, finish);
  range.addEventListener('pointercancel', () => {
    if (scapulaSnap) { applyScapula(scapulaSnap.start); finish(); }
  });
  num.addEventListener('change', () => step(+num.value));
  $('scapulaDown').onclick = () => step(Math.round(scapulaValue() * 100) - 15);
  $('scapulaUp').onclick = () => step(Math.round(scapulaValue() * 100) + 15);
  $('scapulaReset').onclick = () => step(0);
}
let shadowTimer;
function refreshUI(live) {
  syncActiveCharacter();
  invalidateStage();
  if (!selected || !bones.pelvis) return;
  syncScapulaUI();
  armContact?.update();
  photoEngine?.markLiveShadowDirty(false);
  if (isNextStudio && liveScene !== 'none') {
    // Ensure one final draw after the live scene's 110ms shadow throttle.
    clearTimeout(shadowTimer);
    shadowTimer = setTimeout(invalidateStage, 120);
  }
  const j = J[selected], e = jointEuler(selected);
  const handShape = $('handShape'), handSide = handSideForJoint(selected);
  if (handShape) {
    const showHand = !!handSide && activeCharCaps().fingers;
    handShape.parentElement.hidden = !showHand;
    if (showHand) handShape.value = currentHand(handSide);
  }
  if (!MOBH.on) fingerPanel?.sync(activeCharCaps().fingers ? handSide : null);
  groundContact?.syncPanelUI();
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
    for (const jj of JOINTS) { if (!jj.btn) continue; jj.btn.classList.toggle('sel', jj.id === selected); jj.btn.classList.toggle('moved', isMoved(jj.id)); jj.btn.classList.toggle('hasnote', !!jc[jj.id]); }
    romMarks();
    $('jointList').querySelectorAll('line.bone').forEach(ln => ln.classList.toggle('sel', ln.dataset.seg === selected));
    if ($('rfCur')) $('rfCur').textContent = j.s || j.name;
    if (document.activeElement !== $('jointNote')) $('jointNote').value = jc[selected] || '';
  } else { j.btn?.classList.toggle('moved', isMoved(selected)); if (!limitsOn) romMarks(); }
  updateInfo(); scheduleAnalysis(!live);
  if (gizmo.object === sideProxy && !gizmo.dragging) syncProxy();
  if (tintGroup.visible) updateSideTint();
  emit('change', live);
}

/* ---------- 工具 ---------- */
function setTool(t) {
  const prev = tool; tool = t;
  document.querySelectorAll('#toolbar [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (t === 'move') { gizmo.showX = gizmo.showY = gizmo.showZ = true; if (selected !== 'pelvis') { selected = 'pelvis'; for (const j of JOINTS) if (j.marker) j.marker.material = j.id === 'pelvis' ? markerSelMat : markerMat; buildSliders(); refreshUI(); } gizmo.setMode('translate'); gizmo.setSpace('world'); gizmo.attach(bones.pelvis); }
  else if (t === 'ik') { gizmo.setMode('translate'); setIkEnd(limbOf(selected) || ikEnd || 'rightHand'); }
  else { gizmo.showX = gizmo.showY = gizmo.showZ = true; gizmo.setMode('rotate'); gizmo.setSpace($('spaceSel').value); if (selected) attachGizmo(); }
  syncGizmoVisibility();
  updateSideUI(); updateSideTint();
  if (t !== 'arrow') arrowStart = null;
  tempDot.visible = false;
  setHint();
  if (prev !== t && (t === 'note' || t === 'arrow')) toast(t === 'note' ? '在身上点一下要标注的位置' : '先点箭头起点，再点终点（都要点在身上）');
}
function setHint() {
  const H = {
    rotate: (selected && invOn()) ? `转${sideNames(selected)[1]}：黄色部分会动，其余在空间里不动 · Tab 切回转${sideNames(selected)[0]} · 按住 Alt 临时反过来` : '点身体选关节 · 拖彩色圆环旋转 · 拖空白处转视角 · 右键或「平移」拖移镜头 · 方向键微调 · 滚轮缩放 · Tab 转上身/下身',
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
  if (side) patchHands({ [side]: 'open' });
}); if (limitsOn && romOverList().length) { romAfterLoad(); refreshUI(); } updateTimeline(); toast(`「${J[selected].name}」已复位`); };
$('resetAll').onclick = () => { pushUndo(); restoreHandPose(); restoreFaceExpr(DEFAULT_FACE); applyBase(); romAfterLoad(); refreshUI(); updateTimeline(); scheduleAnalysis(true); toast(curFrame == null ? '已全部复位' : anim?.static ? `已复位到底版「${anim.short}」原样` : `已复位到第 ${curFrame} 帧原样`); };
const LIMBS = { leftArm: ['leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand'], rightArm: ['rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand'], leftLeg: ['leftThigh', 'leftShin', 'leftFoot'], rightLeg: ['rightThigh', 'rightShin', 'rightFoot'], trunk: ['spineLower', 'spineUpper', 'torso', 'neck', 'head'] };
const LIMB_NAME = { leftArm: '左臂', rightArm: '右臂', leftLeg: '左腿', rightLeg: '右腿', trunk: '躯干（腰到头）' };
const limbKey = id => Object.keys(LIMBS).find(k => LIMBS[k].includes(id)) || null;
$('copyLimb').onclick = () => {
  const k = limbKey(selected);
  if (!k) { toast('骨盆没有肢体可复制，选手臂、腿或躯干的关节'); return; }
  const side = handSideForJoint(LIMBS[k].at(-1));
  const q = Object.fromEntries(LIMBS[k].map(id => [id, bones[id].quaternion.toArray()]));
  localStorage.setItem('ps4-clip', JSON.stringify({ k, hand:handPose[side], fingers:customFingers[side], q }));
  toast(`已复制${LIMB_NAME[k]}的姿势；打开别的姿势后选同一肢体（或另一侧）点「粘贴肢体」`);
};
$('pasteLimb').onclick = () => {
  let c; try { c = JSON.parse(localStorage.getItem('ps4-clip') || 'null'); } catch (e) { } if (!c) { toast('还没复制过肢体'); return; }
  const k = limbKey(selected) || c.k, same = k === c.k, okPair = same || (k.replace(/^(left|right)/, '') === c.k.replace(/^(left|right)/, '') && k !== 'trunk');
  if (!okPair) { toast(`剪贴板里是${LIMB_NAME[c.k]}，请先选中${LIMB_NAME[c.k]}或另一侧对应的关节`); return; }
  poseOp(() => { const done = []; for (const [id, q] of Object.entries(c.q)) { const t = same ? id : otherSide(id); if (!bones[t]) continue; if (same) bones[t].quaternion.fromArray(q); else bones[t].quaternion.set(q[0], -q[1], -q[2], q[3]); done.push(t); }
    const side = handSideForJoint(LIMBS[k].at(-1));
    if (side && isHandPreset(c.hand)) patchHands({ [side]: c.hand }, c.fingers ? { [side]: c.fingers } : {});
    if (limitsOn) for (let k = 0; k < 2; k++) for (const t of done) { const cj = ROMJ.clampJoint(t, poseQ(), romTable, 'pose'); if (cj) romSetQ(t, cj.q); } });   // rom-r2：剪贴板来自超限姿势时按限位收回
  toast(same ? `已粘贴${LIMB_NAME[k]}` : `已把${LIMB_NAME[c.k]}镜像粘贴到${LIMB_NAME[k]}`);
};
$('copySide').onclick = () => { const o = otherSide(selected); if (!o) return; poseOp(() => {
  const q = bones[selected].quaternion; bones[o].quaternion.set(q.x, -q.y, -q.z, q.w);
  const side = handSideForJoint(o);
  if (side) copyHands(handSideForJoint(selected),handSideForJoint(selected));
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
  for (const jj of JOINTS) { jj.btn?.classList.toggle('over', bad.has(jj.id)); if (jj.marker && jj.id !== selected && (jj.marker.material === markerMat || jj.marker.material === markerOverMat)) jj.marker.material = bad.has(jj.id) ? markerOverMat : markerMat; }
  if (!limitsOn) syncRomUI();
}
function setRomTable({ prof = romProf, ham = romHam } = {}) {
  prof = ROM_PROFS.includes(prof) ? prof : 'guard';
  romProf = prof; romHam = ham; lsSet('ps4-rom-prof2', prof); lsSet('ps4-rom-ham', ham ? '1' : '0'); romTable = ROMJ.makeTable({ prof, ham, nextBody: activeChar?.kind === 'native' ? nextBody : null }); romFramesDirty = true;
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
const exitCleanLock = () => {
  if (!cleanPreview) return;
  cleanPreview = false;
  cleanBackup = null;
  $('tgClean')?.classList.remove('on', 'clean-on');
  stage.classList.remove('clean-preview');
};
const setMarkers = (on, { silent = true } = {}) => {
  const vis = !!on;
  for (const j of JOINTS) if (j.marker) j.marker.visible = vis && isJointEditable(j.id);
  $('tgMarkers')?.classList.toggle('on', vis);
  if (vis) exitCleanLock();
  if (!silent) toast(vis ? '已显示关节点' : '已隐藏关节点');
};
function setGizmoVisible(on, { silent = false } = {}) {
  gizmoVisible = !!on;
  $('tgGizmo')?.classList.toggle('on', gizmoVisible);
  if (gizmoVisible) exitCleanLock();
  syncGizmoVisibility();
  updateSideUI();
  updateSideTint();
  if (!silent) toast(gizmoVisible ? '已显示操作环与拖拽柄（H）' : '已关闭 3D 操作环（仍可点选关节并调滑块）');
  return gizmoVisible;
}
function setCleanPreview(on, { silent = false } = {}) {
  invalidateStage();
  on = !!on;
  if (on === cleanPreview) return cleanPreview;
  if (on) {
    groundContact?.exitFocus({ restoreCamera: true });
    cameraRig?.cancelPlacement({ restore: true, silent: true });
    cameraRig?.closePop();
    cleanBackup = {
      markers: $('tgMarkers')?.classList.contains('on') ?? true,
      gizmo: gizmoVisible,
      balance: $('tgBalance')?.classList.contains('on') ?? true,
      contact: $('tgContact')?.classList.contains('on') ?? true,
      hud: $('tgHud')?.classList.contains('on') ?? true,
      anno: annoOn,
      ghost: ghost.visible,
    };
    cleanPreview = true;
    for (const j of JOINTS) j.marker.visible = false;
    $('tgMarkers')?.classList.remove('on');
    gizmoVisible = false;
    $('tgGizmo')?.classList.remove('on');
    syncGizmoVisibility();
    $('tgBalance')?.classList.remove('on');
    balGroup.visible = false;
    $('tgContact')?.classList.remove('on');
    if (groundContact) groundContact.setOverlayEnabled(false, { silent: true });
    $('tgHud')?.classList.remove('on');
    updateHud();
    if (annoOn) { annoOn = false; $('tgAnno')?.classList.remove('on'); renderNotes(); updateArrows(); }
    if (ghost.visible) { ghost.visible = false; $('tgGhost')?.classList.remove('on'); }
    updateSideUI();
  } else {
    const bk = cleanBackup || { markers: true, gizmo: true, balance: true, contact: true, hud: true, anno: true, ghost: false };
    cleanPreview = false;
    cleanBackup = null;
    for (const j of JOINTS) if (j.marker) j.marker.visible = bk.markers && isJointEditable(j.id);
    $('tgMarkers')?.classList.toggle('on', bk.markers);
    gizmoVisible = bk.gizmo;
    $('tgGizmo')?.classList.toggle('on', bk.gizmo);
    syncGizmoVisibility();
    $('tgBalance')?.classList.toggle('on', bk.balance);
    drawBalance();
    $('tgContact')?.classList.toggle('on', bk.contact ?? true);
    if (groundContact) groundContact.setOverlayEnabled(bk.contact ?? true, { silent: true });
    $('tgHud')?.classList.toggle('on', bk.hud);
    updateHud();
    annoOn = bk.anno;
    $('tgAnno')?.classList.toggle('on', bk.anno);
    renderNotes(); updateArrows();
    ghost.visible = bk.ghost;
    $('tgGhost')?.classList.toggle('on', bk.ghost);
    if (ghost.visible) drawGhost();
    updateSideUI();
  }
  $('tgClean')?.classList.toggle('on', cleanPreview);
  $('tgClean')?.classList.toggle('clean-on', cleanPreview);
  stage.classList.toggle('clean-preview', cleanPreview);
  if (!silent) toast(cleanPreview ? '纯净预览：已隐藏操作环与关节点（X 键或再点恢复）' : '已恢复编辑参考显示');
  return cleanPreview;
}
$('tgMarkers').onclick = () => setMarkers(!$('tgMarkers').classList.contains('on'), { silent: false });
if ($('tgGizmo')) $('tgGizmo').onclick = () => setGizmoVisible(!gizmoVisible);
if ($('tgClean')) $('tgClean').onclick = () => setCleanPreview(!cleanPreview);
$('snapSel').onchange = e => { snapDeg = +e.target.value; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); refreshUI(); toast(snapDeg ? `角度吸附 ${snapDeg}°` : '角度吸附：关'); };
$('spaceSel').onchange = () => { if (tool === 'rotate') attachGizmo(); };
$('pinSel').onchange = e => { pin = e.target.value; toast(pin ? `已固定「${PIN_NAME[pin]}」：转关节时它不动，身体绕它转` : '支撑点：不固定'); groundContact?.syncPanelUI(); scheduleAnalysis(true); };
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
    copyHands(mode === 'LR' ? 'left' : 'right',mode === 'RL' ? 'right' : 'left');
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
function registerSampleMesh(m) {
  const STRIDE = 3;
  const P = m.geometry.attributes.position, pj = m.geometry.attributes.pickJ; const idx = [], jid = [];
  for (let i = 0; i < P.count; i += STRIDE) { idx.push(i); jid.push(pj ? pj.getX(i) : JIDX.head); }
  samples.push({ mesh: m, idx: Int32Array.from(idx), jid: Int8Array.from(jid), rigid: !m.isSkinnedMesh });
}
function setupSampling() {
  for (const m of [...skinned, ...rigidPick]) registerSampleMesh(m);
}
const _v = new V3();
function sampleBody(drawn = false) {
  if (!drawn) {
    armContact?.update();
    for (const f of preSkin) try { f(); } catch (e) { }
  }
  bones.pelvis.updateWorldMatrix(true, true);
  if (activeChar?.sampleSurface04) return activeChar.sampleSurface04(drawn);
  // During a drag, sample the mesh we just drew for the balance overlay.
  // Grounding, export and the settled pose always use every sample.
  const stride = drawn ? 5 : 1;
  let n = 0; for (const s of samples) n += Math.ceil(s.idx.length / stride);
  const pos = new Float32Array(n * 3), jid = new Int8Array(n); let k = 0;
  for (const s of samples) {
    const m = s.mesh; if (!m.visible && !s.rigid) continue;
    if (!s.rigid) { m.skeleton.update(); }
    else m.updateWorldMatrix(true, false);
    for (let t = 0; t < s.idx.length; t += stride) {
      const i = s.idx[t];
      if (s.rigid) _v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
      else { m.getVertexPosition(i, _v); _v.applyMatrix4(m.matrixWorld); }
      pos[k * 3] = _v.x; pos[k * 3 + 1] = _v.y; pos[k * 3 + 2] = _v.z; jid[k] = s.jid[t]; k++;
    }
  }
  return { pos: pos.subarray(0, k * 3), jid: jid.subarray(0, k), n: k };
}
function groundNow(silent, S = sampleBody()) {
  if (!S.n) return null;
  let minY = Infinity; for (let i = 0; i < S.n; i++) minY = Math.min(minY, S.pos[i * 3 + 1]);
  const P = bones.pelvis, w = P.getWorldPosition(new V3()); w.y -= minY; P.position.copy(P.parent.worldToLocal(w));
  syncActiveCharacter();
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
function analyze() { return analyzeSamples(sampleBody()); }
function analyzeSamples(S, { preciseHeight = false, surfaceMinima } = {}) {
  const P = jointPts(), com = centerOfMass(P);
  let minY = Infinity;
  for (let i = 0; i < S.n; i++) {
    const y = S.pos[i * 3 + 1];
    minY = Math.min(minY, y);
    if (surfaceMinima && y < surfaceMinima[S.jid[i]]) surfaceMinima[S.jid[i]] = y;
  }
  const pts = [], parts = new Set();
  if (minY < CONTACT_H) for (let i = 0; i < S.n; i++) if (S.pos[i * 3 + 1] < CONTACT_H) { pts.push([S.pos[i * 3], S.pos[i * 3 + 2]]); parts.add(S.jid[i]); }
  const hull = hull2(pts), c2 = [com.x, com.z];
  let inside = null, margin = null;
  if (hull.length >= 3) { inside = inPoly(c2, hull); let d = Infinity; for (let i = 0; i < hull.length; i++) d = Math.min(d, distToSeg(c2, hull[i], hull[(i + 1) % hull.length])); margin = inside ? d : -d; }
  else if (hull.length) { let d = Infinity; for (let i = 0; i < hull.length; i++) d = Math.min(d, distToSeg(c2, hull[i], hull[(i + 1) % hull.length])); inside = d < 0.01; margin = -d; }
  const ORDER = JOINTS.map(j => j.id); const partNames = [...parts].sort((a, b) => a - b).map(i => PART[ORDER[i]]).filter(Boolean);
  // 合并同一肢体的部位名（例如 右肘+右手 → 保留全部，但去重）
  lastAnalysis = { com: com.toArray().map(r4), minY: preciseHeight ? minY : r4(minY), floating: minY >= CONTACT_H, hull, inside, margin, contacts: [...new Set(partNames)], angles: limbAngles(P) };
  return lastAnalysis;
}
let anTimer = 0, anLast = 0;
function scheduleAnalysis(now) {
  if (!ready && !now) return;
  clearTimeout(anTimer);
  if (fastEdits && editing) return;
  const go = () => { anLast = performance.now(); try { analyze(); drawBalance(); groundContact?.updateOverlay({ sync: false }); updateHud(); drawGhost(); invalidateStage(); } catch (e) { console.error(e); } };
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
  balGroup.visible = $('tgBalance').classList.contains('on') && !groundContact?.focusActive;
  const col = a.floating ? AMBER : a.inside ? GREEN : RED;
  for (const m of [comBall, comRing, comLine, hullLine, hullFill]) m.material.color.setHex(col);
  const c = new V3(...a.com); comBall.position.copy(c); comRing.position.set(c.x, 0.003, c.z);
  comLine.geometry.setFromPoints([c, new V3(c.x, 0.003, c.z)]); comLine.computeLineDistances();
  if (a.hull.length >= 2) {
    hullLine.geometry.dispose(); hullLine.geometry = new THREE.BufferGeometry().setFromPoints(a.hull.map(([x, z]) => new V3(x, 0.004, z))); hullLine.visible = true;
    if (a.hull.length >= 3) { const sh = new THREE.Shape(a.hull.map(([x, z]) => new THREE.Vector2(x, -z))); const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); g.translate(0, 0.003, 0); hullFill.geometry.dispose(); hullFill.geometry = g; hullFill.visible = true; } else hullFill.visible = false;
  } else { hullLine.visible = false; hullFill.visible = false; }
}
$('tgBalance').onclick = () => { const on = !$('tgBalance').classList.contains('on'); $('tgBalance').classList.toggle('on', on); if (on) exitCleanLock(); drawBalance(); updateHud(); };
$('tgHud').onclick = () => { const on = !$('tgHud').classList.contains('on'); $('tgHud').classList.toggle('on', on); if (on) exitCleanLock(); updateHud(); };
const groundContact = createGroundContact({
  stage, cvs: renderer.domElement, helpers, bones,
  getSamples: () => samples,
  sampleLimb: wanted => activeChar?.sampleSurface04?.(false, wanted),
  getJIDX: () => JIDX,
  getSelected: () => selected,
  getCamera: () => camera,
  camState,
  applyCamState(c) {
    const damping = orbit.enableDamping;
    orbit.enableDamping = false;
    orbit.update();
    applyCamState(c);
    orbit.enableDamping = damping;
  },
  preSkinSync() {
    armContact?.update();
    for (const f of preSkin) try { f(); } catch (e) { }
    bones.pelvis?.updateWorldMatrix(true, true);
  },
  getLimitsOn: () => limitsOn,
  applyLimit,
  solveLimbIK,
  pushUndo,
  refreshUI,
  scheduleAnalysis,
  invalidateStage,
  toast,
  getPin: () => pin,
  setPin(next) {
    pin = next || '';
    const sel = $('pinSel');
    if (sel) sel.value = pin;
    toast(pin ? `已固定「${PIN_NAME[pin]}」：转关节时它不动，身体绕它转` : '支撑点：不固定');
    scheduleAnalysis(true);
  },
  isMultiSupport: multiSupportActive,
  getSupportAnchors: () => supportAnchors,
  rebaseSupport,
  syncHandAnchors,
  getHandPose: side => currentHand(side),
  isFelt04: () => activeChar?.kind === 'felt04',
  setHandPose: (side, preset) => patchHands({ [side]: preset }),
  getForefootIds: () => Object.keys(FOREFOOT),
  onFocusChange(active) {
    if (active) {
      pause();
      fingerPanel?.close();
      exitCleanLock();
      for (const j of JOINTS) j.marker.visible = false;
      balGroup.visible = false;
    } else {
      const showM = !cleanPreview && ($('tgMarkers')?.classList.contains('on') ?? true);
      for (const j of JOINTS) if (j.marker) j.marker.visible = showM && isJointEditable(j.id);
      drawBalance();
    }
  },
  isEnglish: () => document.documentElement.lang === 'en',
});
if ($('tgContact')) $('tgContact').onclick = () => {
  const on = !$('tgContact').classList.contains('on');
  if (on) exitCleanLock();
  groundContact.setOverlayEnabled(on);
};
if ($('contactPlantBtn')) $('contactPlantBtn').onclick = () => groundContact.plantFlat(selected);
if ($('contactFocusBtn')) $('contactFocusBtn').onclick = () => groundContact.enterFocus(selected);
if ($('contactPinBtn')) $('contactPinBtn').onclick = () => groundContact.togglePinFor(selected);
const smplxImport = createSmplxImporter({
  stage, bones, JOINTS, isForefoot, J, sampleBody, helpers,
  alignFrontCamera() {
    setOrtho(false, true);
    persp.position.set(0, 1.05, 3.75);
    orbit.target.set(0, 0.85, 0);
    persp.up.set(0, 1, 0);
    persp.lookAt(orbit.target);
    orbit.update();
    invalidateStage();
  },
  preSkinSync() {
    armContact?.update();
    for (const f of preSkin) try { f(); } catch (e) { }
    bones.pelvis?.updateWorldMatrix(true, true);
  },
  applyLimit,
  pushUndo,
  pauseMain: pause,
  refreshUI,
  scheduleAnalysis,
  invalidateStage,
  toast,
  groundContact,
  markLiveShadowDirty: full => photoEngine?.markLiveShadowDirty(full),
  onFreezeCommit() {
    if (isNextStudio && !MOBH.on && !$('app')?.classList.contains('nx-edit')) {
      document.querySelector('#nxRail [data-area="pose"]')?.click();
    }
    refreshUI();
    scheduleAnalysis(true);
  },
  isEnglish: () => document.documentElement.lang === 'en',
});
let mocapPlayer = null;
async function loadMocapSequenceFileOrText(fileOrText, name) {
  if (!mocapPlayer) {
    const mod = await import('./mocap-panel.js');
    const ctrl = mod.createMocapController(window.__poseStudio);
    window.__poseStudio.mocap = ctrl;
  }
  if (typeof fileOrText === 'string') return mocapPlayer.loadSequenceData(fileOrText, name);
  return mocapPlayer.loadSequenceFile(fileOrText);
}
const cameraRig = createCameraRig({
  THREE, persp, renderer,
  getCamera: () => camera,
  setOrtho,
  orbit,
  stage,
  cvs: renderer.domElement,
  helpers,
  getBodyCenterAndRadius: bodyCenterAndRadius,
  getBodyBounds: () => bones.pelvis ? bodyBox() : null,
  getCamState: camState,
  applyCamState: c => applyCamState(c, { keepRig: true }),
  hideLiveAux,
  pauseMain: pause,
  renderFrame: () => drawViewport(),
  resizeViewport: resize,
  downloadBlob(name, blob) {
    const u = URL.createObjectURL(blob);
    download(name, u);
    setTimeout(() => URL.revokeObjectURL(u), 8000);
  },
  getExportBaseName: () => safeName((PS.lib?.meta()?.name) || BASE_NAME[ANIM_NAME]) + '-' + stamp(),
  isBlocked: () => !!(fingerFocus?.active || groundContact?.focusActive),
  onBeforeEnterFloor() {
    groundContact?.exitFocus({ restoreCamera: false });
    if (camPanMode) setCamPanMode(false, { silent: true });
  },
  onLensChange(l, roll) {
    photoOpt.lens = l.id;
    photoOpt.roll = roll || 0;
    dispatchEvent(new Event('ps-lens'));
  },
  onFloorChange() {
    dispatchEvent(new Event('ps-lens'));
  },
  toast,
  invalidateStage,
});
cameraRig.mountUI();
orbit.addEventListener('change', () => cameraRig.enforceFloorAfterOrbit());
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
  const glide = scapulaValue();
  applyBase({ preview: true }); const P = jointPts();
  JOINTS.forEach((j, i) => bones[j.id].quaternion.copy(save[i])); bones.pelvis.position.copy(pp); updateGlide(glide); bones.pelvis.updateWorldMatrix(true, true);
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
  if (!inLimb) { selected = e; for (const j of JOINTS) if (j.marker) j.marker.material = j.id === e ? markerSelMat : markerMat; buildSliders(); refreshUI(); }
  bones.pelvis.updateWorldMatrix(true, true); bones[e].getWorldPosition(ikTarget.position);
  if (e === 'torso') {
    bones.torso.getWorldQuaternion(ikTarget.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI));
    gizmo.setSpace('local'); gizmo.showX = false; gizmo.showY = false; gizmo.showZ = true;
  } else {
    ikTarget.quaternion.identity();
    gizmo.setSpace('world'); gizmo.showX = true; gizmo.showY = true; gizmo.showZ = true;
  }
  gizmo.attach(ikTarget);
  syncGizmoVisibility();
  ikHandles.children.forEach(m => {
    m.visible = m.userData.ik !== 'torso' || isJointEditable('torso');
    m.material = m.userData.ik === e ? ikHandleSel : (m.userData.ik === 'torso' ? ikChestMat : ikHandleMat);
  });
  setHint(); updateSideUI();
}
function chestBegin() { chestSnap = captureChest(); }
function captureChest() {
  if (nextBody === 'next3') window.__jointFix?.updateScapula?.();
  bones.pelvis.updateWorldMatrix(true, true);
  const q0 = {}; for (const j of JOINTS) q0[j.id] = bones[j.id].quaternion.clone();
  const torsoPos0 = wp('torso'), torsoQ0 = wq('torso');
  // 局部 -Z 指向背部正外方向（俯卧撑/猫牛式里即竖直向上）
  const backAxis0 = new V3(0, 0, -1).applyQuaternion(torsoQ0).normalize();
  const pins = [], T0 = {}, Q0 = {};
  const next03 = tissue?.version === 3;
  if (!supportEnabled && !(next03 && pin)) {
    const ys = { leftHand: wp('leftHand').y, rightHand: wp('rightHand').y, leftFoot: wp('leftFoot').y, rightFoot: wp('rightFoot').y };
    const minY = Math.min(ys.leftHand, ys.rightHand, ys.leftFoot, ys.rightFoot);
    const handsBelow = Math.min(ys.leftHand, ys.rightHand) < torsoPos0.y - 0.14;
    const feetBelow = Math.min(ys.leftFoot, ys.rightFoot) < wp('pelvis').y - 0.14;
    for (const e of ['leftHand', 'rightHand']) if (handsBelow && ys[e] < minY + 0.28) { pins.push(e); T0[e] = wp(e); Q0[e] = wq(e); }
    for (const e of ['leftFoot', 'rightFoot']) if (feetBelow && ys[e] < minY + 0.28) { pins.push(e); T0[e] = wp(e); Q0[e] = wq(e); }
  }
  // Keep the old rigs' separate support handling. Next 03 first lets
  // the root follow any residual beyond the arms' reach, then pinFix
  // refines the actual palm / forefoot contact points.
  if (next03) {
    for (const e of (supportEnabled ? supportAnchors.map(a => a.end) : [pin])) {
      if (!IKCH[e] || pins.includes(e)) continue;
      pins.push(e);
      T0[e] = wp(e);
      Q0[e] = wq(e);
    }
  }
  const handsPinned = pins.some(e => e.endsWith('Hand')) || supportAnchors.some(a => a.id.endsWith('Hand'));
  const freeArms = next03 ? {} : null;
  if (next03) {
    // Free arms follow shoulder translation without inheriting its spin.
    for (const side of ['left', 'right']) {
      if (!pins.includes(side + 'Hand')) freeArms[side + 'UpperArm'] = wq(side + 'UpperArm');
    }
    if (!handsPinned) pins.length = 0;
  }
  return { pelvisPos0: bones.pelvis.position.clone(), q0, torsoPos0, torsoQ0, backAxis0, pins, T0, Q0, handsPinned, freeArms };
}
let scapulaSnap = null;
function scapulaBegin() {
  if (nextBody !== 'next3') return;
  const snapshot = captureChest();
  scapulaSnap = captureGlide({ ...snapshot, start: scapulaValue() }, { wp, wq });
}
function scapulaEnd() { scapulaSnap = null; }
function applyScapula(value) {
  if (!scapulaSnap || !Number.isFinite(value)) return;
  applyGlide(scapulaSnap, value, {
    bones, wp, wq, setWorldQ, turn: mulLocalDeg, updateGlide, solveLimbIK,
    limit: id => { if (limitsOn) applyLimit(id, { quiet: true }); },
  });
  bones.pelvis.updateWorldMatrix(true, true);
  if (pin || multiSupportActive()) pinFix(null);
}
function mulLocalDeg(id, dx, dy, dz) {
  const b = bones[id]; if (!b) return;
  b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dx * R, dy * R, dz * R, 'XYZ'))).normalize();
  if (limitsOn) applyLimit(id, { quiet: true });
}
function solveLimbIK(end, T, endQ0, { forceKeep = false, quiet = false, upperArmFlex = false } = {}) {
  const [u, m, e] = IKCH[end];
  bones.pelvis.updateWorldMatrix(true, true);
  const A = wp(u), a = A.distanceTo(wp(m)), b = wp(m).distanceTo(wp(e));
  const d = THREE.MathUtils.clamp(A.distanceTo(T), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const want = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  for (let it = 0; it < 4; it++) {
    const B = wp(m), C = wp(e), cur = _p3[0].subVectors(A, B).angleTo(_p3[1].subVectors(C, B));
    const diff = cur - want; if (Math.abs(diff) < 1e-4) break;
    // Flex a loaded elbow in the upper-arm frame, independent of forearm pronation.
    const ax = new V3(...FLEX_AX[m]).applyQuaternion(wq(upperArmFlex ? u : m)).normalize();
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
// Next 03. Measure the existing curve in the pose, so a new drag, the
// stepper, undo and a reloaded pose all start from the same point. Local
// X twist is additive under the right-multiplied rotations in mulLocalDeg.
function bendChest03(S, u) {
  const twist = q => 2 * Math.atan2(q.w < 0 ? -q.x : q.x, Math.abs(q.w)) / R;
  const angle = twist(S.q0.spineUpper) + twist(S.q0.torso) - glideFlex(scapulaValue());
  const supported = S.handsPinned;
  // Angles in degrees. Positive control rounds the back, negative opens
  // the chest. A planted hand needs a smaller arc and a mobile pelvis.
  const arch = supported
    ? { lower: 5, upper: 9, chest: 10, neck: -7, scap: 18, tilt: -10, lift: .0154 }
    : { lower: -4, upper: 21, chest: 21, neck: -3, scap: 18 };
  const open = supported
    ? { lower: 2, upper: 4, chest: 5, neck: -3, scap: 15, tilt: -5, lift: .0196 }
    : { lower: -1, upper: 12, chest: 15, neck: -6, scap: 14 };
  if (limitsOn) {
    for (const [key, joint] of [['upper', romTable.spineUpper], ['chest', romTable.torso]]) {
      arch[key] = Math.min(arch[key], joint.flex);
      open[key] = Math.min(open[key], joint.ext);
    }
  }
  const channel = angle < 0 ? open : arch;
  const start = angle / (channel.upper + channel.chest);
  // Bound this gesture only. Never snap an imported or hand-posed back
  // outside the working range to an endpoint when a drag begins.
  let end = THREE.MathUtils.clamp(start + u, Math.min(-1, start), Math.max(1, start));
  const change = (key, t = end) => arch[key] * (Math.max(t, 0) - Math.max(start, 0))
    + open[key] * (Math.min(t, 0) - Math.min(start, 0));
  // If an existing side bend leaves less room at one pivot, stop the
  // whole gesture there. Otherwise each press ratchets the shoulders
  // forward after the spine has already reached its joint limit.
  if (limitsOn) {
    const fits = (id, key, t) => {
      const half = change(key, t) * R / 2;
      const q = S.q0[id].clone().multiply(new THREE.Quaternion(Math.sin(half), 0, 0, Math.cos(half)));
      return ROMJ.validWith(id, q, S.q0, romTable);
    };
    const reachable = t => fits('spineUpper', 'upper', t) && fits('torso', 'chest', t);
    if (!reachable(end)) {
      let good = start, bad = end;
      for (let i = 0; i < 18; i++) {
        const mid = (good + bad) / 2;
        if (reachable(mid)) good = mid;
        else bad = mid;
      }
      end = good;
    }
  }
  if (Math.abs(end - start) < 1e-6) return false;
  if (supported) {
    bones.pelvis.position.addScaledVector(S.backAxis0, change('lift'));
    mulLocalDeg('pelvis', change('tilt'), 0, 0);
  }
  mulLocalDeg('spineLower', change('lower'), 0, 0);
  mulLocalDeg('spineUpper', change('upper'), 0, 0);
  mulLocalDeg('torso', change('chest'), 0, 0);
  mulLocalDeg('neck', change('neck'), 0, 0);
  mulLocalDeg('leftScapula', 0, -change('scap'), 0);
  mulLocalDeg('rightScapula', 0, change('scap'), 0);
  return true;
}
function applyChestDelta(uRaw) {
  if (!chestSnap) chestBegin();
  const S = chestSnap;
  const u = THREE.MathUtils.clamp(uRaw, -1.0, 1.0);
  bones.pelvis.position.copy(S.pelvisPos0);
  for (const j of JOINTS) bones[j.id].quaternion.copy(S.q0[j.id]);
  const pos = u >= 0;
  if (S.freeArms) {
    const changed = bendChest03(S, u);
    if (!changed) {
      window.__jointFix?.update?.();
      bones.pelvis.updateWorldMatrix(true, true);
      return;
    }
    for (const [id, orientation] of Object.entries(S.freeArms)) {
      setWorldQ(id, orientation);
      if (limitsOn) applyLimit(id, { quiet: true });
    }
  } else if (S.handsPinned) {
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
    // 双肩滑动后，用 IK 把贴地手脚钉回原位，同时让躯干在可达范围内升降。
    const passes = S.freeArms ? 4 : 2;
    for (let pass = 0; pass < passes; pass++) {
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
  syncActiveCharacter();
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
  side: THREE.DoubleSide,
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
function registerPickingMesh(m) {
  const g = m.geometry, Sk = g.attributes.skinIndex, Sw = g.attributes.skinWeight, arr = new Float32Array(Sk.count);
  const boneJoints = m.skeleton.bones.map(b => {
    let id = jointOf(b.name);
    if (wardrobe) for (let parent = b.parent; !id && parent?.isBone; parent = parent.parent) id = jointOf(parent.name);
    return JIDX[id] ?? 0;
  });
  for (let i = 0; i < Sk.count; i++) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = Sw.getComponent(i, k); if (w > bw) { bw = w; bi = Sk.getComponent(i, k); } } arr[i] = boneJoints[bi] ?? 0; }
  g.setAttribute('pickJ', new THREE.BufferAttribute(arr, 1)); pickSet.add(m);
}
function setupPicking() {
  for (const m of skinned) registerPickingMesh(m);
  bones.head.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.__outline && !o.userData.helper && o.geometry?.attributes?.position) { const n = o.geometry.attributes.position.count; o.geometry.setAttribute('pickJ', new THREE.BufferAttribute(new Float32Array(n).fill(JIDX.head), 1)); pickSet.add(o); rigidPick.push(o); } });
}
function gpuPick(cx, cy) {
  syncActiveCharacter();
  const [wx, wy] = cameraRig ? cameraRig.warpClientPoint(cx, cy) : [cx, cy];
  const r = renderer.domElement.getBoundingClientRect(), x = wx - r.left, y = wy - r.top;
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
  if (!gizmoVisible || cleanPreview || !hoverJ || !bones[hoverJ]) { hl.visible = false; return; }
  const [a, b] = segOf(hoverJ), d = b.clone().sub(a), L = Math.max(d.length(), 0.05);
  hl.position.copy(a).addScaledVector(d, .5); hl.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); hl.scale.set(hoverJ === 'pelvis' || hoverJ.startsWith('spine') || hoverJ === 'torso' ? 0.11 : 0.045, L, hoverJ === 'pelvis' || hoverJ.startsWith('spine') || hoverJ === 'torso' ? 0.11 : 0.045); hl.visible = true;
}

/* ---------- 指针：点选 / 悬停 / 标注 / 照片拖动 ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downXY = null, hoverPending = null, refDrag = null;
const cvs = renderer.domElement;
cvs.addEventListener('pointerdown', e => {
  if (fingerFocus?.active) return;
  if (cameraRig?.handlePointerDown(e)) return;
  downXY = [e.clientX, e.clientY];
  if (isPanActive() && e.button === 0) stage.classList.add('cam-panning');
  if (refMoving && ref) { refDrag = { x: e.clientX, y: e.clientY, ox: ref.x, oy: ref.y }; orbit.enabled = false; cvs.setPointerCapture(e.pointerId); }
});
cvs.addEventListener('pointermove', e => {
  if (fingerFocus?.active) return;
  if (cameraRig?.handlePointerMove(e)) return;
  if (refDrag) { const r = stage.getBoundingClientRect(); ref.x = refDrag.ox + (e.clientX - refDrag.x) / r.width; ref.y = refDrag.oy + (e.clientY - refDrag.y) / r.height; layoutRef(); return; }
  if (e.buttons || gizmo.dragging || !ready || e.pointerType === 'touch') { if (hoverJ) { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; } return; }
  if (isNextStudio && cleanPreview) return;
  if (hoverPending) { hoverPending = [e.clientX, e.clientY]; return; }
  hoverPending = [e.clientX, e.clientY];
  setTimeout(() => { const [x, y] = hoverPending; hoverPending = null; doHover(x, y); }, 50);
});
cvs.addEventListener('pointerleave', () => { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; });
addEventListener('pointerup', () => stage.classList.remove('cam-panning'));
addEventListener('pointercancel', () => stage.classList.remove('cam-panning'));
function doHover(x, y) {
  invalidateStage();
  if (isPanActive()) { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; cvs.style.cursor = ''; return; }
  if ((gizmo.enabled && gizmo.axis) || cleanPreview) { hoverJ = null; hl.visible = false; $('hoverTip').hidden = true; return; }
  let id = null;
  ndcFrom(x, y); ray.setFromCamera(ndc, camera);
  if (tool === 'ik' && ikHandles.visible) { const h = ray.intersectObjects(ikHandles.children, false); if (h.length) id = h[0].object.userData.ik; }
  if (!id) id = gpuPick(x, y);
  hoverJ = id; const tip = $('hoverTip');
  if (id) { const r = stage.getBoundingClientRect(); tip.hidden = false; tip.textContent = (tool === 'ik' && limbOf(id) ? '拖：' + IK_NAME[limbOf(id)] : J[id].name) + (jc[id] ? ' · 有备注' : ''); tip.style.left = (x - r.left + 14) + 'px'; tip.style.top = (y - r.top + 10) + 'px'; }
  else tip.hidden = true;
  cvs.style.cursor = id ? 'pointer' : (tool === 'note' || tool === 'arrow') ? 'crosshair' : '';
}
function ndcFrom(x, y) { const [wx, wy] = cameraRig ? cameraRig.warpClientPoint(x, y) : [x, y]; const r = cvs.getBoundingClientRect(); ndc.set(((wx - r.left) / r.width) * 2 - 1, -((wy - r.top) / r.height) * 2 + 1); }
cvs.addEventListener('pointerup', e => {
  if (fingerFocus?.active) return;
  if (cameraRig?.handlePointerUp(e)) return;
  stage.classList.remove('cam-panning');
  if (refDrag) { refDrag = null; orbit.enabled = true; emit('change'); return; }
  if (isPanActive()) return;
  if (isNextStudio && cleanPreview) return;
  if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5 || gizmo.dragging || !ready) return;
  if (gizmo.enabled && gizmo.axis && tool !== 'note' && tool !== 'arrow') return;
  ndcFrom(e.clientX, e.clientY); ray.setFromCamera(ndc, camera);
  if (tool === 'note' || tool === 'arrow') {
    const visibleSkin = wardrobe ? skinned.filter(m => m.visible) : skinned;
    const visibleRigid = rigidPick.filter(m => m.visible);
    for (const m of visibleSkin) m.computeBoundingSphere();
    const hits = ray.intersectObjects([...visibleSkin, ...visibleRigid], false); if (!hits.length) { toast('要点在身体上'); return; }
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
  if ($('tgMarkers').classList.contains('on')) { const hm = ray.intersectObjects(JOINTS.filter(j => isJointEditable(j.id) && j.marker).map(j => j.marker), false); if (hm.length) { select(hm[0].object.userData.joint); return; } }
  const id = gpuPick(e.clientX, e.clientY); if (id) select(id);
});
const _a = new V3(), _b = new V3(), _l = new THREE.Line3(), _c = new V3();
function nearestJoint(pt) {
  let best = null, bd = 1e9;
  for (const j of JOINTS) {
    if (!isJointEditable(j.id)) continue;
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
    const li = document.createElement('li'); const tx = document.createElement('span'); tx.className = 'tx'; if (STATIC_ONLY && !a.t) tx.dataset.empty = ''; tx.textContent = a.t || '（无文字）'; tx.title = '点击修改'; li.append(tx);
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
function setAnno(on) { annoOn = on; $('tgAnno').classList.toggle('on', on); if (on) exitCleanLock(); renderNotes(); updateArrows(); }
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
stage.addEventListener('drop', e => {
  e.preventDefault(); $('dropMask').hidden = true;
  const files = [...e.dataTransfer.files];
  if (!window.__STUDIO_ONLINE__) {
    const vrmFile = files.find(f => /\.(vrm|vroid)$/i.test(f.name));
    if (vrmFile) {
      importVrmFile(vrmFile).catch(err => dialog({ title: '导入 VRM 失败', desc: err.message }));
      return;
    }
  }
  const jsonFile = files.find(f => /\.json$/i.test(f.name) || f.type === 'application/json');
  if (jsonFile) {
    jsonFile.text().then(txt => {
      if (!looksLikeSmplxJson(txt) && txt.includes('"keyframes"')) {
        return loadMocapSequenceFileOrText(txt, jsonFile.name);
      }
      mocapPlayer?.close({ silent: true });
      return smplxImport.loadData(txt, jsonFile.name);
    }).catch(err => dialog({ title: '导入失败', desc: err.message }));
    return;
  }
  const f = files.find(f => f.type.startsWith('image/'));
  if (f) loadRefFile(f);
});
addEventListener('paste', e => { if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return; const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (it) { e.preventDefault(); loadRefFile(it.getAsFile()); } });

/* ---------- 视角 ---------- */
const VIEW_DIR = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0.0001], q34: [-0.62, 0.42, 0.66] };
const VIEW_NAME = { front: '正面', back: '背面', left: '左侧', right: '右侧', top: '俯视', q34: '3/4', video: STATIC_ONLY ? '底版视角' : '视频机位' };
if (STATIC_ONLY) {
  const preset = document.querySelector('[data-view="video"]');
  preset.textContent = '底版';
  preset.title = VIEW_NAME.video;
  $('timeline').replaceChildren();
}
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
  const next06=activeChar?.kind==='next06';
  const hh = Math.max(ey, ex / aspect) * (next06 ? 1.20 : isNextStudio && hairState.style === 'afro' ? 1.14 : 1.08);
  if(next06)c.addScaledVector(up2,-.038*hh);
  const dist = isOrtho ? 6 : hh / Math.tan(fov * R / 2) + ez * 0.6;
  return { target: c, dist, hh, up };
}
let curView = 'video';
function fitView(v, { animate } = {}) {
  curView = v || curView;
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === curView));
  if (curView === 'video') {
    if (activeChar?.kind==='next06' && anim?.static && curFrame!=null && anim.cams?.v0) {
      const {p,t,...rest}=anim.cams.v0;
      setCam({...rest,p:p.map((n,i)=>t[i]+(n-t[i])*1.13),t:[t[0],t[1]-.03,t[2]]});
      return;
    }
    if (anim?.cams?.v0 && curFrame != null) { setCam(anim.cams.v0); return; }
    curView = 'q34';
  }
  const dir = new V3(...VIEW_DIR[curView]);
  const fitFov = cameraRig ? cameraRig.lens.fitFov : persp.fov;
  const f = fitParams(dir, persp.aspect || 1, fitFov, camera === ortho);
  orbit.target.copy(f.target);
  persp.position.copy(f.target).addScaledVector(dir.clone().normalize(), camera === ortho ? f.hh / Math.tan(fitFov * R / 2) : f.dist);
  persp.up.set(0, 1, 0);
  if (camera === ortho) { ortho.position.copy(f.target).addScaledVector(dir.clone().normalize(), f.dist); ortho.userData.hh = f.hh; ortho.zoom = 1; updateOrthoFrustum(); }
  cameraRig?.enforceFloorBeforeOrbit();
  orbit.update();
  cameraRig?.enforceFloorAfterOrbit();
  camera.updateMatrixWorld();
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
function camState() {
  const c = camera === ortho ? (() => { const t = orbit.target, d = (ortho.userData.hh / ortho.zoom) / Math.tan(persp.fov * R / 2); return t.clone().add(ortho.position.clone().sub(t).normalize().multiplyScalar(d)); })() : camera.position;
  const out = { p: c.toArray().map(r4), t: orbit.target.toArray().map(r4), f: persp.fov, ...(camera === ortho ? { o: 1 } : {}) };
  if (cameraRig && camera !== ortho) {
    if (cameraRig.lensId && cameraRig.lensId !== DEFAULT_LENS_ID) out.l = cameraRig.lensId;
    if (Math.abs(cameraRig.rollDeg) > 0.01) out.r = Math.round(cameraRig.rollDeg);
    if (cameraRig.floorActive) out.fl = 1;
  }
  return out;
}
function applyCamState(c, { keepRig = false } = {}) {
  if (!c) return;
  invalidateStage();
  setOrtho(false, true);
  if (!keepRig && cameraRig) {
    cameraRig.bulletTime?.stop({ restoreCamera: false, silent: true });
    cameraRig.setFloorActive(!!c.fl && !c.o, { silent: true });
    const wantLens = !c.o && c.l && LENS_MAP[c.l] ? c.l : DEFAULT_LENS_ID;
    if (cameraRig.lensId !== wantLens) cameraRig.setLens(wantLens, { silent: true });
  }
  persp.position.fromArray(c.p);
  orbit.target.fromArray(c.t);
  if (c.f) { persp.fov = c.f; persp.updateProjectionMatrix(); }
  cameraRig?.enforceFloorBeforeOrbit();
  orbit.update();
  if (!keepRig && cameraRig) {
    const wantRoll = !c.o && Number.isFinite(c.r) ? c.r : 0;
    if (cameraRig.rollDeg !== Math.round(wantRoll)) cameraRig.setRollDeg(wantRoll, { silent: true });
    cameraRig.enforceFloorAfterOrbit();
    cameraRig.syncLensToRenderer(persp);
  }
  if (c.o) setOrtho(true, true);
  document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on'));
}

/* ---------- 镜头方向平移与控制盘 ---------- */
const _camRight = new V3(), _camUp = new V3(), _camDelta = new V3();
function camViewHeight() {
  if (camera === ortho) return (ortho.top - ortho.bottom) / Math.max(0.01, ortho.zoom);
  return 2 * persp.position.distanceTo(orbit.target) * Math.tan(persp.fov * R / 2);
}
function panCamera(dx = 0, dy = 0, { unit = 'view' } = {}) {
  camera.updateMatrixWorld();
  _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const scale = unit === 'world' ? 1 : camViewHeight();
  _camDelta.copy(_camRight).multiplyScalar(dx * scale).addScaledVector(_camUp, dy * scale);
  orbit.target.add(_camDelta);
  camera.position.add(_camDelta);
  cameraRig?.enforceFloorBeforeOrbit();
  orbit.update();
  cameraRig?.enforceFloorAfterOrbit();
  document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on'));
}
function zoomCamera(factor = 1) {
  const f = Math.max(0.25, Math.min(4, Number(factor) || 1));
  if (camera === ortho) {
    ortho.zoom = Math.max(0.2, Math.min(8, ortho.zoom * f));
    ortho.updateProjectionMatrix();
  } else {
    const off = persp.position.clone().sub(orbit.target);
    const d = Math.max(0.35, Math.min(14, off.length() / f));
    persp.position.copy(orbit.target).add(off.setLength(d));
  }
  cameraRig?.enforceFloorBeforeOrbit();
  orbit.update();
  cameraRig?.enforceFloorAfterOrbit();
  document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on'));
}
function syncCamPanMode() {
  const active = isPanActive();
  orbit.mouseButtons.LEFT = active ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  const vb = $('camPanBtn'), pb = $('cpPanBtn'), pt = $('cpPanTxt');
  if (vb) { vb.classList.toggle('on', active); vb.setAttribute('aria-pressed', active ? 'true' : 'false'); }
  if (pb) { pb.classList.toggle('on', active); pb.setAttribute('aria-pressed', active ? 'true' : 'false'); }
  if (pt) pt.textContent = spacePan && !camPanMode ? '空格平移中…' : active ? '平移中 · 点此切回旋转' : '左键拖画面平移';
  stage.classList.toggle('cam-pan', active);
  if (!active) stage.classList.remove('cam-panning');
  syncGizmoVisibility();
}
function setCamPanMode(on, { silent = false } = {}) {
  const next = !!on;
  if (next === camPanMode) { syncCamPanMode(); return camPanMode; }
  camPanMode = next;
  syncCamPanMode();
  if (!silent) toast(camPanMode ? '已开启镜头平移：左键拖动画面直接上下左右移动（Esc 退出）' : '已切回旋转视角模式');
  return camPanMode;
}

const CAMPAD_POS_STORE = 'ps4-campad-pos';
const CAMPAD_OPEN_STORE = 'ps4-campad-open';
let camPadReady = false;
function camPadDefaultPos() {
  const cp = $('camPad');
  const sw = stage?.clientWidth || 900, sh = stage?.clientHeight || 660;
  const pw = cp?.offsetWidth || 152, ph = cp?.offsetHeight || 256;
  return {
    x: Math.max(8, sw - pw - 64),
    y: Math.max(8, sh - ph - (sw < 790 ? 62 : 54)),
  };
}
function clampCamPad(nx, ny, { persist = false } = {}) {
  const cp = $('camPad');
  if (!cp || cp.hidden || !stage) return;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  const pw = cp.offsetWidth || 152, ph = cp.offsetHeight || 256;
  if (!sw || !sh) return;
  const def = camPadDefaultPos();
  const curX = Number.isFinite(nx) ? nx : (parseFloat(cp.style.left) || def.x);
  const curY = Number.isFinite(ny) ? ny : (parseFloat(cp.style.top) || def.y);
  const x = Math.round(Math.max(8, Math.min(Math.max(8, sw - pw - 8), curX)));
  const y = Math.round(Math.max(8, Math.min(Math.max(8, sh - ph - 8), curY)));
  cp.style.left = x + 'px';
  cp.style.top = y + 'px';
  if (persist) { try { localStorage.setItem(CAMPAD_POS_STORE, JSON.stringify({ x, y })); } catch {} }
}
function setCamPadOpen(on, { persist = true, silent = false } = {}) {
  const cp = $('camPad'), btn = $('tgCamPad');
  const open = !!on;
  if (cp) cp.hidden = !open;
  if (btn) btn.classList.toggle('on', open);
  if (persist) { try { localStorage.setItem(CAMPAD_OPEN_STORE, open ? '1' : '0'); } catch {} }
  if (open) requestAnimationFrame(() => clampCamPad());
  if (!silent) toast(open ? '已显示镜头移动控制盘（标题栏可拖拽）' : '已收起镜头移动控制盘');
  return open;
}
function initCamPad() {
  const cp = $('camPad'), head = $('cpHandle'), closeBtn = $('cpClose');
  if (!cp || camPadReady) return;
  camPadReady = true;
  let savedPos = null;
  if (QS.get('clean') !== '1') {
    try {
      const p = JSON.parse(localStorage.getItem(CAMPAD_POS_STORE) || 'null');
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) savedPos = p;
    } catch {}
  }
  const openPref = QS.get('clean') === '1' ? true : (lsGet(CAMPAD_OPEN_STORE, '1') !== '0');
  setCamPadOpen(openPref, { persist: false, silent: true });
  requestAnimationFrame(() => { const p = savedPos || camPadDefaultPos(); clampCamPad(p.x, p.y); });
  if (closeBtn) closeBtn.onclick = e => { e.stopPropagation(); setCamPadOpen(false); };
  if ($('tgCamPad')) $('tgCamPad').onclick = () => setCamPadOpen(!!cp.hidden);
  if ($('cpFit')) $('cpFit').onclick = () => fitCurrent();
  if ($('camPanBtn')) $('camPanBtn').onclick = () => setCamPanMode(!camPanMode);
  if ($('cpPanBtn')) $('cpPanBtn').onclick = () => setCamPanMode(!camPanMode);

  if (head) {
    let drag = null;
    head.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('#cpClose')) return;
      e.preventDefault(); e.stopPropagation();
      try { head.setPointerCapture(e.pointerId); } catch {}
      const def = camPadDefaultPos();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: parseFloat(cp.style.left) || def.x, oy: parseFloat(cp.style.top) || def.y };
      cp.classList.add('dragging');
    });
    head.addEventListener('pointermove', e => {
      if (!drag || drag.id !== e.pointerId) return;
      e.stopPropagation();
      clampCamPad(drag.ox + e.clientX - drag.x0, drag.oy + e.clientY - drag.y0);
    });
    const endDrag = e => {
      if (!drag || drag.id !== e.pointerId) return;
      drag = null;
      cp.classList.remove('dragging');
      clampCamPad(undefined, undefined, { persist: true });
    };
    head.addEventListener('pointerup', endDrag);
    head.addEventListener('pointercancel', endDrag);
    head.addEventListener('lostpointercapture', endDrag);
    head.addEventListener('dblclick', e => {
      if (e.target.closest('#cpClose')) return;
      const d = camPadDefaultPos();
      clampCamPad(d.x, d.y, { persist: true });
      toast('镜头控制盘已回到右下默认位置');
    });
  }

  const bindHold = (el, stepFn, holdFn) => {
    let timer = 0, raf = 0, last = 0, pid = null;
    const stop = () => {
      if (timer) { clearTimeout(timer); timer = 0; }
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      pid = null;
      el.classList.remove('holding');
    };
    const tick = ts => {
      if (pid == null) return;
      const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
      last = ts;
      if (dt > 0) holdFn(dt);
      raf = requestAnimationFrame(tick);
    };
    el.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      stop();
      pid = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch {}
      el.classList.add('holding');
      stepFn();
      timer = setTimeout(() => {
        timer = 0;
        if (pid == null) return;
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }, 160);
    });
    el.addEventListener('pointerup', e => { if (pid === e.pointerId) stop(); });
    el.addEventListener('pointercancel', stop);
    el.addEventListener('lostpointercapture', stop);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stepFn(); }
    });
    addEventListener('blur', stop);
  };

  const PAN_DIRS = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
  cp.querySelectorAll('[data-cpan]').forEach(btn => {
    const [dx, dy] = PAN_DIRS[btn.dataset.cpan] || [0, 0];
    bindHold(btn, () => panCamera(dx * 0.055, dy * 0.055), dt => panCamera(dx * 0.55 * dt, dy * 0.55 * dt));
  });
  cp.querySelectorAll('[data-czoom]').forEach(btn => {
    const dir = Number(btn.dataset.czoom) || 1;
    bindHold(btn, () => zoomCamera(dir > 0 ? 1.12 : 1 / 1.12), dt => zoomCamera(Math.pow(1.75, dir * dt)));
  });
  syncCamPanMode();
}

// New studio documents share the pose format. Keep face in the existing fe field.
function currentLook() {
  if (activeChar?.kind === 'next06') return {
    character:'next06', next06Id:activeChar.id, scene:liveScene,
    ...(activeChar.id==='yellow' ? {next06Look:{...next06Look}} : {}),
  };
  return {
    ...(activeChar?.kind === 'felt04' ? {
      character: 'felt04',
      feltMaterial,
      ...(feltSuit !== 'bare' ? { feltSuit } : {}),
      ...(feltTop !== 'none' ? { feltTop, feltTopColor } : {}),
      ...(feltBottom !== 'none' ? { feltBottom, feltBottomColor } : {}),
      ...(feltShoes ? { feltShoes: true, feltShoeStyle, feltShoeColor } : {}),
      ...(feltFace !== 'none' ? { feltFace } : {}),
      ...(feltHair !== 'none' ? { feltHair, feltHairColor } : {}),
    } : {}),
    art: artStyle, scene: liveScene,
    wardrobe: wardrobe ? { ...wardrobe.selection, colors: wardrobe.colors } : null,
    hair: { ...hairState },
    ...(bodyShape && (!bodyShape.identity || !bodyShape.state.pinHeight) ? { bodyShape: bodyShape.state } : {}),
  };
}
let observedLook = null, restoringLook = null, lookRevision = 0, lookReady = Promise.resolve();
function onLookChange() {
  if (!observedLook || restoringLook || wardrobe?.busy) return;
  const look = currentLook();
  if (JSON.stringify(look) === JSON.stringify(observedLook)) return;
  // The controls announce changes after applying them. Undo needs the prior look.
  rememberUndo({ ...getState(), look: observedLook });
  observedLook = look;
  emit('change');
}
if (isNextStudio) {
  for (const type of ['ps-art', 'ps-scene', 'ps-hair', 'ps-body-shape']) addEventListener(type, onLookChange);
  // A preset updates several slots. Wait for the whole suit before taking one undo step.
  addEventListener('pose-wardrobe', () => queueMicrotask(onLookChange));
}
function restoreLook(look,frame06) {
  if (!look || typeof look !== 'object') return;
  if (!restoringLook && !wardrobe?.busy && JSON.stringify(currentLook()) === JSON.stringify(look)) return;
  const revision = ++lookRevision;
  restoringLook = look;
  lookReady = (async () => {
    try {
      if (!window.__STUDIO_ONLINE__ && look.character) {
        if (look.character === 'next06') {
          await activateNext06(look.next06Id, {persistActive:false,silent:true,look:look.next06Look});
          if (revision===lookRevision && frame06) restoreFrame06(frame06);
        } else if (look.character === 'felt04' && activeChar?.kind !== 'felt04') {
          await activateFelt04({ preservePose: true, persistActive: false, silent: true });
        } else if ((look.character === 'next03' || look.character === 'native') && ['felt04','next06'].includes(activeChar?.kind)) {
          await switchToNative({ preservePose: true, persistActive: false, silent: true });
        }
      }
      if (activeChar?.kind === 'felt04') {
        if (look.feltMaterial) setFeltMaterial(look.feltMaterial, { silent: true });
        setFeltSuit(look.feltSuit ?? 'bare', { silent: true });
        setFeltTop(look.feltTop ?? 'none', { silent: true });
        setFeltBottom(look.feltBottom ?? 'none', { silent: true });
        if (look.feltTopColor) setFeltTopColor(look.feltTopColor, { silent: true });
        if (look.feltBottomColor) setFeltBottomColor(look.feltBottomColor, { silent: true });
        if (look.feltShoeStyle) setFeltShoeStyle(look.feltShoeStyle, { color: look.feltShoeColor || null, autoEnable: false, silent: true });
        else if (look.feltShoeColor) setFeltShoeColor(look.feltShoeColor, { autoEnable: false, silent: true });
        setFeltShoes(!!look.feltShoes, { silent: true });
        setFeltFace(look.feltFace ?? 'none', { silent: true });
        setFeltHair(look.feltHair ?? 'none', { silent: true });
        if (look.feltHairColor) setFeltHairColor(look.feltHairColor, { silent: true });
      }
      // Restore bone lengths synchronously, before interpreting a saved pelvis
      // offset. Clothing can finish loading later without moving the skeleton.
      if (bodyShape && activeChar?.kind === 'native') {
        const shape = { ...bodyShape.defaults, ...look.bodyShape };
        const previous = bodyShape.state;
        if (Object.keys(previous).some(key => previous[key] !== shape[key])) {
          // The look restore guard suppresses a second undo step. Still notify
          // the panel so undo, redo and imported poses refresh the slider.
          bodyShape.set(shape);
        }
      }
      const art = restoreArt(look.art);
      if (activeChar?.kind!=='next06' && AVAILABLE_ART.includes(art) && artStyle !== art) setArtStyle(art, { silent: true });
      const sceneId = restoreSceneId(look.scene);
      if (LIVE_SCENE_IDS.includes(sceneId) && liveScene !== sceneId) setLiveScene(sceneId, { silent: true });
      if (look.hair && typeof look.hair === 'object' && activeCharCaps().hair) {
        const { style, color, cap } = look.hair;
        const validCap = CAP_COLORS.some(x => x.id === cap) || (typeof cap === 'string' && /^#?[0-9a-f]{6}$/i.test(cap));
        setHairStyle({ style, color, cap: validCap ? cap : undefined }, { silent: true });
      }
      if (wardrobe && look.wardrobe && activeCharCaps().wardrobe) await wardrobe.restoreOutfit(look.wardrobe);
    } catch (error) {
      console.warn('Look restore failed', error);
      if (revision === lookRevision) toast('部分造型未能恢复，已保留可用款式');
    } finally {
      if (revision === lookRevision) {
        restoringLook = null;
        if (observedLook) { observedLook = currentLook(); emit('change'); }
      }
    }
  })();
  return lookReady;
}
async function whenLookReady() {
  await agentWorld.ready();
  for (;;) {
    if (!restoringLook && !wardrobe?.busy) {
      if (!STATIC_ONLY) return;
      if (!toonCtrl?.setHair) throw new Error('发型资源未完整载入，请重新选择或刷新重试');
      if (!toonCtrl.hairReady) toonCtrl.setHair(hairState);
      const pending = toonCtrl.hairReady;
      try { await pending; }
      catch (error) { if (pending === toonCtrl.hairReady) throw error; }
      if (pending === toonCtrl.hairReady && !restoringLook && !wardrobe?.busy) return;
      continue;
    }
    if (restoringLook) await lookReady;
    else await new Promise(resolve => addEventListener('pose-wardrobe', resolve, { once: true }));
  }
}

/* ---------- 分享码 / 资产码 ----------
 * PS1.<lz(JSON)>：{ v:1, m, a?, b?, f?, lim, rom?（rom-r2：1 = 按生理限位判定；旧页面忽略）, q:{骨骼:[x,y,z,w]}（非单位的关节）, p:[骨盆相对静止位移], c:{p,t,f,o?}, n:[{b,p,t}],
 *                   ar?:[{a:{b,p},z:{b,p},t}]（v4 箭头）, jc?:{骨骼:文字}（v4 关节备注）, h?:{left,right}（手型，默认张开） }
 * PSA1.<lz(JSON)>：{ v:1, kind:'asset', name, tags, note, base, created, updated, pose:<PS1 内层对象> } */
function poseObj() {
  const q = { ...parkedForefoot };
  const canon = (curFrame != null && !anim?.static) ? livePoseToCanonical(curFrame) : null;
  for (const j of JOINTS) { const bq = canon ? canon.q[j.id] : bones[j.id].quaternion; if (bq.angleTo(new THREE.Quaternion()) > 1e-4) q[j.id] = bq.toArray().map(r4); }
  const d = canon ? canon.pOffset : charPelvisToStudioOffset(bones.pelvis.position);
  const o = { v: 1, m: MODEL_ID, ...(curFrame != null ? { a: anim.id, b: ANIM_NAME, f: curFrame } : {}), lim: limitsOn ? 1 : 0, rom: 1, q, p: d.toArray().map(r4), c: fingerFocus?.savedCamera ?? groundContact?.savedCamera ?? camState(), n: notes.map(n => ({ b: n.bone, p: n.p.toArray().map(r4), t: n.text })) };
  if (arrows.length) o.ar = arrows.map(a => ({ a: { b: a.a.b, p: a.a.p.toArray().map(r4) }, z: { b: a.z.b, p: a.z.p.toArray().map(r4) }, t: a.t }));
  if (Object.keys(jc).length) o.jc = { ...jc };
  if (scapulaValue()) o.scapula03 = r4(scapulaValue());
  if (hasHandPose()) o.h = { ...handPose };
  Object.assign(o, fingerState(), agentWorld.snapshot());
  if (!isDefaultFace(faceExpr)) o.fe = { e: faceExpr.eye, m: faceExpr.mouth, b: faceExpr.brow };
  if (isNextStudio) o.look = currentLook();
  if (activeChar?.calibratedClip) o.next06Frame=activeChar.frame06();
  return o;
}
function exportCode() { return CODE_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(poseObj())); }
function shareLink(code = exportCode()) {
  if (!isNextStudio) return location.origin + location.pathname + location.search + '#p=' + code;
  // Carry only model and motion choices. The code owns the currently edited look.
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('studio', 'next');
  if (feltTrial) {
    url.searchParams.set('trial', '1');
    url.searchParams.set('felt04', '1');
  } else if (activeChar?.kind === 'next06') {
    url.searchParams.set('char','next06');
    url.searchParams.set('variant',activeChar.id);
  } else if (activeChar?.kind === 'felt04') {
    url.searchParams.set('char', 'felt04');
    if (feltMaterial !== 'wool-felt') url.searchParams.set('feltMat', feltMaterial);
    if (feltSuit !== 'bare') url.searchParams.set('feltSuit', feltSuit);
    if (feltTop !== 'none') {
      url.searchParams.set('feltTop', feltTop);
      url.searchParams.set('feltTopColor', feltTopColor.replace(/^#/, ''));
    }
    if (feltBottom !== 'none') {
      url.searchParams.set('feltBottom', feltBottom);
      url.searchParams.set('feltBottomColor', feltBottomColor.replace(/^#/, ''));
    }
    if (feltShoes) {
      url.searchParams.set('feltShoes', '1');
      if (feltShoeStyle !== FELT04_DEFAULT_SHOE_STYLE) url.searchParams.set('feltShoeStyle', feltShoeStyle);
      const defCol = FELT04_SHOE_STYLE_MAP[feltShoeStyle]?.defaultColor;
      if (feltShoeColor && feltShoeColor !== defCol) url.searchParams.set('feltShoeColor', feltShoeColor.replace(/^#/, ''));
    }
    if (feltFace !== 'none') url.searchParams.set('feltFace', feltFace);
    if (feltHair !== 'none') {
      url.searchParams.set('feltHair', feltHair);
      if (feltHairColor !== FELT04_DEFAULT_HAIR_COLOR) {
        url.searchParams.set('feltHairColor', feltHairColor.replace(/^#/, ''));
      }
    }
  }
  if (BODY) url.searchParams.set('body', nextBody || BODY);
  else if (RAW_MODEL) url.searchParams.set('model', RAW_MODEL);
  if (nextBody) url.searchParams.set('inspect', wardrobe?.inspecting ? '1' : '0');
  if (BODY === 'v6j' && !wardrobeRequested) url.searchParams.set('wardrobe', '0');
  url.searchParams.set('anim', ANIM_NAME);
  url.hash = 'p=' + code;
  return url.href;
}
function checkStill(o) {
  if (!STATIC_ONLY) return;
  if ([o.a, o.b, o.base].some(id => id != null && !STATIC_IDS.includes(id)) ||
      (o.f != null && o.f !== 0) || o.sequence || o.timeline || o.keyframes || o.cameraTrack || o.cameras) {
    throw new Error('在线版仅支持静态姿势');
  }
}
function parseCode(code) {
  const result = decodeCode(code);
  if (STATIC_ONLY) {
    if (result.kind === 'project') throw new Error('在线版仅支持静态姿势');
    if (result.meta) checkStill(result.meta);
    checkStill(result.pose);
  }
  return result;
}
function decodeCode(code) {
  code = String(code).trim().replace(/^.*#p=/, '').replace(/\s+/g, '');
  try { code = decodeURIComponent(code); } catch (e) { }
  const m = code.match(/(PSA1\.|PS1\.|PSK1\.)[A-Za-z0-9+\-$_]+/); if (m) code = m[0];
  if (code.startsWith(ASSET_PREFIX)) { const o = JSON.parse(LZString.decompressFromEncodedURIComponent(code.slice(ASSET_PREFIX.length)) || 'null'); if (!o || o.v !== 1 || !o.pose) throw new Error('资产码无法解析'); return { kind: 'asset', meta: o, pose: o.pose }; }
  if (code.startsWith(PROJ_PREFIX)) return { kind: 'project', code };
  if (!code.startsWith(CODE_PREFIX)) throw new Error(STATIC_ONLY ? '请使用静态姿势分享码（PS1. 或 PSA1.）' : '不是有效的分享码（应以 PS1. / PSA1. / PSK1. 开头）');
  const json = LZString.decompressFromEncodedURIComponent(code.slice(CODE_PREFIX.length)); if (!json) throw new Error('分享码解压失败');
  const o = JSON.parse(json); if (o.v !== 1) throw new Error('不支持的分享码版本');
  return { kind: 'pose', pose: o };
}
function codeBase(o) { if (o.f == null) return null; if (o.b) return o.b; return o.a && /^flare/.test(o.a) ? (o.a === 'flare' ? 'flare' : o.a) : null; }
async function loadCode(code, { undoable = true, pend = {} } = {}) {
  const P = parseCode(code);
  if (P.kind === 'project') { if (anim?.static) throw new Error('工程码（PSK1）是托马斯关键帧工程，请先切到「托马斯全旋」底版再导入'); return { kind: 'project', msg: importProject(P.code) }; }
  const o = P.pose, b = codeBase(o);
  if (isNextStudio && (o.world || agentWorld.active)) {
    const previous = undoable && getState();
    await agentWorld.load(o.world ?? null);
    if (previous) rememberUndo(previous);
    undoable = false;
  }
  if (b && b !== ANIM_NAME) {
    if (staticCache[b] && anim?.static) { if (undoable) pushUndo(); switchBaseSync(b, { keepPose: true }); undoable = false; }
    else { reloadWithBase(b, { ...pend, code: P.kind === 'asset' ? code : exportFromObj(o) }); return { kind: 'reload' }; }
  }
  importObj(o, undoable, { worldReady:true });
  if (isNextStudio && o.look) await whenLookReady();
  return P;
}
function exportFromObj(o) { return CODE_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(o)); }
function importObj(o, undoable = true, { preview = false, worldReady = false } = {}) {
  checkStill(o);
  if (fingerRig && o.fingers !== undefined) Fingers.checkFingers(o.fingers);
  if (!preview) fingerPanel?.close();
  if (undoable) pushUndo();
  if (isNextStudio && !preview && !worldReady) agentWorld.load(o.world ?? null).catch(e=>toast('场景恢复失败：'+e.message));
  pause();
  if (o.f != null) { if (!anim) throw new Error('动画数据未加载'); curFrame = Math.max(0, Math.min(anim.count - 1, o.f | 0)); setBaseFrame(curFrame); }
  else { curFrame = null; setBaseRest(); }
  updateTimeline();
  armContact?.reset();
  for (const j of JOINTS) bones[j.id].quaternion.identity();
  restoreForefoot(o.q || {});
  for (const [id, q] of Object.entries(o.q || {})) if (bones[id] && (!isForefoot(id) || J[id])) bones[id].quaternion.fromArray(q).normalize();
  const ad = (o.f != null && !anim?.static) ? animFrameAdaptation(curFrame) : null;
  if (ad?.qDelta) {
    for (const [id, dq] of Object.entries(ad.qDelta)) if (bones[id]) bones[id].quaternion.multiply(dq).normalize();
  }
  if (isNextStudio && !preview && o.look) restoreLook(o.look,o.next06Frame);
  studioOffsetToCharPelvis(new V3(...(o.p || [0, 0, 0])), bones.pelvis.position);
  if (ad?.pShift) bones.pelvis.position.add(ad.pShift);
  updateGlide(o.scapula03);
  restoreFrame06(o.next06Frame);
  syncActiveCharacter();
  restoreHandPose(o.h,o.fingers);
  restoreFaceExpr(o.fe ? { eye: o.fe.e ?? o.fe.eye, mouth: o.fe.m ?? o.fe.mouth, brow: o.fe.b ?? o.fe.brow } : DEFAULT_FACE);
  rebaseSupport();
  if (o.c) applyCamState(o.c);
  clearNotes(); for (const n of o.n || []) if (bones[n.b]) addNote(n.b, new V3(...n.p), n.t);
  clearArrows(); for (const a of o.ar || []) if (bones[a.a?.b] && bones[a.z?.b]) addArrow(a.a.b, new V3(...a.a.p), a.z.b, new V3(...a.z.p), a.t);
  jc = { ...(o.jc || {}) }; renderJc();
  romAfterLoad();   // rom-r2：分享码/资产原样载入（新旧码都不夹）；偏好开且超限 → 对这个姿势临时关、标红
  refreshUI(); scheduleAnalysis(true); if (!preview) updateBaseBar();
  return o;
}
function importCode(code, undoable = true) { const P = parseCode(code); if (P.kind !== 'pose' && P.kind !== 'asset') throw new Error('不是姿势分享码'); return importObj(P.pose, undoable); }
function sig() {   // 用于判断「有没有未保存改动」：姿势 + 标注 + 底版（不含相机）
  const o = poseObj(); delete o.c; delete o.m; return JSON.stringify(o);
}
// 切换人体模型。先触发姿势库的草稿保存，再带新 body 参数刷新。
function switchBody(to, { outfit = false } = {}) {
  if (!BODY || (!BODIES[to] && !previewBodies.includes(to)) || to === (nextBody || BODY)) return;
  emit('beforeReload');
  const q = new URLSearchParams(location.search);
  if (RAW_MODEL === 'v5' || RAW_MODEL === 'v6j') q.delete('model');
  if (previewBodies.includes(to)) q.delete('wardrobe');
  else q.delete('inspect');
  if (outfit && to === 'next3') q.set('inspect', '0');
  q.set('body', to); location.href = location.pathname + '?' + q.toString();
}

/* ---------- VRoid / VRM 1.0 角色切换与本机角色库 ---------- */
let vrmModsPromise = null;
function loadVrmMods() {
  if (!vrmModsPromise) {
    vrmModsPromise = Promise.all([import('./vrm-store.js'), import('./vrm-character.js')])
      .then(([storeMod, charMod]) => ({ vrmStore: storeMod.vrmStore, loadVrmCharacter: charMod.loadVrmCharacter }));
  }
  return vrmModsPromise;
}
function getActiveCharRef() {
  if (activeChar?.kind === 'next06') {
    return {kind:'next06',id:activeChar.id,name:activeChar.name,mappingVersion:1};
  }
  if (activeChar?.kind === 'felt04') {
    return { kind: 'felt04', id: 'felt04', name: activeChar.name, mappingVersion: activeChar.mappingVersion || 1 };
  }
  if (activeChar?.kind === 'vrm' && activeChar.storeId) {
    return { kind: 'vrm', id: activeChar.storeId, name: activeChar.name, mappingVersion: activeChar.mappingVersion || 1 };
  }
  return pendingCharRef ? { ...pendingCharRef } : null;
}
function getCharacterInfo() {
  const c = activeChar || nativeChar;
  return {
    kind: c?.kind || 'native',
    id: c?.kind === 'vrm' ? c.storeId : (c?.id || 'native'),
    name: c?.name || (nextBody ? previewName(nextBody) : 'Next 03'),
    specVersion: c?.specVersion || null,
    mappingVersion: c?.mappingVersion || null,
    thumb: c?.thumb || null,
    rootScale: charRootScale,
    boneSummary: c?.boneSummary || {
      corePresent: 20, coreTotal: 20,
      forefoot: Object.keys(FOREFOOT).filter(id => !!J[id]),
      merged: [], materialCount: null, rootScale: 1,
    },
    coverage: c?.coverage || null,
    disabledJoints: [...activeDisabledJoints],
    mergedInto: { ...activeMergedInto },
    unsupportedCapabilities: c?.unsupportedCapabilities || [],
    caps: { ...activeCharCaps() },
    ...(c?.kind==='next06' ? {
      next06Look:c.id==='yellow'?{...next06Look}:null,calibratedClip:c.calibratedClip,
    } : {}),
    feltMaterial: c?.kind === 'felt04' ? (c.feltMaterial || feltMaterial) : null,
    feltMaterials: FELT04_MATERIALS,
    feltSuit: c?.kind === 'felt04' ? (c.feltSuit || feltSuit) : null,
    feltSuits: FELT04_SUITS,
    feltTop: c?.kind === 'felt04' ? (c.feltTop || feltTop) : 'none',
    feltBottom: c?.kind === 'felt04' ? (c.feltBottom || feltBottom) : 'none',
    feltTopColor: c?.kind === 'felt04' ? (c.feltTopColor || feltTopColor) : FELT04_DEFAULT_TOP_COLOR,
    feltBottomColor: c?.kind === 'felt04' ? (c.feltBottomColor || feltBottomColor) : FELT04_DEFAULT_BOTTOM_COLOR,
    feltLooks: FELT04_LOOKS,
    feltTops: FELT04_TOPS,
    feltBottoms: FELT04_BOTTOMS,
    feltTopSwatches: FELT04_TOP_SWATCHES,
    feltBottomSwatches: FELT04_BOTTOM_SWATCHES,
    feltShoes: c?.kind === 'felt04' ? !!(c.feltShoes ?? feltShoes) : false,
    feltShoeStyle: c?.kind === 'felt04' ? (c.feltShoeStyle || feltShoeStyle) : FELT04_DEFAULT_SHOE_STYLE,
    feltShoeColor: c?.kind === 'felt04' ? (c.feltShoeColor || feltShoeColor) : FELT04_SHOE_STYLE_MAP[FELT04_DEFAULT_SHOE_STYLE].defaultColor,
    feltShoeStyles: FELT04_SHOE_STYLES,
    feltShoeColorways: FELT04_SHOE_COLORWAYS,
    feltFace: c?.kind === 'felt04' ? (c.feltFace || feltFace) : 'none',
    feltHair: c?.kind === 'felt04' ? (c.feltHair || feltHair) : 'none',
    feltHairColor: c?.kind === 'felt04' ? (c.feltHairColor || feltHairColor) : FELT04_DEFAULT_HAIR_COLOR,
    feltHairs: FELT04_HAIRS,
    feltHairSwatches: FELT04_HAIR_SWATCHES,
    pendingCharRef: pendingCharRef ? { ...pendingCharRef } : null,
  };
}
function applyCharacterLights(kind) {
  if (kind === 'next06') {
    hemi.color.setHex(0xfffaf7); hemi.groundColor.setHex(0xc5d5ef); hemi.intensity=1.86;
    sun.color.setHex(0xfff6e8); sun.position.set(-3.9,5.6,4.4); sun.intensity=2.85;
    rim.color.setHex(0xe4eeff); rim.position.set(3.2,4.1,-3.8); rim.intensity=3.35;
  } else if (kind === 'felt04') {
    hemi.color.setHex(0xeaf1ff); hemi.groundColor.setHex(0xf9dfca); hemi.intensity = 1.08;
    sun.color.setHex(0xfff7ef); sun.position.set(-3.7, 4.25, 3.6); sun.intensity = 2.12;
    rim.color.setHex(0xffedd3); rim.position.set(2.6, 2.3, -3.2); rim.intensity = 2.12;
  } else if (kind === 'vrm') {
    hemi.color.setHex(0xffffff); hemi.groundColor.setHex(0x8890a0); hemi.intensity = 1.05;
    sun.color.setHex(0xffffff); sun.position.set(2, 4, 3); sun.intensity = 0.95;
    rim.color.setHex(0xffffff); rim.position.set(-3, 2, -3); rim.intensity = 0.18;
  } else {
    hemi.color.setHex(0xffffff); hemi.groundColor.setHex(0x8890a0); hemi.intensity = 1.6;
    sun.color.setHex(0xffffff); sun.position.set(2, 4, 3); sun.intensity = 1.8;
    rim.color.setHex(0xffffff); rim.position.set(-3, 2, -3); rim.intensity = 0.6;
  }
}
function syncCharacterChrome() {
  const caps = activeCharCaps();
  const toggleEl = (el, show) => { if (el) el.hidden = !show; };
  toggleEl($('wardrobePickBtn'), caps.wardrobe);
  toggleEl(document.querySelector('#artBar [data-sep="wardrobe"]'), caps.wardrobe);
  toggleEl($('hairPickBtn'), caps.hair);
  toggleEl(document.querySelector('#artBar [data-sep="hair"]'), caps.hair);
  toggleEl($('facePickBtn'), caps.face);
  toggleEl(document.querySelector('#artBar [data-sep="face"]'), caps.face);
  if ($('bodyName') && !isNextStudio) {
    $('bodyName').textContent = activeChar?.kind === 'vrm'
      ? 'VRM · ' + activeChar.name.slice(0, 14)
      : activeChar?.kind === 'felt04'
        ? activeChar.name
        : nextBody ? '模型 ' + previewName(nextBody) : BODY === 'v6j' ? '模型 关节r3' : BODY === 'v5' ? '模型 V5' : '模型 v3r3';
  }
  refreshClassicVrmMenu().catch(() => {});
}
async function switchCharacter(nextChar, { ref = null, preservePose = true, persistActive = true, keepPendingRef = false, silent = false } = {}) {
  if (!nextChar || !nativeChar) return;
  pause();
  fingerFocus?.exit?.({ restoreCamera: false });
  fingerPanel?.close?.();
  groundContact?.exitFocus?.({ restoreCamera: false });
  if (gizmo.dragging) gizmo.pointerUp?.(null);
  gizmo.detach();
  hoverJ = null; hl.visible = false; if ($('hoverTip')) $('hoverTip').hidden = true;

  // 1) Snapshot canonical Studio pose before touching bones.
  const prevCanon = (anim && !anim.static && curFrame != null) ? livePoseToCanonical(curFrame) : null;
  const savedCoreQ = {};
  for (const j of LEGACY_JOINTS) savedCoreQ[j.id] = prevCanon ? prevCanon.q[j.id] : (bones[j.id]?.quaternion.clone() || new THREE.Quaternion());
  const savedForefootQ = {};
  for (const id of Object.keys(FOREFOOT)) {
    if (J[id] && bones[id]) savedForefootQ[id] = bones[id].quaternion.toArray();
    else if (parkedForefoot[id]) savedForefootQ[id] = parkedForefoot[id].slice();
  }
  const savedPelvisAbs = charPelvisToStudioAbs(bones.pelvis.position);
  const savedFrame06=preservePose && nextChar.kind==='next06' && activeChar?.frame06?.();
  const fitPreset06=anim?.static && (activeChar?.kind==='next06'||nextChar.kind==='next06');
  const wasEditedAnim = (anim && (!anim.static||fitPreset06) && curFrame != null) ? anyEdited() : true;
  const savedPelvisBaseDelta = (anim && !anim.static && curFrame != null)
    ? bones.pelvis.position.clone().sub(base.p).divideScalar(charRootScale || 1)
    : null;
  const savedScapula = scapulaValue();
  const savedSelected = selected, savedPin = pin, savedTool = tool, savedIkEnd = ikEnd;
  const savedSupportOn = supportEnabled, savedSupportSel = supportSelected?.slice() ?? null;
  const savedMarkersOn = $('tgMarkers')?.classList.contains('on') ?? true;

  for (const n of notes) { n.obj?.removeFromParent(); n.dot?.removeFromParent(); }
  for (const j of JOINTS) { j.marker?.removeFromParent(); }

  // 2) Deactivate outgoing character and free VRM GPU resources.
  const prevChar = activeChar;
  if (prevChar?.kind === 'native') {
    nativeOutlineState = toonCtrl?.outlineMode?.() === 'ss' ? !!window.__ssOutline?.enabled : true;
    prevChar.root.visible = false;
    for (const fxName of ['v3r7-fx3', 'v3r7-fx-shadow']) {
      const fxObj = scene.getObjectByName(fxName);
      if (fxObj) fxObj.visible = false;
    }
    window.__wristFix?.setEnabled?.(false);
    window.__jointFix?.setEnabled?.(false);
    toonCtrl?.setOutline?.(false);
    preSkin.length = 0;
  } else if (prevChar?.kind === 'felt04') {
    preSkin.length = 0;
    prevChar.root.removeFromParent();
    prevChar.proxyRoot.removeFromParent();
  } else if (prevChar?.kind === 'vrm' || prevChar?.kind === 'next06') {
    preSkin.length = 0;
    prevChar.dispose();
  }

  // 3) Activate incoming character (mutate bones/JOINTS in place so all modules stay bound).
  for (const k of Object.keys(bones)) delete bones[k];
  Object.assign(bones, nextChar.bones);
  pelvisRest.copy(nextChar.pelvisRest);
  charRootScale = nextChar.rootScale || 1;
  for (const k of Object.keys(restWorld)) delete restWorld[k];
  Object.assign(restWorld, nextChar.restWorld);
  for (const k of Object.keys(TIP)) delete TIP[k];
  Object.assign(TIP, structuredClone(nextChar.tip || BASE_TIP));
  for (const k of Object.keys(PIN_OFF)) delete PIN_OFF[k];
  Object.assign(PIN_OFF, structuredClone(nextChar.pinOff || BASE_PIN_OFF));
  activePalmOffsets = nextChar.palmOffsets || null;
  activeDisabledJoints = nextChar.disabledJoints || new Set();
  activeMergedInto = nextChar.mergedInto || {};
  syncForefootRegistry(nextChar.forefootMeta);
  ROMJ.setBoneAxes(nextChar.boneAxes);
  romTable = ROMJ.makeTable({ prof: romProf, ham: romHam, nextBody: nextChar.kind === 'native' ? nextBody : null });
  romFramesDirty = true;

  if (nextChar.kind === 'native') {
    nextChar.root.visible = true;
    for (const fxName of ['v3r7-fx3', 'v3r7-fx-shadow']) {
      const fxObj = scene.getObjectByName(fxName);
      if (fxObj) fxObj.visible = true;
    }
    window.__wristFix?.setEnabled?.(true);
    window.__jointFix?.setEnabled?.(true);
    preSkin.push(...nextChar.preSkin);
    skinned = nextChar.skinned;
    samples = nextChar.samples;
    pickSet = nextChar.pickSet;
    rigidPick = nextChar.rigidPick;
    activeChar = nextChar;
    applyCharacterLights('native');
    toonCtrl?.setOutline?.(nativeOutlineState ?? true);
    setArtStyle(artStyle, { silent: true });
    toonCtrl?.setFaceExpr?.(faceExpr);
    restoreHandPose(handPose, customFingers);
  } else {
    scene.add(nextChar.root);
    scene.add(nextChar.proxyRoot);
    const ps = nextChar.buildPickingAndSampling(JIDX);
    skinned = ps.skinned;
    samples = ps.samples;
    pickSet = ps.pickSet;
    rigidPick = ps.rigidPick;
    preSkin.push(nextChar.sync);
    activeChar = nextChar;
    applyCharacterLights(nextChar.kind);
    nextChar.activateLook?.();
    if (nextChar.applyHands) nextChar.applyHands(handPose, customFingers);
    if (nextChar.setFaceExpr) nextChar.setFaceExpr(faceExpr);
  }

  // Re-attach shared 3D joint markers & notes cleanly without duplicates.
  for (const j of JOINTS) {
    if (!j.marker) {
      const m = new THREE.Mesh(markerGeo, markerMat);
      m.renderOrder = 999; m.userData.joint = j.id; m.userData.helper = true;
      j.marker = m;
    }
    j.restQ = bones[j.id].quaternion.clone();
    bones[j.id].add(j.marker);
    j.marker.visible = savedMarkersOn && !cleanPreview && isJointEditable(j.id);
  }
  for (const n of notes) {
    const hostId = bones[activeJointOf(n.bone)] ? activeJointOf(n.bone) : 'pelvis';
    if (n.obj) bones[hostId].add(n.obj);
    if (n.dot) bones[hostId].add(n.dot);
  }

  // 4) Re-apply canonical pose, base frame, support, and live scene shadows.
  for (const k in eulC) delete eulC[k];
  if (anim && curFrame != null) setBaseFrame(curFrame); else setBaseRest();
  if (preservePose && wasEditedAnim) {
    const nextAd = (anim && !anim.static && curFrame != null) ? animFrameAdaptation(curFrame) : null;
    for (const j of LEGACY_JOINTS) if (bones[j.id]) {
      bones[j.id].quaternion.copy(savedCoreQ[j.id]);
      if (nextAd?.qDelta?.[j.id]) bones[j.id].quaternion.multiply(nextAd.qDelta[j.id]).normalize();
    }
    restoreForefoot(savedForefootQ);
    for (const [id, q] of Object.entries(savedForefootQ)) if (bones[id] && J[id]) bones[id].quaternion.fromArray(q).normalize();
    if (savedPelvisBaseDelta) bones.pelvis.position.copy(base.p).addScaledVector(savedPelvisBaseDelta, charRootScale);
    else studioAbsToCharPelvis(savedPelvisAbs, bones.pelvis.position);
    updateGlide(savedScapula);
  } else {
    applyBase({ rebase: false });
  }
  if (savedFrame06) restoreFrame06(savedFrame06);
  syncActiveCharacter();
  agentWorld.update();

  if (savedPin && (!bones[savedPin] || !isJointEditable(savedPin))) {
    pin = '';
    if ($('pinSel')) $('pinSel').value = '';
  } else {
    pin = savedPin;
    if ($('pinSel')) $('pinSel').value = pin;
  }
  supportEnabled = savedSupportOn;
  supportSelected = savedSupportSel;
  rebaseSupport();
  smplxImport?.onCharacterChanged?.();

  if (!keepPendingRef) pendingCharRef = null;
  const changing06=nextChar.kind==='next06'||prevChar?.kind==='next06';
  // During boot the requested URL still takes priority over an old draft.
  const saveActive=persistActive || (changing06 && window.__poseStudio?.ready && restoringLook);
  if (saveActive && !window.__STUDIO_ONLINE__) {
    const saveRef = nextChar.kind==='native' ? null : ref;
    loadVrmMods().then(({ vrmStore }) => vrmStore.setActiveRef(saveRef)).catch(() => {});
  }

  if (liveScene !== 'none') {
    getPhotoEngine().setLiveScene(liveScene, { toonCtrl: activeCharCaps().artStyles ? toonCtrl : null });
    photoEngine?.markLiveShadowDirty(true);
  }
  syncCharacterChrome();
  if (nextChar.kind==='next06' && mocapPlayer?.active) mocapPlayer.applyFrame(mocapPlayer.frame);
  if (changing06 && !restoringLook) {
    observedLook=currentLook();
  }
  if (changing06 && saveActive && !window.__STUDIO_ONLINE__) {
    const url=new URL(location.href);
    if(url.searchParams.has('char')||url.searchParams.has('character')){
      url.searchParams.delete('character');
      url.searchParams.delete('variant');
      url.searchParams.delete('style06');
      if(nextChar.kind==='next06'){
        url.searchParams.set('char','next06');
        url.searchParams.set('variant',nextChar.id);
      }else if(nextChar.kind==='felt04')url.searchParams.set('char','felt04');
      else url.searchParams.delete('char');
      history.replaceState(history.state,'',url);
    }
  }
  buildJointList();
  let nextSel = activeJointOf(savedSelected);
  if (!isJointEditable(nextSel)) {
    nextSel = isForefoot(savedSelected) ? FOREFOOT[savedSelected].foot : 'leftForearm';
  }
  if (!isJointEditable(nextSel)) nextSel = JOINTS.find(j => isJointEditable(j.id))?.id || 'pelvis';
  select(nextSel);
  setTool(savedTool);
  if (savedTool === 'ik') {
    const ikTargetId = savedIkEnd && (savedIkEnd !== 'torso' || isJointEditable('torso')) ? savedIkEnd : 'rightHand';
    setIkEnd(ikTargetId);
  }
  romAfterLoad();
  refreshUI();
  scheduleAnalysis(true);
  drawGhost();
  invalidateStage();
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  emit('change');
  if (!silent) {
    toast(nextChar.kind === 'vrm'
      ? `已切换到 VRoid 角色「${nextChar.name}」（${nextChar.boneSummary.corePresent}/20 主关节${nextChar.forefootPresent.length ? ' + ' + nextChar.forefootPresent.length + ' 前脚掌' : ''}）`
      : nextChar.kind === 'next06' ? '已切换到 Next 06 · '+nextChar.name
      : nextChar.kind === 'felt04'
        ? `已切换到独立人体「${nextChar.name}」（9 闭合部件、51 骨点，支持动作库/动捕/运镜与实景）`
        : `已切回默认人物「${nextChar.name}」（原有穿搭与表情已恢复）`);
  }
}

let vrmPickerInput = null;
let vrmPickerCallback = null;
function pickVrmFile(onFile = null) {
  if (window.__STUDIO_ONLINE__) return;
  if (!vrmPickerInput) {
    vrmPickerInput = document.createElement('input');
    vrmPickerInput.type = 'file';
    vrmPickerInput.accept = '.vrm';
    vrmPickerInput.hidden = true;
    document.body.appendChild(vrmPickerInput);
    vrmPickerInput.addEventListener('change', e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      const cb = vrmPickerCallback;
      vrmPickerCallback = null;
      if (!f) return;
      if (cb) cb(f);
      else importVrmFile(f).catch(err => dialog({ title: '导入 VRM 失败', desc: err.message }));
    });
  }
  vrmPickerCallback = onFile;
  vrmPickerInput.click();
}

async function importVrmBytes(bytes, { fileName = 'character.vrm', relinkFromId = null, persist = true, silent = false } = {}) {
  if (window.__STUDIO_ONLINE__) throw new Error('在线演示版暂不支持导入本地 VRM 角色');
  if (vrmBusy) throw new Error('正在处理另一个角色导入，请稍候');
  vrmBusy = true;
  try {
    const { vrmStore, loadVrmCharacter } = await loadVrmMods();
    const vrmChar = await loadVrmCharacter({
      bytes,
      fileName,
      renderer,
      rawRender,
      nativePelvisRest,
    });
    let savedId = null;
    let deduplicated = false;
    if (persist) {
      try {
        const res = await vrmStore.put({
          bytes,
          name: vrmChar.name,
          fileName,
          thumb: vrmChar.thumb,
          boneSummary: vrmChar.boneSummary,
          specVersion: vrmChar.specVersion,
          mappingVersion: vrmChar.mappingVersion,
        });
        savedId = res.id;
        deduplicated = res.deduplicated;
        if (relinkFromId && relinkFromId !== savedId) {
          await vrmStore.linkAlias(relinkFromId, savedId);
        }
      } catch (storeErr) {
        console.warn('VRM IndexedDB store skipped:', storeErr);
      }
    }
    vrmChar.storeId = savedId;
    const ref = savedId ? { kind: 'vrm', id: savedId, name: vrmChar.name, mappingVersion: vrmChar.mappingVersion } : null;
    await switchCharacter(vrmChar, { ref, preservePose: true, persistActive: persist, silent: true });
    if (!silent) {
      const mergedNote = vrmChar.boneSummary.merged.length
        ? ` · 已合并 ${vrmChar.boneSummary.merged.map(m => jointName(m.id)).join('、')}`
        : '';
      const toeNote = vrmChar.forefootPresent.length
        ? ` + ${vrmChar.forefootPresent.length} 前脚掌`
        : '（无独立前脚掌）';
      toast(`已导入「${vrmChar.name}」· ${vrmChar.boneSummary.corePresent}/20 主关节${toeNote}${mergedNote}${deduplicated ? ' · 本机库已去重' : ''}`);
    }
    return { ...getCharacterInfo(), deduplicated };
  } finally {
    vrmBusy = false;
  }
}

async function importVrmFile(file, opts = {}) {
  if (!file) throw new Error('未选择文件');
  const bytes = await file.arrayBuffer();
  return importVrmBytes(bytes, { ...opts, fileName: file.name || 'character.vrm' });
}

async function activateVrmById(id, { preservePose = true, persistActive = true, silent = false } = {}) {
  if (window.__STUDIO_ONLINE__ || !id) return { ok: false, missing: true };
  if (activeChar?.kind === 'vrm' && activeChar.storeId === id) {
    pendingCharRef = null;
    return { ok: true, id, reused: true };
  }
  if (vrmBusy) return { ok: false, busy: true };
  vrmBusy = true;
  try {
    const { vrmStore, loadVrmCharacter } = await loadVrmMods();
    const record = await vrmStore.get(id);
    if (!record) return { ok: false, missing: true };
    const vrmChar = await loadVrmCharacter({
      bytes: record.bytes,
      fileName: record.meta.fileName || (record.meta.name + '.vrm'),
      renderer,
      rawRender,
      nativePelvisRest,
    });
    vrmChar.name = record.meta.name || vrmChar.name;
    vrmChar.storeId = record.resolvedId;
    const ref = { kind: 'vrm', id: record.resolvedId, name: vrmChar.name, mappingVersion: vrmChar.mappingVersion };
    await switchCharacter(vrmChar, { ref, preservePose, persistActive, silent });
    return { ok: true, id: record.resolvedId, aliased: record.aliased };
  } finally {
    vrmBusy = false;
  }
}

async function switchToNative({ preservePose = true, persistActive = true, keepPendingRef = false, silent = false } = {}) {
  if (!nativeChar) return false;
  if (activeChar?.kind === 'native') {
    if (!keepPendingRef) pendingCharRef = null;
    if (persistActive && !window.__STUDIO_ONLINE__) {
      loadVrmMods().then(({ vrmStore }) => vrmStore.setActiveRef(null)).catch(() => {});
    }
    dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
    return true;
  }
  await switchCharacter(nativeChar, { ref: null, preservePose, persistActive, keepPendingRef, silent });
  return true;
}

async function listVrmCharacters() {
  if (window.__STUDIO_ONLINE__) return [];
  try {
    const { vrmStore } = await loadVrmMods();
    return await vrmStore.list();
  } catch {
    return [];
  }
}

async function deleteVrmById(id) {
  if (window.__STUDIO_ONLINE__ || !id) return false;
  const { vrmStore } = await loadVrmMods();
  const wasActive = activeChar?.kind === 'vrm' && activeChar.storeId === id;
  await vrmStore.del(id);
  if (wasActive) {
    await switchToNative({ preservePose: true, persistActive: true, silent: true });
    toast('已从本机角色库删除该 VRM，并已切回默认人物 Next 03');
  } else {
    dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
    refreshClassicVrmMenu().catch(() => {});
    toast('已从本机角色库删除该 VRM');
  }
  return true;
}

function showMissingCharDialog(charRef, { assetName = '' } = {}) {
  return new Promise(resolve => {
    const title = `找不到本机角色「${charRef.name || charRef.id}」`;
    const desc = `${assetName ? `作品「${assetName}」` : '当前项目'}引用了本机 VRM 角色（${charRef.id}），但该模型已从浏览器角色库移除或尚未导入。您的动作、关键帧和镜头已保留，可以重新选择原 .vrm 文件重连，或临时使用 Next 03 继续（保留原角色引用）。`;
    dialog({
      title,
      desc,
      onClose: () => resolve('fallback'),
      buttons: [
        {
          label: '临时用 Next 03 继续',
          fn: () => {
            pendingCharRef = { ...charRef };
            dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
            toast(`已临时回退到 Next 03，并保留角色「${charRef.name || charRef.id}」的引用`);
            resolve('fallback');
          },
        },
        {
          label: '重新选择 .vrm',
          primary: true,
          fn: () => {
            pickVrmFile(file => {
              importVrmFile(file, { relinkFromId: charRef.id })
                .then(() => { toast(`已重新连接角色「${activeChar.name}」`); resolve('relinked'); })
                .catch(err => {
                  pendingCharRef = { ...charRef };
                  dialog({ title: '重连失败', desc: err.message });
                  resolve('error');
                });
            });
          },
        },
      ],
    });
  });
}

let felt04ModPromise = null;
let feltMaterial = normalizeFelt04Material(QS.get('feltMat') || QS.get('feltMaterial') || 'wool-felt');
let feltSuit = normalizeFelt04Suit(QS.get('feltSuit') || 'bare');
let feltTop = normalizeFelt04Top(QS.get('feltTop') || 'none');
let feltBottom = normalizeFelt04Bottom(QS.get('feltBottom') || 'none');
let feltTopColor = normalizeFelt04Hex(QS.get('feltTopColor'), FELT04_DEFAULT_TOP_COLOR);
let feltBottomColor = normalizeFelt04Hex(QS.get('feltBottomColor'),
  FELT04_BOTTOM_MAP[feltBottom].defaultColor || FELT04_DEFAULT_BOTTOM_COLOR);
let feltShoeStyle = normalizeFelt04ShoeStyle(QS.get('feltShoeStyle') || FELT04_DEFAULT_SHOE_STYLE);
let feltShoeColor = resolveFelt04ShoePalette(feltShoeStyle, QS.get('feltShoeColor') || FELT04_SHOE_STYLE_MAP[feltShoeStyle]?.defaultColor).id;
let feltShoes = QS.has('feltShoes')
  ? /^(1|true|yes|on)$/i.test(QS.get('feltShoes')) || !/^(0|false|no|off)$/i.test(String(QS.get('feltShoes')).trim())
  : (QS.has('feltShoeStyle') || QS.has('feltShoeColor') || !!FELT04_SUIT_MAP[feltSuit]?.defaultShoes);
let feltFace = QS.has('feltFace')
  ? normalizeFelt04Face(QS.get('feltFace'))
  : (FELT04_SUIT_MAP[feltSuit]?.defaultFace || 'none');
let feltHair = normalizeFelt04Hair(QS.get('feltHair') || 'none');
let feltHairColor = normalizeFelt04HairColor(QS.get('feltHairColor'), FELT04_DEFAULT_HAIR_COLOR);

function felt04Label() {
  const matDef = FELT04_MAT_MAP[feltMaterial] || FELT04_MAT_MAP['wool-felt'];
  const suitDef = FELT04_SUIT_MAP[feltSuit];
  if (suitDef && suitDef.id !== 'bare') return `Next 04 ${matDef.name} · ${suitDef.name}`;
  const parts = [];
  if (feltTop !== 'none') parts.push(FELT04_TOP_MAP[feltTop]?.short || feltTop);
  if (feltBottom !== 'none') parts.push(FELT04_BOTTOM_MAP[feltBottom]?.short || feltBottom);
  if (parts.length) return `Next 04 ${matDef.name} · ${parts.join('+')}`;
  if (feltShoes) return `Next 04 ${matDef.name} · ${FELT04_SHOE_STYLE_MAP[feltShoeStyle]?.short || feltShoeStyle}`;
  return `Next 04 ${matDef.name}`;
}
function applyFelt04AppearanceToChar(charObj) {
  if (!charObj || charObj.kind !== 'felt04') return;
  charObj.setMaterial?.(feltMaterial);
  charObj.setSuit?.(feltSuit);
  charObj.setTop?.(feltTop);
  charObj.setBottom?.(feltBottom);
  charObj.setTopColor?.(feltTopColor);
  charObj.setBottomColor?.(feltBottomColor);
  charObj.setShoeStyle?.(feltShoeStyle, feltShoeColor);
  charObj.setShoes?.(feltShoes);
  charObj.setFace?.(feltFace);
  charObj.setFaceExpr?.(faceExpr);
  charObj.setHair?.(feltHair);
  charObj.setHairColor?.(feltHairColor);
}
function setFeltMaterial(id, { silent = false } = {}) {
  const next = normalizeFelt04Material(id);
  const changed = next !== feltMaterial;
  feltMaterial = next;
  if (activeChar?.kind === 'felt04') activeChar.setMaterial?.(next);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return FELT04_MAT_MAP[next];
}
function setFeltSuit(id, { silent = false, syncDefaults = false } = {}) {
  const next = normalizeFelt04Suit(id);
  const def = FELT04_SUIT_MAP[next];
  let changed = next !== feltSuit;
  feltSuit = next;
  if (next === 'bruce-lee' || syncDefaults) {
    if (feltTop !== 'none') { feltTop = 'none'; changed = true; }
    if (feltBottom !== 'none') { feltBottom = 'none'; changed = true; }
  }
  if (syncDefaults && def) {
    if (feltShoes !== !!def.defaultShoes) { feltShoes = !!def.defaultShoes; changed = true; }
    if (next === 'bruce-lee') {
      if (feltShoeStyle !== 'retro-runner') { feltShoeStyle = 'retro-runner'; changed = true; }
      if (feltShoeColor !== 'bruce-yellow') { feltShoeColor = 'bruce-yellow'; changed = true; }
    }
    const nextFace = def.defaultFace || 'none';
    if (feltFace !== nextFace) { feltFace = nextFace; changed = true; }
  }
  applyFelt04AppearanceToChar(activeChar);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return def;
}
function setFeltTop(id, { silent = false } = {}) {
  const next = normalizeFelt04Top(id);
  let changed = next !== feltTop;
  feltTop = next;
  if (next !== 'none' && feltSuit !== 'bare') { feltSuit = 'bare'; changed = true; }
  applyFelt04AppearanceToChar(activeChar);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return FELT04_TOP_MAP[next];
}
function setFeltBottom(id, { silent = false } = {}) {
  const next = normalizeFelt04Bottom(id);
  let changed = next !== feltBottom;
  const previousColor = FELT04_BOTTOM_MAP[feltBottom].defaultColor || FELT04_DEFAULT_BOTTOM_COLOR;
  if (changed && feltBottomColor === previousColor) {
    feltBottomColor = FELT04_BOTTOM_MAP[next].defaultColor || FELT04_DEFAULT_BOTTOM_COLOR;
  }
  feltBottom = next;
  if (next !== 'none' && feltSuit !== 'bare') { feltSuit = 'bare'; changed = true; }
  applyFelt04AppearanceToChar(activeChar);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return FELT04_BOTTOM_MAP[next];
}
function setFeltOutfitPreset(presetId, { silent = false } = {}) {
  let changed = false;
  const look = FELT04_LOOKS.find(item => item.id === presetId);
  if (look) {
    feltSuit = 'bare';
    feltTop = look.top;
    feltBottom = look.bottom;
    feltTopColor = look.topColor;
    feltBottomColor = look.bottomColor;
    feltHair = look.hair;
    feltHairColor = look.hairColor;
    feltShoes = true;
    feltShoeStyle = look.shoeStyle;
    feltShoeColor = look.shoeColor;
    feltMaterial = look.material;
    changed = true;
  } else if (presetId === 'short-set') {
    if (feltSuit !== 'bare') { feltSuit = 'bare'; changed = true; }
    if (feltTop !== 'short-sleeve') { feltTop = 'short-sleeve'; changed = true; }
    if (feltBottom !== 'shorts') { feltBottom = 'shorts'; changed = true; }
  } else if (presetId === 'long-set') {
    if (feltSuit !== 'bare') { feltSuit = 'bare'; changed = true; }
    if (feltTop !== 'long-sleeve') { feltTop = 'long-sleeve'; changed = true; }
    if (feltBottom !== 'long-pants') { feltBottom = 'long-pants'; changed = true; }
  } else {
    return setFeltSuit('bare', { silent, syncDefaults: true });
  }
  applyFelt04AppearanceToChar(activeChar);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return { feltSuit, feltTop, feltBottom, feltTopColor, feltBottomColor };
}
function setFeltTopColor(hex, { silent = false, live = false, autoEnable = false } = {}) {
  const next = normalizeFelt04Hex(hex, feltTopColor);
  let changed = next !== feltTopColor;
  feltTopColor = next;
  if (autoEnable && (feltTop === 'none' || feltSuit !== 'bare')) {
    feltSuit = 'bare';
    if (feltTop === 'none') feltTop = 'short-sleeve';
    changed = true;
  }
  applyFelt04AppearanceToChar(activeChar);
  if (!live) dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && !live && changed) onLookChange();
  return next;
}
function setFeltBottomColor(hex, { silent = false, live = false, autoEnable = false } = {}) {
  const next = normalizeFelt04Hex(hex, feltBottomColor);
  let changed = next !== feltBottomColor;
  feltBottomColor = next;
  if (autoEnable && (feltBottom === 'none' || feltSuit !== 'bare')) {
    feltSuit = 'bare';
    if (feltBottom === 'none') feltBottom = 'shorts';
    changed = true;
  }
  applyFelt04AppearanceToChar(activeChar);
  if (!live) dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && !live && changed) onLookChange();
  return next;
}
function setFeltShoes(on, { silent = false } = {}) {
  const next = !!on;
  const changed = next !== feltShoes;
  feltShoes = next;
  if (activeChar?.kind === 'felt04') {
    if (next) activeChar.setShoeStyle?.(feltShoeStyle, feltShoeColor);
    activeChar.setShoes?.(next);
  }
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return next;
}
function setFeltShoeStyle(styleId, { color = null, autoEnable = true, silent = false } = {}) {
  const next = normalizeFelt04ShoeStyle(styleId);
  const def = FELT04_SHOE_STYLE_MAP[next];
  const pal = resolveFelt04ShoePalette(next, color ?? def.defaultColor);
  let changed = next !== feltShoeStyle || pal.id !== feltShoeColor;
  feltShoeStyle = next;
  feltShoeColor = pal.id;
  if (autoEnable && !feltShoes) { feltShoes = true; changed = true; }
  if (activeChar?.kind === 'felt04') {
    activeChar.setShoeStyle?.(feltShoeStyle, feltShoeColor);
    activeChar.setShoes?.(feltShoes);
  }
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return { style: feltShoeStyle, color: feltShoeColor };
}
function setFeltShoeColor(colorId, { autoEnable = true, live = false, silent = false } = {}) {
  const pal = resolveFelt04ShoePalette(feltShoeStyle, colorId);
  let changed = pal.id !== feltShoeColor;
  feltShoeColor = pal.id;
  if (autoEnable && !feltShoes) { feltShoes = true; changed = true; }
  if (activeChar?.kind === 'felt04') {
    activeChar.setShoeStyle?.(feltShoeStyle, feltShoeColor);
    activeChar.setShoes?.(feltShoes);
  }
  if (!live) dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && !live && changed) onLookChange();
  return pal;
}
function setFeltFace(id, { silent = false } = {}) {
  const next = normalizeFelt04Face(id);
  const changed = next !== feltFace;
  feltFace = next;
  if (activeChar?.kind === 'felt04') activeChar.setFace?.(next);
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return next;
}
function setFeltHair(id, { silent = false } = {}) {
  const next = normalizeFelt04Hair(id);
  const changed = next !== feltHair;
  if (activeChar?.kind === 'felt04') activeChar.setHair?.(next);
  feltHair = next;
  dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && changed) onLookChange();
  return FELT04_HAIR_MAP[next];
}
function setFeltHairColor(val, { silent = false, live = false, autoEnable = false } = {}) {
  const next = normalizeFelt04HairColor(val, feltHairColor);
  let changed = next !== feltHairColor;
  feltHairColor = next;
  if (autoEnable && feltHair === 'none') {
    feltHair = 'buzz';
    changed = true;
  }
  if (activeChar?.kind === 'felt04') {
    activeChar.setHair?.(feltHair);
    activeChar.setHairColor?.(feltHairColor);
  }
  if (!live) dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
  invalidateStage();
  if (!silent && !live && changed) onLookChange();
  return next;
}
function loadFelt04Mod() {
  if (!felt04ModPromise) felt04ModPromise = import('./felt04-character.js');
  return felt04ModPromise;
}

async function activateFelt04({ preservePose = true, persistActive = true, silent = false } = {}) {
  if (window.__STUDIO_ONLINE__) throw new Error('在线演示版暂不支持独立 Next 04 毛毡素体');
  if (activeChar?.kind === 'felt04') {
    pendingCharRef = null;
    applyFelt04AppearanceToChar(activeChar);
    if (persistActive) {
      const ref = { kind: 'felt04', id: 'felt04', name: activeChar.name, mappingVersion: activeChar.mappingVersion || 2 };
      loadVrmMods().then(({ vrmStore }) => vrmStore.setActiveRef(ref)).catch(() => {});
    }
    return { ok: true, id: 'felt04', reused: true };
  }
  if (vrmBusy) return { ok: false, busy: true };
  vrmBusy = true;
  try {
    const { loadFelt04Character } = await loadFelt04Mod();
    // Use only the 03 locks. The cropped sides follow the 04 scalp.
    const locks03 = style => toonCtrl?.hairGroup?.children.find(m =>
      m.userData.hairStyle === style && m.userData.region === 'street')?.geometry;
    const feltChar = await loadFelt04Character({ renderer, rawRender, nativePelvisRest,
      spikes03: locks03('spiky'), dreads03: locks03('dreads') });
    applyFelt04AppearanceToChar(feltChar);
    const ref = { kind: 'felt04', id: 'felt04', name: feltChar.name, mappingVersion: feltChar.mappingVersion || 2 };
    await switchCharacter(feltChar, { ref, preservePose, persistActive, silent });
    return { ok: true, id: 'felt04' };
  } finally {
    vrmBusy = false;
  }
}

// Next 06 uses Studio's editable joint rig for arbitrary poses and the fitted
// tracks when playing the two corresponding reference sequences.
let next06Module, next06Look;
// A frozen showcase pose has fitted hand/foot and helper-bone tracks in
// addition to the portable Studio rotations. Keep its sample through undo
// or sharing, until the first manual edit returns to the editable rig.
function restoreFrame06(frame) {
  if(activeChar?.kind!=='next06')return;
  if(frame && ['SixStep','Flare'].includes(frame.name) && Number.isFinite(frame.time) &&
      frame.time>=0 && frame.time<(frame.name==='SixStep'?75/30:162/120)){
    activeChar.cue(frame.name,frame.time,frame.correction);
    invalidateStage();
  } else activeChar.stop();
}
function cueStudio06(frame) {
  if(activeChar?.kind!=='next06')return;
  if(frame!=null && anim?.id==='flare-arm8legs-front-r2' && curFrames()===anim.frames) {
    activeChar.cue('Flare',frame/anim.fps);
  } else activeChar.stop();
}
function setNext06Look(patch,{silent=false}={}) {
  if(activeChar?.kind!=='next06'||activeChar.id!=='yellow')return false;
  const next=next06Module.normalize06Look({...next06Look,...patch});
  if(JSON.stringify(next)===JSON.stringify(next06Look))return true;
  activeChar.setLook(next);
  next06Look=next;
  if(!silent){
    lsSet('ps-next06-look',JSON.stringify(next));
    const url=new URL(location.href);
    if(url.searchParams.has('style06') && url.searchParams.get('style06')!==next.style){
      url.searchParams.set('style06',next.style);
      history.replaceState(history.state,'',url);
    }
  }
  if(!silent)onLookChange();
  else dispatchEvent(new CustomEvent('ps-character',{detail:getCharacterInfo()}));
  invalidateStage();
  return true;
}
function resetNext06Look() { return setNext06Look(next06Module?.DEFAULT_06_LOOK); }
async function activateNext06(id='yellow',{preservePose=true,persistActive=true,silent=false,look}={}) {
  if(!isNextStudio || window.__STUDIO_ONLINE__)throw Error('Next 06 需要本机 Pose Studio');
  if(!['yellow','black'].includes(id))throw Error('未知的 Next 06 角色');
  if(vrmBusy)return {ok:false,busy:true};
  vrmBusy=true;
  try {
    next06Module??=await import('./next06-character.js');
    if(!next06Look){
      let saved;
      try { saved=JSON.parse(lsGet('ps-next06-look','null')); } catch {}
      next06Look=next06Module.normalize06Look(saved);
    }
    if(activeChar?.kind==='next06' && activeChar.id===id) {
      if(look && id==='yellow')setNext06Look(look,{silent:true});
      return {ok:true,id,reused:true};
    }
    const palette=look && id==='yellow'?next06Module.normalize06Look(look):next06Look;
    const next=await next06Module.loadNext06Character({id,native:nativeChar,look:palette,toonCtrl});
    next06Look=palette;
    const ref={kind:'next06',id,name:next.name,mappingVersion:1};
    await switchCharacter(next,{ref,preservePose,persistActive,silent});
    if(!silent && !mocapPlayer?.active && anim?.static && !anyEdited() && curView==='video')fitView('video');
    return {ok:true,id};
  } finally { vrmBusy=false; }
}
async function playNext06(name) {
  if(activeChar?.kind!=='next06'||!['SixStep','Flare'].includes(name))throw Error('请先选择 Next 06 角色和动作');
  if(mocapPlayer?.recording || mocapPlayer?.directExporting)throw Error('请等当前录制或导出完成');
  const character=activeChar, sample=character.showcase(name);
  if(!mocapPlayer){
    const mod=await import('./mocap-panel.js');
    window.__poseStudio.mocap??=mod.createMocapController(window.__poseStudio);
  }
  if(character!==activeChar)return;
  const aspect=persp.aspect||1;
  if(aspect<1.22){
    const c=sample.camera;
    c.p=c.p.map((p,i)=>c.t[i]+(p-c.t[i])*1.22/aspect);
  }
  await mocapPlayer.loadSequenceData(sample,sample.title,{autoPlay:true,applyLook:false});
}
async function restoreCharRef(charRef, { reason = 'asset', assetName = '', silent = false } = {}) {
  if (!charRef || window.__STUDIO_ONLINE__) return { ok: true, kind: 'native' };
  if (charRef.kind==='next06') {
    const res=await activateNext06(charRef.id,{silent:true});
    return {...res,kind:'next06'};
  }
  if (charRef.kind === 'felt04') {
    const res = await activateFelt04({ preservePose: true, persistActive: true, silent: true });
    return res.ok ? { ok: true, kind: 'felt04', id: 'felt04' } : res;
  }
  if (charRef.kind !== 'vrm') return { ok: true, kind: 'native' };
  const res = await activateVrmById(charRef.id, { preservePose: true, persistActive: true, silent: true });
  if (res.ok) return { ok: true, kind: 'vrm', id: res.id };
  if (res.missing) {
    pendingCharRef = { ...charRef };
    if (activeChar?.kind !== 'native') {
      await switchToNative({ preservePose: true, persistActive: false, keepPendingRef: true, silent: true });
    } else {
      dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
    }
    if (!silent) await showMissingCharDialog(charRef, { assetName });
    return { ok: false, missing: true, fallback: 'native', charRef };
  }
  return res;
}

async function restoreLastActiveChar() {
  if (window.__STUDIO_ONLINE__ || QS.get('clean') === '1' || QS.has('char') || QS.has('character')) return;
  try {
    const { vrmStore } = await loadVrmMods();
    const ref = vrmStore.getActiveRef();
    if (!ref) return;
    if(ref.kind==='next06'){
      await activateNext06(ref.id,{persistActive:false,silent:true});
      return;
    }
    if (ref.kind === 'felt04') {
      await activateFelt04({ preservePose: true, persistActive: false, silent: true });
      return;
    }
    const res = await activateVrmById(ref.id, { preservePose: true, persistActive: false, silent: true });
    if (res.missing) {
      pendingCharRef = { ...ref };
      dispatchEvent(new CustomEvent('ps-character', { detail: getCharacterInfo() }));
      toast(`上次使用的 VRM「${ref.name}」已不在本机库中，已回退到 Next 03`, {
        label: '重新选择 .vrm',
        fn: () => showMissingCharDialog(ref),
      });
    }
  } catch (err) {
    console.warn('Restore last character failed:', err);
  }
}

async function refreshClassicVrmMenu() {
  const menu = $('bodyMenu');
  if (!menu || isNextStudio || window.__STUDIO_ONLINE__) return;
  menu.querySelectorAll('.vrm-menu-item').forEach(el => el.remove());
  const hdr = document.createElement('div');
  hdr.className = 'mh vrm-menu-item';
  hdr.textContent = 'VRoid / VRM 1.0';
  menu.append(hdr);
  const imp = document.createElement('button');
  imp.className = 'vrm-menu-item';
  imp.dataset.vrmAction = 'import';
  imp.textContent = '导入 VRM 1.0 (.vrm)…';
  imp.onclick = () => { closeMenus(); pickVrmFile(); };
  menu.append(imp);
  if (activeChar?.kind === 'vrm') {
    const back = document.createElement('button');
    back.className = 'vrm-menu-item';
    back.dataset.vrmAction = 'native';
    back.textContent = '切回默认人物（' + (nativeChar?.name || 'Next 03') + '）';
    back.onclick = () => { closeMenus(); switchToNative(); };
    menu.append(back);
  }
  const list = await listVrmCharacters();
  for (const item of list) {
    const b = document.createElement('button');
    b.className = 'vrm-menu-item' + (activeChar?.kind === 'vrm' && activeChar.storeId === item.id ? ' on' : '');
    b.dataset.vrmId = item.id;
    b.textContent = 'VRM · ' + item.name;
    b.onclick = () => { closeMenus(); activateVrmById(item.id).catch(err => dialog({ title: '加载 VRM 失败', desc: err.message })); };
    menu.append(b);
  }
}

const characterCtrl = {
  get current() { return getCharacterInfo(); },
  get isNext06() { return activeChar?.kind==='next06'; },
  activateNext06, setNext06Look, resetNext06Look, playNext06,
  get isVrm() { return activeChar?.kind === 'vrm'; },
  get isFelt04() { return activeChar?.kind === 'felt04'; },
  get feltMaterial() { return feltMaterial; },
  get feltMaterials() { return FELT04_MATERIALS; },
  get feltSuit() { return feltSuit; },
  get feltSuits() { return FELT04_SUITS; },
  get feltTop() { return feltTop; },
  get feltBottom() { return feltBottom; },
  get feltTopColor() { return feltTopColor; },
  get feltBottomColor() { return feltBottomColor; },
  get feltTops() { return FELT04_TOPS; },
  get feltBottoms() { return FELT04_BOTTOMS; },
  get feltTopSwatches() { return FELT04_TOP_SWATCHES; },
  get feltBottomSwatches() { return FELT04_BOTTOM_SWATCHES; },
  get feltShoes() { return feltShoes; },
  get feltShoeStyle() { return feltShoeStyle; },
  get feltShoeColor() { return feltShoeColor; },
  get feltShoeStyles() { return FELT04_SHOE_STYLES; },
  get feltShoeColorways() { return FELT04_SHOE_COLORWAYS; },
  get feltFace() { return feltFace; },
  get feltHair() { return feltHair; },
  get feltHairColor() { return feltHairColor; },
  get feltHairs() { return FELT04_HAIRS; },
  get feltHairSwatches() { return FELT04_HAIR_SWATCHES; },
  setFeltMaterial,
  setFeltSuit,
  setFeltTop,
  setFeltBottom,
  setFeltOutfitPreset,
  setFeltTopColor,
  setFeltBottomColor,
  setFeltShoes,
  setFeltShoeStyle,
  setFeltShoeColor,
  setFeltFace,
  setFeltHair,
  setFeltHairColor,
  get isCustom() { return !!activeChar && activeChar.kind !== 'native'; },
  get vrm() { return activeChar?.kind === 'vrm' ? activeChar.vrm : null; },
  get caps() { return activeCharCaps(); },
  get ref() { return getActiveCharRef(); },
  get pendingRef() { return pendingCharRef ? { ...pendingCharRef } : null; },
  pickFile: pickVrmFile,
  importFile: importVrmFile,
  importBytes: importVrmBytes,
  activate: activateVrmById,
  activateFelt04,
  switchToNative,
  list: listVrmCharacters,
  delete: deleteVrmById,
  restoreRef: restoreCharRef,
  showMissingDialog: showMissingCharDialog,
};
async function inspectBody(value) {
  invalidateStage();
  if (!nextBody || !wardrobe || !toonCtrl?.inspectBody) return;
  if (nextBody === 'next4' && !value) return false;
  const restore = wardrobe.inspectBody(value);
  if (restore) {
    try {
      if (!await restore || wardrobe.inspecting !== !!value) return false;
    } catch (error) {
      console.warn('wardrobe restore failed', error);
      toast('服装未加载完整，暂时保留素体。', { label: '重试', fn: () => inspectBody(false) });
      return false;
    }
  }
  toonCtrl.inspectBody(value);
  const button = $('inspectBodyBtn');
  if (button) {
    button.textContent = value ? '恢复穿搭' : '素体检查';
    button.setAttribute('aria-pressed', String(!!value));
  }
  const u = new URL(location.href);
  if (value) u.searchParams.set('inspect','1');
  else if (nextBody === 'next3') u.searchParams.set('inspect','0');
  else u.searchParams.delete('inspect');
  history.replaceState(history.state, '', u);
  return true;
}
if (!isNextStudio && BODY && $('bodyBtn')) {
  const b = $('bodyBtn'), target = nextBody === 'next4' ? 'next3' : nextBody === 'next3' ? 'next2' : nextBody === 'next2' ? 'next' : BODY === 'v6j' && !nextBody ? 'v5' : 'v6j';
  b.hidden = false;
  $('bodyName').textContent = nextBody ? '加载 Next…' : BODY === 'v6j' ? '模型 关节r3' : BODY === 'v5' ? '模型 V5' : '模型 v3r3';
  b.title = `切到「${BODIES[target]?.name || previewName(target)}」对比（保留姿势、相机和标注）`;
  b.onclick = () => switchBody(target);
  const picker = document.createElement('div');
  picker.className = 'dd';
  picker.innerHTML = '<button class="ib" title="选择人体模型" aria-label="选择人体模型"><svg class="i"><use href="#i-chevron-down"/></svg></button><div class="menu right" id="bodyMenu"></div>';
  b.after(picker);
  for (const [id, label] of [['next4', 'Next 04 · 分段髋关节'], ['next3', 'Next 03 · 连续素体'], ['next2', 'Next 02 · 软组织'], ['next', 'Next 01'], ['v6j', '关节 r3'], ['v5', 'V5']]) {
    const item = document.createElement('button');
    item.dataset.body = id;
    item.textContent = label;
    item.onclick = () => { closeMenus(); switchBody(id); };
    $('bodyMenu').append(item);
  }
  if (nextBody && nextBody !== 'next4') {
    const item = document.createElement('button');
    item.id = 'inspectBodyBtn';
    item.textContent = '素体检查';
    item.onclick = () => { closeMenus(); inspectBody(!wardrobe?.inspecting); };
    $('bodyMenu').append(item);
  }
  refreshClassicVrmMenu().catch(() => {});
}
function reloadWithBase(b, pend) {
  if (STATIC_ONLY && !STATIC_IDS.includes(b)) throw new Error('在线版仅支持静态姿势');
  const charRef = getActiveCharRef();
  if (charRef) pend = { ...pend, charRef };
  if (isNextStudio) pend = { ...pend, anim: b, look: currentLook() };
  sessionStorage.setItem('ps4-pending', JSON.stringify(pend || {}));
  emit('beforeReload');
  const q = new URLSearchParams(location.search);
  // Moving between a static base and the native timeline starts a new project.
  if (window.__STUDIO_ONLINE__) { q.delete('project'); q.delete('version'); }
  q.set('anim', b); location.href = location.pathname + '?' + q.toString();
}

/* ---------- 底版切换 ---------- */
function switchBaseSync(id, { keepPose, preview = false } = {}) {
  const A = staticCache[id]; if (!A) return false;
  if (!preview && !keepPose) { fingerPanel?.close(); smplxImport?.close({ silent: true }); mocapPlayer?.close({ silent: true }); }
  anim = A; ANIM_NAME = id; curFrame = 0; setBaseFrame(0);
  if (!keepPose) { restoreHandPose(); applyBase(); }
  // Thumbnail renders must not change the live URL or clear the mobile selection.
  if (preview) return true;
  const q = new URLSearchParams(location.search); if (q.has('anim')) { q.set('anim', id); history.replaceState(null, '', location.pathname + '?' + q.toString()); }
  updateBaseBar(); updateTimeline(); emit('base', id);
  return true;
}
function changeBase(id, { fresh, silent } = {}) {   // 用户点底版：换成该底版原样（可撤销）
  if (STATIC_ONLY && !STATIC_IDS.includes(id)) return false;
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
  const groups = [['基础人体姿态', list.filter(x => x[2] === 'base')], [STATIC_ONLY ? 'Breaking 定格' : 'Breaking 定格与动画', list.filter(x => x[2] !== 'base')]];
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
function hideForExport(transparent, renderArt = artStyle) {
  const st = [];
  const hide = o => { if (o && o.visible) { o.visible = false; st.push(o); } };
  for (const j of JOINTS) hide(j.marker); hide(gizmo.getHelper()); hide(helpers); hide(grid);
  for (const n of notes) hide(n.dot); for (const a of arrows) { hide(a.line); hide(a.head); }
  hide(ghost);
  const hadLive = liveScene !== 'none' && !!photoEngine;
  const sceneToon = activeCharCaps().artStyles ? toonCtrl : null;
  if (hadLive) photoEngine.setLiveScene('none', { toonCtrl:sceneToon });
  if (transparent) hide(floor);
  const bg = scene.background; if (transparent) scene.background = null; else scene.background = new THREE.Color(sceneBg);
  const fc = floor.material.color.getHex(), fo = floor.material.opacity, fv = floor.visible;
  if (!transparent) floor.visible = true;
  if (floor.userData.light) { floor.material.color.setHex(floor.userData.light[0]); floor.material.opacity = paperModes.has(renderArt) ? 0 : floor.userData.light[1]; }   // 导出/缩略图固定浅色底
  return () => {
    for (const o of st) o.visible = true;
    scene.background = bg;
    floor.material.color.setHex(fc); floor.material.opacity = fo; floor.visible = fv;
    if (hadLive) { photoEngine.setLiveScene(liveScene, { toonCtrl:sceneToon }); photoEngine.markLiveShadowDirty(true); }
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
function renderView({ w = 1024, h = 1024, dir = null, view = null, transparent = true, anno = true, cam = null, renderArt = artStyle, backdrop = null } = {}) {
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  syncActiveCharacter();
  agentWorld.update();
  const d = dir || (view && view !== 'video' ? new V3(...VIEW_DIR[view]) : camera.position.clone().sub(orbit.target));
  if (!cam) cam = view === 'video' && anim?.cams?.v0 ? (() => { const c = new THREE.PerspectiveCamera(anim.cams.v0.f || 32, w / h, 0.05, 50); c.position.fromArray(anim.cams.v0.p); c.lookAt(new V3(...anim.cams.v0.t)); c.updateMatrixWorld(); return c; })() : makeCam(d, w, h);
  const restore = hideForExport(transparent, renderArt);
  const pr = renderer.getPixelRatio();
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (view) cameraRig?.syncLensToRenderer(cam, DEFAULT_LENS_ID);
  try {
    exporting = true;
    activeChar?.setInteractive?.(false);
    const maxTex = Math.min(4096, renderer.capabilities?.maxTextureSize || 4096);
    const liveDistort = !view ? (cameraRig?.lens?.distort || 0) : 0;
    const ss = (w >= 900 && liveDistort > 0.35) ? Math.min(1.65, maxTex / Math.max(w, h, 1)) : 1;
    renderer.setDrawingBufferSize(Math.round(w * ss), Math.round(h * ss), 1);
    if (transparent) renderer.setClearColor(0, 0);
    if (backdrop) scene.background = backdrop;
    agentWorld.render(renderer, cam, activeCharCaps().artStyles ? toonCtrl : null);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(renderer.domElement, 0, 0, w, h);
  } finally {
    exporting = false;
    syncCharacterLod();
    renderer.setClearColor(cc, ca); restore(); resize(pr);
    if (view) cameraRig?.syncLensToRenderer(camera);
    if (agentWorld.active) invalidateStage(); else renderer.render(scene,camera);
  }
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
// Let the browser encode outside the interaction task. Only one export canvas
// is retained while writing the six-view series.
async function downloadPng(name, canvas) {
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG 编码失败');
    const url = URL.createObjectURL(blob);
    try { download(name, url); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
  } finally { canvas.width = canvas.height = 1; }
}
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
    g.drawImage(x.cv, cx, cy); x.cv.width = x.cv.height = 1; g.strokeStyle = '#e7dfd2'; g.lineWidth = 2; g.strokeRect(cx, cy, C, C);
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
  // Match the PNG projection without allocating a 1600px framebuffer.
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  const cam = makeCam(camera.position.clone().sub(orbit.target), w, h);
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
    pose: { pelvisWorld: charPelvisToStudioAbs(bones.pelvis.position).toArray().map(x => +x.toFixed(5)), pelvisOffsetFromRest: charPelvisToStudioOffset(bones.pelvis.position).toArray().map(x => +x.toFixed(5)), local, eulerXYZdeg: eul, world },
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
  { const r = stage.getBoundingClientRect(); if (r.width > 200 && innerWidth > 760) { const extra = stage.classList.contains('smplx-active') ? 104 : 0; t.style.left = (r.left + r.width / 2) + 'px'; t.style.bottom = Math.max(16, innerHeight - r.bottom + 64 + extra) + 'px'; } else { t.style.left = ''; t.style.bottom = ''; } }   // v4r3：吐司在画面里居中、在提示条上方
  t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2200);
}

/* ---------- 菜单（新建/导出） ---------- */
function closeMenus() { document.querySelectorAll('.dd.open').forEach(d => d.classList.remove('open')); }
document.querySelectorAll('.dd > button').forEach(b => b.onclick = e => { e.stopPropagation(); const d = b.parentElement, o = d.classList.contains('open'); closeMenus(); if (!o) d.classList.add('open'); });
addEventListener('click', e => { if (!e.target.closest('.dd')) closeMenus(); });
document.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { closeMenus(); doExport(b.dataset.ex); });
const PHOTO_THEMES = PHOTO_SCENES;
const illustratedPaper = id => id === 'ghibli' || id === 'cel-anime' || id === 'court-ink' || id === 'pop-noir' || id === 'risograph' || id === 'concept-paint' || id === 'fashion-ink' || id === 'wool-felt' || id === 'vinyl-toy';
const PHOTO_LEGACY = { dark: 'stage', sunset: 'rooftop', slate: 'dancehall', studio: 'dancehall', gallery: 'dancehall' };
const PHOTO_RATIOS = {
  '3:4':  [1440, 1920, 600, 800, 2160, 2880],
  '1:1':  [1600, 1600, 640, 640, 2400, 2400],
  '16:9': [1920, 1080, 800, 450, 3200, 1800],
};
const PHOTO_BLURS = [
  { id: 'off',    name: '关',     sub: '全画面清晰，仅保留镜头原生透视' },
  { id: 'soft',   name: '柔焦',   sub: '柔和光学浅景深虚化，人物保持锐利（可叠加鱼眼）' },
  { id: 'cinema', name: '大光圈', sub: '电影 f/1.2 奶油散景与灯球光斑（可叠加鱼眼）' },
  { id: 'burst',  name: '冲击',   sub: '径向爆发冲刺模糊 + 边缘色散（人物主体锐利）' },
];
const PHOTO_FX = [
  { id: 'none',   name: '纯净',   sub: '纯净原始画面，仅保留克制暗角' },
  { id: 'cinema', name: '光晕',   sub: '真实高光泛光 Bloom + 变形宽银幕拉丝炫光' },
  { id: 'poster', name: '炸场',   sub: '泛光炫光 + 舞台体积光束 + 外圈冲击速度线与景深光斑' },
  { id: 'neon',   name: '霓虹',   sub: '赛博双色霓虹漏光 + 强化泛光与高对比海报调色' },
];
const photoOpt = {
  theme: 'dancehall', ratio: innerWidth < 820 ? '3:4' : '16:9',
  lens: DEFAULT_LENS_ID, roll: 0, blur: 'auto', fx: 'none', quality: '2k',
  keepCam: true, shadow: true, frame: true, anno: false,
  _touchedRatio: false, _touchedBlur: false, _touchedFx: false,
};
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
function renderPhoto({ theme = 'dancehall', ratio = '1:1', lens = null, roll = null, blur = 'auto', fx = 'none', quality = '2k', keepCam = false, shadow = true, frame = true, anno = false, hiRes = false, art = null, expr = null, title: customTitle = null, stageOrigin = null } = {}) {
  const sceneId = PHOTO_SCENE_MAP[theme] ? theme : (PHOTO_LEGACY[theme] || 'dancehall');
  const sceneCfg = PHOTO_SCENE_MAP[sceneId];
  const requestedArt = restoreArt(art);
  const useArt = AVAILABLE_ART.includes(requestedArt) ? requestedArt : artStyle;
  const useLensId = LENS_MAP[lens] ? lens : (cameraRig?.lensId || DEFAULT_LENS_ID);
  const lensCfg = LENS_MAP[useLensId] || LENS_MAP[DEFAULT_LENS_ID];
  const useRoll = roll != null ? Math.max(-28, Math.min(28, Number(roll) || 0)) : (cameraRig?.rollDeg || 0);
  const [hw, hh, pw, ph, uhw, uhh] = PHOTO_RATIOS[ratio] || PHOTO_RATIOS['1:1'];
  const w = hiRes ? (quality === '4k' ? uhw : hw) : pw;
  const h = hiRes ? (quality === '4k' ? uhh : hh) : ph;
  const transparent = sceneId === 'transparent';
  const showFrame = frame && !transparent;
  const footH = showFrame ? Math.round(h * 0.086) : 0;
  const renH = h - footH;
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  syncActiveCharacter();

  const { center, radius } = bodyCenterAndRadius();

  let cam;
  if (keepCam) {
    cam = cloneCurCam(w, renH);
    if (cam.isPerspectiveCamera) {
      if (LENS_MAP[lens]) cam.fov = lensCfg.fov;
      if (cameraRig?.floorActive) cam.near = 0.02;
      cam.up.set(0, 1, 0);
      cam.lookAt(orbit.target);
      if (Math.abs(useRoll) > 0.01) cam.rotateZ(-useRoll * R);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
  } else {
    const dir = camera.position.clone().sub(orbit.target);
    const f = fitParams(dir, w / renH, lensCfg.fitFov, camera === ortho);
    const pad = transparent ? 1.08 : 1.18;
    if (camera === ortho) { cam = new THREE.OrthographicCamera(-f.hh * pad * w / renH, f.hh * pad * w / renH, f.hh * pad, -f.hh * pad, -50, 100); }
    else { cam = new THREE.PerspectiveCamera(lensCfg.fov, w / renH, 0.02, 60); }
    cam.up.copy(f.up); cam.position.copy(f.target).addScaledVector(dir.clone().normalize(), f.dist * pad); cam.lookAt(f.target);
    if (cam.isPerspectiveCamera && Math.abs(useRoll) > 0.01) cam.rotateZ(-useRoll * R);
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  }

  // Reuse the foreground for full-frame exports rather than duplicating the entire image.
  const separate = showFrame || (!transparent && sceneId !== 'none');
  let c, g;
  if (separate) {
    c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d');
  }
  const prevArt = artStyle;
  if (activeCharCaps().artStyles && useArt !== prevArt) toonCtrl?.setArtStyle?.(useArt);
  const prevFace = expr ? { ...faceExpr } : null;
  if (activeCharCaps().face && expr) applyActiveFaceExpr(expr);
  const blurOverride = (!blur || blur === 'auto') ? null : blur;
  const lensInfo = cameraRig?.syncLensToRenderer(cam, useLensId, center, blurOverride);

  try {
    if (transparent || sceneId === 'none' || agentWorld.background) {
      const { canvas: fg } = renderView({ w, h: renH, transparent:transparent || !!agentWorld.background, anno:false, cam, renderArt:useArt, backdrop:transparent?null:agentWorld.background });
      if (separate) { g.drawImage(fg, 0, 0, w, renH); fg.width = fg.height = 1; }
      else { c = fg; g = c.getContext('2d'); }
    } else {
      const eng = getPhotoEngine();
      const restoreVis = hideForExport(true);
      const pr = renderer.getPixelRatio();
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      const artIdx = artIndex(useArt);
      let restoreScene = null;
      try {
        exporting = true;
        activeChar?.setInteractive?.(false);
        agentWorld.update();
        const origin = agentWorld.origin ?? stageOrigin ?? (agentWorld.active || (keepCam && sceneId === liveScene) ? liveStageOrigin : null);
        restoreScene = eng.begin({ sceneId, artIdx, cam, center, radius, shadow, keepWorld:agentWorld.active || (keepCam && (sceneId === liveScene || !!stageOrigin)), stageOrigin: origin, toonCtrl: activeCharCaps().artStyles ? toonCtrl : null, hideAux: activeChar?.setShadowPass ? () => { activeChar.setShadowPass(true); return () => activeChar.setShadowPass(false); } : null });
        // 鱼眼 8mm 会把画面中心放大 2.1×，高清导出自动启用内部超采样确保主角线条发丝级锐利！
        const maxTex = Math.min(4096, renderer.capabilities?.maxTextureSize || 4096);
        const wantSS = hiRes
          ? (lensCfg.distort > 0.4 ? 1.75 : (lensCfg.distort > 0.1 ? 1.45 : (quality === '4k' ? 1.15 : 1.35)))
          : (lensCfg.distort > 0.4 ? 1.35 : 1.0);
        const ss = Math.max(1, Math.min(wantSS, maxTex / Math.max(w, renH, 1)));
        renderer.setDrawingBufferSize(Math.round(w * ss), Math.round(renH * ss), 1);
        renderer.setClearColor(0x000000, 1);
        agentWorld.render(renderer, cam, activeCharCaps().artStyles ? toonCtrl : null);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(renderer.domElement, 0, 0, w, renH);
      } finally {
        exporting = false;
        syncCharacterLod();
        restoreScene?.();
        renderer.setClearColor(cc, ca);
        restoreVis();
        resize(pr);
        cameraRig?.syncLensToRenderer(camera);
        if (agentWorld.active) invalidateStage(); else renderer.render(scene,camera);
      }
      eng.postFinish(g, w, renH, { sceneId, artStyle: useArt, fx, focusUv: lensInfo?.focusUv || [0.5, 0.5], rollDeg: useRoll });
    }
  } finally {
    cameraRig?.syncLensToRenderer(camera);
    if (activeCharCaps().artStyles && useArt !== prevArt) {
      toonCtrl?.setArtStyle?.(prevArt);
      applySceneTheme();
    }
    if (activeCharCaps().face && prevFace) applyActiveFaceExpr(prevFace);
  }

  if (anno && annoOn) drawAnno(g, cam, w, renH);
  if (showFrame) {
    const dark = !!sceneCfg?.dark, meta = PS.lib?.meta() || {};
    const title = customTitle || meta.name || BASE_NAME[ANIM_NAME] || 'Pose Studio';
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
    const lensTag = useLensId !== DEFAULT_LENS_ID ? `  ·  ${lensCfg.name}` : '';
    const rollTag = Math.abs(useRoll) >= 1 ? `  ·  斜拍${useRoll > 0 ? '+' : ''}${Math.round(useRoll)}°` : '';
    const rightTxt = `${activeChar?.kind === 'felt04' ? felt04Label() : activeChar?.kind==='next06'?'Next 06 · '+activeChar.name:(ART_NAMES[useArt] || useArt)}  ·  ${sceneCfg?.name || ''}${lensTag}${rollTag}  ·  ${dt}`;
    const tw = g.measureText(rightTxt).width;
    g.fillText(rightTxt, w - px - tw, cy);
  }
  return c;
}
function openPhotoStudio() {
  if (isNextStudio) pause();
  if (liveScene !== 'none' || illustratedPaper(artStyle)) photoOpt.theme = liveScene;
  else if (!PHOTO_SCENE_MAP[photoOpt.theme]) photoOpt.theme = 'dancehall';
  photoOpt.lens = cameraRig?.lensId || DEFAULT_LENS_ID;
  photoOpt.roll = cameraRig?.rollDeg || 0;
  // 始终保留用户刚刚辛苦摆好的机位与视口横竖画幅，同时对 3D 舞台默认开启大光圈散景与海报光晕
  photoOpt.keepCam = true;
  if (!photoOpt._touchedRatio) photoOpt.ratio = innerWidth > innerHeight * 1.25 ? '16:9' : '3:4';
  const applySmartDefaults = () => {
    const has3dStage = photoOpt.theme !== 'none' && photoOpt.theme !== 'transparent';
    const isDarkStage = !!PHOTO_SCENE_MAP[photoOpt.theme]?.dark;
    if (!photoOpt._touchedBlur) {
      photoOpt.blur = !has3dStage ? 'off' : (photoOpt.lens === 'impact' ? 'burst' : 'cinema');
    }
    if (!photoOpt._touchedFx) {
      photoOpt.fx = !has3dStage ? 'none' : (isDarkStage ? 'poster' : 'cinema');
    }
  };
  applySmartDefaults();
  const wrap = document.createElement('div'); wrap.className = 'ps-photo';
  const hasAnno = notes.length > 0 || arrows.length > 0;
  wrap.innerHTML = `<div class="ps-ph-stage"><img id="psPhotoImg" alt="姿势拍照预览"><div class="ps-ph-tip">长按图片可直接保存到相册</div></div>
    <div class="ps-ph-ctrl">
      <div class="ps-ph-row"><span class="ps-ph-lab">画风</span><div class="ps-swatches ps-art-sw">${ART_CATALOG.map(a => `<button type="button" data-pa="${a.id}" class="${artStyle === a.id ? 'on' : ''}" title="${a.name}：${a.sub}"><i style="background:${a.sw}"></i><span>${a.short}</span></button>`).join('')}</div></div>
      <div class="ps-ph-row"><span class="ps-ph-lab">场景</span><div class="ps-swatches">${PHOTO_THEMES.map(t => `<button type="button" data-pt="${t.id}" class="${photoOpt.theme === t.id ? 'on' : ''}" title="${t.name}"><i style="background:${t.sw}"></i><span>${t.name}</span></button>`).join('')}</div></div>
      <div class="ps-ph-row"><span class="ps-ph-lab">镜头</span><div class="ps-rseg ps-lens-seg">${LENS_CATALOG.map(l => `<button type="button" data-pl="${l.id}" class="${photoOpt.lens === l.id ? 'on' : ''}" title="${l.name}：${l.sub}">${l.short} <small>${l.mm}</small></button>`).join('')}<span class="ps-roll-sep"></span><span class="ps-roll-grp">${[-15, 0, 15].map(d => `<button type="button" data-proll="${d}" class="${photoOpt.roll === d ? 'on' : ''}" title="荷式斜拍角度">${d === 0 ? '水平' : (d > 0 ? '+' + d + '°' : d + '°')}</button>`).join('')}</span></div></div>
      <div class="ps-ph-row split">
        <div class="ps-ph-grp"><span class="ps-ph-lab">虚化</span><div class="ps-rseg">${PHOTO_BLURS.map(b => `<button type="button" data-pblur="${b.id}" class="${photoOpt.blur === b.id ? 'on' : ''}" title="${b.sub}">${b.name}</button>`).join('')}</div></div>
        <div class="ps-ph-grp"><span class="ps-ph-lab">质感</span><div class="ps-rseg">${PHOTO_FX.map(f => `<button type="button" data-pfx="${f.id}" class="${photoOpt.fx === f.id ? 'on' : ''}" title="${f.sub}">${f.name}</button>`).join('')}</div></div>
      </div>
      ${toonCtrl?.face ? `<div class="ps-ph-row"><span class="ps-ph-lab">表情</span><div class="ps-swatches ps-face-sw">${FACE_PRESETS.map(p => `<button type="button" data-pfe="${p.id}" class="${matchFacePreset(faceExpr) === p.id ? 'on' : ''}" title="${p.name}">${faceMiniSvg(p)}<span>${p.name}</span></button>`).join('')}</div></div>` : ''}
      <div class="ps-ph-row split">
        <div class="ps-ph-grp"><span class="ps-ph-lab">画幅</span><div class="ps-rseg">${['3:4', '1:1', '16:9'].map(r => `<button type="button" data-pr="${r}" class="${photoOpt.ratio === r ? 'on' : ''}">${r}</button>`).join('')}<span class="ps-roll-sep"></span>${[['2k', '2K'], ['4k', '4K 超清']].map(([id, lbl]) => `<button type="button" data-pq="${id}" class="${photoOpt.quality === id ? 'on' : ''}" title="${id === '4k' ? '4K 超清印刷级分辨率（含鱼眼超采样）' : '2K 高清分辨率（含鱼眼超采样）'}">${lbl}</button>`).join('')}</div></div>
        <div class="ps-ph-tgs">
          <button type="button" data-po="keepCam" class="${photoOpt.keepCam ? 'on' : ''}">当前机位</button>
          <button type="button" data-po="shadow" class="${photoOpt.shadow ? 'on' : ''}">物理投影</button>
          <button type="button" data-po="frame" class="${photoOpt.frame ? 'on' : ''}">海报脚签</button>
          ${hasAnno ? `<button type="button" data-po="anno" class="${photoOpt.anno ? 'on' : ''}">含标注</button>` : ''}
        </div>
      </div>
    </div>`;
  const img = wrap.querySelector('#psPhotoImg');
  const syncLookBtns = () => {
    wrap.querySelectorAll('[data-pblur]').forEach(x => x.classList.toggle('on', x.dataset.pblur === photoOpt.blur));
    wrap.querySelectorAll('[data-pfx]').forEach(x => x.classList.toggle('on', x.dataset.pfx === photoOpt.fx));
  };
  const redraw = () => {
    const tr = photoOpt.theme === 'transparent';
    const noStage = tr || photoOpt.theme === 'none';
    wrap.querySelector('[data-po="shadow"]').disabled = noStage;
    wrap.querySelector('[data-po="frame"]').disabled = tr;
    wrap.querySelectorAll('[data-pblur]').forEach(x => x.disabled = tr);
    wrap.querySelectorAll('[data-pfx]').forEach(x => x.disabled = noStage);
    const cv = renderPhoto({ ...photoOpt, hiRes: false });
    img.src = cv.toDataURL('image/png');
    getPhotoEngine().ensureStageReady?.(photoOpt.theme, () => {
      if (img.isConnected) {
        const readyCv = renderPhoto({ ...photoOpt, hiRes: false });
        img.src = readyCv.toDataURL('image/png');
      }
    });
  };
  let sceneChosen = false;
  wrap.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => {
    setArtStyle(b.dataset.pa, { silent: true });
    wrap.querySelectorAll('[data-pa]').forEach(x => x.classList.toggle('on', x === b));
    if (!sceneChosen && liveScene === 'none' && illustratedPaper(artStyle)) {
      photoOpt.theme = 'none';
      wrap.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x.dataset.pt === 'none'));
      applySmartDefaults();
      syncLookBtns();
    }
    redraw();
  });
  wrap.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { sceneChosen = true; photoOpt.theme = b.dataset.pt; wrap.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x === b)); applySmartDefaults(); syncLookBtns(); redraw(); });
  wrap.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { photoOpt.lens = b.dataset.pl; cameraRig?.setLens(b.dataset.pl, { silent: true }); wrap.querySelectorAll('[data-pl]').forEach(x => x.classList.toggle('on', x === b)); applySmartDefaults(); syncLookBtns(); redraw(); });
  wrap.querySelectorAll('[data-proll]').forEach(b => b.onclick = () => { photoOpt.roll = +b.dataset.proll; cameraRig?.setRollDeg(photoOpt.roll, { silent: true }); wrap.querySelectorAll('[data-proll]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pblur]').forEach(b => b.onclick = () => { photoOpt._touchedBlur = true; photoOpt.blur = b.dataset.pblur; wrap.querySelectorAll('[data-pblur]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pfx]').forEach(b => b.onclick = () => { photoOpt._touchedFx = true; photoOpt.fx = b.dataset.pfx; wrap.querySelectorAll('[data-pfx]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pq]').forEach(b => b.onclick = () => { photoOpt.quality = b.dataset.pq; wrap.querySelectorAll('[data-pq]').forEach(x => x.classList.toggle('on', x === b)); });
  wrap.querySelectorAll('[data-pfe]').forEach(b => b.onclick = () => { setFacePreset(b.dataset.pfe, { undoable: false, silent: true }); wrap.querySelectorAll('[data-pfe]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { photoOpt._touchedRatio = true; photoOpt.ratio = b.dataset.pr; wrap.querySelectorAll('[data-pr]').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  wrap.querySelectorAll('[data-po]').forEach(b => b.onclick = () => { const k = b.dataset.po; photoOpt[k] = !photoOpt[k]; b.classList.toggle('on', photoOpt[k]); redraw(); });
  const meta = PS.lib?.meta() || {}, nm = safeName(meta.name || BASE_NAME[ANIM_NAME]);
  dialog({
    title: '实景棚拍出图', body: wrap, wide: true,
    buttons: [
      { label: '关闭' },
      { label: '复制图片', fn: async () => {
        try {
          if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('浏览器不支持直接复制图片');
          await getPhotoEngine().ensureStageReady?.(photoOpt.theme);
          const cv = renderPhoto({ ...photoOpt, hiRes: true });
          const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          toast((photoOpt.quality === '4k' ? '4K 超清图片' : '高清图片') + '已复制，可直接粘贴发送');
        } catch (e) { toast('无法直接复制图片，请点「保存高清图」或长按图片'); }
        return false;
      } },
      { label: '保存高清图', primary: true, fn: async () => {
        await getPhotoEngine().ensureStageReady?.(photoOpt.theme);
        const cv = renderPhoto({ ...photoOpt, hiRes: true });
        const size = cv.width + '×' + cv.height;
        try {
          await downloadPng(nm + '-' + artStyle + '-' + photoOpt.theme + '-' + photoOpt.ratio.replace(':', 'x') + '-' + photoOpt.quality + '-' + stamp() + '.png', cv);
          toast('已保存' + (photoOpt.quality === '4k' ? ' 4K 超清图' : '高清图') + '（' + size + '）');
        } catch { toast('高清图片保存失败，请重试'); }
        return false;
      } },
    ],
  });
  $('modal').querySelector('.box').classList.add('photo-box');
  const swatches = wrap.querySelector('.ps-art-sw');
  if (swatches.scrollWidth > swatches.clientWidth) {
    const onBtn = swatches.querySelector('.on');
    if (onBtn) swatches.scrollLeft = Math.max(0, onBtn.offsetLeft - (swatches.clientWidth - onBtn.clientWidth) * 0.5);
  }
  requestAnimationFrame(redraw);
}
async function doExport(k) {
  if (isNextStudio) await whenLookReady();
  const meta = PS.lib?.meta() || {}, nm = safeName(meta.name || BASE_NAME[ANIM_NAME]);
  if (k === 'photo') { openPhotoStudio(); return; }
  if (['png','pngbg','png6','sheet'].includes(k)) {
    try {
      if (k === 'sheet') {
        await downloadPng(nm + '-拼图-' + stamp() + '.png', contactSheet(meta));
        toast('已下载多视图拼图');
      } else {
        const multi = k === 'png6';
        if (multi) pause();
        for (const view of multi ? ['front','back','left','right','top','q34'] : [null]) {
          const {canvas} = renderView({ w: EXPORT_SIZE, h: EXPORT_SIZE, view, transparent:k !== 'pngbg' });
          const label = view ? VIEW_NAME[view].replace('/', '-') + '-' : '';
          await downloadPng(nm + '-' + label + stamp() + '.png', canvas);
        }
        toast(multi ? '已下载 6 个视角的透明 PNG' : '已下载 PNG（1600×1600）');
      }
    } catch { toast('图片导出失败，请重试'); }
  }
  else if (k === 'kp2d') { downloadText(`${nm}-keypoints2d-${stamp()}.json`, JSON.stringify(keypoints2D(), null, 1)); toast('已下载 2D 关键点 JSON'); }
  else if (k === 'v5') { downloadText(`${nm}-v5pose-${stamp()}.json`, JSON.stringify(v5Pose(meta), null, 1)); toast('已下载 V5 姿势 JSON'); }
  else if (k === 'share') {
    const code = exportCode(), link = shareLink(code);
    openModal('分享码', `${curFrame != null ? (anim.static ? `底版「${anim.short}」` : `托马斯全旋第 ${curFrame} 帧`) + (anyEdited() ? '（含你的改动）' : '（未改动）') + '。' : ''}整段发给 Hark 即可（${code.length} 个字符）。也可以复制链接，打开就是同一个姿势。`, code, '', null, [['复制链接', () => copy(link, '已复制链接')]]);
    copy(code, '分享码已复制');
  }
  else if (k === 'hark') { const t = harkText(meta); openModal('发给 Hark', '已复制到剪贴板，直接粘贴到和 Hark 的对话里。资产码里有完整姿势、名称、标签、备注和标注。', t, '', null); copy(t, '已复制，粘贴给 Hark 即可'); }
}
$('photoBtn').onclick = () => openPhotoStudio();
$('importBtn').onclick = () => openModal('导入', STATIC_ONLY ? '粘贴静态姿势分享码（PS1.）、资产码（PSA1.）、SMPL-X JSON 或带 #p= 的链接，也可直接选 SMPL-X 动作文件。' : '粘贴分享码（PS1.）、资产码（PSA1.）、托马斯工程码（PSK1.）、SMPL-X / 动捕序列 JSON 或带 #p= 的链接，也可直接选动捕工程、SMPL-X 或 VRM 1.0 角色文件。', '', 'PS1.… / PSA1.… / SMPL-X 或动捕序列 JSON / 链接', text => {
  if (looksLikeSmplxJson(text)) {
    try { mocapPlayer?.close({ silent: true }); smplxImport.loadData(text, 'SMPL-X'); }
    catch (e) { dialog({ title: '导入失败', desc: e.message }); }
    return;
  }
  if (text.trim().startsWith('{') && text.includes('"keyframes"')) {
    loadMocapSequenceFileOrText(text, '动捕序列').catch(e => dialog({ title: '导入失败', desc: e.message }));
    return;
  }
  loadCode(text).then(r => {
    smplxImport?.close({ silent: true });
    mocapPlayer?.close({ silent: true });
    if (r.kind === 'asset') { PS.lib?.adoptImported(r.meta); toast(`已载入「${r.meta.name || '未命名'}」，点保存即可存进姿势库`); }
    else if (r.kind === 'project') toast(r.msg);
    else if (r.kind === 'pose') toast('姿势已载入');
  }).catch(e => { dialog({ title: '导入失败', desc: e.message }); });
}, [
  ...(!window.__STUDIO_ONLINE__ ? [['动捕工程 / 序列…', () => { closeModal(false); dispatchEvent(new Event('studio-open-mocap')); }]] : []),
  ...(!window.__STUDIO_ONLINE__ ? [['导入 VRM 1.0…', () => { closeModal(false); pickVrmFile(); }]] : []),
  ['导入 SMPL-X JSON…', () => { closeModal(false); smplxImport.pickFile(); }],
]);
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
<tr><td><kbd>L</kbd></td><td>${isNextStudio ? '切换作品库' : '显示/收起姿势库'}</td></tr><tr><td><kbd>P</kbd></td><td>${isNextStudio ? '切换摆姿面板' : '显示/收起右侧面板'}</td></tr><tr><td><kbd>\\</kbd></td><td>专注模式（收起两侧，只留画面）</td></tr><tr><td><kbd>PgUp</kbd> <kbd>PgDn</kbd></td><td>打开库里上一个/下一个姿势</td></tr><tr><td><kbd>?</kbd></td><td>本说明</td></tr><tr><td><kbd>Esc</kbd></td><td>取消标注 / 关闭弹窗</td></tr></table></div>
<div><h4>工具</h4><table><tr><td><kbd>R</kbd></td><td>旋转关节</td></tr><tr><td><kbd>I</kbd></td><td>拖手脚（IK）</td></tr><tr><td><kbd>T</kbd></td><td>平移身体</td></tr><tr><td><kbd>N</kbd></td><td>加标签</td></tr><tr><td><kbd>A</kbd></td><td>加箭头</td></tr><tr><td><kbd>G</kbd></td><td>贴地</td></tr><tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>上一个/下一个关节</td></tr><tr><td><kbd>Backspace</kbd></td><td>复位选中关节</td></tr><tr><td>按住 <kbd>Shift</kbd> 拖圆环</td><td>每次跳 15°（拖箭头每次 1 cm）</td></tr><tr><td><kbd>Tab</kbd></td><td>转上身 ⇄ 转下身（固定哪一侧）</td></tr><tr><td>按住 <kbd>Alt</kbd> 拖圆环</td><td>临时反过来（松开恢复）</td></tr></table></div>
<div><h4>视角与预览</h4><table><tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>正 / 背 / 左 / 右 / 俯 / 3/4</td></tr><tr><td><kbd>7</kbd></td><td>${VIEW_NAME.video}</td></tr><tr><td><kbd>F</kbd></td><td>对准（自动取景）</td></tr><tr><td><kbd>O</kbd></td><td>正交 / 透视</td></tr><tr><td><kbd>H</kbd></td><td>显示/隐藏 3D 操作环</td></tr><tr><td><kbd>X</kbd></td><td>纯净预览（隐藏辅助线/点）</td></tr><tr><td><kbd>M</kbd></td><td>显示/收起悬浮骨架图</td></tr><tr><td><kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd></td><td>镜头上/下/左/右平移（按住 <kbd>Shift</kbd> 细调）</td></tr><tr><td><kbd>+</kbd> / <kbd>-</kbd></td><td>镜头拉近 / 拉远</td></tr><tr><td>按住 <kbd>空格</kbd> + 左键拖</td><td>临时左键平移镜头（松开恢复）</td></tr><tr><td><kbd>B</kbd></td><td>重心与支撑面</td></tr><tr><td><kbd>V</kbd></td><td>底版对照（细线）</td></tr><tr><td>鼠标</td><td>左键拖空白处转视角 · 右键（或「平移」模式左键）平移 · 滚轮缩放</td></tr></table>
${STATIC_ONLY ? '' : '<h4>托马斯底版</h4><table><tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>上一帧/下一帧</td></tr><tr><td><kbd>空格</kbd></td><td>播放/暂停</td></tr><tr><td><kbd>K</kbd></td><td>存为关键帧</td></tr></table>'}
</div></div><div class="tips"><h4>小技巧</h4><ul><li>照片可以直接拖进画面，或复制后 Ctrl+V。</li><li>单手撑地的定格：先在「关节」页把支撑手设为「固定支撑点」，再转躯干和腿，手不会离地。</li><li>手脚位置不对时用「拖手脚」，比一个个转关节快。</li><li>想上身不动、只摆下身（骨盆+双腿）：选骨盆或腰椎，点画面左上「转下身」（或按 Tab），再拖圆环。膝/肘同理：选膝盖切「转身体」，脚不动、身体绕膝转。</li><li>姿势库存在本浏览器里，记得偶尔点顶栏的备份状态做备份。</li><li>顶栏月亮/太阳按钮切换深色/浅色界面（导出图片和缩略图始终是暖白底）。</li></ul></div>`;
  const bt = [{ label: '好', primary: true }];
  if (isNextStudio) {
    d.querySelector('.tips').innerHTML = `<h4>V4 工作台</h4><ul>
      <li>在「造型」换装、选发型和表情，在「画风」和「场景」调整画面。</li>
      <li>进入「摆姿」后点选关节，或用「拖手脚」调整姿势。${STATIC_ONLY ? '' : '切换到托马斯全旋前请先保存。'}</li>
      <li>选中手腕，点「编辑手指」拉近镜头。上下拖动指节点，或在面板中调整角度。点「返回」恢复原视角。</li>
      <li>作品保存在当前浏览器和网址下。旧版作品可通过库文件或分享码导入。</li>
      <li>「拍照」可选实景或纯透明背景。顶栏的备份按钮可导出作品库。</li></ul>`;
  } else {
    bt.unshift({ label: '新版说明', fn: () => { setTimeout(showWelcome, 0); } });
  }
  if (window.__psMobile) bt.unshift({ label: '手机操作模式', fn: () => { setTimeout(() => window.__psMobile.set(true), 0); } });
  if (hintOff()) bt.unshift({ label: '重新显示操作提示', fn: () => { try { localStorage.removeItem('ps4-hint-off'); } catch (e) { } hintLast = ''; setHint(); toast('操作提示已恢复'); } });
  dialog({ title: '快捷键与使用说明', body: d, wide: true, buttons: bt }); $('modal').querySelector('.box').classList.add('xwide');
}

/* ---------- 键盘 ---------- */
let shiftSnap = false;
addEventListener('keydown', e => { if (e.key === 'Shift' && !shiftSnap && !snapDeg) { shiftSnap = true; gizmo.setRotationSnap(15 * R); gizmo.setTranslationSnap(0.01); } });
addEventListener('keyup', e => { if (e.key === 'Shift' && shiftSnap) { shiftSnap = false; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); gizmo.setTranslationSnap(null); } });
addEventListener('blur', () => {
  stage.classList.remove('cam-panning');
  if (shiftSnap) { shiftSnap = false; gizmo.setRotationSnap(snapDeg ? snapDeg * R : null); gizmo.setTranslationSnap(null); }
  if (spacePan) { spacePan = false; syncCamPanMode(); }
});
addEventListener('keydown', e => { if (e.key === 'Alt' && !e.repeat) { e.preventDefault(); if (!altFlip) setInv(true, { temp: true }); } });
addEventListener('keyup', e => { if (e.key === 'Alt') { e.preventDefault(); if (altFlip) setInv(false, { temp: true }); } });
addEventListener('blur', () => { if (altFlip) setInv(false, { temp: true }); });
addEventListener('keyup', e => { if (e.code === 'Space' && spacePan) { spacePan = false; syncCamPanMode(); } });
addEventListener('keydown', e => {
  const tag = e.target.tagName, typing = tag === 'TEXTAREA' || (tag === 'INPUT' && !['range', 'checkbox'].includes(e.target.type)) || tag === 'SELECT';
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); e.shiftKey ? PS.lib?.saveAs() : PS.lib?.save(); return; }
  if (e.key === 'Escape') { if (!$('modal').hidden) { closeModal(false); return; } if (cameraRig?.handleEscape()) return; if (groundContact?.focusActive) { groundContact.exitFocus(); return; } if (camPanMode) { setCamPanMode(false); return; } closeMenus(); if (tool === 'note' || tool === 'arrow') setTool('rotate'); return; }
  if (typing || !$('modal').hidden) return;
  // A focused slider owns the arrow keys and normal keyboard navigation.
  if (e.target.type === 'range' && (e.key.startsWith('Arrow') || e.key === 'Tab')) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;
  if (mocapPlayer?.active && e.code === 'Space' && !e.repeat && !['BUTTON', 'A', 'SELECT', 'INPUT'].includes(tag)) {
    e.preventDefault();
    mocapPlayer.setPlaying(!mocapPlayer.playing);
    return;
  }
  if (smplxImport?.active && e.code === 'Space' && !e.repeat && !['BUTTON', 'A', 'SELECT', 'INPUT'].includes(tag)) {
    e.preventDefault();
    smplxImport.setPlaying(!smplxImport.playing);
    return;
  }
  if (e.code === 'Space' && (!anim || anim.static) && !gizmo.dragging && !['BUTTON', 'A', 'SELECT', 'INPUT'].includes(tag)) {
    e.preventDefault();
    if (!spacePan) { spacePan = true; syncCamPanMode(); }
    return;
  }
  const panStep = e.shiftKey ? 0.02 : 0.055;
  if (e.key === 'Tab' && !e.shiftKey && tool === 'rotate') { e.preventDefault(); setInv(!invMode); return; }
  if (mocapPlayer?.active && !e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); mocapPlayer.setPlaying(false); mocapPlayer.applyFrame(mocapPlayer.frame - 1); }
  else if (mocapPlayer?.active && !e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); mocapPlayer.setPlaying(false); mocapPlayer.applyFrame(mocapPlayer.frame + 1); }
  else if (smplxImport?.active && !e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); smplxImport.setPlaying(false); smplxImport.applyFrame(smplxImport.frame - 1); }
  else if (smplxImport?.active && !e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); smplxImport.setPlaying(false); smplxImport.applyFrame(smplxImport.frame + 1); }
  else if (anim && !anim.static && !e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (anim && !anim.static && !e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); panCamera(0, panStep); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); panCamera(0, -panStep); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); panCamera(-panStep, 0); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); panCamera(panStep, 0); }
  else if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomCamera(1.12); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomCamera(1 / 1.12); }
  else if (anim && !anim.static && e.key === ' ' && !['BUTTON'].includes(tag)) { e.preventDefault(); togglePlay(); }
  else if (k === 'k' && anim && !anim.static) { e.preventDefault(); saveKey(); }
  else if ('1234567'.includes(e.key) && e.key.length === 1) fitView(['front', 'back', 'left', 'right', 'top', 'q34', 'video'][+e.key - 1]);
  else if (k === 'f') fitCurrent();
  else if (k === 'o') setOrtho(camera !== ortho);
  else if (k === 'r') setTool('rotate'); else if (k === 'i') setTool('ik'); else if (k === 't') setTool('move');
  else if (k === 'n') setTool('note'); else if (k === 'a') setTool('arrow');
  else if (k === 'g' && e.shiftKey) { e.preventDefault(); groundContact.plantFlat(selected); }
  else if (k === 'g') $('groundBtn').click();
  else if (k === 'u') $('tgContact')?.click();
  else if (k === 'b') $('tgBalance').click();
  else if (k === 'l') $('libToggle').click();
  else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); PS.lib?.openRel(e.key === 'PageDown' ? 1 : -1); }
  else if (k === 'v') $('tgGhost').click();
  else if (k === 'h') $('tgGizmo')?.click();
  else if (k === 'x') $('tgClean')?.click();
  else if (k === 'm') $('tgRig')?.click();
  else if (k === 'p') $('panelToggle').click();
  else if (k === 'c') openPhotoStudio();
  else if (e.key === '\\') $('focusBtn').click();
  else if (e.key === '?' || (e.shiftKey && e.key === '/')) showHelp();
  else if (e.key === '[' || e.key === ']') { const editable = JOINTS.filter(j => isJointEditable(j.id)); const i = Math.max(0, editable.findIndex(j => j.id === selected)); select(editable[(i + (e.key === ']' ? 1 : -1) + editable.length) % editable.length].id); }
  else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); $('resetOne').click(); }
});

/* ---------- 渲染循环 ---------- */
// Keep the RAF clock and camera damping, but don't redraw a stationary model.
// The viewport is preserved by the renderer. Export, model and overlay changes
// request their own redraw even if the camera did not move.
if (isNextStudio) {
  orbit.addEventListener('change', invalidateStage);
  gizmo.addEventListener('change', invalidateStage);
  const finishGizmo = () => { if (gizmo.dragging) gizmo.pointerUp(null); };
  cvs.addEventListener('pointercancel', finishGizmo);
  cvs.addEventListener('lostpointercapture', finishGizmo);
  addEventListener('blur', finishGizmo);
  for (const type of ['ps-hair','ps-face','ps-art','ps-scene','ps-theme','pose-wardrobe','pose-supports',
    'keydown','keyup','click','input','change','pointerdown','pointerup','pointercancel','wheel','resize','pageshow','focus','studio-redraw']) {
    addEventListener(type, invalidateStage, { capture: true, passive: true });
  }
  stage.addEventListener('pointermove', e => {
    if (e.buttons || !cleanPreview || MOBH.on) invalidateStage();
  }, { passive: true });
  stage.addEventListener('pointerleave', invalidateStage);
  document.addEventListener('visibilitychange', invalidateStage);
}
renderer.setAnimationLoop(ts => {
  if (onlineBaking || mocapPlayer?.directExporting) return;
  // Compiling the empty stage would mark the requested art as ready before the model is visible.
  if (isNextStudio && (!window.__poseStudio?.ready || artPending || contextLost)) return;
  if (isNextStudio && !MOBH.on && document.documentElement.classList.contains('m-on')) return;
  tickPlay(ts);
  smplxImport?.tick(ts);
  mocapPlayer?.tick(ts);
  const btRunning = cameraRig?.bulletTime?.tick(ts);
  if (!btRunning && !cameraRig?.bulletTime?.recording) {
    cameraRig?.enforceFloorBeforeOrbit();
    orbit.update();
    cameraRig?.enforceFloorAfterOrbit();
  }
  if (isNextStudio && !redraw && !playing && !smplxImport?.playing && !mocapPlayer?.playing && !mocapPlayer?.recording && !btRunning && !gizmo.dragging && !tintUntil) return;
  redraw = false;
  armContact?.update();
  if (arrows.length) updateArrows(); if (hoverJ) updateHl();
  if (gizmo.object === sideProxy && !gizmo.dragging) syncProxy();
  if (tintGroup.visible || tintUntil) { if (tintUntil && performance.now() > tintUntil) tintUntil = 0; updateSideTint(); }
  if (tool === 'ik' && ikHandles.visible && bones.pelvis) { bones.pelvis.updateWorldMatrix(true, true); ikHandles.children.forEach(m => bones[m.userData.ik].getWorldPosition(m.position)); if (ikEnd && !gizmo.dragging) { bones[ikEnd].getWorldPosition(ikTarget.position); if (ikEnd === 'torso') bones.torso.getWorldQuaternion(ikTarget.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI)); } }
  if (MOBH.on) { gizmo.getHelper().visible = false; gizmo.enabled = false; MOBH.frame?.(); }   // v4r4 手机模式：不画圆环，由 mobile.js 接管触摸
  // The shadow pass also visits jointfix. Both passes must share the same
  // pose. Never use a transient edit for exports or CPU analysis.
  drawingEditPreview = fastEdits && (editing || !!smplxImport?.playing || !!smplxImport?.scrubbing || !!mocapPlayer?.playing || !!mocapPlayer?.scrubbing || !!mocapPlayer?.recording) && !playing && !exporting;
  const restoreHelpers = fingerFocus?.active && hideLiveAux();
  try {
    drawViewport();
    if (mocapPlayer?.recording) mocapPlayer.captureFrame?.(renderer.domElement, ts);
  }
  finally {
    drawingEditPreview = false;
    if (restoreHelpers) restoreHelpers();
  }
  if (fingerFocus?.active) fingerFocus.frame();
  if (fastEdits && editing && ts - anLast >= 110 && (balGroup.visible || !$('hud').hidden)) {
    anLast = ts;
    analyzeSamples(sampleBody(true)); drawBalance(); updateHud();
    invalidateStage();
  }
  labelRenderer.render(scene, camera);
  if (isNextStudio && ready) $('loading')?.remove();
});

function hideShadowAux() {
  const restore = hideLiveAux();
  activeChar?.setShadowPass?.(true);
  return () => {
    activeChar?.setShadowPass?.(false);
    restore();
  };
}
function drawViewport() {
  syncActiveCharacter();
  syncCharacterLod();
  agentWorld.update();
  cameraRig?.syncLensToRenderer(camera);
  const activeToon = activeCharCaps().artStyles ? toonCtrl : null;
  if (ready && liveScene !== 'none') {
    const refBehind = !!(ref && ref.url && ref.behind);
    floor.visible = refBehind;
    const { center, radius } = (playing && anim && !anim.static) ? _playShadowBounds : bodyCenterAndRadius();
    getPhotoEngine().updateLive({ cam: camera, artIdx: artIndex(artStyle), center, radius, stageOrigin: agentWorld.origin ?? liveStageOrigin, toonCtrl: activeToon, hideAux: hideShadowAux, supressed: refBehind || !!agentWorld.background });
  }
  // Apply the same paper as the still render only for this viewport frame.
  // Keep the canvas clear when tracing a reference photo or exporting alpha.
  const paper = ready && liveScene === 'none' && !ref?.behind && paperModes.has(artStyle)
    && activeToon?.outlineMode?.() === 'ss' && window.__ssOutline?.enabled;
  const background = scene.background;
  if (paper) scene.background = document.documentElement.dataset.theme === 'dark' ? darkPaper : lightPaper;
  if (agentWorld.background && !ref?.behind) scene.background=agentWorld.background;
  try { agentWorld.render(renderer, camera, activeToon); }
  finally { scene.background = background; }
}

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
function pause() {
  if (!playing) return;
  playing = false;
  $('tlPlay').textContent = '▶';
  if (anim && curFrame != null) { setBaseFrame(curFrame); applyBase({ rebase: supportEnabled }); }
  else if (supportEnabled) rebaseSupport();
  if (isNextStudio && liveScene !== 'none') photoEngine?.markLiveShadowDirty(true);
  romAfterLoad(); refreshUI(); updateTimeline();
}
function tickPlay(ts) {
  if (!playing || !anim) return;
  if (lastTs) {
    const dt = Math.min(100, Math.max(0, ts - lastTs));
    playT += dt / 1000 * anim.fps * +$('tlSpeed').value;
  }
  lastTs = ts;
  const f = Math.floor(playT) % anim.count;
  const u = playT - Math.floor(playT);
  const useIntegerCache = activeChar?.kind === 'native' && isNextStudio && QS.get('quality') !== 'full' && ANIM_NAME === 'flare-arm8legs' && !!tissue?.enabled;
  if (useIntegerCache) {
    if (f !== curFrame) {
      curFrame = f; setBaseFrame(f); applyBase({ rebase: supportEnabled }); updateTimeline();
      if (liveScene !== 'none') photoEngine?.markLiveShadowDirty(true);
    }
  } else {
    const changed = f !== curFrame;
    if (changed) { curFrame = f; setBaseFrame(f); }
    applyInterpolatedFrame(f, u);
    if (changed) updateTimeline();
    if (isNextStudio && liveScene !== 'none') photoEngine?.markLiveShadowDirty(true);
  }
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
  $('tlFrame').firstChild.data = curFrame == null ? 'T 姿' : `${curFrame} / ${anim.count - 1}`;
  $('tlExit').disabled = curFrame == null;
  $('phaseRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.f === curFrame));
  updateKeyUI(playing); updateInfo();
}
function updateInfo() {
  if (!bones.pelvis) return;
  const ed = playing ? [] : JOINTS.filter(j => isMoved(j.id)).map(j => j.s);
  $('editInfo').textContent = playing ? '' : ed.length ? `相对底版改了：${ed.join('、')}` : '和底版一样';
  const el = $('tlInfo'); if (!el || !anim || anim.static) return;
  if (curFrame != null) {
    const fr = anim.frames[curFrame], L = fr.lock, kf = keys[curFrame], r = Math.round;
    const sup = L[0] && L[1] ? '双手撑地' : L[0] ? '左手撑地' : L[1] ? '右手撑地' : '腾空';
    const ph = anim.phases.filter(p => p.f === curFrame).map(p => p.n).join('、');
    // Keep the same text nodes across frames, including the keyframe badge.
    if (!el.firstElementChild) el.innerHTML = '第 <b>0</b> 帧<span class="kfTag"></span> ';
    el.firstElementChild.firstChild.data = String(curFrame);
    const badge = el.lastElementChild, tag = kf ? ' ◆关键帧' : '';
    if (badge.textContent !== tag) badge.textContent = tag;
    el.lastChild.data = ` · ${sup}${ph ? ' · ' + ph : ''}（视频肘膝角：${r(fr.a[0])}/${r(fr.a[1])}/${r(fr.a[2])}/${r(fr.a[3])}）`;
  } else el.textContent = 'T 字站姿（自由摆）';
}

/* ---------- 托马斯：关键帧编辑（与 v3r8 相同；按 anim.id 隔离不同版本底版的本地缓存） ---------- */
let KEY_STORE = 'ps-keys-' + ANIM_NAME + (MODEL ? '-' + MODEL : '');
let keys = {}, edFrames = null, showEdited = true, blendR = 8, linkGap = 24;
const CLEAN = QS.get('clean') === '1';
const IS_STATIC_START = STATIC_IDS.includes(ANIM_NAME);
function loadStoredKeys() {
  if (anim?.id) KEY_STORE = 'ps-keys-' + anim.id + (MODEL ? '-' + MODEL : '');
  if (CLEAN || IS_STATIC_START || anim?.static) return;
  try {
    const s = JSON.parse(localStorage.getItem(KEY_STORE) || 'null');
    // Discard pre-v2 Flare R2 keys written before Next 04 canonical keyframe un-adaptation.
    if (s && anim?.id === 'flare-arm8legs-front-r2' && s.v !== 2) {
      localStorage.removeItem(KEY_STORE);
      return;
    }
    if (s) { keys = s.k || {}; blendR = s.R || 8; linkGap = s.G || 24; }
  } catch (e) { }
}
function curFrames() { return (showEdited && edFrames && !anim.static) ? edFrames : anim.frames; }
const ssm = t => t * t * (3 - 2 * t);
function recompute() {
  if (!anim || anim.static) { edFrames = null; return; }
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  if (!kfs.length) { edFrames = null; return; }
  const F = anim.frames, N = anim.count;
  const out = F.map(fr => ({ ...fr, q: { ...fr.q }, p: fr.p.slice() }));
  const chans = [...JOINTS.map(j => j.id), '__p', 'scapula03'];
  for (const ch of chans) {
    const glide = ch === 'scapula03';
    const ks = kfs.filter(f => glide ? Number.isFinite(keys[f].scapula03) : ch === '__p' ? keys[f].p : keys[f].q?.[ch]);
    if (!ks.length) continue;
    const dAt = f => { if (glide) return glideValue(keys[f].scapula03) - glideValue(F[f].scapula03);
      if (ch === '__p') return new V3().fromArray(keys[f].p).sub(new V3().fromArray(F[f].p));
      return new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().invert().multiply(new THREE.Quaternion().fromArray(keys[f].q[ch]).normalize()); };
    const D0 = ks.map(dAt);
    const zero = () => glide ? 0 : ch === '__p' ? new V3() : new THREE.Quaternion();
    const mix = (a, b, t) => glide ? THREE.MathUtils.lerp(a, b, t) : ch === '__p' ? a.clone().lerp(b, t) : a.clone().slerp(b, t);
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
      if (d == null) continue;
      if (glide) out[f].scapula03 = glideValue(glideValue(F[f].scapula03) + d);
      else if (ch === '__p') out[f].p = new V3().fromArray(F[f].p).add(d).toArray();
      else out[f].q[ch] = new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().multiply(d).toArray();
    }
  }
  edFrames = out;
}
function persist() { if (CLEAN || anim?.static) return; try { localStorage.setItem(KEY_STORE, JSON.stringify({ v: 2, k: keys, R: blendR, G: linkGap, t: Date.now() })); } catch (e) { toast('浏览器不允许本地保存，记得导出工程码'); } }
function keysChanged(msg, { apply = false } = {}) {
  romFramesDirty = true; recompute(); persist();
  if (curFrame != null && !playing) {
    setBaseFrame(curFrame);
    if (apply) { applyBase({ rebase: supportEnabled }); romAfterLoad(); scheduleAnalysis(true); emit('change'); }
  }
  updateKeyUI(); refreshUI(); if (msg) toast(msg);
}
const _q1 = new THREE.Quaternion();
function saveKey(auto) {
  if (!anim || anim.static) return;
  if (curFrame == null) { toast('先在时间轴上选一帧'); return; }
  pause();
  const o = anim.frames[curFrame], k = { q: {} };
  const canon = livePoseToCanonical(curFrame);
  for (const j of JOINTS) { const cur = canon.q[j.id], oq = _q1.fromArray(o.q[j.id] || [0, 0, 0, 1]).normalize(); if (cur.angleTo(oq) > 0.3 * R) k.q[j.id] = cur.toArray().map(r4); }
  const curCanonicalP = canon.pAbs;
  if (curCanonicalP.distanceTo(new V3().fromArray(o.p)) > 1e-3) k.p = curCanonicalP.toArray().map(r4);
  // An explicit return to neutral must stop both the scalar and its baked
  // rotations. Otherwise sparse keys interpolate the shoulders through zero.
  const glide = r4(scapulaValue());
  const nearbyGlide = activeCharCaps().scapula03 && Object.entries(keys).some(([f, key]) =>
    +f !== curFrame && Math.abs(+f - curFrame) <= Math.max(linkGap, blendR) && glideValue(key.scapula03));
  if (activeCharCaps().scapula03 && (glide !== glideValue(o.scapula03) || nearbyGlide)) {
    k.scapula03 = glide;
    for (const id of ['pelvis', 'spineLower', 'spineUpper', 'torso', 'neck', 'leftScapula', 'rightScapula',
      'leftUpperArm', 'rightUpperArm', 'leftForearm', 'rightForearm', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot']) {
      k.q[id] ??= canon.q[id].toArray().map(r4);
    }
    k.p ??= curCanonicalP.toArray().map(r4);
  }
  if (!Object.keys(k.q).length && !k.p) {
    if (keys[curFrame]) { delete keys[curFrame]; keysChanged(`第 ${curFrame} 帧和原版一样，已移除关键帧`, { apply: true }); }
    else if (auto !== true) toast('这一帧和原版一样，没有可保存的改动');
    return;
  }
  keys[curFrame] = k; showEdited = true;
  const names = k.scapula03 != null ? [`肩胛滑动 ${Math.round(glide * 100)}%`]
    : Object.keys(k.q).map(id => J[id].name).concat(k.p ? ['骨盆位置'] : []);
  keysChanged(`${auto === true ? '离开前自动' : '已'}保存第 ${curFrame} 帧关键帧（${names.join('、')}）`, { apply: true });
}
function delKey() {
  if (curFrame == null || !keys[curFrame]) { toast('这一帧不是关键帧'); return; }
  dialog({ title: `删除第 ${curFrame} 帧的关键帧？`, buttons: [{ label: '取消' }, { label: '删除', danger: true, fn: () => { delete keys[curFrame]; keysChanged(`已删除第 ${curFrame} 帧关键帧`, { apply: true }); } }] });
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
  keysChanged(null, { apply: true }); return `已导入 ${Object.keys(keys).length} 个关键帧`;
}
function buildKeyUI() {
  if (ANIM_NAME !== 'flare') { const lab = $('phaseRow').querySelector('.lab'); lab.textContent = '托马斯全旋（' + (ANIM_NAME === 'flare-arm8legs' ? '正面循环 R2' : ANIM_NAME) + '）· 关键阶段：'; }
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
  $('kfR').onchange = e => { const apply = !anyEdited(); blendR = +e.target.value; keysChanged('过渡帧数：' + blendR, { apply }); };
  $('kfG').onchange = e => { const apply = !anyEdited(); linkGap = +e.target.value; keysChanged('连接帧数：' + linkGap, { apply }); };
  $('kfExport').onclick = () => { if (!Object.keys(keys).length) { toast('还没有关键帧'); return; } const c = exportProject(); openModal('工程码', `共 ${Object.keys(keys).length} 个关键帧（过渡 ${blendR} 帧、连接 ≤${linkGap} 帧）。整段发给 Hark，我就能按你的修改版出视频、烘焙资产。`, c, '', null); copy(c, '工程码已复制'); };
  $('kfImport').onclick = () => openModal('导入关键帧', '粘贴 PSK1. 开头的工程码（会替换当前全部关键帧），或 PS1. 开头的单帧分享码（存为那一帧的关键帧）。', '', 'PSK1.… 或 PS1.…', t => { try { toast(importProject(t)); return true; } catch (e) { $('modalMsg').textContent = e.message; return false; } });
  $('kfClear').onclick = () => { if (!Object.keys(keys).length) return; dialog({ title: '清空全部关键帧？', desc: '建议先导出工程码备份。', buttons: [{ label: '取消' }, { label: '清空', danger: true, fn: () => { keys = {}; keysChanged('已清空关键帧', { apply: true }); } }] }); };
  recompute(); if (curFrame != null) setBaseFrame(curFrame); updateKeyUI();
  if (!CLEAN && !localStorage.getItem(KEY_STORE)) (ANIM_NAME === 'flare' ? fetch('./anim/flare-keys-seed.json') : Promise.resolve({ ok: false })).then(r => r.ok ? r.json() : null).then(s => { if (s && !Object.keys(keys).length) { keys = s.k; keysChanged(`已载入你标的 ${Object.keys(keys).length} 个关键帧（${Object.keys(keys).join('、')} 帧）`, { apply: !anyEdited() }); } }).catch(() => { });
}
function updateKeyUI(frameOnly = false) {
  if (!$('kfRow') || anim?.static) return;
  $('kfDel').disabled = curFrame == null || !keys[curFrame];
  if (frameOnly) {
    for (const item of $('kfMarks').children) item.classList.toggle('on', +item.dataset.f === curFrame);
    for (const item of $('kfChips').children) {
      if (item.tagName === 'BUTTON') item.classList.toggle('on', +item.textContent === curFrame);
    }
    return;
  }
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  $('kfOrig').classList.toggle('on', !showEdited); $('kfEd').classList.toggle('on', showEdited);
  const m = $('kfMarks'); m.innerHTML = '';
  for (const f of kfs) { const s = document.createElement('i'); s.dataset.f = f; s.style.left = (f / ((anim.count - 1) || 1) * 100) + '%'; s.title = '关键帧 ' + f; if (f === curFrame) s.className = 'on'; m.appendChild(s); }
  const c = $('kfChips'); c.innerHTML = kfs.length ? '<span class="lab">关键帧：</span>' : '<span class="lab">还没有关键帧：选一帧 → 摆姿势 → 点「◆ 存为关键帧」（快捷键 K）。</span>';
  for (const f of kfs) { const b = document.createElement('button'); b.textContent = f; b.title = Object.keys(keys[f].q || {}).map(jointName).join('、'); if (f === curFrame) b.className = 'on'; b.onclick = () => { pause(); if (!showEdited) setShowEdited(true); goFrame(f); }; c.appendChild(b); }
}

/* ---------- 供姿势库模块与测试使用的接口 ---------- */
const PS = {
  get restoringOutfit() { return !!restoringLook; }, shareLink, whenLookReady, get lookRestoring() { return !!restoringLook || !!wardrobe?.busy; },
  get base() { return ANIM_NAME; }, get animId() { return anim?.id || null; }, get baseName() { return BASE_NAME[ANIM_NAME] || ANIM_NAME; }, BASES, BASE_NAME, STATIC_IDS,
  get isStatic() { return !!anim?.static; }, get ref() { return ref; }, setRef, get edited() { return anyEdited() || hasHandPose() || !isDefaultFace(faceExpr); },
  getCharRef: getActiveCharRef, restoreCharRef, restoreLastActiveChar, character: characterCtrl,
  exportCode, loadCode, importObj, parseCode, sig, poseObj, assetCode, harkText, changeBase, reloadWithBase, fitView,
  renderView, contactSheet, keypoints2D, v5Pose, analyze, groundNow, toast, dialog, openModal, copy, download, downloadText, stamp, safeName,
  getState, setState, pushUndo, clearAnno() { clearNotes(); clearArrows(); jc = {}; renderJc(); }, showTab, closeMenus,
  on(k, f) { listeners[k] ??= []; listeners[k].push(f); }, emit,
  snapThumb(size = 256) { return renderView({ w: size, h: size, transparent: false, anno: false }).canvas.toDataURL('image/webp', 0.86); },
  withCode(code, fn) { // 临时载入某个分享码做事（如生成缩略图），之后恢复当前状态
    const st = JSON.stringify(getState(true)), cam = camState(), r0 = ref, lim0 = limitsOn, lt0 = romTemp;
    const restoreWorld = agentWorld.hide();
    try { const P = parseCode(code), b = codeBase(P.pose); if (b && b !== ANIM_NAME) { if (!(staticCache[b] && anim?.static)) return null; switchBaseSync(b, { keepPose: true, preview: true }); } importObj(P.pose, false, { preview: true }); return fn(); }
    finally { restoreWorld(); limitsOn = lim0; romTemp = lt0; $('limitToggle').checked = lim0; setState(JSON.parse(st), { preview: true }); applyCamState(cam); if (r0 !== ref) setRef(r0, { silent: true }); }
  },
  canRender(code) { try { const P = parseCode(code), b = codeBase(P.pose); return !b || b === ANIM_NAME || (staticCache[b] && anim?.static); } catch (e) { return false; } },
};
/* ---------- AI Agent 声明式接口 ---------- */
function orbitCamera(dAzimuthDeg = 0, dElevationDeg = 0) {
  const t = orbit.target, off = camera.position.clone().sub(t);
  const sp = new THREE.Spherical().setFromVector3(off);
  sp.theta += (+dAzimuthDeg || 0) * R;
  sp.phi = Math.max(0.05, Math.min(Math.PI - 0.05, sp.phi - (+dElevationDeg || 0) * R));
  off.setFromSpherical(sp);
  camera.position.copy(t).add(off);
  camera.lookAt(t);
  cameraRig?.enforceFloorBeforeOrbit();
  orbit.update();
  cameraRig?.enforceFloorAfterOrbit();
  document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('on'));
}
const agentDefaults = {
  base: 'bboy-stand', rom: { on: true, profile: 'guard', ham: true },
  look: { art: 'court-ink', scene: DEFAULT_SCENE, wardrobe: { look: 'flow-03' },
    hair: { style: 'spiky', color: 'black' }, face: { eye: 'dot', mouth: 'smile', brow: 'up' } },
  camera: { view: 'video' },
};
function agentWardrobe() {
  if (!wardrobe) return { available: false };
  const { catalog, palettes, selection, colors, inspecting } = wardrobe;
  const slots = Object.fromEntries(Object.entries(catalog.slots).map(([key, items]) =>
    [key, items.filter(x => !isNextStudio || x.fit === 'next3' || x.id === 'none')]));
  const looks = palettes.looks.filter(x => !isNextStudio || x.id.startsWith('flow-'));
  return { available: true, body: catalog.body, inspecting, slots, selection, colors, palettes: { ...palettes, looks } };
}
function agentDescribe() {
  return {
    version: isNextStudio ? 'pose-agent@4' : 'pose-agent@1',
    ...(isNextStudio ? { studio: 'next', body: nextBody, character: activeChar?.kind === 'felt04' ? 'felt04' : activeChar?.kind==='next06'?'next06':'next03',
      ...(activeChar?.kind==='next06'?{next06Id:activeChar.id,next06Look:getCharacterInfo().next06Look}:{}),
      characters: [
        { id: 'next03', name: 'Next 03', default: true, note: '默认可换装人体，支持体型、发型、表情与 18 种画风' },
        { id: 'felt04', name: 'Next 04 毛毡', independent: true, note: '独立融接素体（39 闭合部件：9 躯干四肢 + 30 重叠指节，51 骨点，含平顺膝部与雕刻脚型），支持 4 种零接缝融接材质（wool-felt / flocked-suede / sculpt-clay / soft-wax）、膝上压缩短裤 compression 与修身服装自由搭配（feltTop/feltBottom/feltTopColor/feltBottomColor）、光头、圆寸及毛毡立体发型调色（feltHair/feltHairColor）、李小龙连体涂装（feltSuit）、4 款材质随本体自动同步的经典 3D 球鞋与多套配色/自由改色（shell-toe 贝壳头 / aj1-low AJ1 低帮 / puma-suede PUMA Suede / retro-runner 功夫跑鞋；feltShoes/feltShoeStyle/feltShoeColor）、完整 03 豆豆眼漫画表情系统（feltFace + look.face）、15 关节聚焦手指编辑、动作库、动捕、运镜、9 个 3D 实景与透明抠图；自动隔离 Next 03 宽松穿搭/外置长发/18 画风/体型' },
        ...(!window.__STUDIO_ONLINE__?[{id:'next06',name:'Next 06 运动展示',independent:true,variants:['yellow','black'],
          clips:['SixStep','Flare'],styles:['original','court-ink'],localOnly:true,
          note:'look.next06Id 选择 yellow 运动黄人或 black 黑衣战神。黄人可用 look.next06Look 设置 style、body、shorts、accent、shoes、eyes、tilt、openness。黑衣为固定造型。需本地 06 素材。'}]:[]),
      ],
      feltMaterials: FELT04_MATERIALS.map(({ id, name, short, usesPile, sub }) => ({ id, name, short, usesPile, sub })),
      feltSuits: FELT04_SUITS.map(({ id, name, short, defaultShoes, defaultFace, sub }) => ({ id, name, short, defaultShoes, defaultFace, sub })),
      feltTops: FELT04_TOPS.map(({ id, name, short }) => ({ id, name, short })),
      feltBottoms: FELT04_BOTTOMS.map(({ id, name, short, defaultColor, sub }) => ({ id, name, short, defaultColor, sub })),
      feltHairs: FELT04_HAIRS.map(({ id, name, short }) => ({ id, name, short })),
      feltShoeStyles: FELT04_SHOE_STYLES.map(({ id, name, short, defaultColor, sub }) => ({
        id, name, short, defaultColor, sub,
        colorways: (FELT04_SHOE_COLORWAYS[id] || []).map(({ id: cid, name: cname }) => ({ id: cid, name: cname })),
      })),
      feltFaces: [...FELT04_FACE_IDS],
      defaults: agentDefaults,
      ik: { targets: Object.keys(IKCH), torsoDelta: [-1, 1], scapula03: [-1, 1], footwork: ['left','right','both'] } } : {}),
    coordinateSystem: '+X model-left, +Y up, +Z front, units meters; Euler XYZ local degrees; T-pose rest = 0 deg',
    bases: BASES.filter(b => isStaticId(b[0])).map(([id, name, group, note]) => ({ id, name, group, note })),
    joints: JOINTS.map(j => ({
      id: j.id, name: j.name, group: j.g, parent: PARENT[j.id] || null, hinge: !!j.hinge,
      axes: j.ax, limits: j.lim || null, currentDeg: bones[j.id] ? jointEuler(j.id).map(x => +x.toFixed(1)) : [0, 0, 0],
    })),
    hands: { sides: HAND_SIDES, presets: HAND_PRESETS },
    ...(isNextStudio ? { world:worldSchema, ...(!STATIC_ONLY ? { cameraTrack:cameraTrackSchema } : {}),
      camera:{
        position:'world XYZ metres', target:'world XYZ metres', fov:'vertical degrees',
        focus:'joint name or object id',
        lenses: LENS_CATALOG.map(({ id, mm, name, sub, fov }) => ({ id, mm, name, sub, fov })),
        roll: 'Dutch angle degrees (-28..28)',
        floor: 'true|false or { active?, heightCm: 5..80, aim: "low"|"mid"|"high", spot?: [x,z] }',
        operations:['view','state','ortho','fit','orbit','pan','zoom','lens','roll','floor'],
      } } : {}),
    ...(fingerRig ? { fingers:{limits:Fingers.limits, units:'degrees', axes:['base','middle','tip','spread','opposition (thumb only)'],felt04:'fingerTips[side][digit] 为末节网格尖端世界坐标（米），手型按角色解算'} } : {}),
    art: ART_CATALOG.map(({ id, short, name, sub }) => ({ id, short, name, sub })),
    scenes: LIVE_SCENE_CATALOG.map(({ id, short, name, sub }) => ({ id, short, name, sub })),
    photoThemes: PHOTO_SCENES.map(({ id, name, short, dark }) => ({ id, name, short, dark: !!dark })),
    photoRatios: Object.keys(PHOTO_RATIOS),
    photo: {
      sizes: Object.fromEntries(Object.entries(PHOTO_RATIOS).map(([id, v]) =>
        [id, { preview: v.slice(2,4), '2k': v.slice(0,2), '4k': v.slice(4,6) }])),
      blur: ['auto', ...PHOTO_BLURS.map(x => x.id)], fx: PHOTO_FX.map(x => x.id), shadow: true,
    },
    wardrobe: agentWardrobe(),
    bodyShape: bodyShape ? { available:true, params:bodyShape.params, presets:bodyShape.presets,
      defaults:bodyShape.defaults, state:bodyShape.state, measurements:bodyShape.measurements() } : { available:false },
    hair: { available: !!toonCtrl?.setHair, styles: HAIR_STYLES, colors: HAIR_COLORS, caps: CAP_COLORS,
      capStyles: [...CAP_COLOR_STYLES], state: { ...hairState } },
    face: { available: !!(toonCtrl?.face || activeCharCaps().face), presets: FACE_PRESETS, eyes: FACE_EYES.map(({ id, name }) => ({ id, name })), mouths: FACE_MOUTHS.map(({ id, name }) => ({ id, name })), brows: FACE_BROWS, expr: { ...faceExpr } },
    views: Object.keys(VIEW_DIR).concat(['video']),
    romProfiles: ROMJ.PROFILES,
  };
}
function agentInspect(keySamples = null, onlineKey = false) {
  armContact?.update();
  if (bones.pelvis) bones.pelvis.updateWorldMatrix(true, true);
  const a = keySamples ? analyzeSamples(keySamples) : analyze();
  const over = romOverList();
  const joints = {}, moved = [], sparsePose = {};
  for (const j of JOINTS) {
    const e = bones[j.id] ? jointEuler(j.id).map(x => onlineKey ? r4(x) : +x.toFixed(1)) : [0, 0, 0];
    joints[j.id] = e;
    if (bones[j.id] && (onlineKey || isMoved(j.id))) {
      moved.push(j.id);
      sparsePose[j.id] = e;
    }
  }
  const pOff = bones.pelvis ? charPelvisToStudioOffset(bones.pelvis.position).toArray().map(v=>onlineKey?v:r4(v)) : [0, 0, 0];
  const shareCode = ready && !onlineKey ? exportCode() : '';
  const look = activeChar?.kind==='next06' ? currentLook() : { ...currentLook(), face: { ...faceExpr, preset: matchFacePreset(faceExpr) } };
  return {
    base: ANIM_NAME,
    baseName: BASE_NAME[ANIM_NAME] || ANIM_NAME,
    ...(activeChar?.kind==='next06' ? {calibratedClip:activeChar.calibratedClip} :
        bodyShape && !onlineKey ? { bodyShape: { preset:bodyShape.matchPreset(), state:bodyShape.state, measurements:bodyShape.measurements() } } : {}),
    scapula03: scapulaValue(),
    rom: {
      on: limitsOn,
      profile: romProf,
      ham: romHam,
      profileName: ROMJ.PROFILES[romProf] || romProf,
      overCount: over.length,
      over: over.map(o => ({
        id: o.id,
        name: J[o.id]?.name || o.id,
        worstDeg: +o.worst.toFixed(1),
        items: o.items.map(i => ({ key: i.k, label: ROMJ.ITEM_NAME[i.k] || i.k, overDeg: +(i.over || 0).toFixed(1) })),
      })),
    },
    analysis: {
      floating: !!a.floating,
      minY_cm: +(a.minY * 100).toFixed(2),
      insideSupport: !!a.inside,
      margin_cm: a.margin == null ? null : +(a.margin * 100).toFixed(2),
      contacts: a.contacts || [],
      com: a.com.map(r4),
      angles: Object.fromEntries(Object.entries(a.angles).map(([k, v]) => [k, +v.toFixed(1)])),
    },
    pelvisOffset: pOff,
    moved,
    joints,
    ...(isNextStudio ? { world:agentWorld.inspect(),jointPositions:Object.fromEntries(JOINTS.map(j=>[j.id,wp(j.id).toArray().map(r4)])) } : {}),
    hands: { ...handPose },
    ...(fingerRig ? { fingers:readFingers() } : {}),
    ...(activeChar?.fingerTips && !onlineKey ? { fingerTips:activeChar.fingerTips() } : {}),
    look,
    camera: camState(),
    spec: {
      base: ANIM_NAME,
      pelvisOffset: pOff,
      pose: sparsePose,
      ...(nextBody === 'next3' ? { scapula03: scapulaValue() } : {}),
      ...(hasHandPose() ? { hands: { ...handPose } } : {}),
      ...fingerState(),
      ...agentWorld.snapshot(),
      rom: { on: limitsOn, profile: romProf, ham: romHam },
      camera: { state: camState() },
      look: activeChar?.kind==='next06' ? look : { ...look, face: { ...faceExpr } },
    },
    shareCode,
    previewUrl: shareCode ? shareLink(shareCode) : null,
    previewHash: shareCode ? '#p=' + shareCode : '',
  };
}
function mergeJointInput(id, val, baseDeg = null) {
  const cur = baseDeg || jointEuler(id);
  if (typeof val === 'number') return [val, J[id]?.hinge ? 0 : cur[1], J[id]?.hinge ? 0 : cur[2]];
  if (Array.isArray(val)) return [val[0] ?? cur[0], val[1] ?? cur[1], val[2] ?? cur[2]];
  if (val && typeof val === 'object') return [val.x ?? cur[0], val.y ?? cur[1], val.z ?? cur[2]];
  return cur;
}
function mergeDeltaInput(val) {
  if (typeof val === 'number') return [val, 0, 0];
  if (Array.isArray(val)) return [+val[0] || 0, +val[1] || 0, +val[2] || 0];
  if (val && typeof val === 'object') return [+val.x || 0, +val.y || 0, +val.z || 0];
  return [0, 0, 0];
}
// Resolve a complete outfit before making any changes. The drawer also exposes
// historical items, but new Agent jobs should only select the verified cuts.
function agentOutfit(input, saved = false) {
  // Round-trip existing outfits with legacy cuts; recommend Next 03 for new looks.
  const { slots, palettes } = (saved || window.__STUDIO_ONLINE__) ?
    { slots:wardrobe.catalog.slots, palettes:wardrobe.palettes } : agentWardrobe();
  const preset = input.look && palettes.looks.find(x => x.id === input.look);
  if (input.look && !preset) throw new Error('未知套装 look.wardrobe.look: ' + input.look);
  const result = { colors: {} };
  for (const [slot, items] of Object.entries(slots)) {
    const id = input[slot] ?? preset?.[slot];
    const color = input.colors?.[slot] ?? input[slot + 'Color'] ?? preset?.colors[slot];
    if (id != null) {
      if (!items.some(x => x.id === id)) throw new Error('无效的 look.wardrobe.' + slot + ': ' + id);
      result[slot] = id;
    }
    if (color != null) {
      if (!isValidSlotColor(slot, color)) throw new Error('无效的 look.wardrobe.colors.' + slot + ': ' + color);
      result.colors[slot] = color;
    }
  }
  return result;
}
function checkAgentSpec(spec) {
  const choice = (key, value, list) => {
    if (value != null && !list.includes(value)) throw new Error(key + ' 无效: ' + value + '，可选 ' + list.join(', '));
  };
  const fields = (key, obj, allowed) => {
    if (obj == null) return;
    if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error(key + ' 需要 JSON 对象');
    for (const field of Object.keys(obj)) choice(key + ' 字段', field, allowed);
  };
  const vector = (key, v, length) => {
    if (!Array.isArray(v) || v.length !== length || !v.every(Number.isFinite)) throw new Error(key + ' 需要 ' + length + ' 个数值');
  };
  if (!spec) throw new Error('spec 需要 JSON 对象');
  fields('spec', spec, ['base','code','pose','poseDelta','pelvisOffset','pelvisOffsetDelta','scapula03','ik','hands','fingers','ground','mirror','rom','look','camera','world']);
  if (spec.fingers !== undefined) {
    if (!fingerRig) throw new Error('fingers 需要 Next 03 工作台');
    Fingers.checkFingers(spec.fingers);
  }
  if (spec.code != null && (typeof spec.code !== 'string' || !spec.code.trim())) throw new Error('code 需要非空分享码');
  if (spec.base && spec.code) throw new Error('base 和 code 只能选择一个起点');
  if (spec.scapula03 != null && spec.ik?.scapula03 != null) throw new Error('已求解的 scapula03 和 ik.scapula03 不能同时提供');
  for (const [key, value] of Object.entries({ground:spec.ground, 'rom.on':spec.rom?.on, 'rom.ham':spec.rom?.ham,
    'camera.ortho':spec.camera?.ortho, 'camera.fit':spec.camera?.fit})) {
    if (value != null && typeof value !== 'boolean') throw new Error(key + ' 需要布尔值');
  }
  choice('mirror', spec.mirror, [true,false,'lr']);
  choice('base', spec.base, STATIC_IDS);
  fields('rom', spec.rom, ['on','profile','ham']);
  choice('rom.profile', spec.rom?.profile, ROM_PROFS);
  fields('hands', spec.hands, HAND_SIDES);
  for (const side of HAND_SIDES) choice('hands.'+side, spec.hands?.[side], Object.keys(HAND_PRESETS));
  for (const key of ['pose','poseDelta']) {
    fields(key, spec[key], JOINTS.map(j => j.id));
    for (const [id,val] of Object.entries(spec[key] || {})) {
      if (Number.isFinite(val)) continue;
      if (Array.isArray(val)) vector(id, val, 3);
      else {
        fields(id, val, ['x','y','z']);
        if (!val || !Object.values(val).every(Number.isFinite)) throw new Error(id + ' 角度需要数值');
      }
    }
  }
  fields('ik', spec.ik, [...Object.keys(IKCH), 'torsoDelta', 'scapula03','footwork']);
  for (const [key,v] of Object.entries({ ...spec.ik, scapula03: spec.ik?.scapula03 ?? spec.scapula03 })) {
    if (v == null) continue;
    if (key === 'footwork') {
      choice('ik.footwork', v, ['left','right','both']);
      continue;
    }
    if (key in IKCH) vector('ik.'+key, v, 3);
    else if (!Number.isFinite(v) || Math.abs(v)>1) throw new Error(key + ' 须为 -1 到 1 的数值');
  }
  for (const key of ['pelvisOffset','pelvisOffsetDelta']) if (spec[key] != null) vector(key, spec[key], 3);
  const C = spec.camera || {};
  fields('camera', C, ['state','view','orbit','pan','zoom','ortho','fit','position','target','fov','focus','lens','roll','floor']);
  for (const key of ['position','target']) if (key in C) vector('camera.'+key,C[key],3);
  if ('fov' in C && (!Number.isFinite(C.fov) || C.fov<=0 || C.fov>=180)) throw new Error('camera.fov 无效');
  if ('focus' in C && (typeof C.focus!=='string' || !C.focus || C.target)) throw new Error('camera.focus 需要关节名或物体 ID，不能与 target 共用');
  if (C.position && C.target && C.position.every((v,i)=>v===C.target[i])) throw new Error('相机位置和目标不能重合');
  choice('camera.view', C.view, [...Object.keys(VIEW_DIR), 'video']);
  choice('camera.lens', C.lens, LENS_CATALOG.map(x => x.id));
  if (C.roll != null && (!Number.isFinite(C.roll) || Math.abs(C.roll) > 28)) throw new Error('camera.roll 须在 -28 到 28 度之间');
  if (C.floor != null && typeof C.floor !== 'boolean') {
    fields('camera.floor', C.floor, ['active','heightCm','aim','spot']);
    if (C.floor.active != null && typeof C.floor.active !== 'boolean') throw new Error('camera.floor.active 需要布尔值');
    if (C.floor.heightCm != null && (!Number.isFinite(C.floor.heightCm) || C.floor.heightCm < 5 || C.floor.heightCm > 80)) {
      throw new Error('camera.floor.heightCm 须在 5 到 80 cm 之间');
    }
    choice('camera.floor.aim', C.floor.aim, ['low','mid','high']);
    if (C.floor.spot != null) vector('camera.floor.spot', C.floor.spot, 2);
  }
  const wantFloor = C.floor === true || (C.floor && typeof C.floor === 'object' && C.floor.active !== false);
  if (C.ortho === true && ((C.lens && C.lens !== DEFAULT_LENS_ID) || (C.roll != null && Math.abs(C.roll) > 0.01) || wantFloor)) {
    throw new Error('正交视图不支持光学镜头、荷式斜拍或地面机位');
  }
  for (const key of ['pan','orbit']) if (C[key] != null) vector('camera.'+key, C[key], 2);
  if (C.state) {
    fields('camera.state', C.state, ['p','t','f','o','l','r','fl']);
    vector('camera.state.p', C.state.p, 3);
    vector('camera.state.t', C.state.t, 3);
    if (C.state.p.every((v,i)=>v===C.state.t[i])) throw new Error('相机位置和目标不能重合');
    if (C.state.f != null && !(Number.isFinite(C.state.f) && C.state.f > 0 && C.state.f < 180)) throw new Error('camera.state.f 视场角无效');
    choice('camera.state.l', C.state.l, LENS_CATALOG.map(x => x.id));
    if (C.state.r != null && (!Number.isFinite(C.state.r) || Math.abs(C.state.r) > 28)) throw new Error('camera.state.r 斜拍角度无效');
    if (C.state.fl != null && ![0, 1, false, true].includes(C.state.fl)) throw new Error('camera.state.fl 地面机位标记无效');
  }
  if (C.zoom != null && !(Number.isFinite(C.zoom) && C.zoom > 0)) throw new Error('camera.zoom 应大于 0');
  const L = spec.look || {};
  fields('look', L, ['character','next06Id','next06Look','feltMaterial','feltSuit','feltTop','feltBottom','feltTopColor','feltBottomColor','feltHair','feltHairColor','feltShoes','feltShoeStyle','feltShoeColor','feltFace','art','scene','wardrobe','hair','face','bodyShape']);
  choice('look.character', L.character, ['next03','felt04','native',...(!window.__STUDIO_ONLINE__?['next06']:[])]);
  choice('look.next06Id',L.next06Id,['yellow','black']);
  fields('look.next06Look',L.next06Look,['style','body','shorts','accent','shoes','eyes','tilt','openness']);
  if(L.next06Look===null)throw Error('look.next06Look 需要 JSON 对象');
  if(L.next06Id!==undefined && L.character!=='next06')throw Error('look.next06Id 仅用于 next06');
  if(L.next06Look){
    if(L.next06Id==='black')throw Error('黑衣战神为固定造型');
    const look=L.next06Look;
    choice('look.next06Look.style',look.style,['original','court-ink']);
    choice('look.next06Look.eyes',look.eyes,['focus','calm','sharp','closed','none']);
    for(const k of ['body','shorts','accent','shoes']){
      if(look[k]!==undefined && !/^#[0-9a-f]{6}$/i.test(look[k]))throw Error('look.next06Look.'+k+' 需要 #RRGGBB 颜色');
    }
    for(const [k,min,max] of [['tilt',-15,15],['openness',.35,1.45]]){
      if(look[k]!==undefined && (!Number.isFinite(look[k])||look[k]<min||look[k]>max)) throw Error('look.next06Look.'+k+' 超出范围');
    }
  }
  choice('look.feltMaterial', L.feltMaterial, FELT04_MAT_IDS);
  choice('look.feltSuit', L.feltSuit, FELT04_SUIT_IDS);
  choice('look.feltTop', L.feltTop, FELT04_TOP_IDS);
  choice('look.feltBottom', L.feltBottom, FELT04_BOTTOM_IDS);
  choice('look.feltHair', L.feltHair, FELT04_HAIR_IDS);
  for (const ck of ['feltTopColor', 'feltBottomColor']) {
    if (L[ck] !== undefined && !(typeof L[ck] === 'string' && /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(L[ck].trim()))) {
      throw new Error(`look.${ck} 需要六位十六进制颜色，例如 #355c87`);
    }
  }
  if (L.feltHairColor !== undefined) {
    const raw = typeof L.feltHairColor === 'string' ? L.feltHairColor.trim().toLowerCase() : '';
    const okName = FELT04_HAIR_SWATCHES.some(x => x.id === raw);
    if (!okName && !/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw)) {
      throw new Error(`look.feltHairColor 需要六位十六进制颜色或发色名（如 #2b2833、brown）`);
    }
  }
  if (L.feltShoes !== undefined && typeof L.feltShoes !== 'boolean') throw new Error('look.feltShoes 需要布尔值');
  choice('look.feltShoeStyle', L.feltShoeStyle, FELT04_SHOE_STYLE_IDS);
  if (L.feltShoeColor !== undefined) {
    const styleKey = L.feltShoeStyle ? normalizeFelt04ShoeStyle(L.feltShoeStyle) : null;
    const validCols = new Set(
      (styleKey ? (FELT04_SHOE_COLORWAYS[styleKey] || []) : Object.values(FELT04_SHOE_COLORWAYS).flat()).map(c => c.id)
    );
    const raw = typeof L.feltShoeColor === 'string' ? L.feltShoeColor.trim() : '';
    if (!validCols.has(raw.toLowerCase()) && !/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw)) {
      throw new Error(`look.feltShoeColor 无效: ${L.feltShoeColor}，可选 ${[...validCols].join('、')} 或六位十六进制颜色如 #c8242b`);
    }
  }
  choice('look.feltFace', L.feltFace, FELT04_FACE_IDS);
  const shape = L.bodyShape;
  let shapePatch;
  if (shape !== undefined) {
    if (!bodyShape) throw new Error('look.bodyShape 需要 Next 03 体型功能');
    if (shape === null) throw new Error('look.bodyShape 需要 JSON 对象');
    fields('look.bodyShape', shape, ['preset', 'pinHeight', ...bodyShape.params.map(p => p.id)]);
    const { preset, ...values } = shape;
    const base = bodyShape.presets.find(p => p.id === preset);
    if (preset !== undefined && !base) throw new Error('look.bodyShape.preset 无效: ' + preset);
    if ('pinHeight' in values && typeof values.pinHeight !== 'boolean') throw new Error('look.bodyShape.pinHeight 需要布尔值');
    for (const {id,min,max,step} of bodyShape.params) {
      if (!Object.hasOwn(values,id)) continue;
      const v = values[id];
      if (!Number.isFinite(v) || v < min || v > max || !Number.isInteger(v / step)) {
        throw new Error(`look.bodyShape.${id} 需要 ${min} 到 ${max} 之间的数值，步长 ${step}`);
      }
    }
    shapePatch = { ...base?.values, ...values };
  }
  choice('look.art', restoreArt(L.art), AVAILABLE_ART);
  choice('look.scene', restoreSceneId(L.scene), LIVE_SCENE_IDS);
  fields('look.wardrobe', L.wardrobe, ['look','top','bottom','footwear','colors','topColor','bottomColor','footwearColor']);
  fields('look.wardrobe.colors', L.wardrobe?.colors, ['top','bottom','footwear']);
  fields('look.hair', L.hair, ['style','color','cap']);
  choice('look.hair.style', L.hair?.style, HAIR_STYLES.map(x=>x.id));
  const cap = L.hair?.cap;
  if (cap !== undefined && !CAP_COLORS.some(c => c.id === cap) && !(typeof cap === 'string' && /^#?[0-9a-f]{6}$/i.test(cap))) {
    throw new Error('look.hair.cap 需要帽饰色 ID 或六位十六进制颜色');
  }
  choice('look.hair.color', L.hair?.color, HAIR_COLORS.map(x=>x.id));
  if (typeof L.face === 'string') choice('look.face', L.face, FACE_PRESETS.map(x=>x.id));
  else if (L.face != null) {
    fields('look.face', L.face, ['eye','mouth','brow','preset']);
    choice('look.face.preset', L.face.preset, FACE_PRESETS.map(x=>x.id));
    for (const [key,items] of [['eye',FACE_EYES],['mouth',FACE_MOUTHS],['brow',FACE_BROWS]]) {
      choice('look.face.'+key, L.face[key], items.map(x=>x.id));
    }
  }
  return shapePatch;
}
async function agentApplySpec(spec = {}, { reset = true, poseOnly = false, sample06 } = {}) {
  if (!ready || !bones.pelvis) throw new Error('模型尚未就绪');
  checkStill(spec);
  const onlineKey = poseOnly && !!window.__STUDIO_ONLINE__;
  let keySamples;
  const warnings = [];
  const fresh = isNextStudio && reset && !poseOnly;
  let outfit, shapePatch, hasExplicitFace = false;
  if (isNextStudio) {
    if (!wardrobe || nextBody !== 'next3') throw new Error('新版工作台缺少 Next 03 服装资源');
    shapePatch = checkAgentSpec(spec);
    if (spec.code) {
      const parsed = parseCode(spec.code);
      if (!parsed.pose || (codeBase(parsed.pose) && !STATIC_IDS.includes(codeBase(parsed.pose)))) {
        throw new Error('请使用静态姿势的 PS1 或 PSA1，动画请使用 animate 和序列 JSON');
      }
      // A freely posed joint must remain editable after a CLI code hand-off.
      // Only the active pose is affected, never the user's stored preference.
      if (parsed.pose.rom === 1 && parsed.pose.lim === 0) {
        spec = { ...spec, rom: { on:false, ...spec.rom } };
      }
      if (parsed.pose.look) {
        checkAgentSpec({look:parsed.pose.look});
        if (parsed.pose.look.wardrobe) agentOutfit(parsed.pose.look.wardrobe, true);
      }
    }
    hasExplicitFace = spec.look?.face !== undefined;
    if (fresh) {
      const d = agentDefaults, L = spec.look || {};
      spec = { ...spec, rom: { ...d.rom, ...spec.rom } };
      if (!spec.code) {
        spec.base ??= d.base;
        spec.look = { ...d.look, ...L, hair: { ...d.look.hair, cap:'red', ...L.hair },
          wardrobe: { ...d.look.wardrobe, ...L.wardrobe } };
      }
    }
    const rawChar = spec.look?.character ?? (spec.code ? parseCode(spec.code)?.pose?.look?.character : undefined);
    const target06=rawChar==='next06' || (!fresh && !rawChar && activeChar?.kind==='next06');
    if(spec.look?.next06Look && !target06)throw Error('look.next06Look 仅用于 Next 06 运动黄人');
    if(spec.look?.next06Look && (spec.look.next06Id ?? (rawChar ? 'yellow':activeChar.id))==='black')
      throw Error('黑衣战神为固定造型');
    const wantFelt04 = rawChar === 'felt04';
    const wantNative = rawChar === 'next03' || rawChar === 'native' || (fresh && !wantFelt04 && rawChar!=='next06');
    if (!poseOnly && !window.__STUDIO_ONLINE__) {
      if (rawChar==='next06') {
        const l=spec.look?.character?spec.look:parseCode(spec.code).pose.look;
        await activateNext06(l.next06Id,{preservePose:!fresh,persistActive:false,silent:true});
        if(fresh && !spec.code && activeChar.id==='yellow')setNext06Look(next06Module.DEFAULT_06_LOOK,{silent:true});
      } else if (wantFelt04 && activeChar?.kind !== 'felt04') {
        await activateFelt04({ preservePose: !fresh, persistActive: false, silent: true });
      } else if (wantNative && activeChar?.kind !== 'native') {
        await switchToNative({ preservePose: !fresh, persistActive: false, silent: true });
      }
      if (fresh && wantFelt04 && !spec.code) {
        if (!spec.look?.feltMaterial) setFeltMaterial('wool-felt', { silent: true });
        if (!spec.look?.feltSuit) setFeltSuit('bare', { silent: true });
        if (!spec.look?.feltTop) setFeltTop('none', { silent: true });
        if (!spec.look?.feltBottom) setFeltBottom('none', { silent: true });
        if (!spec.look?.feltTopColor) setFeltTopColor(FELT04_DEFAULT_TOP_COLOR, { silent: true });
        if (!spec.look?.feltBottomColor) setFeltBottomColor(FELT04_BOTTOM_MAP[spec.look?.feltBottom]?.defaultColor || FELT04_DEFAULT_BOTTOM_COLOR, { silent: true });
        if (!spec.look?.feltShoeStyle && !spec.look?.feltShoeColor) {
          setFeltShoeStyle(FELT04_DEFAULT_SHOE_STYLE, { autoEnable: false, silent: true });
        }
        if (spec.look?.feltShoes === undefined && !spec.look?.feltShoeStyle && !spec.look?.feltShoeColor) setFeltShoes(false, { silent: true });
        if (!spec.look?.feltFace) setFeltFace('none', { silent: true });
        if (!spec.look?.feltHair && !spec.look?.feltHairColor) setFeltHair('none', { silent: true });
        if (!spec.look?.feltHairColor) setFeltHairColor(FELT04_DEFAULT_HAIR_COLOR, { silent: true });
      }
    }
    if (spec.look?.wardrobe && activeCharCaps().wardrobe) outfit = agentOutfit(spec.look.wardrobe);
    const focus=spec.camera?.focus;
    const objectFocus=focus && !Object.hasOwn(J,focus) ? focus : undefined;
    if (!poseOnly && !spec.code && (spec.world!==undefined || (fresh && agentWorld.active) || objectFocus)) {
      await agentWorld.load(spec.world===undefined && !reset ? {} : spec.world ?? null,!reset,objectFocus);
    }
    if (wardrobe.inspecting && activeCharCaps().wardrobe) await wardrobe.inspectBody(false);
  }
  if (spec && typeof spec === 'object') {
    pause();
    if (typeof spec.code === 'string' && spec.code.trim()) {
      await loadCode(spec.code, { undoable: false });
      if (!poseOnly && !window.__STUDIO_ONLINE__ && spec.look?.character) {
        if (spec.look.character === 'next06') {
          await activateNext06(spec.look.next06Id,{preservePose:true,persistActive:false,silent:true});
        } else if (spec.look.character === 'felt04' && activeChar?.kind !== 'felt04') {
          await activateFelt04({ preservePose: true, persistActive: false, silent: true });
        } else if ((spec.look.character === 'next03' || spec.look.character === 'native') && activeChar?.kind !== 'native') {
          await switchToNative({ preservePose: true, persistActive: false, silent: true });
        }
      }
      if (spec.world!==undefined) await agentWorld.load(spec.world,true);
    } else if (reset) {
      if (spec.base) {
        if (onlineKey && spec.base===ANIM_NAME) applyBase();
        else if (staticCache[spec.base] && anim?.static) switchBaseSync(spec.base, { keepPose: false });
        else warnings.push(`未知或非静态底版: ${spec.base}`);
      }
      if (!spec.base && anim?.static) applyBase();
      restoreHandPose();
      if (!poseOnly) restoreFaceExpr(isNextStudio ? agentDefaults.look.face : DEFAULT_FACE);
      clearNotes(); clearArrows(); jc = {}; renderJc();
      romSnap();
    } else if (spec.base && spec.base !== ANIM_NAME) {
      if (staticCache[spec.base] && anim?.static) switchBaseSync(spec.base, { keepPose: false });
      else warnings.push(`未知或非静态底版: ${spec.base}`);
      romSnap();
    }

    // A full spec starts at standard proportions. Patches and code overrides
    // retain the live shape. Baked animation keys must never reset the cast.
    const freshShape = fresh && !spec.code;
    if (!poseOnly && bodyShape && activeChar?.kind === 'native' && (freshShape || shapePatch)) {
      const current = bodyShape.state;
      const target = { ...(freshShape ? bodyShape.defaults : current), ...shapePatch };
      if (Object.keys(current).some(k => target[k] !== current[k])) bodyShape.set(target);
    }

    if (spec.rom && typeof spec.rom === 'object') {
      const nextProf = ROM_PROFS.includes(spec.rom.profile) ? spec.rom.profile : romProf;
      const nextHam = 'ham' in spec.rom ? !!spec.rom.ham : romHam;
      if (nextProf !== romProf || nextHam !== romHam) {
        romProf = nextProf; romHam = nextHam;
        romTable = ROMJ.makeTable({ prof: romProf, ham: romHam, nextBody });
        romFramesDirty = true;
      }
      if ('on' in spec.rom) { limitsOn = !!spec.rom.on; romTemp = false; }
      syncRomUI();
    }

    if (Array.isArray(spec.pelvisOffset) && spec.pelvisOffset.length >= 3) {
      studioOffsetToCharPelvis(new V3(+spec.pelvisOffset[0] || 0, +spec.pelvisOffset[1] || 0, +spec.pelvisOffset[2] || 0), bones.pelvis.position);
    }
    if (Array.isArray(spec.pelvisOffsetDelta) && spec.pelvisOffsetDelta.length >= 3) {
      bones.pelvis.position.x += (+spec.pelvisOffsetDelta[0] || 0) * charRootScale;
      bones.pelvis.position.y += (+spec.pelvisOffsetDelta[1] || 0) * charRootScale;
      bones.pelvis.position.z += (+spec.pelvisOffsetDelta[2] || 0) * charRootScale;
    }

    if (spec.pose && typeof spec.pose === 'object') {
      for (const [id, val] of Object.entries(spec.pose)) {
        if (!bones[id] || !J[id]) { warnings.push(`未知关节: ${id}`); continue; }
        setJointEuler(id, mergeJointInput(id, val));
      }
    }
    if (spec.poseDelta && typeof spec.poseDelta === 'object') {
      for (const [id, val] of Object.entries(spec.poseDelta)) {
        if (!bones[id] || !J[id]) { warnings.push(`未知关节: ${id}`); continue; }
        const cur = jointEuler(id), d = mergeDeltaInput(val);
        setJointEuler(id, [cur[0] + d[0], cur[1] + d[1], cur[2] + d[2]]);
      }
    }

    // A saved spec has the solved joint angles. Restore its bone translation
    // directly, without applying the interactive scapula IK a second time.
    if (nextBody === 'next3' && Number.isFinite(spec.scapula03)) updateGlide(spec.scapula03);
    if (spec.ik && typeof spec.ik === 'object') {
      if (Number.isFinite(spec.ik.torsoDelta)) {
        if (tissue?.version === 3) { pinBegin(); romSnap(); }
        chestBegin();
        applyChestDelta(spec.ik.torsoDelta);
        chestSnap = null;
      }
      if (nextBody === 'next3' && Number.isFinite(spec.ik.scapula03)) {
        pinBegin(); romSnap(); scapulaBegin();
        applyScapula(spec.ik.scapula03);
        scapulaEnd();
      }
      for (const end of Object.keys(IKCH)) {
        const pt = spec.ik[end];
        if (Array.isArray(pt) && pt.length >= 3) solveIK(end, new V3(+pt[0] || 0, +pt[1] || 0, +pt[2] || 0));
      }
    }

    if (spec.hands || spec.fingers) patchHands(spec.hands ?? {}, spec.fingers);
    if (spec.mirror === true || spec.mirror === 'lr') {
      for (const j of JOINTS) {
        const o = otherSide(j.id);
        if (!o || j.id > o) continue;
        const a = bones[j.id].quaternion.clone(), b = bones[o].quaternion.clone();
        bones[j.id].quaternion.set(b.x, -b.y, -b.z, b.w);
        bones[o].quaternion.set(a.x, -a.y, -a.z, a.w);
      }
      copyHands('right','left');
      for (const k in eulC) delete eulC[k];
    }

    // A grip belongs to the prop's side, including when mirroring the body.
    // Use the fixed pose for every baked key unless explicitly overridden.
    if (fingerRig && agentWorld.active) {
      for (const side of agentWorld.grips) {
        const requested=spec.world?.objects?.some(o=>o.grip===side);
        if ((requested || (reset && !spec.code)) && !spec.hands?.[side]) patchHands({[side]:'grip'},spec.fingers?.[side]?{[side]:spec.fingers[side]}:{});
      }
    }
    if (spec.look && typeof spec.look === 'object') {
      const L = spec.look;
      if (activeChar?.kind==='next06' && L.next06Look && !poseOnly) setNext06Look(L.next06Look,{silent:true});
      if (activeChar?.kind === 'felt04') {
        if (L.feltMaterial) setFeltMaterial(L.feltMaterial, { silent: true });
        if (L.feltSuit) {
          setFeltSuit(L.feltSuit, {
            silent: true,
            syncDefaults: L.feltShoes === undefined && !L.feltShoeStyle && !L.feltShoeColor && L.feltFace === undefined && !L.feltTop && !L.feltBottom,
          });
        }
        if (L.feltTop !== undefined) setFeltTop(L.feltTop, { silent: true });
        if (L.feltBottom !== undefined) setFeltBottom(L.feltBottom, { silent: true });
        if (L.feltTopColor) setFeltTopColor(L.feltTopColor, { silent: true });
        if (L.feltBottomColor) setFeltBottomColor(L.feltBottomColor, { silent: true });
        if (L.feltShoeStyle) {
          setFeltShoeStyle(L.feltShoeStyle, { color: L.feltShoeColor || null, autoEnable: L.feltShoes !== false, silent: true });
        } else if (L.feltShoeColor) {
          setFeltShoeColor(L.feltShoeColor, { autoEnable: L.feltShoes !== false, silent: true });
        }
        if (L.feltShoes !== undefined) setFeltShoes(L.feltShoes, { silent: true });
        if (L.feltFace) setFeltFace(L.feltFace, { silent: true });
        if (L.feltHair !== undefined) setFeltHair(L.feltHair, { silent: true });
        if (L.feltHairColor) setFeltHairColor(L.feltHairColor, { autoEnable: L.feltHair === undefined, silent: true });
      }
      if (L.art && activeCharCaps().artStyles) {
        const art = restoreArt(L.art);
        if (AVAILABLE_ART.includes(art)) setArtStyle(art, { silent: true });
        else warnings.push(`未知画风: ${L.art}`);
      }
      if (L.scene) {
        const sceneId = restoreSceneId(L.scene);
        if (LIVE_SCENE_IDS.includes(sceneId)) {
          setLiveScene(sceneId, { silent: true });
          await getPhotoEngine().ensureStageReady?.(sceneId);
        } else warnings.push(`未知场景: ${L.scene}`);
      }
      if (outfit && activeCharCaps().wardrobe) {
        await wardrobe.restoreOutfit(outfit);
      } else if (L.wardrobe && typeof L.wardrobe === 'object' && wardrobe && activeCharCaps().wardrobe) {
        if (L.wardrobe.look) {
          try { await wardrobe.applyLook(L.wardrobe.look); }
          catch (err) { warnings.push(`搭配(${L.wardrobe.look}): ${err?.message || err}`); }
        }
        for (const slot of ['top', 'bottom', 'footwear']) {
          const gid = L.wardrobe[slot];
          if (!gid) continue;
          try { await wardrobe.setGarment(slot, gid); }
          catch (err) { warnings.push(`换装(${slot}=${gid}): ${err?.message || err}`); }
        }
        const colorSpec = L.wardrobe.colors && typeof L.wardrobe.colors === 'object' ? L.wardrobe.colors : {};
        for (const [slot, altKey] of [['top', 'topColor'], ['bottom', 'bottomColor'], ['footwear', 'footwearColor']]) {
          const cid = colorSpec[slot] ?? L.wardrobe[altKey];
          if (!cid) continue;
          try { wardrobe.setColor(slot, cid); }
          catch (err) { warnings.push(`换装配色(${slot}=${cid}): ${err?.message || err}`); }
        }
      }
      if (L.hair && typeof L.hair === 'object' && activeCharCaps().hair) setHairStyle(L.hair, { silent: true });
      if (activeCharCaps().face) {
        if (activeChar?.kind === 'felt04' && hasExplicitFace && L.feltFace === undefined) {
          setFeltFace('bead', { silent: true });
        }
        if (typeof L.face === 'string') {
          if (FACE_PRESETS.some(x => x.id === L.face)) setFacePreset(L.face, { silent: true, undoable: false });
          else warnings.push(`未知表情预设: ${L.face}`);
        } else if (L.face && typeof L.face === 'object') {
          setFaceExpr({ ...FACE_PRESET_MAP[L.face.preset], ...L.face }, { silent: true, undoable: false });
        }
      }
    }

    if (sample06) {
      activeChar.cueFit(sample06.fit,sample06.time);
    } else if (spec.ik?.footwork) {
      if (activeChar?.kind !== 'felt04') throw new Error('ik.footwork 需要 Next 04');
      // If requested, align the starting body first. Never move a solved hand afterwards.
      if (spec.ground) groundNow(true);
      for (const side of HAND_SIDES) {
        if (spec.ik.footwork !== 'both' && spec.ik.footwork !== side) continue;
        patchHands({ [side]:'footwork' });
        if (!groundContact.seatPads(side+'Hand')) warnings.push(side+' 指根未能贴地，请调整肩腕位置');
      }
    } else if (spec.ground && onlineKey) {
      // Grounding only translates the sampled mesh in world Y. Reuse those
      // exact vertices for diagnostics instead of skinning the full body twice.
      keySamples=sampleBody();
      const dy=groundNow(true,keySamples);
      if (dy) for (let i=1;i<keySamples.pos.length;i+=3) keySamples.pos[i]-=dy;
    } else if (spec.ground) groundNow(true);
    if (fresh && !spec.code) {
      cameraRig?.bulletTime?.stop({ restoreCamera: false, silent: true });
      cameraRig?.exitFloorCam({ restoreCamera: false, silent: true });
      cameraRig?.setLens(DEFAULT_LENS_ID, { silent: true });
      cameraRig?.setRollDeg(0, { silent: true });
      setOrtho(false, true);
      persp.fov = 35;
      persp.updateProjectionMatrix();
      if (!spec.camera?.state && !spec.camera?.view) fitView(agentDefaults.camera.view);
    }
    if (spec.camera && typeof spec.camera === 'object') {
      const C = spec.camera;
      if (C.state) applyCamState(C.state);
      if (C.lens) cameraRig?.setLens(C.lens, { silent: true });
      if ('ortho' in C) {
        if (C.ortho) {
          cameraRig?.exitFloorCam({ restoreCamera: false, silent: true });
          cameraRig?.setLens(DEFAULT_LENS_ID, { silent: true });
          cameraRig?.setRollDeg(0, { silent: true });
        }
        setOrtho(!!C.ortho, true);
      }
      if (C.view) fitView(C.view);
      if (C.position || C.target || C.focus || C.fov) {
        const state=camState();
        if (C.position) state.p=C.position;
        if (C.target) state.t=C.target;
        if (C.fov) state.f=C.fov;
        if (C.focus) {
          if (Object.hasOwn(J,C.focus)) state.t=wp(C.focus).toArray();
          else {
            const obj=agentWorld.inspect()?.objects.find(o=>o.id===C.focus);
            if (!obj) throw new Error('camera.focus 未找到关节或物体 '+C.focus);
            state.t=obj.min.map((v,i)=>(v+obj.max[i])/2);
          }
        }
        if (state.p.every((v,i)=>v===state.t[i])) throw new Error('相机位置和目标不能重合');
        applyCamState(state);
      }
      if (C.fit) fitCurrent();
      if (Array.isArray(C.orbit)) orbitCamera(C.orbit[0] || 0, C.orbit[1] || 0);
      if (Array.isArray(C.pan)) panCamera(C.pan[0] || 0, C.pan[1] || 0);
      if (Number.isFinite(C.zoom)) zoomCamera(C.zoom);
      if (C.floor === false || (C.floor && typeof C.floor === 'object' && C.floor.active === false)) {
        cameraRig?.exitFloorCam({ restoreCamera: false, silent: true });
      } else if (C.floor === true || (C.floor && typeof C.floor === 'object')) {
        const fc = C.floor === true ? {} : C.floor;
        if (fc.spot) {
          cameraRig?.placeAt(fc.spot[0], fc.spot[1], {
            height: fc.heightCm ?? cameraRig.heightCm,
            aim: fc.aim ?? cameraRig.aimMode,
            silent: true,
          });
        } else if ((C.position || C.target) && fc.heightCm == null && fc.aim == null) {
          cameraRig?.setFloorActive(true, { silent: true });
          cameraRig?.enforceFloorAfterOrbit();
        } else {
          if (!cameraRig?.floorActive) cameraRig?.enterFloorCam({ silent: true });
          if (fc.heightCm != null) cameraRig?.setHeightCm(fc.heightCm, { silent: true });
          if (fc.aim) cameraRig?.setAimMode(fc.aim);
        }
      }
      if (C.roll != null) cameraRig?.setRollDeg(C.roll, { silent: true });
      if (cameraRig && camera !== ortho) {
        cameraRig.applyRoll(camera, orbit.target);
        cameraRig.syncLensToRenderer(camera);
      }
    }
  }

  if (isNextStudio) {
    await whenLookReady();
    if (wardrobe.failedGarments.length) throw new Error('服装加载失败: ' + wardrobe.failedGarments.map(x=>x.id).join(', '));
    if (artPending) await artPending;
    invalidateStage();
  }
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  if (!onlineKey) {
    photoEngine?.markLiveShadowDirty(true);
    refreshUI();
    scheduleAnalysis(true);
  }
  const res = agentInspect(keySamples,onlineKey);
  if (warnings.length) res.warnings = warnings;
  return res;
}
function agentRenderInspectSheet(opts = {}) {
  const CW = 456, CH = 408, PAD = 16, HEAD = 58, FOOT = 58;
  const W = PAD * 3 + CW * 2, H = HEAD + CH * 2 + PAD * 2 + FOOT;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf8f3'; g.fillRect(0, 0, W, H);
  const F = s => `${s}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;
  const a = analyze(), over = romOverList(), r = Math.round;
  g.fillStyle = '#1f1a24'; g.font = 'bold ' + F(20); g.textBaseline = 'top';
  g.fillText(opts.title || `AI 自检四视图 · ${BASE_NAME[ANIM_NAME] || ANIM_NAME}`, PAD, 14);
  g.fillStyle = '#736a7a'; g.font = F(12.5);
  const rigInfo = cameraRig && (cameraRig.lensId !== DEFAULT_LENS_ID || Math.abs(cameraRig.rollDeg) > 0.01 || cameraRig.floorActive)
    ? `  镜头:${cameraRig.lens.name}${Math.abs(cameraRig.rollDeg) > 0.01 ? ` 斜${cameraRig.rollDeg > 0 ? '+' : ''}${cameraRig.rollDeg}°` : ''}${cameraRig.floorActive ? ' 地面机位' : ''}`
    : '';
  const headMeta = activeChar?.kind === 'felt04'
    ? `角色:${felt04Label()}  场景:${LIVE_SCENE_NAMES[liveScene] || liveScene}${rigInfo}`
    : activeChar?.kind === 'vrm' || activeChar?.kind==='next06'
      ? `角色:${activeChar.name}  场景:${LIVE_SCENE_NAMES[liveScene] || liveScene}${rigInfo}`
      : `画风:${ART_NAMES[artStyle] || artStyle}  场景:${LIVE_SCENE_NAMES[liveScene] || liveScene}  表情:${matchFacePreset(faceExpr) || `${faceExpr.eye}/${faceExpr.mouth}`}${rigInfo}`;
  g.fillText(headMeta, PAD, 38);

  const preview = opts.preview;
  let curCell;
  if (preview?.mode === 'photo' || preview?.mode === 'view') {
    // Match the final framing, including automatic fit and the chosen photo ratio.
    curCell = agentRenderCanvas({ ...preview, hiRes: false });
  } else if (liveScene !== 'none') {
    curCell = renderPhoto({ theme: liveScene, ratio: '1:1', keepCam: true, frame: false, anno: !!opts.anno });
  } else {
    curCell = renderView({ w: CW, h: CH, transparent: false, anno: !!opts.anno, cam: cloneCurCam(CW, CH) }).canvas;
  }
  const cells = [
    { label: '1 · 当前视角 / 成片构图', cv: curCell },
    { label: '2 · 正面（front）', cv: renderView({ w: CW, h: CH, view: 'front', transparent: false, anno: false }).canvas },
    { label: '3 · 右侧（right）', cv: renderView({ w: CW, h: CH, view: 'right', transparent: false, anno: false }).canvas },
    { label: '4 · 背面（back）', cv: renderView({ w: CW, h: CH, view: 'back', transparent: false, anno: false }).canvas },
  ];
  cells.forEach((cell, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = PAD + col * (CW + PAD), y = HEAD + row * (CH + PAD);
    const scale = Math.min(CW / cell.cv.width, CH / cell.cv.height);
    const w = scale * cell.cv.width, h = scale * cell.cv.height;
    g.drawImage(cell.cv, x + (CW-w)/2, y + (CH-h)/2, w, h);
    cell.cv.width = cell.cv.height = 1;
    g.strokeStyle = '#e5ddd0'; g.lineWidth = 1.5; g.strokeRect(x, y, CW, CH);
    g.fillStyle = 'rgba(28,26,23,0.74)';
    g.fillRect(x + 8, y + 8, 172, 24);
    g.fillStyle = '#ffffff'; g.font = '600 ' + F(12); g.textBaseline = 'middle';
    g.fillText(cell.label, x + 15, y + 20);
  });

  const fy = HEAD + CH * 2 + PAD + 14;
  g.fillStyle = over.length ? '#c9343b' : '#1b7a4a';
  g.font = '600 ' + F(13); g.textBaseline = 'top';
  const romMsg = over.length ? `ROM 超限 ${over.length} 项 (${over.slice(0, 3).map(o => J[o.id]?.s || o.id).join('、')})` : 'ROM 正常';
  const phyMsg = a.floating ? `悬空 ${(a.minY * 100).toFixed(1)} cm` : `${a.inside ? '重心在支撑面内' : `重心偏出 ${(-a.margin * 100).toFixed(1)} cm`} · 触地:${(a.contacts || []).join('、') || '—'}`;
  g.fillText(`${romMsg}   |   ${phyMsg}`, PAD, fy);
  g.fillStyle = '#4a4352'; g.font = F(12);
  const A = a.angles;
  g.fillText(`肘 L${r(A.leftElbow)}° R${r(A.rightElbow)}°  膝 L${r(A.leftKnee)}° R${r(A.rightKnee)}°  髋 L${r(A.leftHip)}° R${r(A.rightHip)}°  肩 L${r(A.leftShoulder)}° R${r(A.rightShoulder)}°  躯干倾角 ${r(A.trunkTilt)}°`, PAD, fy + 20);
  return c;
}
function agentRenderCanvas(opts = {}) {
  const mode = opts.mode || 'view';
  if (renderer.getContext().isContextLost() || window.__ssOutline?.lastErr) throw new Error('渲染器异常，请重新启动 CLI 会话');
  const art = restoreArt(opts.art);
  if (art && !AVAILABLE_ART.includes(art)) throw new Error('未知画风: ' + art);
  if (opts.theme && !Object.hasOwn(PHOTO_SCENE_MAP, opts.theme)) throw new Error('未知拍照场景: ' + opts.theme);
  if (opts.ratio && !Object.hasOwn(PHOTO_RATIOS, opts.ratio)) throw new Error('不支持的构图比例: ' + opts.ratio);
  if (opts.view && opts.view !== 'video' && !Object.hasOwn(VIEW_DIR, opts.view)) throw new Error('未知视角: ' + opts.view);
  if (opts.lens && !LENS_MAP[opts.lens]) throw new Error('未知光学镜头: ' + opts.lens);
  if (opts.roll != null && (!Number.isFinite(Number(opts.roll)) || Math.abs(Number(opts.roll)) > 28)) throw new Error('斜拍角度须在 -28 到 28 度之间');
  if (mode === 'inspect') return agentRenderInspectSheet(opts);
  if (mode === 'sheet') return contactSheet({ name: opts.title || '' });
  if (mode === 'photo') {
    if (opts.quality != null && !['2k','4k'].includes(opts.quality)) throw new Error('未知拍照质量: ' + opts.quality);
    if (opts.blur != null && opts.blur !== 'auto' && !PHOTO_BLURS.some(x => x.id === opts.blur)) throw new Error('未知景深: ' + opts.blur);
    if (opts.fx != null && !PHOTO_FX.some(x => x.id === opts.fx)) throw new Error('未知拍照特效: ' + opts.fx);
    if (opts.shadow != null && typeof opts.shadow !== 'boolean') throw new Error('shadow 需要布尔值');
    const theme = opts.transparent ? 'transparent' : opts.theme || liveScene;
    return renderPhoto({
      theme, ratio: opts.ratio || '3:4', keepCam: opts.keepCam ?? (agentWorld.active || !!cameraRig?.floorActive),
      shadow: opts.shadow ?? true, frame: opts.frame ?? (theme !== 'none'),
      anno: !!opts.anno, hiRes: opts.hiRes ?? !!opts.quality, quality: opts.quality, blur: opts.blur, fx: opts.fx,
      art: art || null, expr: opts.expr || null,
      lens: opts.lens || null, roll: opts.roll ?? null,
      title: opts.title || null, stageOrigin: opts.stageOrigin || null,
    });
  }
  if (mode !== 'view') throw new Error('未知渲染模式: ' + mode);
  const w = opts.w || 1024, h = opts.h || 1024;
  const override = art && art !== artStyle;
  if (override) toonCtrl?.setArtStyle?.(art);
  try {
    return renderView({
      w, h, view: opts.view || null, renderArt: art || artStyle,
      transparent: !!opts.transparent, anno: !!opts.anno,
      cam: (opts.keepCam ?? agentWorld.active) && !opts.view ? cloneCurCam(w, h) : null,
    }).canvas;
  } finally {
    if (override) { toonCtrl?.setArtStyle?.(artStyle); applySceneTheme(); invalidateStage(); }
  }
}
function agentRender(opts = {}) {
  const cv = agentRenderCanvas(opts);
  try {
    if (renderer.getContext().isContextLost() || window.__ssOutline?.lastErr) throw new Error('画面渲染失败，请重新启动 CLI 会话');
    return { mode: opts.mode || 'view', width: cv.width, height: cv.height, dataUrl: cv.toDataURL('image/png') };
  } finally { cv.width = cv.height = 1; }
}
let _agentSeq = null, onlineBaking = false;
async function loadOnlineSequence(seq,opts) {
  if (onlineBaking) throw Error('请等待当前动作处理完成');
  if (!(seq?.keyframes?.length>=100)) return agentLoadSequence(seq,opts);
  const previous = {seq:_agentSeq,state:getState(true),camera:camState(),romProf,romHam,romTable};
  let loaded=false;
  onlineBaking=true;
  emit('sequenceProgress',0,seq.keyframes.length);
  try {
    const result=await agentLoadSequence(seq,opts);
    loaded=true;
    return result;
  } catch (error) {
    _agentSeq=previous.seq;
    ({romProf,romHam,romTable}=previous);
    setState(previous.state);
    applyCamState(previous.camera);
    await whenLookReady();
    throw error;
  } finally {
    onlineBaking=false;
    emit('sequenceProgress',null,null,loaded);
    invalidateStage();
  }
}
function easeSegment(t, kind = 'linear') {
  const u = Math.max(0, Math.min(1, t));
  if (kind === 'in') return u * u;
  if (kind === 'out') return 1 - (1 - u) * (1 - u);
  if (kind === 'inout') return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  return u;
}
// Full online keys are already grounded and constrained. Replaying their
// stored angles through the editing constraints again would move the pose.
function restoredKey(spec,face,rom,report) {
  checkAgentSpec({...spec,look:{face},rom});
  const q={};
  for (const {id} of JOINTS) {
    const v=spec.pose?.[id];
    if (!Array.isArray(v) || v.length!==3 || !v.every(Number.isFinite))
      throw Error('缺少完整关键帧角度 '+id);
    q[id]=new THREE.Quaternion().setFromEuler(new THREE.Euler(v[0]*R,v[1]*R,v[2]*R,'XYZ'));
  }
  if (!spec.pelvisOffset || !spec.base || !Array.isArray(report?.over) || !report.analysis)
    throw Error('已保存的关键帧不完整');
  const hands={left:'open',right:'open',...spec.hands};
  const fingers=Object.fromEntries(HAND_SIDES.map(side=>[side,{...fingerPreset(hands[side]),...spec.fingers?.[side]}]));
  return {base:spec.base,q,p:new V3().fromArray(spec.pelvisOffset).add(pelvisRest),
    scapula03:glideValue(spec.scapula03),hands,fingers:spec.fingers,face:normalizeFace(face),
    diag:{spec:{...spec,rom},fingers,rom:{over:report.over,overCount:report.over.length},analysis:report.analysis}};
}
async function agentLoadSequence(seq = {}, opts = {}) {
  if (!ready || !bones.pelvis) throw new Error('模型尚未就绪');
  if (!anim?.static) throw new Error('制作关键帧动画需要先打开静态底版');
  const kfsIn = Array.isArray(seq?.keyframes) ? seq.keyframes : [];
  if (!kfsIn.length) throw new Error('动作序列缺少 keyframes 数组');
  // Older render jobs store one camera state per key, where t is the
  // target vector. Move timing and target into the normal track schema.
  if (window.__STUDIO_ONLINE__ && seq.cameraTrack===undefined && seq.cameras!==undefined) {
    if (!Array.isArray(seq.cameras) || seq.cameras.length!==kfsIn.length)
      throw Error('逐帧镜头数量与动作关键帧不匹配');
    const keys=seq.cameras.map((c,i)=>{
      if (!c || !Array.isArray(c.p) || !Array.isArray(c.t) || !Number.isFinite(c.f))
        throw Error('第 '+(i+1)+' 帧镜头信息不完整');
      const t=kfsIn[i]?.t ?? i/Math.max(1,kfsIn.length-1)*(seq.duration??1.6);
      return {t,p:c.p,target:c.t,f:c.f};
    });
    seq={...seq,cameraTrack:{keys}};
  }
  const fps = opts.fps ?? seq.fps ?? 24;
  const holdStartFrames = opts.holdStartFrames ?? seq.holdStartFrames ?? 0;
  const holdEndFrames = opts.holdEndFrames ?? seq.holdEndFrames ?? 0;
  const stageOrigin = seq.world?.origin ?? seq.stageOrigin ?? [0, 0, 0];
  const is06 = !window.__STUDIO_ONLINE__ && seq.look?.character==='next06';
  const maxFps = window.__STUDIO_ONLINE__ || is06 ? 120 : 60;
  if (!Number.isFinite(fps) || fps < 8 || fps > maxFps) throw new Error('fps 必须在 8 到 ' + maxFps + ' 之间');
  if (![holdStartFrames, holdEndFrames].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('holdStartFrames 和 holdEndFrames 必须是非负整数');
  }
  if (!Array.isArray(stageOrigin) || stageOrigin.length !== 3 || !stageOrigin.every(Number.isFinite)) {
    throw new Error('stageOrigin 需要三个有限的坐标值');
  }
  if (seq.duration != null && (!Number.isFinite(seq.duration) || seq.duration <= 0)) throw new Error('duration 必须为正数');
  const poseKeys = ['base', 'pelvisOffset', 'pelvisOffsetDelta', 'pose', 'poseDelta', 'scapula03', 'ik', 'hands', 'fingers', 'mirror', 'ground'];
  const frames = kfsIn.map((kf, index) => {
    const path = `keyframes[${index}]`;
    if (!kf || typeof kf !== 'object' || Array.isArray(kf)) throw new Error(`${path} 需要关键帧对象`);
    const { t = index / Math.max(1, kfsIn.length - 1) * (seq.duration ?? 1.6),
      label = `阶段 ${index + 1}`, ease = 'linear', arcY = 0, face, look, ...spec } = kf;
    if (!Number.isFinite(t) || t < 0) throw new Error(`${path}.t 必须为非负秒数`);
    if (!Number.isFinite(arcY)) throw new Error(`${path}.arcY 必须为有限数值`);
    if (!['linear', 'in', 'out', 'inout'].includes(ease)) throw new Error(`${path}.ease 无效`);
    const bad = Object.keys(spec).find(key => !poseKeys.includes(key));
    if (bad) throw new Error(`${path} 不支持字段 ${bad}`);
    if (look != null && (typeof look !== 'object' || !Object.hasOwn(look, 'face') || Object.keys(look).length !== 1)) {
      throw new Error(`${path}.look 只支持 face，其他造型请在序列顶层设置`);
    }
    return { index, t, label, ease, arcY, face: face ?? look?.face, spec };
  }).sort((a, b) => a.t - b.t);
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].t === frames[i - 1].t) throw new Error(`keyframes[${frames[i].index}].t 与其他关键帧重复`);
  }
  const t0 = frames[0].t, lastTime = frames.at(-1).t;
  const duration = seq.duration ?? (lastTime - t0 || 1.6);
  const tEnd = seq.cameraTrack && frames.length===1 ? t0+duration : lastTime;
  const motionFrames = Math.max(2, Math.round(duration * fps) + 1);
  const totalFrames = holdStartFrames + motionFrames + holdEndFrames;
  if (!Number.isSafeInteger(totalFrames)) throw new Error('序列帧数超出范围');

  // Apply the outfit before grounding. Relative camera moves must run only once.
  _agentSeq = null;
  const initial = await agentApplySpec({ base: seq.base ?? agentDefaults.base, rom: seq.rom, look: seq.look, camera: seq.camera, world:seq.world });
  const fit06 = is06 ? activeChar.matchSequence(seq) : null;
  const calibratedClip = fit06?.name ?? null;
  if (!is06 && seq.next06Clip != null) throw Error('next06Clip 仅适用于 Next 06');
  const track = seq.cameraTrack===undefined ? null : createCameraTrack(seq.cameraTrack,initial.camera,
    {start:t0,end:tEnd,joints:JOINTS.map(j=>j.id)});
  const globalFace = { ...faceExpr };
  const baked = [];
  let lastYield=performance.now();
  for (const { index, t, label, ease, arcY, face, spec } of frames) {
    if (onlineBaking && performance.now()-lastYield>400) {
      emit('sequenceProgress',baked.length,frames.length);
      await new Promise(resolve=>setTimeout(resolve,0));
      lastYield=performance.now();
    }
    const expr = face && typeof face === 'object' && !Array.isArray(face)
      ? { ...globalFace, ...face } : (face ?? globalFace);
    let diag;
    try {
      if (window.__STUDIO_ONLINE__ && opts.restoreSnapshot && seq.solvedVersion===1) {
        baked.push({index,t,label,ease,arcY,ground:!!spec.ground,
          ...restoredKey(spec,expr,seq.rom,seq.reports?.[index])});
        continue;
      }
      diag = await agentApplySpec({ ...spec, base: spec.base ?? initial.base, look: { face: expr } },
        { reset: true, poseOnly: true, sample06: fit06 && {fit:fit06,time:t} });
    } catch (error) {
      throw new Error(`keyframes[${index}]: ${error.message}`);
    }
    baked.push({
      index, t, label, ease, arcY, ground: !!spec.ground, base: diag.base, diag,
      q: Object.fromEntries(JOINTS.map(j => [j.id, bones[j.id].quaternion.clone()])),
      p: bones.pelvis.position.clone(), scapula03: scapulaValue(),
      hands: { ...handPose }, ...fingerState(), face: { ...faceExpr },
    });
  }

  _agentSeq = {
    title: seq.title || '动作演示',
    fps,
    duration,
    tStart: t0,
    tEnd,
    motionFrames,
    holdStartFrames,
    holdEndFrames,
    totalFrames,
    stageOrigin: stageOrigin.slice(),
    sourceTrack: structuredClone(seq.cameraTrack),
    sourceCamera: initial.camera,
    fit06,
    track,
    look: initial.look,
    keyframes: baked,
  };
  if (window.__STUDIO_ONLINE__ && totalFrames <= 3600) {
    // Use the same ground, arm-contact and timing solver as the editor.
    // Bake once before the first frame, never seek during an autosave.
    const { bakePreview } = await import('./online-preview.js');
    _agentSeq.preview = bakePreview(_agentSeq, bones, agentSampleSequenceTime, viewChannels);
  }
  agentSampleSequenceTime(t0);
  if (window.__STUDIO_ONLINE__) refreshUI();

  return {
    title: _agentSeq.title,
    ...(is06 ? {calibratedClip} : {}),
    ...(fit06?.edits ? {editedJoints06:[...fit06.edits.keys()]} : {}),
    ...(opts.audit && initial.warnings?.length ? {warnings:initial.warnings} : {}),
    base: initial.base,
    look: initial.look,
    camera: initial.camera,
    ...(track ? { cameraTrack:seq.cameraTrack } : {}),
    ...(initial.world ? { world:initial.world } : {}),
    fps,
    duration,
    motionFrames,
    holdStartFrames,
    holdEndFrames,
    totalFrames,
    keyframeCount: baked.length,
    keyframes: baked.map(k => ({
      index: k.index,
      t: +k.t.toFixed(3),
      label: k.label,
      base: k.base,
      scapula03: k.scapula03,
      romOverCount: k.diag.rom.overCount,
      ...(k.diag.warnings?.length ? { warnings: k.diag.warnings } : {}),
      romOver: k.diag.rom.over,
      floating: k.diag.analysis.floating,
      minY_cm: k.diag.analysis.minY_cm,
      insideSupport: k.diag.analysis.insideSupport,
      contacts: k.diag.analysis.contacts,
      angles: k.diag.analysis.angles,
    })),
  };
}
// Standard export substitutes a paper backdrop and re-fits the camera.
// A gallery cover should preserve the live scene and the author's framing.
function galleryCover() {
  const source = renderer.domElement;
  if (ref?.url || !source.width || !source.height || renderer.getContext().isContextLost())
    throw new Error('当前画面无法生成封面');
  const restore = hideLiveAux();
  try {
    camera.updateMatrixWorld();
    drawViewport();
    const result = document.createElement('canvas');
    const scale = Math.min(448/source.width, 336/source.height, 1);
    result.width = Math.max(1, Math.round(source.width*scale));
    result.height = Math.max(1, Math.round(source.height*scale));
    const ctx = result.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, result.width, result.height);
    return result.toDataURL('image/jpeg', .77);
  } finally {
    restore();
    invalidateStage();
  }
}
// Keep editable timeline keys separate from the resolved frames used to watch.
function captureTimeline() {
  const {p,q,f}=getState(true);
  return {base:ANIM_NAME,keys:structuredClone(keys),blendR,linkGap,showEdited,p,q,f};
}
async function restoreTimeline({timeline:t,look,world,rom,camera,hands,fingers,scapula03}) {
  if (!anim || anim.static || t.base!==ANIM_NAME || !t.keys ||
      ![4,8,12,20,30].includes(t.blendR) || ![12,24,40,80].includes(t.linkGap))
    throw Error('时间轴底版或过渡设置不匹配');
  const frame = n=>Number.isInteger(n) && n>=0 && n<anim.count;
  const vector = (v,n)=>Array.isArray(v) && v.length===n && v.every(Number.isFinite);
  const rotations = q=>q && Object.entries(q).every(([id,v])=>Object.hasOwn(bones,id) && vector(v,4));
  if ((t.f!==null && !frame(t.f)) || !vector(t.p,3) || !rotations(t.q) ||
      Object.entries(t.keys).some(([i,k])=>!frame(+i) || String(+i)!==i ||
        !rotations(k?.q) || (k.p!=null && !vector(k.p,3)) ||
        (k.scapula03!=null && !Number.isFinite(k.scapula03))))
    throw Error('时间轴关键帧不完整');
  const result=await agentApplySpec({look,world,rom,camera},{reset:false});
  keys=structuredClone(t.keys);
  blendR=t.blendR; linkGap=t.linkGap; showEdited=!!t.showEdited;
  $('kfR').value=blendR; $('kfG').value=linkGap;
  romFramesDirty=true;
  recompute();
  setState({p:t.p,q:t.q,f:t.f,hands,fingers,face:look.face,scapula03},{preview:true});
  updateKeyUI();
  return result;
}
function viewChannels() {
  return {hands:{...handPose}, fingers:readFingers(), face:{...faceExpr},
    camera:camState(), scapula03:scapulaValue()};
}
function agentSampleSequenceTime(timeVal) {
  if (!_agentSeq) throw new Error('尚未加载动作序列');
  const kfs = _agentSeq.keyframes;
  let a = kfs[0], b = kfs[kfs.length - 1];
  if (timeVal <= kfs[0].t) { a = b = kfs[0]; }
  else if (timeVal >= kfs[kfs.length - 1].t) { a = b = kfs[kfs.length - 1]; }
  else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (timeVal >= kfs[i].t && timeVal <= kfs[i + 1].t) { a = kfs[i]; b = kfs[i + 1]; break; }
    }
  }
  // Frame time computed from duration can miss an exact key by a few ulps.
  const u = a === b || Math.abs(timeVal-a.t)<1e-10 ? 0 :
    Math.abs(timeVal-b.t)<1e-10 ? 1 : easeSegment((timeVal - a.t) / (b.t - a.t), b.ease);
  const activeKf = u < 0.5 ? a : b;
  if (activeKf.base !== ANIM_NAME) switchBaseSync(activeKf.base, { keepPose: true });
  for (const id in eulC) delete eulC[id];
  for (const j of JOINTS) {
    bones[j.id].quaternion.slerpQuaternions(a.q[j.id], b.q[j.id], u);
  }
  bones.pelvis.position.lerpVectors(a.p, b.p, u);
  updateGlide(THREE.MathUtils.lerp(a.scapula03, b.scapula03, u));
  const fingers = { ...activeKf.fingers };
  if (fingerRig && u>0 && u<1) for (const side of HAND_SIDES) {
    if (a.fingers?.[side] || b.fingers?.[side] || a.hands[side]!==b.hands[side]) {
      fingers[side] = Fingers.interpolate(a.diag.fingers[side],b.diag.fingers[side],u);
    }
  }
  restoreHandPose(activeKf.hands,fingers);
  setFaceExpr(activeKf.face, { silent: true, undoable: false });
  // Joint rotations change the lowest point, even between two grounded poses.
  if (_agentSeq.fit06 && activeChar?.kind==='next06') {
    activeChar.cueFit(_agentSeq.fit06,THREE.MathUtils.clamp(timeVal,_agentSeq.tStart,_agentSeq.tEnd));
  } else if (u > 0 && u < 1 && a.ground && b.ground) groundNow(true);
  if (b.arcY && a !== b) bones.pelvis.position.y += 4 * u * (1 - u) * b.arcY;
  armContact?.update();
  bones.pelvis.updateWorldMatrix(true, true);
  syncActiveCharacter();
  _agentSeq.time = timeVal;
  if (_agentSeq.track) applyCamState(_agentSeq.track(timeVal,id=>wp(id).toArray()));
  agentWorld.update();
  return { kf: activeKf, time: timeVal };
}
function sequenceRenderOptions(S, opts) {
  return {
    ...opts,
    mode: opts.mode || 'photo',
    theme: opts.transparent ? 'transparent' : (opts.theme ?? S.look.scene),
    art: restoreArt(opts.art ?? S.look.art),
    ratio: opts.ratio ?? '16:9',
    keepCam: true,
    frame: opts.frame ?? false,
    title: opts.title || S.title,
    stageOrigin: S.stageOrigin,
  };
}
function sequenceFrameTime(S, idx) {
  const motion = idx - S.holdStartFrames;
  return motion <= 0 ? S.tStart : motion >= S.motionFrames - 1 ? S.tEnd :
    S.tStart + motion / (S.motionFrames - 1) * (S.tEnd - S.tStart);
}
function agentSampleSequenceFrames(start, count) {
  const S = _agentSeq;
  if (!S) throw new Error('尚未加载动作序列');
  if (!Number.isSafeInteger(count) || count < 1 || count > 128) throw new RangeError('count 必须为 1 到 128 的整数');
  if (!Number.isSafeInteger(start) || start < 0 || start > S.totalFrames - count) {
    throw new RangeError('start 必须为非负整数，且 start + count 不能超过序列总帧数');
  }
  const previous = S.time, previousAnalysis = lastAnalysis;
  const rows = [];
  try {
    for (let frame = start; frame < start + count; frame++) {
      const t = sequenceFrameTime(S, frame);
      agentSampleSequenceTime(t);
      const surfaceMinima = new Float32Array(JOINTS.length).fill(Infinity);
      const { minY, contacts } = analyzeSamples(sampleBody(), { preciseHeight: true, surfaceMinima });
      // Like inspectLimb, a foot includes its forefoot. Keep the toe reading separately.
      for (const [toe, { foot }] of Object.entries(FOREFOOT)) {
        if (JIDX[toe] != null) surfaceMinima[JIDX[foot]] = Math.min(surfaceMinima[JIDX[foot]], surfaceMinima[JIDX[toe]]);
      }
      const surfaceMm = {};
      const positions = {}, rotations = {}, worldRotations = {};
      for (const { id } of JOINTS) {
        const low = surfaceMinima[JIDX[id]];
        if (Number.isFinite(low)) surfaceMm[id.replace(/Scapula$/, 'Shoulder')] = low * 1000;
        positions[id] = wp(id).toArray();
        rotations[id] = bones[id].quaternion.toArray();
        worldRotations[id] = wq(id).toArray();
      }
      rows.push({ frame, t, camera: camState(), positions, rotations, worldRotations,
        ...(activeChar?.fingerTips ? { fingerTips:activeChar.fingerTips() } : {}),
        minY, surfaceMm, romOverCount: romOverList().length, contacts });
    }
    return rows;
  } finally {
    agentSampleSequenceTime(previous);
    lastAnalysis = previousAnalysis;
  }
}
function agentRenderSequenceFrame(frameIdx, opts = {}) {
  if (!_agentSeq) throw new Error('尚未加载动作序列');
  if (!Number.isFinite(frameIdx)) throw new Error('frameIdx 必须为有限数值');
  const S = _agentSeq;
  const idx = Math.max(0, Math.min(S.totalFrames - 1, Math.round(frameIdx)));
  const { kf, time } = agentSampleSequenceTime(sequenceFrameTime(S, idx));
  const res = agentRender(sequenceRenderOptions(S, opts));
  return { frameIdx: idx, t: +time.toFixed(3), label: kf.label, camera:camState(), ...res };
}
function agentRenderSequenceStrip(opts = {}) {
  if (!_agentSeq) throw new Error('尚未加载动作序列');
  const S = _agentSeq;
  const previous = S.time;
  try {
    return drawSequenceStrip(S, sequenceRenderOptions(S, opts));
  } finally {
    agentSampleSequenceTime(previous);
  }
}
function drawSequenceStrip(S, opts) {
  const kfs = S.track && S.keyframes.length===1
    ? Array.from({length:4},(_,i)=>({...S.keyframes[0],t:S.tStart+(S.tEnd-S.tStart)*i/3}))
    : S.keyframes;
  if (opts.cols != null && (!Number.isInteger(opts.cols) || opts.cols < 1)) throw new Error('cols 必须为正整数');
  const cols = Math.min(4, kfs.length, opts.cols ?? 4);
  const rows = Math.ceil(kfs.length / cols);
  const renderCell = kf => {
    agentSampleSequenceTime(kf.t);
    return agentRenderCanvas(opts);
  };
  const first = renderCell(kfs[0]);
  const scale = 440 / Math.max(first.width, first.height);
  const CW = Math.round(first.width * scale), CH = Math.round(first.height * scale);
  const PAD = 16, HEAD = 64, FOOT = 44, LAB_H = 26;
  const W = PAD + cols * (CW + PAD), H = HEAD + rows * (CH + LAB_H + PAD) + FOOT;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#f8f5ef'; g.fillRect(0, 0, W, H);
  const F = s => `${s}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;

  g.fillStyle = '#1d1924'; g.font = 'bold ' + F(24); g.textBaseline = 'top';
  g.fillText(opts.title, PAD, 14, W - 2 * PAD);
  g.fillStyle = '#6f6777'; g.font = F(13);
  const sceneName = PHOTO_SCENE_MAP[opts.theme]?.name || LIVE_SCENE_NAMES[opts.theme] || opts.theme;
  const styleLabel = activeChar?.kind === 'felt04' ? felt04Label()
    : activeChar?.kind === 'vrm' || activeChar?.kind==='next06' ? activeChar.name
      : (ART_NAMES[opts.art] || opts.art);
  g.fillText(`${kfs.length} 个关键帧 · ${S.duration.toFixed(2)}s · ${styleLabel} · ${sceneName}`, PAD, 43, W - 2 * PAD);

  let maxOver = 0;
  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.diag?.rom?.overCount > maxOver) maxOver = kf.diag.rom.overCount;
    const cellCv = i === 0 ? first : renderCell(kf);
    const col = i % cols, row = Math.floor(i / cols);
    const x = PAD + col * (CW + PAD), y = HEAD + row * (CH + LAB_H + PAD);
    g.drawImage(cellCv, x, y, CW, CH);
    cellCv.width = cellCv.height = 1;
    g.strokeStyle = '#e2d9cb'; g.lineWidth = 1.5; g.strokeRect(x, y, CW, CH);

    g.fillStyle = 'rgba(24,22,26,0.78)';
    g.fillRect(x + 8, y + 8, 60, 22);
    g.fillStyle = '#ffffff'; g.font = '600 ' + F(11.5); g.textBaseline = 'middle';
    g.fillText(`${kf.t.toFixed(2)}s`, x + 16, y + 19);

    const overN = kf.diag?.rom?.overCount || 0;
    const minY = kf.diag?.analysis?.minY_cm ?? 0;
    const tag = overN ? `ROM超限${overN}` : minY < -0.5 ? `穿地${Math.round(-minY)}cm` : (kf.diag.analysis.floating ? `离地${Math.round(minY)}cm` : '触地');
    g.fillStyle = overN || minY < -0.5 ? 'rgba(201,52,59,0.88)' : (kf.diag.analysis.floating ? 'rgba(42,102,196,0.85)' : 'rgba(27,122,74,0.85)');
    g.fillRect(x + CW - 84, y + 8, 76, 22);
    g.fillStyle = '#ffffff'; g.font = '600 ' + F(11);
    g.fillText(tag, x + CW - 76, y + 19);

    g.fillStyle = '#25202d'; g.font = '600 ' + F(14); g.textBaseline = 'top';
    g.fillText(`${i + 1} · ${kf.label}`, x + 2, y + CH + 6, CW - 4);
  }

  const fy = HEAD + rows * (CH + LAB_H + PAD) + 8;
  g.fillStyle = maxOver ? '#c9343b' : '#1b7a4a';
  g.font = '600 ' + F(13.5); g.textBaseline = 'top';
  g.fillText(maxOver ? `关键帧关节超限，最多 ${maxOver} 项` : `${kfs.length} 个关键帧均无关节超限`, PAD, fy, W - 2 * PAD);
  return { width: W, height: H, dataUrl: c.toDataURL('image/png') };
}
window.__poseStudio = { ready: false, PS, setOutline: v => window.__setOutline?.(v), get outlineMode() { return window.__toonInfo?.outline || 'hull'; }, body: BODY, switchBody, setInv: v => setInv(!!v), get inv() { return invOn(); }, movingSet: id => [...movingSet(id)], get gizmoAxis() { return gizmo.axis; }, get gizmoTarget() { return gizmo.object === sideProxy ? 'proxy' : gizmo.object?.name; }, sideProxy, wq: id => wq(id).toArray(), get keys() { return keys; }, ...(STATIC_ONLY ? {} : { setKeys(k) { keys = k; recompute(); }, useEdited(v) { setShowEdited(v); } }), bones, exportCode, importCode, loadCode, getState, setState, setJointEuler, jointEuler, select, ...(STATIC_ONLY ? {} : { goFrame }), limbAngles: () => limbAngles(), setCam, get frame() { return curFrame; }, get anim() { return anim; }, get edFrames() { return edFrames; },
  setTool, solveIK, get ikTarget() { return ikTarget; }, setIkEnd, ikBegin, analyze, groundNow, setOrtho, fitView, gpuPick, pinSet(v) { $('pinSel').value = v; $('pinSel').onchange({ target: $('pinSel') }); }, beginEdit, endEdit, pinFix, addNote, addArrow, get notes() { return notes; }, get arrows() { return arrows; }, get jc() { return jc; }, setJc(id, t) { jc[id] = t; renderJc(); refreshUI(); }, renderView, contactSheet, keypoints2D, v5Pose, harkText, assetCode, get ref() { return ref; }, setRef, wp: id => wp(id).toArray(), pinPoint: () => pin ? pinWorld().toArray() : null, get camera() { return camera; }, mirror, switchBaseSync, changeBase, snapDeg: v => { $('snapSel').value = String(v); $('snapSel').onchange({ target: $('snapSel') }); }, applyCamState, camState,
  rom: { ROMJ, get on() { return limitsOn; }, get temp() { return romTemp; }, get pref() { return romPref; }, get prof() { return romProf; }, get ham() { return romHam; }, get table() { return romTable; },
    over: () => romOverList(), check: () => ROMJ.checkPose(poseQ(), romTable), set: (on, user = true) => setLimits(!!on, { user }), setTable: setRomTable, applyLimit, ranges: id => romRanges(id, jointEuler(id)), get frames() { return window.__romFrames || null; } },
  art: { get style() { return artStyle; }, set: setArtStyle, whenReady: () => artPending, modes: AVAILABLE_ART, names: ART_NAMES, catalog: ART_CATALOG },
  scene: { get id() { return liveScene; }, set: setLiveScene, ids: LIVE_SCENE_IDS, names: LIVE_SCENE_NAMES, catalog: LIVE_SCENE_CATALOG },
  hair: {
    get state() { return { ...hairState }; },
    set: setHairStyle,
    styles: HAIR_STYLES, colors: HAIR_COLORS, caps: CAP_COLORS,
    hasCapColor: style => CAP_COLOR_STYLES.has(style),
    capColorLabel,
    get available() { return !!toonCtrl?.setHair; },
  },
  viewOverlay: {
    get gizmo() { return gizmoVisible; }, setGizmo: setGizmoVisible,
    get markers() { return $('tgMarkers')?.classList.contains('on') ?? true; }, setMarkers,
    get clean() { return cleanPreview; }, setClean: setCleanPreview,
    get rig() { return !$('rigFloat')?.hidden; }, setRig: setRigOpen,
  },
  cameraCtrl: {
    pan: panCamera,
    zoom: zoomCamera,
    setPanMode: setCamPanMode,
    get panMode() { return camPanMode; },
    get panActive() { return isPanActive(); },
    setPadOpen: setCamPadOpen,
    get padOpen() { return !$('camPad')?.hidden; },
  },
  face: {
    get expr() { return { ...faceExpr }; },
    set: setFaceExpr,
    setPreset: setFacePreset,
    eyes: FACE_EYES, mouths: FACE_MOUTHS, brows: FACE_BROWS, presets: FACE_PRESETS,
    matchPreset: () => matchFacePreset(faceExpr),
    svg: faceMiniSvg,
    get available() { return !!toonCtrl?.face; },
    snap: (dx, w, h) => toonCtrl?.faceSnap?.(dx, w, h),
  },
  photo: { render: renderPhoto, open: openPhotoStudio, scenes: PHOTO_SCENES, opt: photoOpt, ensureReady: id => getPhotoEngine().ensureStageReady?.(id) ?? Promise.resolve(false) },
  agent: {
    // Online preview reads resolved transforms without seeking or mutating the stage.
    ...(window.__STUDIO_ONLINE__ ? { viewChannels, galleryCover } : {}),
    ...(STATIC_ONLY ? {} : {
      ...(window.__STUDIO_ONLINE__ ? { captureTimeline, restoreTimeline, previewSource: () => anim.static ? _agentSeq :
        { frames:curFrames(), fps:anim.fps } } : {}),
      // Export resolved frames, never the original input (which can contain
      // unrelated metadata) or just the differences against a local animation.
      hubMotion({snapshot=false}={}) {
        if (!anim.static) {
          const frames=curFrames(), fps=anim.fps;
          return { fps, duration:(frames.length-1)/fps, rom:{on:false},
            keyframes:frames.map((fr,i)=>({ t:i/fps,
              pelvisOffset:new V3().fromArray(fr.p).sub(nativePelvisRest).toArray(),
              pose:Object.fromEntries(JOINTS.map(({id})=>{
                const q=new THREE.Quaternion().fromArray(fr.q[id] || [0,0,0,1]).normalize();
                const e=new THREE.Euler().setFromQuaternion(q);
                return [id,[e.x,e.y,e.z].map(v=>r4(v/R))];
              })), scapula03:glideValue(fr.scapula03), hands:{...handPose}, ...fingerState() })) };
        }
        if (!_agentSeq) return null;
        const { fps,duration,holdStartFrames,holdEndFrames,keyframes,sourceTrack,sourceCamera }=_agentSeq;
        return { fps,duration,holdStartFrames,holdEndFrames,rom:keyframes[0].diag.spec.rom,
          ...(snapshot && window.__STUDIO_ONLINE__ ? {solvedVersion:1,
            reports:keyframes.map(({diag})=>({over:diag.rom.over,analysis:diag.analysis}))} : {}),
          ...(sourceTrack ? { cameraTrack:structuredClone(sourceTrack), camera:{state:sourceCamera} } : {}),
          keyframes:keyframes.map(({diag,t,ease,arcY,face,ground})=>{
            const {base,pose,pelvisOffset,scapula03,hands,fingers}=diag.spec;
            return {t,ease,arcY,face,ground,base,pose,pelvisOffset,scapula03,hands,fingers};
          }) };
      },
      sampleTime(t) { agentSampleSequenceTime(t); refreshUI(); invalidateStage(); },
      clearSequence() { _agentSeq=null; },
      loadSequence: window.__STUDIO_ONLINE__ ? loadOnlineSequence : agentLoadSequence,
      ...(!window.__STUDIO_ONLINE__ ? { sampleSequenceFrames: agentSampleSequenceFrames } : {}),
      renderSequenceFrame: agentRenderSequenceFrame,
      renderSequenceStrip: agentRenderSequenceStrip,
    }),
    replaceWorld: spec => agentWorld.load(spec ?? null),
    pause,
    describe: agentDescribe,
    inspect: agentInspect,
    applySpec: agentApplySpec,
    patchSpec: (delta = {}) => agentApplySpec(delta, { reset: false }),
    render: agentRender,
    orbitCamera,
  },
  handShapes,
  support,
  groundContact,
  smplxImport,
  mocapHost: {
    prepareSequence(raw) { return activeChar?.prepareSequence?.(raw); },
    cueSequence(raw,time) { activeChar?.cueSequence?.(raw,time); },
    setPelvisOffset(offV3) { studioOffsetToCharPelvis(offV3, bones.pelvis.position); },
    updateGlide,
    restoreHandPose,
    pushUndo,
    scheduleAnalysis,
    invalidateStage,
    renderFrameNow() {
      const prev = drawingEditPreview;
      drawingEditPreview = fastEdits && !exporting;
      try { drawViewport(); }
      finally { drawingEditPreview = prev; }
    },
    markLiveShadowDirty: full => photoEngine?.markLiveShadowDirty(full),
    setPlayer(p) { mocapPlayer = p; },
    getPlayer: () => mocapPlayer,
  },
  cameraRig,
  character: characterCtrl,
  get wardrobe() { return wardrobe; },
  get tissue() { return tissue; },
  get bodyShape() { return bodyShape; },
  get garmentFit() { return garmentFit; },
  get layerAO() { return layerAO; },
  inspectBody,
  get armContact() { return armContact; },
  get wardrobeError() { return wardrobeError; },
  snap(w, h) { return renderView({ w, h, transparent: false, anno: false, cam: (() => { const c = camera.clone(); if (c.isPerspectiveCamera) { c.aspect = w / h; } c.updateProjectionMatrix(); return c; })() }).canvas.toDataURL('image/png'); } };
// v4r4 手机模式（mobile.js）用的内部接口：只调用现有函数，不改电脑端逻辑
window.__poseStudio.mob = {
  MOBH, THREE, bones, JOINTS, J, IKCH, IK_NAME, markerMat, markerSelMat, helpers, renderer, stage, cvs, orbit, gizmo, sideProxy, ikTarget, handShapes, support, groundContact, smplxImport, cameraRig,
  hair: {
    get state() { return { ...hairState }; },
    set: setHairStyle,
    styles: HAIR_STYLES, colors: HAIR_COLORS, caps: CAP_COLORS,
    hasCapColor: style => CAP_COLOR_STYLES.has(style),
    capColorLabel,
    get available() { return !!toonCtrl?.setHair; },
  },
  viewOverlay: {
    get gizmo() { return gizmoVisible; }, setGizmo: setGizmoVisible,
    get markers() { return $('tgMarkers')?.classList.contains('on') ?? true; }, setMarkers,
    get clean() { return cleanPreview; }, setClean: setCleanPreview,
    get balGroup() { return balGroup; },
  },
  face: {
    get expr() { return { ...faceExpr }; },
    set: setFaceExpr,
    setPreset: setFacePreset,
    eyes: FACE_EYES, mouths: FACE_MOUTHS, brows: FACE_BROWS, presets: FACE_PRESETS,
    matchPreset: () => matchFacePreset(faceExpr),
    svg: faceMiniSvg,
    get available() { return !!toonCtrl?.face; },
  },
  get camera() { return camera; }, get selected() { return selected; }, get tool() { return tool; }, get ikEnd() { return ikEnd; }, get anim() { return anim; },
  get invOn() { return invOn(); }, get invMode() { return invMode; }, get limitsOn() { return limitsOn; },
  get scap03() { return activeCharCaps().scapula03; }, get scapula03() { return activeCharCaps().scapula03; }, scapulaValue, scapulaBegin, applyScapula, scapulaEnd,
  select, setTool, setIkEnd, ikBegin, solveIK, chestBegin, applyChestDelta, chestEnd() { chestSnap = null; }, segOf, wq, wp, setWorldQ, applyLimit, pinFix, jointEuler, beginEdit, endEdit, pause, refreshUI, updateSideTint, tintFlash,
  sideNames, movingSet, invKey, invDragBegin, invApply(D) { if (!invSnap) return; setWorldQ('pelvis', D.clone().multiply(invSnap.Qp0)); invFromPelvis(invSnap); if (multiSupportActive()) pinFix(); }, invEnd() { invSnap = null; },
  gpuPick, fitView, fitCurrent, panCamera, zoomCamera, setOrtho, updateOrthoFrustum, exportCode, loadCode, toast, openModal, dialog, copy, doExport, closeModal, undo, redo, attachGizmo,
  unmark() { for (const j of JOINTS) if (j.marker) j.marker.material = markerMat; },
  axisSet(i, v) { axSet[i]?.set(v); }, axisEnd(i) { axSet[i]?.end(); }, get snapDeg() { return snapDeg; },
};
