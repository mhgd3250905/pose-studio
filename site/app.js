import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { TransformControls } from 'three/addons/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';

// 2026-11-15 v3r5 定稿：默认入口 = 新形象（v3r3 模型 + 日漫 toon + 双腿伸直托马斯 + 刺猬头）。旧 r17 用 ?model=r17。
{ const q = new URLSearchParams(location.search); if (!q.has('model')) { q.set('model', 'v3r3'); if (!q.has('skin')) q.set('skin', 'toon'); if (!q.has('anim')) q.set('anim', 'flare-arm8legs'); if (!q.has('hair')) q.set('hair', 'spiky'); history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } }
const __M = () => { const m = new URLSearchParams(location.search).get('model') || ''; return m === 'r17' ? '' : m; };
const MODEL_ID = (new URLSearchParams(location.search).get('model') || '').startsWith('v3') ? 'v3-armfix-r2' : 'r17-real2';
const CODE_PREFIX = 'PS1.';
// 日漫三渲二皮肤：仅 ?model=v3&skin=toon 时启用（其他情况完全不加载 toon.js）
const TOON = (new URLSearchParams(location.search).get('model') || '').startsWith('v3') && new URLSearchParams(location.search).get('skin') === 'toon';
const D = THREE.MathUtils.RAD2DEG, R = THREE.MathUtils.DEG2RAD;

/* ---------- 关节定义 ----------
 * 模型面朝 +Z，+X 为模型左侧，Y 向上，单位米。
 * 所有骨骼静止（T 字站姿）时局部旋转为单位四元数，所以下面的角度 = 相对静止姿势的旋转。
 * lim 为左侧（或中轴）骨骼的欧拉角 XYZ 范围（度）；右侧自动镜像（Y、Z 取反）。 */
const JOINTS = [
  { g: '躯干', id: 'pelvis', name: '骨盆（整体）', lim: null, ax: ['前后倾', '左右转', '侧倾'] },
  { g: '躯干', id: 'spineLower', name: '腰椎', lim: [[-30, 50], [-30, 30], [-25, 25]], ax: ['前屈(+)/后伸', '扭转', '侧屈'] },
  { g: '躯干', id: 'spineUpper', name: '胸椎下段', lim: [[-20, 35], [-30, 30], [-20, 20]], ax: ['前屈(+)/后伸', '扭转', '侧屈'] },
  { g: '躯干', id: 'torso', name: '胸廓', lim: [[-20, 30], [-25, 25], [-20, 20]], ax: ['前屈(+)/后伸', '扭转', '侧屈'] },
  { g: '躯干', id: 'neck', name: '颈', lim: [[-45, 50], [-60, 60], [-35, 35]], ax: ['低头(+)/仰头', '转头', '侧歪'] },
  { g: '躯干', id: 'head', name: '头', lim: [[-30, 30], [-30, 30], [-20, 20]], ax: ['点头(+)/仰', '转动', '侧歪'] },
  { g: '左臂', id: 'leftScapula', name: '左锁骨/肩胛', lim: [[-15, 15], [-25, 20], [-15, 30]], ax: ['旋转', '前伸(-)/后缩', '耸肩(+)/下沉'] },
  { g: '左臂', id: 'leftUpperArm', name: '左肩', lim: [[-90, 90], [-135, 50], [-100, 100]], ax: ['内外旋', '前屈(-)/后伸', '上举(+)/放下(-)'] },
  { g: '左臂', id: 'leftForearm', name: '左肘', lim: [[-90, 90], [-150, 0], [-10, 10]], ax: ['旋前/旋后', '屈肘(-)', '侧偏'] },
  { g: '左臂', id: 'leftHand', name: '左腕/手', lim: [[-25, 25], [-35, 30], [-75, 75]], ax: ['扭转', '桡/尺偏', '屈/伸'] },
  { g: '右臂', id: 'rightScapula', name: '右锁骨/肩胛', mirror: 'leftScapula' },
  { g: '右臂', id: 'rightUpperArm', name: '右肩', mirror: 'leftUpperArm' },
  { g: '右臂', id: 'rightForearm', name: '右肘', mirror: 'leftForearm' },
  { g: '右臂', id: 'rightHand', name: '右腕/手', mirror: 'leftHand' },
  { g: '左腿', id: 'leftThigh', name: '左髋', lim: [[-125, 30], [-40, 45], [-30, 50]], ax: ['屈髋(-)/后伸', '内外旋', '外展(+)/内收'] },
  { g: '左腿', id: 'leftShin', name: '左膝', lim: [[0, 150], [-10, 10], [-5, 5]], ax: ['屈膝(+)', '旋转', '内外翻'] },
  { g: '左腿', id: 'leftFoot', name: '左踝', lim: [[-25, 50], [-30, 30], [-25, 25]], ax: ['背屈(-)/跖屈(+)', '内外旋', '内外翻'] },
  { g: '右腿', id: 'rightThigh', name: '右髋', mirror: 'leftThigh' },
  { g: '右腿', id: 'rightShin', name: '右膝', mirror: 'leftShin' },
  { g: '右腿', id: 'rightFoot', name: '右踝', mirror: 'leftFoot' },
];
const J = Object.fromEntries(JOINTS.map(j => [j.id, j]));
const flipSign = t => t.replace(/\(\+\)/g, '(#)').replace(/\(-\)/g, '(+)').replace(/\(#\)/g, '(-)');
for (const j of JOINTS) if (j.mirror) { const s = J[j.mirror]; j.ax = s.ax.map((t, i) => i === 0 ? t : flipSign(t)); j.lim = s.lim.map((r, i) => i === 0 ? r : [-r[1], -r[0]]); }
const otherSide = id => id.startsWith('left') ? 'right' + id.slice(4) : id.startsWith('right') ? 'left' + id.slice(5) : null;

// 层级（模型原始骨骼是平铺的，这里重建父子关系，世界变换不变）
const PARENT = {
  spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftPatella: 'leftShin', leftFoot: 'leftShin',
  rightThigh: 'pelvis', rightShin: 'rightThigh', rightPatella: 'rightShin', rightFoot: 'rightShin',
};
// 原模型里这些骨骼的枢轴不在解剖位置（脊柱两节在原点、肩胛与肩重合），重设枢轴并同步修正绑定逆矩阵
const PIVOT_FIX = {
  spineLower: [0, 1.00, -0.01], spineUpper: [0, 1.14, -0.02], torso: [0, 1.28, -0.02],
  leftScapula: [0.05, 1.36, -0.03], rightScapula: [-0.05, 1.36, -0.03],
};
const TIP = { head: [0, 0.2, 0], leftHand: [0.09, 0, 0], rightHand: [-0.09, 0, 0], leftFoot: [0, -0.04, 0.12], rightFoot: [0, -0.04, 0.12] };
const CHILD = { pelvis: 'spineLower', spineLower: 'spineUpper', spineUpper: 'torso', torso: 'neck', neck: 'head', leftScapula: 'leftUpperArm', rightScapula: 'rightUpperArm', leftUpperArm: 'leftForearm', rightUpperArm: 'rightForearm', leftForearm: 'leftHand', rightForearm: 'rightHand', leftThigh: 'leftShin', rightThigh: 'rightShin', leftShin: 'leftFoot', rightShin: 'rightFoot' };

/* ---------- 场景 ---------- */
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
Object.assign(labelRenderer.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' });
stage.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9ecf1);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
camera.position.set(0, 1.05, 3.6);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 4, 3); scene.add(sun);
const rim = new THREE.DirectionalLight(0xffffff, 0.6); rim.position.set(-3, 2, -3); scene.add(rim);
const grid = new THREE.GridHelper(4, 20, 0x8a93a3, 0xc3c8d2); scene.add(grid);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfe3ea, transparent: true, opacity: .5 }));
floor.position.y = -0.001; scene.add(floor);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.95, 0); orbit.enableDamping = true; orbit.update();
const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.setMode('rotate'); gizmo.setSpace('local'); gizmo.setSize(0.8);
scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; if (e.value) { pause(); pushUndo(); } else refreshUI(); });
gizmo.addEventListener('objectChange', () => { if (selected) { applyLimit(selected); } refreshUI(true); });

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage); resize();

/* ---------- 状态 ---------- */
const bones = {};          // id -> Bone
let pelvisRest = new THREE.Vector3();
let selected = null;
let limitsOn = true;
let noteMode = false;
const notes = [];          // {bone, p:Vector3(local), text, obj}
const undoStack = [], redoStack = [];
const markers = new THREE.Group(); scene.add(markers);
const markerMat = new THREE.MeshBasicMaterial({ color: 0x2f6bff, depthTest: false, transparent: true, opacity: .85 });
const markerSelMat = new THREE.MeshBasicMaterial({ color: 0xff8a00, depthTest: false });
const markerGeo = new THREE.SphereGeometry(0.018, 12, 8);
let skinned = [];
/* 动画（托马斯全旋）：anim = flare.json；curFrame = 当前基准帧（null = T 字站姿自由摆）；
 * base = 当前基准姿势（T 姿或某一帧），「已改动」「复位」都相对它 */
let anim = null, curFrame = null, playing = false, playT = 0, lastTs = 0;
const base = { q: {}, p: new THREE.Vector3() };
const MODEL = __M().replace(/[^a-z0-9-]/g, '');
const ANIM_FILE = (new URLSearchParams(location.search).get('anim') || 'flare').replace(/[^a-z0-9-]/g, '');
const animP = (MODEL ? fetch('./anim/' + ANIM_FILE + '-' + MODEL + '.json').then(r => r.ok ? r : fetch('./anim/' + ANIM_FILE + '.json')) : fetch('./anim/' + ANIM_FILE + '.json')).then(r => r.ok ? r.json() : null).then(j => { anim = j; return j; }).catch(() => null);

/* ---------- 加载模型 ---------- */
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
loader.load(MODEL ? './model/coach-' + MODEL + '.glb' : './model/coach.glb', async gltf => {
  const root = gltf.scene; scene.add(root); root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) { skinned.push(o); o.frustumCulled = false; }
  });
  // 1) 修正枢轴：移动骨骼并补偿绑定逆矩阵，使静止网格不变
  if (!MODEL) for (const [id, p] of Object.entries(PIVOT_FIX)) {
    const b = bones[id]; if (!b) continue;
    const W = b.matrixWorld.clone();
    const parentInv = b.parent.matrixWorld.clone().invert();
    b.position.copy(new THREE.Vector3(...p).applyMatrix4(parentInv)); b.updateMatrixWorld(true);
    const comp = b.matrixWorld.clone().invert().multiply(W);
    for (const m of skinned) { const i = m.skeleton.bones.indexOf(b); if (i >= 0) m.skeleton.boneInverses[i].premultiply(comp); }
  }
  // 2) 重建层级（attach 保持世界变换）
  for (const [c, p] of Object.entries(PARENT)) if (bones[c] && bones[p]) bones[p].attach(bones[c]);
  root.updateMatrixWorld(true);
  for (const b of Object.values(bones)) b.quaternion.identity(); // 静止姿势局部旋转均为单位
  let toon = null;
  if (TOON) { try { const { applyToon } = await import((new URLSearchParams(location.search).get('model') === 'v3r3') ? './toon-r5.js' : './toon.js'); toon = applyToon({ scene, root, bones, skinned, grid, floor, renderer, camera }); if (toon.hairReady) { try { await toon.hairReady; } catch (e) { console.error('hair failed', e); } } window.__toonInfo = { counts: toon.counts, prims: toon.prims, faceFix: toon.faceFix, face: toon.face, outlines: toon.outlines, hair: toon.hair, outfit: toon.outfit, hairInfo: toon.hairInfo, toonN: toon.toonN }; } catch (e) { console.error('toon skin failed', e); } }
  pelvisRest.copy(bones.pelvis.position);
  for (const j of JOINTS) {
    j.restQ = bones[j.id].quaternion.clone();
    const m = new THREE.Mesh(markerGeo, markerMat); m.renderOrder = 999; m.userData.joint = j.id;
    bones[j.id].add(m); j.marker = m;
  }
  setBaseRest();
  await animP; buildTimeline();
  // v3r7：日漫特效（仅 toon 模式；?fx=0 不加载）
  if (toon && anim && new URLSearchParams(location.search).get('fx') !== '0') { try { const { applyFx } = await import('./fx.js'); window.__fxInfo = applyFx({ scene, root, bones, skinned, renderer, anim, getFrame: () => curFrame, getFrames: () => curFrames(), jointIds: JOINTS.map(j => j.id) }); } catch (e) { console.error('fx failed', e); } }
  document.getElementById('loading').remove();
  buildJointList();
  select('leftForearm');
  if (location.hash.startsWith('#p=')) { try { importCode(decodeURIComponent(location.hash.slice(3)), false); toast('已从链接恢复姿势'); } catch (e) { toast('链接里的分享码无法解析'); } }
  window.__poseStudio = { ready: true, get keys() { return keys; }, setKeys(k) { keys = k; recompute(); }, useEdited(v) { setShowEdited(v); }, bones, exportCode, importCode, getState, setJointEuler, select, goFrame, limbAngles, setCam, get frame() { return curFrame; }, ...(toon ? { faceSnap(dx, w, h) { const mv = JOINTS.map(j => j.marker.visible); const r = toon.faceSnap(dx, w, h, hide => { JOINTS.forEach((j, i) => j.marker.visible = hide ? false : mv[i]); gizmo.getHelper().visible = !hide; }); resize(); return r; } } : {}), get anim() { return anim; }, get edFrames() { return edFrames; },
    snap(w, h) { /* 测试用：按指定尺寸离屏渲染当前画面 */ const ow = renderer.domElement.width, oh = renderer.domElement.height, pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const mv = JOINTS.map(j => j.marker.visible); JOINTS.forEach(j => j.marker.visible = false); gizmo.getHelper().visible = false; grid.visible = false; renderer.render(scene, camera); const u = renderer.domElement.toDataURL('image/png'); JOINTS.forEach((j, i) => j.marker.visible = mv[i]); gizmo.getHelper().visible = true; grid.visible = true; renderer.setPixelRatio(pr); resize(); return u; } };
}, undefined, err => { document.getElementById('loading').textContent = '模型加载失败：' + err.message; });

/* ---------- 限位 ---------- */
const _e = new THREE.Euler();
function applyLimit(id) {
  const j = J[id]; if (!limitsOn || !j?.lim) return;
  const b = bones[id]; _e.setFromQuaternion(b.quaternion, 'XYZ');
  const v = [_e.x * D, _e.y * D, _e.z * D].map((a, i) => THREE.MathUtils.clamp(a, j.lim[i][0], j.lim[i][1]));
  b.quaternion.setFromEuler(_e.set(v[0] * R, v[1] * R, v[2] * R, 'XYZ'));
}
function jointEuler(id) { _e.setFromQuaternion(bones[id].quaternion, 'XYZ'); return [_e.x * D, _e.y * D, _e.z * D]; }
function setJointEuler(id, deg) { bones[id].quaternion.setFromEuler(new THREE.Euler(deg[0] * R, deg[1] * R, deg[2] * R, 'XYZ')); applyLimit(id); }
const isMoved = id => bones[id].quaternion.angleTo(base.q[id] || new THREE.Quaternion()) > 1e-3 || (id === 'pelvis' && bones.pelvis.position.distanceTo(base.p) > 1e-4);
function setBaseRest() { for (const j of JOINTS) base.q[j.id] = new THREE.Quaternion(); base.p.copy(pelvisRest); }
function setBaseFrame(f) { const fr = curFrames()[f]; for (const j of JOINTS) base.q[j.id] = new THREE.Quaternion().fromArray(fr.q[j.id] || [0, 0, 0, 1]).normalize(); base.p.fromArray(fr.p); }
function applyBase() { for (const j of JOINTS) bones[j.id].quaternion.copy(base.q[j.id]); bones.pelvis.position.copy(base.p); }
const anyEdited = () => JOINTS.some(j => isMoved(j.id));

/* ---------- 撤销/重做 ---------- */
function getState() {
  return {
    q: Object.fromEntries(JOINTS.map(j => [j.id, bones[j.id].quaternion.toArray()])),
    p: bones.pelvis.position.toArray(), f: curFrame,
    n: notes.map(n => ({ b: n.bone, p: n.p.toArray(), t: n.text })),
  };
}
function setState(s) {
  if (anim && s.f != null) { curFrame = s.f; setBaseFrame(s.f); } else { curFrame = null; setBaseRest(); }
  updateTimeline();
  for (const [id, q] of Object.entries(s.q)) if (bones[id]) bones[id].quaternion.fromArray(q);
  bones.pelvis.position.fromArray(s.p);
  clearNotes(); for (const n of s.n || []) addNote(n.b, new THREE.Vector3(...n.p), n.t);
  refreshUI();
}
function pushUndo() { undoStack.push(JSON.stringify(getState())); if (undoStack.length > 200) undoStack.shift(); redoStack.length = 0; updateUndoBtns(); }
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(getState())); setState(JSON.parse(undoStack.pop())); updateUndoBtns(); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(getState())); setState(JSON.parse(redoStack.pop())); updateUndoBtns(); }
function updateUndoBtns() { $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; }

/* ---------- UI ---------- */
function $(id) { return document.getElementById(id); }
function buildJointList() {
  const box = $('jointList'); box.innerHTML = ''; let g = '';
  for (const j of JOINTS) {
    if (j.g !== g) { g = j.g; const d = document.createElement('div'); d.className = 'grp'; d.textContent = g; box.appendChild(d); }
    const b = document.createElement('button'); b.textContent = j.name; b.dataset.id = j.id; b.title = j.id;
    b.onclick = () => select(j.id); box.appendChild(b); j.btn = b;
  }
}
function select(id) {
  selected = id; gizmo.attach(bones[id]);
  if (gizmo.mode === 'translate' && id !== 'pelvis') setMode('rotate');
  for (const j of JOINTS) j.marker.material = j.id === id ? markerSelMat : markerMat;
  buildSliders(); refreshUI();
}
function buildSliders() {
  const j = J[selected]; $('selName').textContent = j.name;
  $('axisHint').textContent = j.lim ? '' : '骨盆整体：旋转整个身体；用「平移」或下方滑块移动位置。';
  const box = $('sliders'); box.innerHTML = '';
  ['X', 'Y', 'Z'].forEach((a, i) => {
    const row = document.createElement('div'); row.className = 'sl ax-' + a.toLowerCase();
    row.innerHTML = `<label><b>${a}</b>${j.ax[i]}</label><input type="range" step="0.5"><input type="number" step="1">`;
    const [rng, num] = row.querySelectorAll('input'); let editing = false;
    const set = v => { if (!editing) { pause(); pushUndo(); editing = true; } const e = jointEuler(selected); e[i] = +v; setJointEuler(selected, e); refreshUI(true); };
    rng.addEventListener('input', () => set(rng.value)); rng.addEventListener('change', () => { editing = false; refreshUI(); });
    num.addEventListener('change', () => { set(num.value); editing = false; refreshUI(); });
    box.appendChild(row); row._i = i;
  });
  const mb = $('moveBox'); mb.hidden = selected !== 'pelvis';
  if (selected === 'pelvis') {
    const mbox = $('moveSliders'); mbox.innerHTML = '';
    ['X 左右', 'Y 上下', 'Z 前后'].forEach((lab, i) => {
      const row = document.createElement('div'); row.className = 'sl ax-' + 'xyz'[i];
      row.innerHTML = `<label><b>${lab[0]}</b>${lab.slice(2)}</label><input type="range" min="-100" max="100" step="0.5"><input type="number" step="1">`;
      const [rng, num] = row.querySelectorAll('input'); let editing = false;
      const set = v => { if (!editing) { pause(); pushUndo(); editing = true; } bones.pelvis.position.setComponent(i, base.p.getComponent(i) + v / 100); refreshUI(true); };
      rng.addEventListener('input', () => set(+rng.value)); rng.addEventListener('change', () => { editing = false; });
      num.addEventListener('change', () => { set(+num.value); editing = false; });
      mbox.appendChild(row);
    });
  }
}
function refreshUI(live) {
  if (!selected) return;
  const j = J[selected], e = jointEuler(selected);
  $('sliders').querySelectorAll('.sl').forEach((row, i) => {
    const [rng, num] = row.querySelectorAll('input');
    const lim = (limitsOn && j.lim) ? j.lim[i] : [-180, 180];
    rng.min = lim[0]; rng.max = lim[1]; rng.value = e[i].toFixed(1);
    if (document.activeElement !== num) num.value = e[i].toFixed(1);
  });
  if (selected === 'pelvis') $('moveSliders').querySelectorAll('.sl').forEach((row, i) => {
    const [rng, num] = row.querySelectorAll('input'); const v = (bones.pelvis.position.getComponent(i) - base.p.getComponent(i)) * 100;
    rng.value = v.toFixed(1); if (document.activeElement !== num) num.value = v.toFixed(1);
  });
  updateInfo();
  if (!live) for (const jj of JOINTS) { jj.btn.classList.toggle('sel', jj.id === selected); jj.btn.classList.toggle('moved', isMoved(jj.id)); }
  else j.btn.classList.toggle('moved', isMoved(selected));
}
function setMode(m) {
  if (m === 'translate' && selected !== 'pelvis') select('pelvis');
  gizmo.setMode(m); gizmo.setSpace(m === 'translate' ? 'world' : 'local');
  $('modeRot').classList.toggle('on', m === 'rotate'); $('modeMove').classList.toggle('on', m === 'translate');
}
$('modeRot').onclick = () => setMode('rotate');
$('modeMove').onclick = () => setMode('translate');
$('undo').onclick = undo; $('redo').onclick = redo; updateUndoBtns();
$('resetOne').onclick = () => { if (!selected) return; pushUndo(); bones[selected].quaternion.copy(base.q[selected]); if (selected === 'pelvis') bones.pelvis.position.copy(base.p); refreshUI(); updateTimeline(); };
$('resetAll').onclick = () => { pushUndo(); applyBase(); refreshUI(); updateTimeline(); toast(curFrame == null ? '已全部复位' : `已复位到第 ${curFrame} 帧原样`); };
$('limitToggle').onchange = e => {
  limitsOn = e.target.checked;
  if (limitsOn) { pushUndo(); for (const j of JOINTS) applyLimit(j.id); }
  refreshUI(); toast(limitsOn ? '解剖学限位：开（已把超限关节收回范围内）' : '解剖学限位：关（可自由摆出错误姿势）');
};
$('markerToggle').onchange = e => { for (const j of JOINTS) j.marker.visible = e.target.checked; };
function mirror(mode) {
  pushUndo();
  const m = q => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
  const snap = Object.fromEntries(JOINTS.map(j => [j.id, bones[j.id].quaternion.clone()]));
  for (const j of JOINTS) {
    const o = otherSide(j.id);
    if (mode === 'all') bones[j.id].quaternion.copy(m(snap[o || j.id]));
    else if (o && j.id.startsWith(mode === 'LR' ? 'right' : 'left')) bones[j.id].quaternion.copy(m(snap[o]));
  }
  if (mode === 'all') { const p = bones.pelvis.position; p.x = 2 * pelvisRest.x - p.x; for (const n of notes) { const o = otherSide(n.bone); n.p.x = -n.p.x; if (o) moveNote(n, o); } }
  refreshUI(); toast(mode === 'LR' ? '已把左侧姿势镜像到右侧' : mode === 'RL' ? '已把右侧姿势镜像到左侧' : '已左右互换');
}
$('mirrorLR').onclick = () => mirror('LR'); $('mirrorRL').onclick = () => mirror('RL'); $('mirrorAll').onclick = () => mirror('all');

/* 视角 */
const VIEWS = { front: [0, 1.05, 3.6], side: [3.6, 1.05, 0], back: [0, 1.05, -3.6], top: [0, 4.6, 0.01] };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
function setView(v) {
  if (v === 'video') { if (anim) setCam(anim.cams.v0); return; }
  const inAnim = anim && curFrame != null, t = inAnim ? new THREE.Vector3(...anim.cams.v0.t) : new THREE.Vector3(0, v === 'top' ? 0.6 : 0.95, 0);
  orbit.target.copy(t); camera.position.copy(t).add(new THREE.Vector3(...VIEWS[v]).sub(new THREE.Vector3(0, 0.95, 0)).multiplyScalar(inAnim ? 1.3 : 1)); orbit.update();
}
function setCam(c) { camera.position.fromArray(c.p); orbit.target.fromArray(c.t);
  if (camera.aspect < 1) camera.position.sub(orbit.target).multiplyScalar(Math.min(1.8, 1 / camera.aspect)).add(orbit.target); // 竖屏拉远，保证左右不被裁
  if (c.f) { camera.fov = c.f; camera.updateProjectionMatrix(); } orbit.update(); }

/* ---------- 点选 / 备注 ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downXY = null;
renderer.domElement.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5 || gizmo.dragging) return;
  if (gizmo.axis && !noteMode) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (!noteMode && $('markerToggle').checked) {
    const hm = ray.intersectObjects(JOINTS.map(j => j.marker), false);
    if (hm.length) { select(hm[0].object.userData.joint); return; }
  }
  for (const m of skinned) m.computeBoundingSphere();
  const hits = ray.intersectObjects(skinned, false);
  if (!hits.length) return;
  const pt = hits[0].point, id = nearestJoint(pt);
  if (noteMode) {
    openModal('添加备注', `位置挂在「${J[id].name}」上，会跟着关节一起动。`, '', '例如：这里肘应该微弯', text => {
      text = text.trim(); if (!text) return;
      pushUndo(); addNote(id, bones[id].worldToLocal(pt.clone()), text); setNoteMode(false);
    });
  } else select(id);
});
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _l = new THREE.Line3(), _c = new THREE.Vector3();
function nearestJoint(pt) {
  let best = null, bd = 1e9;
  for (const j of JOINTS) {
    bones[j.id].getWorldPosition(_a);
    if (CHILD[j.id]) bones[CHILD[j.id]].getWorldPosition(_b); else _b.copy(new THREE.Vector3(...TIP[j.id])).applyMatrix4(bones[j.id].matrixWorld);
    _l.set(_a, _b); _l.closestPointToPoint(pt, true, _c);
    let d = _c.distanceTo(pt); if (j.id.includes('Scapula') || j.id === 'pelvis') d += 0.03; // 优先选主关节
    if (d < bd) { bd = d; best = j.id; }
  }
  return best;
}
function addNote(bone, p, text) {
  const el = document.createElement('div'); el.className = 'note-label';
  const obj = new CSS2DObject(el); obj.position.copy(p); bones[bone].add(obj);
  const dot = new THREE.Mesh(noteDotGeo, noteDotMat); dot.renderOrder = 998; dot.position.copy(p); bones[bone].add(dot);
  notes.push({ bone, p, text, obj, el, dot }); renderNotes();
}
const noteDotGeo = new THREE.SphereGeometry(0.012, 10, 8), noteDotMat = new THREE.MeshBasicMaterial({ color: 0xe0a800, depthTest: false });
function moveNote(n, bone) { bones[bone].add(n.obj); bones[bone].add(n.dot); n.bone = bone; n.obj.position.copy(n.p); n.dot.position.copy(n.p); }
function dropNote(n) { n.obj.removeFromParent(); n.dot.removeFromParent(); n.el.remove(); }
function clearNotes() { for (const n of notes) dropNote(n); notes.length = 0; renderNotes(); }
function renderNotes() {
  const ol = $('noteList'); ol.innerHTML = '';
  notes.forEach((n, i) => {
    n.obj.position.copy(n.p); n.dot.position.copy(n.p);
    n.el.innerHTML = `<i>${i + 1}</i>`; n.el.append(n.text);
    const li = document.createElement('li'); li.append(`${n.text} `);
    const s = document.createElement('span'); s.className = 'muted small'; s.textContent = `（${J[n.bone]?.name || n.bone}）`; li.append(s);
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '删除';
    del.onclick = () => { pushUndo(); dropNote(n); notes.splice(i, 1); renderNotes(); };
    li.append(del); ol.appendChild(li);
  });
  if (!notes.length) ol.innerHTML = '<span class="muted small">暂无备注</span>';
}
function setNoteMode(on) { noteMode = on; $('noteMode').classList.toggle('on', on); $('hint').textContent = on ? '备注模式：在模型上点一下要标注的位置' : '点关节圆点或身体部位选中关节；拖动彩色圆环旋转；拖空白处转视角'; }
$('noteMode').onclick = () => setNoteMode(!noteMode);

/* ---------- 分享码 ----------
 * PS1.<lz-string compressToEncodedURIComponent(JSON)>
 * JSON = { v:1, m:模型ID, lim:0|1, q:{骨骼名:[x,y,z,w]}（仅非静止的关节，4位小数）, p:[dx,dy,dz]（骨盆相对静止位移，米，4位）,
 *          c:{p:[相机位置], t:[注视点], f:视场角}, n:[{b:骨骼名, p:[骨骼局部坐标], t:文字}] } */
const r4 = x => Math.round(x * 1e4) / 1e4;
function exportCode() {
  const q = {};
  for (const j of JOINTS) { const b = bones[j.id]; if (b.quaternion.angleTo(new THREE.Quaternion()) > 1e-4) q[j.id] = b.quaternion.toArray().map(r4); }
  const d = bones.pelvis.position.clone().sub(pelvisRest);
  const o = { v: 1, m: MODEL_ID, ...(curFrame != null ? { a: anim.id, b: ANIM_NAME, f: curFrame } : {}), lim: limitsOn ? 1 : 0, q, p: d.toArray().map(r4), c: { p: camera.position.toArray().map(r4), t: orbit.target.toArray().map(r4), f: camera.fov }, n: notes.map(n => ({ b: n.bone, p: n.p.toArray().map(r4), t: n.text })) };
  return CODE_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(o));
}
function importCode(code, undoable = true) {
  code = code.trim().replace(/^.*#p=/, '').replace(/\s+/g, '');
  try { code = decodeURIComponent(code); } catch (e) { }
  if (!code.startsWith(CODE_PREFIX)) throw new Error('不是有效的分享码（应以 PS1. 开头）');
  const json = LZString.decompressFromEncodedURIComponent(code.slice(CODE_PREFIX.length));
  if (!json) throw new Error('分享码解压失败');
  const o = JSON.parse(json); if (o.v !== 1) throw new Error('不支持的分享码版本');
  if (undoable) pushUndo();
  limitsOn = !!o.lim; $('limitToggle').checked = limitsOn;
  pause();
  if (o.f != null) { if (!anim) throw new Error('动画数据未加载，无法定位第 ' + o.f + ' 帧'); curFrame = Math.max(0, Math.min(anim.count - 1, o.f | 0)); setBaseFrame(curFrame); }
  else { curFrame = null; setBaseRest(); }
  updateTimeline();
  for (const j of JOINTS) bones[j.id].quaternion.identity();
  for (const [id, q] of Object.entries(o.q || {})) if (bones[id]) bones[id].quaternion.fromArray(q).normalize();
  bones.pelvis.position.copy(pelvisRest).add(new THREE.Vector3(...(o.p || [0, 0, 0])));
  if (o.c) { camera.position.fromArray(o.c.p); orbit.target.fromArray(o.c.t); if (o.c.f) { camera.fov = o.c.f; camera.updateProjectionMatrix(); } orbit.update(); }
  clearNotes(); for (const n of o.n || []) if (bones[n.b]) addNote(n.b, new THREE.Vector3(...n.p), n.t);
  refreshUI();
  return o;
}
$('shareBtn').onclick = async () => {
  const code = exportCode();
  const link = location.origin + location.pathname + location.search + '#p=' + code; // 2026-11-15 v3r6b：链接保留 ?model/hair/outfit 等参数
  openModal('分享码', `${curFrame != null ? `托马斯全旋第 ${curFrame} 帧${anyEdited() ? '（含你的改动）' : '（未改动）'}。` : ''}把这串文字整段发给 Hark 即可（${code.length} 个字符）。也可以复制带姿势的链接，打开就能看到同一个姿势。`, code, '', null, [['复制链接', () => copy(link, '已复制链接')]]);
  copy(code, '分享码已复制');
};
$('importBtn').onclick = () => openModal('导入分享码', '粘贴以 PS1. 开头的分享码（或带 #p= 的链接）。', '', 'PS1.…', text => {
  try { importCode(text); toast('姿势已恢复'); return true; } catch (e) { $('modalMsg').textContent = e.message; return false; }
});
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { const t = $('modalText'); t.focus(); t.select(); try { document.execCommand('copy'); toast(msg); } catch (_) { toast('请手动选中复制'); } }
}

/* 截图：WebGL 画面 + 备注文字 */
$('pngBtn').onclick = () => {
  renderer.render(scene, camera);
  const src = renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const k = src.width / src.clientWidth; g.font = `${13 * k}px sans-serif`; g.textBaseline = 'middle';
  notes.forEach((n, i) => {
    const v = n.obj.getWorldPosition(new THREE.Vector3()).project(camera);
    const x = (v.x + 1) / 2 * src.width + 10 * k, y = (1 - v.y) / 2 * src.height, t = `${i + 1} ${n.text}`, w = g.measureText(t).width + 12 * k;
    g.fillStyle = '#fff8d6'; g.strokeStyle = '#e8c547'; g.fillRect(x, y - 11 * k, w, 22 * k); g.strokeRect(x, y - 11 * k, w, 22 * k);
    g.fillStyle = '#3b2f00'; g.fillText(t, x + 6 * k, y);
  });
  const a = document.createElement('a'); a.download = `pose-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`; a.href = c.toDataURL('image/png'); a.click();
};

/* 弹窗 */
let modalCb = null;
function openModal(title, desc, text, placeholder, cb, extra = []) {
  $('modalTitle').textContent = title; $('modalDesc').textContent = desc; $('modalMsg').textContent = '';
  const t = $('modalText'); t.value = text; t.placeholder = placeholder || ''; t.readOnly = !cb;
  t.rows = cb && !text && title === '添加备注' ? 2 : 5;
  modalCb = cb; $('modalOk').textContent = cb ? '确定' : '复制分享码'; $('modalCancel').textContent = cb ? '取消' : '关闭';
  document.querySelectorAll('.modal-extra').forEach(b => b.remove());
  for (const [lab, fn] of extra) { const b = document.createElement('button'); b.className = 'modal-extra'; b.textContent = lab; b.onclick = fn; $('modalCancel').before(b); }
  $('modal').hidden = false; setTimeout(() => { t.focus(); if (!cb) t.select(); }, 30);
}
$('modalCancel').onclick = () => { $('modal').hidden = true; };
$('modalOk').onclick = () => {
  if (!modalCb) { copy($('modalText').value, '分享码已复制'); return; }
  if (modalCb($('modalText').value) !== false) $('modal').hidden = true;
};

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800); }

/* 键盘 */
addEventListener('keydown', e => {
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (anim && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (anim && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (anim && e.key === ' ' && !['BUTTON', 'SELECT'].includes(e.target.tagName)) { e.preventDefault(); togglePlay(); }
  else if (e.key === 'Escape') { setNoteMode(false); $('modal').hidden = true; }
});

/* 渲染循环 */
renderer.setAnimationLoop(ts => { tickPlay(ts); orbit.update(); renderer.render(scene, camera); labelRenderer.render(scene, camera); });

/* ---------- 动画时间轴 ---------- */
const _p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function angAt(a, b, c) { bones[a].getWorldPosition(_p[0]); bones[b].getWorldPosition(_p[1]); bones[c].getWorldPosition(_p[2]); return _p[0].sub(_p[1]).angleTo(_p[2].sub(_p[1])) * D; }
function limbAngles() {
  bones.pelvis.updateWorldMatrix(true, true);
  return { leftElbow: angAt('leftUpperArm', 'leftForearm', 'leftHand'), rightElbow: angAt('rightUpperArm', 'rightForearm', 'rightHand'),
    leftKnee: angAt('leftThigh', 'leftShin', 'leftFoot'), rightKnee: angAt('rightThigh', 'rightShin', 'rightFoot') };
}
function buildTimeline() {
  if (!anim) { $('timeline').hidden = true; return; }
  $('tlSlider').max = anim.count - 1;
  const row = $('phaseRow');
  for (const ph of anim.phases) {
    const b = document.createElement('button'); b.textContent = `${ph.n}·${ph.f}`; b.dataset.f = ph.f;
    b.onclick = () => { pause(); goFrame(ph.f); }; row.appendChild(b);
  }
  $('tlSlider').addEventListener('input', () => { pause(); goFrame(+$('tlSlider').value, { scrub: true }); });
  $('tlSlider').addEventListener('change', () => { scrubUndo = false; });
  $('tlPrev').onclick = () => step(-1); $('tlNext').onclick = () => step(1);
  $('tlPlay').onclick = togglePlay;
  $('tlExit').onclick = () => { pause(); if (curFrame == null) return; pushUndo(); curFrame = null; setBaseRest(); applyBase(); setView('front'); refreshUI(); updateTimeline(); toast('已回到 T 字站姿（可撤销）'); };
  buildKeyUI();
  updateTimeline();
}
let scrubUndo = false, limitsAutoOff = false;
function goFrame(f, { scrub = false, play = false } = {}) {
  if (!anim) return;
  f = ((f % anim.count) + anim.count) % anim.count;
  const entering = curFrame == null;
  if (!play && !(scrub && scrubUndo)) { pushUndo(); if (scrub) scrubUndo = true; }
  if (!play && !entering && curFrame !== f && anyEdited() && $('kfAuto')?.checked) saveKey(true);
  const edited = !play && anyEdited();
  curFrame = f; setBaseFrame(f); applyBase();
  if (entering) {
    setCam(anim.cams.v0);
    if (limitsOn && !limitsAutoOff) { limitsOn = false; $('limitToggle').checked = false; limitsAutoOff = true; toast('已进入托马斯动画；为保持与视频一致，已关闭限位（需要可再打开）'); }
  } else if (edited && !scrub) toast(`已跳到第 ${f} 帧（之前的改动可用「撤销」找回）`);
  refreshUI(); updateTimeline();
}
function step(d) { pause(); goFrame((curFrame ?? -1) + d + (curFrame == null && d < 0 ? 1 : 0)); }
function togglePlay() { if (playing) pause(); else { if (curFrame != null && anyEdited() && $('kfAuto')?.checked) saveKey(true); if (curFrame == null) goFrame(0); else pushUndo(); playing = true; playT = curFrame; lastTs = 0; $('tlPlay').textContent = '⏸'; } }
function pause() { if (!playing) return; playing = false; $('tlPlay').textContent = '▶'; refreshUI(); updateTimeline(); }
function tickPlay(ts) {
  if (!playing || !anim) return;
  if (lastTs) { playT += (ts - lastTs) / 1000 * anim.fps * +$('tlSpeed').value; }
  lastTs = ts;
  const f = Math.floor(playT) % anim.count;
  if (f !== curFrame) { curFrame = f; setBaseFrame(f); applyBase(); updateTimeline(); updateInfo(); }
}
function updateTimeline() {
  if (!anim) return;
  $('tlSlider').value = curFrame ?? 0;
  $('tlFrame').textContent = curFrame == null ? 'T 姿' : `${curFrame} / ${anim.count - 1}`;
  $('tlExit').disabled = curFrame == null;
  $('phaseRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.f === curFrame));
  updateKeyUI();
  updateInfo();
}
function updateInfo() {
  const el = $('tlInfo'); if (!el || !bones.pelvis) return;
  const A = limbAngles(), r = x => Math.round(x);
  let h = `当前 左肘 <b>${r(A.leftElbow)}°</b> 右肘 <b>${r(A.rightElbow)}°</b> 左膝 <b>${r(A.leftKnee)}°</b> 右膝 <b>${r(A.rightKnee)}°</b>`;
  if (anim && curFrame != null) {
    const fr = anim.frames[curFrame], L = fr.lock; const kf = keys[curFrame];
    const sup = L[0] && L[1] ? '双手撑地' : L[0] ? '左手撑地' : L[1] ? '右手撑地' : '腾空';
    const ph = anim.phases.filter(p => p.f === curFrame).map(p => p.n).join('、');
    h = `第 <b>${curFrame}</b> 帧${kf ? ' <span class="kfTag">◆关键帧</span>' : ''} · ${sup}${ph ? ' · ' + ph : ''}<br>` + h + `（视频：${r(fr.a[0])}/${r(fr.a[1])}/${r(fr.a[2])}/${r(fr.a[3])}）`;
    if (!playing) { const ed = JOINTS.filter(j => isMoved(j.id)).map(j => j.name); if (ed.length) h += `<br><span class="edit">已改：${ed.join('、')}</span>`; }
  }
  el.innerHTML = h;
}


/* ---------- 关键帧编辑（逐帧改、保存、看修改版动画） ----------
 * keys = { 帧号: { q: {骨骼: [x,y,z,w]}（只存与原版该帧不同的关节，绝对局部四元数）, p?: [x,y,z] 骨盆世界位置 } }
 * 修改版 = 原版 + 每个关节的「改动量」随时间插值：改动量 d = inv(原版) * 关键帧；
 * 同一关节两个关键帧间距 ≤ 连接帧数 → 两者之间平滑插值；否则每个关键帧前后各 R 帧渐入渐出回到原版。 */
const ANIM_NAME = (new URLSearchParams(location.search).get('anim') || 'flare').replace(/[^a-z0-9-]/g, '');
const KEY_STORE = 'ps-keys-' + ANIM_NAME + (__M() ? '-' + __M().replace(/[^a-z0-9-]/g, '') : '');
const PROJ_PREFIX = 'PSK1.';
let keys = {}, edFrames = null, showEdited = true, blendR = 8, linkGap = 24;
const CLEAN = new URLSearchParams(location.search).get('clean') === '1';
if (!CLEAN) try { const s = JSON.parse(localStorage.getItem(KEY_STORE) || 'null'); if (s) { keys = s.k || {}; blendR = s.R || 8; linkGap = s.G || 24; } } catch (e) { }
function curFrames() { return (showEdited && edFrames) ? edFrames : anim.frames; }
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const ssm = t => t * t * (3 - 2 * t);
function recompute() {
  if (!anim) return;
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  if (!kfs.length) { edFrames = null; return; }
  const F = anim.frames, N = anim.count;
  const out = F.map(fr => ({ ...fr, q: { ...fr.q }, p: fr.p.slice() }));
  const chans = [...JOINTS.map(j => j.id), '__p'];
  for (const ch of chans) {
    const ks = kfs.filter(f => ch === '__p' ? keys[f].p : keys[f].q?.[ch]);
    if (!ks.length) continue;
    const dAt = f => { if (ch === '__p') return new THREE.Vector3().fromArray(keys[f].p).sub(new THREE.Vector3().fromArray(F[f].p));
      return new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().invert().multiply(new THREE.Quaternion().fromArray(keys[f].q[ch]).normalize()); };
    const D0 = ks.map(dAt);
    const zero = () => ch === '__p' ? new THREE.Vector3() : new THREE.Quaternion();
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
      if (ch === '__p') out[f].p = new THREE.Vector3().fromArray(F[f].p).add(d).toArray();
      else out[f].q[ch] = new THREE.Quaternion().fromArray(F[f].q[ch] || [0, 0, 0, 1]).normalize().multiply(d).toArray();
    }
  }
  edFrames = out;
}
function persist() { if (CLEAN) return; try { localStorage.setItem(KEY_STORE, JSON.stringify({ k: keys, R: blendR, G: linkGap, t: Date.now() })); } catch (e) { toast('浏览器不允许本地保存，记得导出工程码'); } }
function keysChanged(msg) { recompute(); persist(); if (curFrame != null && !playing) { setBaseFrame(curFrame); } updateKeyUI(); refreshUI(); if (msg) toast(msg); }
function saveKey(auto) {
  if (!anim || curFrame == null) { toast('先在时间轴上选一帧'); return; }
  pause();
  const o = anim.frames[curFrame], k = { q: {} };
  for (const j of JOINTS) {
    const cur = bones[j.id].quaternion, oq = _q1.fromArray(o.q[j.id] || [0, 0, 0, 1]).normalize();
    if (cur.angleTo(oq) > 0.3 * R) k.q[j.id] = cur.toArray().map(r4);
  }
  if (bones.pelvis.position.distanceTo(new THREE.Vector3().fromArray(o.p)) > 1e-3) k.p = bones.pelvis.position.toArray().map(r4);
  if (!Object.keys(k.q).length && !k.p) { if (keys[curFrame]) { delete keys[curFrame]; keysChanged(`第 ${curFrame} 帧和原版一样，已移除关键帧`); } else toast('这一帧和原版一样，没有可保存的改动'); return; }
  keys[curFrame] = k; showEdited = true;
  const names = Object.keys(k.q).map(id => J[id].name).concat(k.p ? ['骨盆位置'] : []);
  keysChanged(`${auto ? '离开前自动' : '已'}保存第 ${curFrame} 帧关键帧（${names.join('、')}）`);
}
function delKey() {
  if (curFrame == null || !keys[curFrame]) { toast('这一帧不是关键帧'); return; }
  if (!confirm(`删除第 ${curFrame} 帧的关键帧？`)) return;
  delete keys[curFrame]; keysChanged(`已删除第 ${curFrame} 帧关键帧`);
}
function setShowEdited(v) { showEdited = v; if (curFrame != null) { setBaseFrame(curFrame); if (!playing) applyBase(); } updateKeyUI(); refreshUI(); }
function exportProject() { return PROJ_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, m: MODEL_ID, a: anim.id, b: ANIM_NAME, R: blendR, G: linkGap, k: keys })); }
function importProject(code) {
  code = code.trim().replace(/\s+/g, '');
  if (code.startsWith(CODE_PREFIX)) { // 单帧分享码：直接存成关键帧
    const o = importCode(code); if (o.f == null) throw new Error('这个分享码不带帧号，不能当关键帧'); saveKey(); return '已把分享码存为第 ' + o.f + ' 帧关键帧';
  }
  if (!code.startsWith(PROJ_PREFIX)) throw new Error('应以 PSK1.（工程码）或 PS1.（单帧分享码）开头');
  const o = JSON.parse(LZString.decompressFromEncodedURIComponent(code.slice(PROJ_PREFIX.length)) || 'null');
  if (!o || o.v !== 1 || !o.k) throw new Error('工程码无法解析');
  keys = o.k; blendR = o.R || 8; linkGap = o.G || 24; $('kfR').value = blendR; $('kfG').value = linkGap; showEdited = true;
  keysChanged(); return `已导入 ${Object.keys(keys).length} 个关键帧`;
}
function buildKeyUI() {
  if (ANIM_NAME !== 'flare') { const lab = $('phaseRow').querySelector('.lab'); lab.textContent = '托马斯全旋（底版：' + (ANIM_NAME === 'flare-arm1' ? '第一版手臂' : ANIM_NAME) + '）· 关键阶段：'; }
  const tl = $('timeline'), row = document.createElement('div'); row.className = 'kf-row'; row.id = 'kfRow';
  row.innerHTML = `<span class="seg"><button id="kfOrig">${ANIM_NAME === 'flare' ? '原版' : '底版'}</button><button id="kfEd">修改版</button></span>
    <button id="kfSave" class="primary">◆ 存为关键帧</button><button id="kfDel">删除本帧关键帧</button><label class="small" title="改了某一帧后直接切到别的帧，也会自动存成关键帧"><input type="checkbox" id="kfAuto" checked> 切帧自动保存</label>
    <label class="small">过渡 <select id="kfR"><option>4</option><option>8</option><option>12</option><option>20</option><option>30</option></select> 帧</label>
    <label class="small" title="同一关节两个关键帧相距不超过这个帧数时，中间连成一条平滑轨迹">连接 ≤<select id="kfG"><option>12</option><option>24</option><option>40</option><option>80</option></select> 帧</label>
    <button id="kfExport">导出工程码</button><button id="kfImport">导入</button><button id="kfClear">清空</button>`;
  const marks = document.createElement('div'); marks.id = 'kfMarks';
  const chips = document.createElement('div'); chips.id = 'kfChips';
  const sl = $('tlSlider'), wrap = document.createElement('span'); wrap.className = 'sl-wrap'; sl.before(wrap); wrap.append(sl, marks); tl.insertBefore(row, $('tlInfo')); tl.insertBefore(chips, $('tlInfo'));
  $('kfR').value = blendR; $('kfG').value = linkGap;
  $('kfOrig').onclick = () => setShowEdited(false); $('kfEd').onclick = () => setShowEdited(true);
  $('kfSave').onclick = saveKey; $('kfDel').onclick = delKey;
  $('kfR').onchange = e => { blendR = +e.target.value; keysChanged('过渡帧数：' + blendR); };
  $('kfG').onchange = e => { linkGap = +e.target.value; keysChanged('连接帧数：' + linkGap); };
  $('kfExport').onclick = () => { if (!Object.keys(keys).length) { toast('还没有关键帧'); return; } const c = exportProject(); openModal('工程码', `共 ${Object.keys(keys).length} 个关键帧（过渡 ${blendR} 帧、连接 ≤${linkGap} 帧）。整段发给 Hark，我就能按你的修改版出视频、烘焙资产。`, c, '', null); copy(c, '工程码已复制'); };
  $('kfImport').onclick = () => openModal('导入', '粘贴 PSK1. 开头的工程码（会替换当前全部关键帧），或 PS1. 开头的单帧分享码（存为那一帧的关键帧）。', '', 'PSK1.… 或 PS1.…', t => { try { toast(importProject(t)); return true; } catch (e) { $('modalMsg').textContent = e.message; return false; } });
  $('kfClear').onclick = () => { if (!Object.keys(keys).length) return; if (!confirm('清空全部关键帧？建议先导出工程码备份。')) return; keys = {}; keysChanged('已清空关键帧'); };
  addEventListener('keydown', e => { if (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && !['range', 'checkbox'].includes(e.target.type))) return; if (e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); saveKey(); } });
  recompute(); if (curFrame != null) setBaseFrame(curFrame); updateKeyUI();
  if (!CLEAN && !localStorage.getItem(KEY_STORE)) (ANIM_NAME === 'flare' ? fetch('./anim/flare-keys-seed.json') : Promise.resolve({ ok: false })).then(r => r.ok ? r.json() : null).then(s => { if (s && !Object.keys(keys).length) { keys = s.k; keysChanged(`已载入你标的 ${Object.keys(keys).length} 个关键帧（${Object.keys(keys).join('、')} 帧）`); } }).catch(() => { });
}
function updateKeyUI() {
  if (!$('kfRow')) return;
  const kfs = Object.keys(keys).map(Number).sort((a, b) => a - b);
  $('kfOrig').classList.toggle('on', !showEdited); $('kfEd').classList.toggle('on', showEdited);
  $('kfDel').disabled = curFrame == null || !keys[curFrame];
  const m = $('kfMarks'); m.innerHTML = '';
  for (const f of kfs) { const s = document.createElement('i'); s.style.left = (f / (anim.count - 1) * 100) + '%'; s.title = '关键帧 ' + f; if (f === curFrame) s.className = 'on'; m.appendChild(s); }
  const c = $('kfChips'); c.innerHTML = kfs.length ? '<span class="lab">关键帧：</span>' : '<span class="lab">还没有关键帧：选一帧 → 摆姿势 → 点「◆ 存为关键帧」（快捷键 K）。改动自动保存在本浏览器。</span>';
  for (const f of kfs) { const b = document.createElement('button'); b.textContent = f; b.title = Object.keys(keys[f].q || {}).map(id => J[id].name).join('、'); if (f === curFrame) b.className = 'on'; b.onclick = () => { pause(); if (!showEdited) setShowEdited(true); goFrame(f); }; c.appendChild(b); }
}
