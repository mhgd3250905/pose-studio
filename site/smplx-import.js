import * as THREE from 'three';

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const UP = new V3(0, 1, 0);
const RAD = Math.PI / 180;

// Exact 1:1 mapping from SMPL-X 22 body joints to 3D Pose Studio Next 03 skeleton.
export const SMPLX_JOINT_MAP = Object.freeze({
  pelvis: 'pelvis',
  left_hip: 'leftThigh',
  right_hip: 'rightThigh',
  spine1: 'spineLower',
  spine2: 'spineUpper',
  spine3: 'torso',
  left_knee: 'leftShin',
  right_knee: 'rightShin',
  left_ankle: 'leftFoot',
  right_ankle: 'rightFoot',
  left_foot: 'leftToe',
  right_foot: 'rightToe',
  neck: 'neck',
  head: 'head',
  left_collar: 'leftScapula',
  right_collar: 'rightScapula',
  left_shoulder: 'leftUpperArm',
  right_shoulder: 'rightUpperArm',
  left_elbow: 'leftForearm',
  right_elbow: 'rightForearm',
  left_wrist: 'leftHand',
  right_wrist: 'rightHand',
});

const RX180 = new Q4().setFromAxisAngle(new V3(1, 0, 0), Math.PI);

function axisAngleToQuat(rx, ry, rz) {
  const ang = Math.hypot(rx, ry, rz);
  if (ang < 1e-8) return [0, 0, 0, 1];
  const s = Math.sin(ang * 0.5) / ang;
  return [rx * s, ry * s, rz * s, Math.cos(ang * 0.5)];
}

function normQuat(x, y, z, w) {
  const l = Math.hypot(x, y, z, w);
  if (!Number.isFinite(l) || l < 1e-8) return [0, 0, 0, 1];
  return [x / l, y / l, z / l, w / l];
}

function parseRotItem(r, encoding) {
  if (!Array.isArray(r)) return [0, 0, 0, 1];
  if (r.length === 3 || encoding === 'axis_angle_rad') {
    const [rx = 0, ry = 0, rz = 0] = r;
    return axisAngleToQuat(rx, ry, rz);
  }
  if (r.length === 4) {
    if (encoding === 'quat_wxyz') return normQuat(r[1], r[2], r[3], r[0]);
    return normQuat(r[0], r[1], r[2], r[3]);
  }
  return [0, 0, 0, 1];
}

export function looksLikeSmplxJson(text) {
  if (typeof text !== 'string') return false;
  const s = text.trim();
  if (!s.startsWith('{')) return false;
  return s.includes('smplx-motion@') || (s.includes('"frames"') && s.includes('"pelvis"') && s.includes('"left_hip"'));
}

export function parseSmplxMotion(input, fileName = 'SMPL-X') {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!raw || typeof raw !== 'object') throw new Error('无效的 SMPL-X JSON 对象');
  if (raw.format && !/^smplx-motion@1\b/.test(String(raw.format))) {
    throw new Error(`暂不支持的动作格式：${raw.format}`);
  }
  if (!Array.isArray(raw.joints) || !raw.joints.length) throw new Error('SMPL-X JSON 缺少 joints 数组');
  if (!Array.isArray(raw.frames) || !raw.frames.length) throw new Error('SMPL-X JSON 缺少 frames 数组');

  const coord = String(raw.coord || 'y-up-world').toLowerCase();
  const flipCameraY = coord.includes('y-down') || coord === 'camera';
  const encoding = String(raw.rotation || 'quat_xyzw').toLowerCase();
  const fps = Number.isFinite(raw.fps) && raw.fps > 0 ? raw.fps : 30;

  const jointSlots = raw.joints.map((name, idx) => ({
    idx,
    name: String(name),
    studioId: SMPLX_JOINT_MAP[String(name)] || null,
  }));
  const pelvisSlot = jointSlots.find(s => s.studioId === 'pelvis');
  if (!pelvisSlot) throw new Error('SMPL-X joints 中缺少 pelvis 根骨骼');
  const idxOf = smplName => jointSlots.find(s => s.name === smplName)?.idx ?? -1;

  const flipPt = p => flipCameraY ? [p[0], -p[1], -p[2]] : [p[0], p[1], p[2]];

  const frames = raw.frames.map((fr, i) => {
    if (!fr || !Array.isArray(fr.rot) || fr.rot.length < raw.joints.length) {
      throw new Error(`第 ${i} 帧缺少完整的 rot 旋转数组`);
    }
    const q = {};
    for (const slot of jointSlots) {
      if (!slot.studioId) continue;
      let qt = parseRotItem(fr.rot[slot.idx], encoding);
      if (slot.studioId === 'pelvis' && flipCameraY) {
        const tmp = RX180.clone().multiply(new Q4(...qt)).normalize();
        qt = [tmp.x, tmp.y, tmp.z, tmp.w];
      }
      if (slot.studioId === 'leftToe' || slot.studioId === 'rightToe') {
        // Project onto local-X forefoot hinge so it respects Next 03 forefoot anatomy.
        const l = Math.hypot(qt[0], qt[3]) || 1;
        qt = [qt[0] / l, 0, 0, qt[3] / l];
      }
      q[slot.studioId] = qt;
    }

    let pelvisWorld = null;
    let srcMinY = null;
    let j3 = null;
    if (Array.isArray(fr.joints3d) && fr.joints3d.length > pelvisSlot.idx && Array.isArray(fr.joints3d[pelvisSlot.idx])) {
      j3 = fr.joints3d.map(p => (Array.isArray(p) && p.length >= 3 ? flipPt(p) : null));
      pelvisWorld = j3[pelvisSlot.idx];
      let minY = Infinity;
      for (const p of j3) if (p && Number.isFinite(p[1]) && p[1] < minY) minY = p[1];
      if (Number.isFinite(minY)) srcMinY = minY;
    } else if (Array.isArray(fr.transl) && fr.transl.length >= 3) {
      const tr = flipPt(fr.transl);
      // Fallback when joints3d is omitted: canonical SMPL-X pelvis sits ~0.378 m below transl origin.
      pelvisWorld = [tr[0], tr[1] - 0.378, tr[2]];
    } else {
      pelvisWorld = [0, 0.92, 0];
    }

    const fNum = Number.isFinite(fr.f) ? fr.f : i;
    const tSec = Number.isFinite(fr.t) ? fr.t : i / fps;
    return { f: fNum, t: tSec, q, pelvisWorld, srcMinY, airLift: 0, joints3d: j3 };
  });

  // Compute rolling local-minimum floor baseline (±20 frames ≈ 1.3s) to strip GVHMR slow vertical Y-drift
  // during spinning/inverted breaking moves while still preserving genuine brief hops above the local floor.
  const win = Math.min(20, Math.max(4, Math.floor(frames.length / 4)));
  for (let i = 0; i < frames.length; i++) {
    const cur = frames[i].srcMinY;
    if (cur == null) continue;
    let baseY = cur;
    const lo = Math.max(0, i - win), hi = Math.min(frames.length - 1, i + win);
    for (let k = lo; k <= hi; k++) {
      const v = frames[k].srcMinY;
      if (v != null && v < baseY) baseY = v;
    }
    frames[i].airLift = Math.max(0, cur - baseY);
  }

  // Estimate SMPL-X leg length from frame 0 joints3d for scale matching.
  let srcLegLen = null;
  const f0j = frames[0].joints3d;
  if (f0j) {
    const dist = (a, b) => {
      const pa = f0j[a], pb = f0j[b];
      if (!pa || !pb) return null;
      return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    };
    const l1 = dist(idxOf('left_hip'), idxOf('left_knee')), l2 = dist(idxOf('left_knee'), idxOf('left_ankle'));
    const r1 = dist(idxOf('right_hip'), idxOf('right_knee')), r2 = dist(idxOf('right_knee'), idxOf('right_ankle'));
    const legs = [];
    if (l1 != null && l2 != null) legs.push(l1 + l2);
    if (r1 != null && r2 != null) legs.push(r1 + r2);
    if (legs.length) srcLegLen = legs.reduce((a, b) => a + b, 0) / legs.length;
  }

  const smplIdx = {};
  for (const slot of jointSlots) smplIdx[slot.name] = slot.idx;

  const label = String(fileName || 'SMPL-X').replace(/\.json$/i, '');
  return {
    name: label,
    format: raw.format || 'smplx-motion@1',
    coord,
    fps,
    count: frames.length,
    frames,
    smplIdx,
    srcLegLen,
    anchorXZ: [frames[0].pelvisWorld[0], frames[0].pelvisWorld[2]],
  };
}

// Top-down kinematic chains aligned to SMPL-X joints3d directions while preserving axial twist from rot.
const ALIGN_CHAINS = Object.freeze([
  ['spineLower', 'spineUpper', 'spine1', 'spine2', 0.04],
  ['spineUpper', 'torso', 'spine2', 'spine3', 0.03],
  ['torso', 'neck', 'spine3', 'neck', 0.04],
  ['neck', 'head', 'neck', 'head', 0.04],
  ['leftUpperArm', 'leftForearm', 'left_shoulder', 'left_elbow', 0.14],
  ['leftForearm', 'leftHand', 'left_elbow', 'left_wrist', 0.12],
  ['rightUpperArm', 'rightForearm', 'right_shoulder', 'right_elbow', 0.14],
  ['rightForearm', 'rightHand', 'right_elbow', 'right_wrist', 0.12],
  ['leftThigh', 'leftShin', 'left_hip', 'left_knee', 0.20],
  ['leftShin', 'leftFoot', 'left_knee', 'left_ankle', 0.20],
  ['leftFoot', 'leftToe', 'left_ankle', 'left_foot', 0.05],
  ['rightThigh', 'rightShin', 'right_hip', 'right_knee', 0.20],
  ['rightShin', 'rightFoot', 'right_knee', 'right_ankle', 0.20],
  ['rightFoot', 'rightToe', 'right_ankle', 'right_foot', 0.05],
]);

const SKEL_EDGES = Object.freeze([
  ['pelvis', 'spine1', 0], ['spine1', 'spine2', 0], ['spine2', 'spine3', 0], ['spine3', 'neck', 0], ['neck', 'head', 0],
  ['spine3', 'left_collar', 1], ['left_collar', 'left_shoulder', 1], ['left_shoulder', 'left_elbow', 1], ['left_elbow', 'left_wrist', 1],
  ['spine3', 'right_collar', 2], ['right_collar', 'right_shoulder', 2], ['right_shoulder', 'right_elbow', 2], ['right_elbow', 'right_wrist', 2],
  ['pelvis', 'left_hip', 1], ['left_hip', 'left_knee', 1], ['left_knee', 'left_ankle', 1], ['left_ankle', 'left_foot', 1],
  ['pelvis', 'right_hip', 2], ['right_hip', 'right_knee', 2], ['right_knee', 'right_ankle', 2], ['right_ankle', 'right_foot', 2],
]);

export function createSmplxImporter(ctx) {
  const {
    stage, bones, JOINTS, isForefoot, J, sampleBody, preSkinSync,
    applyLimit, pushUndo, pauseMain, refreshUI, scheduleAnalysis,
    invalidateStage, toast, groundContact, onFreezeCommit, isEnglish,
    markLiveShadowDirty, helpers, alignFrontCamera,
  } = ctx;

  const tx = (zh, en) => (isEnglish?.() ? en : zh);

  let clip = null;
  let barOpen = false;
  let frameIdx = 0;
  let lastSyncedFrame = -1;
  let playing = false;
  let scrubbing = false;
  let playCursor = 0;
  let playStartCursor = 0;
  let playStartTs = 0;
  let speed = 1;
  let autoGround = true;
  let inPlace = true;
  let alignJoints3d = true;
  let showSrcSkeleton = false;
  let romClamp = false;
  // GVHMR y-up-world has +Z along camera viewing ray (away from viewer) and +X to screen left,
  // which is exactly Ry(180°) from 3D Pose Studio's +Z camera facing -Z. Align by default!
  let baseYawDeg = 180;
  let yawDeg = 0;
  let scale = 1;
  let groundCache = new Map();
  let poseCache = new Map();

  // Optional 3D source joints3d stick-figure overlay (lives in helpers so exports automatically hide it).
  let skelGroup = null;
  let skelLines = null;
  let skelDots = null;
  function ensureSkelOverlay() {
    if (skelGroup || !helpers) return skelGroup;
    skelGroup = new THREE.Group();
    skelGroup.name = 'smplxSourceSkeleton';
    skelGroup.visible = false;
    const nSeg = SKEL_EDGES.length;
    const posArr = new Float32Array(nSeg * 2 * 3);
    const colArr = new Float32Array(nSeg * 2 * 3);
    const palette = [
      [1.0, 0.84, 0.18], // spine/head: gold
      [0.0, 0.88, 1.0],  // left: cyan
      [1.0, 0.28, 0.42], // right: coral-red
    ];
    for (let i = 0; i < nSeg; i++) {
      const c = palette[SKEL_EDGES[i][2]];
      for (let v = 0; v < 2; v++) {
        const k = (i * 2 + v) * 3;
        colArr[k] = c[0]; colArr[k + 1] = c[1]; colArr[k + 2] = c[2];
      }
    }
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    lGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    const lMat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.92 });
    skelLines = new THREE.LineSegments(lGeo, lMat);
    skelLines.renderOrder = 998;
    skelGroup.add(skelLines);

    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(22 * 3), 3));
    const dMat = new THREE.PointsMaterial({ color: 0xffffff, size: 7, sizeAttenuation: false, depthTest: false, transparent: true, opacity: 0.95 });
    skelDots = new THREE.Points(dGeo, dMat);
    skelDots.renderOrder = 999;
    skelGroup.add(skelDots);

    helpers.add(skelGroup);
    return skelGroup;
  }

  function updateSkelOverlay(fr, qYaw) {
    if (!showSrcSkeleton || !fr?.joints3d || !clip?.smplIdx || !bones.pelvis) {
      if (skelGroup) skelGroup.visible = false;
      return;
    }
    ensureSkelOverlay();
    if (!skelGroup) return;
    const pStudio = bones.pelvis.getWorldPosition(new V3());
    const idx = clip.smplIdx;
    const pSrc = new V3(...fr.joints3d[idx.pelvis]).applyQuaternion(qYaw);
    const toWorld = smplName => {
      const k = idx[smplName];
      if (k == null || !fr.joints3d[k]) return null;
      return new V3(...fr.joints3d[k]).applyQuaternion(qYaw).sub(pSrc).multiplyScalar(scale).add(pStudio);
    };
    const lPos = skelLines.geometry.attributes.position;
    for (let i = 0; i < SKEL_EDGES.length; i++) {
      const a = toWorld(SKEL_EDGES[i][0]), b = toWorld(SKEL_EDGES[i][1]);
      if (a && b) {
        lPos.setXYZ(i * 2, a.x, a.y, a.z);
        lPos.setXYZ(i * 2 + 1, b.x, b.y, b.z);
      } else {
        lPos.setXYZ(i * 2, 0, -99, 0);
        lPos.setXYZ(i * 2 + 1, 0, -99, 0);
      }
    }
    lPos.needsUpdate = true;
    const dPos = skelDots.geometry.attributes.position;
    for (let k = 0; k < 22; k++) {
      const pt = fr.joints3d[k];
      if (pt) {
        const w = new V3(...pt).applyQuaternion(qYaw).sub(pSrc).multiplyScalar(scale).add(pStudio);
        dPos.setXYZ(k, w.x, w.y, w.z);
      } else dPos.setXYZ(k, 0, -99, 0);
    }
    dPos.needsUpdate = true;
    skelGroup.visible = true;
  }

  const _wA = new V3(), _wB = new V3(), _curDir = new V3(), _tgtDir = new V3();
  const _qSwing = new Q4(), _qWorld = new Q4(), _qParWorld = new Q4(), _qId = new Q4();

  function alignPoseToJoints3d(fr, qYaw) {
    if (!alignJoints3d || !fr?.joints3d || !clip?.smplIdx) return;
    const idx = clip.smplIdx;
    bones.pelvis.updateWorldMatrix(true, true);
    for (const [bA, bB, sA, sB, minLen] of ALIGN_CHAINS) {
      const boneA = bones[bA], boneB = bones[bB];
      const iA = idx[sA], iB = idx[sB];
      if (!boneA || !boneB || !boneA.parent || iA == null || iB == null) continue;
      const pA = fr.joints3d[iA], pB = fr.joints3d[iB];
      if (!pA || !pB) continue;
      _tgtDir.set(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]);
      const srcLen = _tgtDir.length();
      if (srcLen < minLen) continue;
      _tgtDir.divideScalar(srcLen).applyQuaternion(qYaw).normalize();

      boneA.getWorldPosition(_wA);
      boneB.getWorldPosition(_wB);
      _curDir.subVectors(_wB, _wA);
      const curLen = _curDir.length();
      if (curLen < 0.02) continue;
      _curDir.divideScalar(curLen);

      const dot = _curDir.dot(_tgtDir);
      if (dot > 0.99998) continue;
      if (dot < -0.999) continue; // avoid singular 180-deg flip
      _qSwing.setFromUnitVectors(_curDir, _tgtDir);
      boneA.getWorldQuaternion(_qWorld);
      boneA.parent.getWorldQuaternion(_qParWorld);
      _qWorld.premultiply(_qSwing).normalize();
      boneA.quaternion.copy(_qParWorld.invert().multiply(_qWorld)).normalize();
      boneA.updateMatrixWorld(true);
    }
  }

  /* ---------- Hidden file input ---------- */
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.hidden = true;
  document.body.append(fileInput);
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      await loadFile(file);
    } catch (e) {
      toast(tx(`SMPL-X 导入失败：${e.message}`, `SMPL-X import failed: ${e.message}`));
    }
  };

  /* ---------- Floating Player & Freeze Extractor Bar ---------- */
  const bar = document.createElement('div');
  bar.className = 'smplx-bar';
  bar.hidden = true;
  bar.innerHTML = `
    <div class="smplx-inner" role="region" aria-label="SMPL-X 动作播放与定格抽取">
      <div class="smplx-row smplx-top">
        <span class="smplx-title"><i class="smplx-pill">SMPL-X</i><b data-sx-name></b><small data-sx-meta></small></span>
        <div class="smplx-opts">
          <button type="button" class="sx-chip on" data-sx-ground title="自动剔除单目动捕竖直漂移并贴合地板，同时保留真实跳跃">贴地</button>
          <button type="button" class="sx-chip on" data-sx-inplace title="人物锁定舞台中心原地演示，不跑出画面（关闭可看真实大位移）">原地</button>
          <button type="button" class="sx-chip" data-sx-skel title="半透明叠加原始 JSON 的 3D 彩线骨架，一键核对还原度">原骨架</button>
          <button type="button" class="sx-chip" data-sx-cam title="把镜头对回原视频正前方平视视角">正视</button>
          <button type="button" class="sx-chip" data-sx-rom title="按当前生理限位柔和收回轻微超限关节">防反折</button>
          <button type="button" class="sx-chip" data-sx-yaw title="绕舞台中心顺时针旋转 90°">转90°</button>
          <button type="button" class="sx-freeze" data-sx-freeze title="把当前这一帧定格成普通姿势继续精修（平掌撑地/换装/拍照）">定格此帧</button>
          <button type="button" class="sx-close" data-sx-close title="收起动作播放条（保留已导入动作，随时可点左下角小胶囊重新打开）" aria-label="收起">✕</button>
        </div>
      </div>
      <div class="smplx-row smplx-ctrl">
        <button type="button" class="sx-btn" data-sx-prev title="上一帧 (←)">◀</button>
        <button type="button" class="sx-btn sx-play" data-sx-play title="按原始帧率播放 / 暂停 (空格)">▶</button>
        <button type="button" class="sx-btn" data-sx-next title="下一帧 (→)">▶|</button>
        <input type="range" class="sx-slider" data-sx-slider min="0" max="0" step="1" value="0" aria-label="动作帧进度">
        <select class="sx-speed" data-sx-speed title="播放速度（1× = 视频原始帧率）">
          <option value="0.25">0.25×</option>
          <option value="0.5">0.5×</option>
          <option value="1" selected>原速</option>
          <option value="1.5">1.5×</option>
        </select>
      </div>
    </div>`;
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  stage.append(bar);

  // 收起/定格后保留已导入动作的悬浮小胶囊，一点即重新打开 SMPL-X 操作栏
  const reopenPill = document.createElement('div');
  reopenPill.className = 'smplx-reopen';
  reopenPill.hidden = true;
  reopenPill.innerHTML = `
    <button type="button" class="sx-reopen-btn" data-sx-reopen title="重新打开已导入的 SMPL-X 动作播放条">
      <i class="smplx-pill">SMPL-X</i>
      <span data-sx-reopen-txt>展开动作条</span>
    </button>
    <button type="button" class="sx-reopen-drop" data-sx-drop title="移除当前已导入动作" aria-label="移除动作">✕</button>`;
  reopenPill.addEventListener('pointerdown', e => e.stopPropagation());
  stage.append(reopenPill);

  const elName = bar.querySelector('[data-sx-name]');
  const elMeta = bar.querySelector('[data-sx-meta]');
  const elGround = bar.querySelector('[data-sx-ground]');
  const elInPlace = bar.querySelector('[data-sx-inplace]');
  const elSkel = bar.querySelector('[data-sx-skel]');
  const elCam = bar.querySelector('[data-sx-cam]');
  const elRom = bar.querySelector('[data-sx-rom]');
  const elYaw = bar.querySelector('[data-sx-yaw]');
  const elFreeze = bar.querySelector('[data-sx-freeze]');
  const elClose = bar.querySelector('[data-sx-close]');
  const elPrev = bar.querySelector('[data-sx-prev]');
  const elPlay = bar.querySelector('[data-sx-play]');
  const elNext = bar.querySelector('[data-sx-next]');
  const elSlider = bar.querySelector('[data-sx-slider]');
  const elSpeed = bar.querySelector('[data-sx-speed]');
  const elReopenBtn = reopenPill.querySelector('[data-sx-reopen]');
  const elReopenTxt = reopenPill.querySelector('[data-sx-reopen-txt]');
  const elDropBtn = reopenPill.querySelector('[data-sx-drop]');

  function syncBarLabels(liveOnly = false) {
    if (liveOnly && clip) {
      if (frameIdx === lastSyncedFrame) return;
      lastSyncedFrame = frameIdx;
      const fr = clip.frames[frameIdx];
      const fpsNum = Math.round(clip.fps || 30);
      elMeta.textContent = `${frameIdx} / ${clip.count - 1} · ${fr.t.toFixed(2)}s · ${fpsNum}fps`;
      if (!scrubbing) elSlider.value = String(frameIdx);
      elReopenTxt.textContent = tx(`展开动作条 (${frameIdx}/${clip.count - 1})`, `Motion bar (${frameIdx}/${clip.count - 1})`);
      return;
    }
    elGround.textContent = tx('贴地', 'Ground');
    elInPlace.textContent = tx('原地', 'In-place');
    elSkel.textContent = tx('原骨架', 'Skeleton');
    elCam.textContent = tx('正视', 'Front');
    elRom.textContent = tx('防反折', 'ROM');
    elYaw.textContent = yawDeg ? `${tx('转', 'Yaw ')}${yawDeg}°` : tx('转90°', 'Turn 90°');
    elFreeze.textContent = tx('定格此帧', 'Freeze frame');
    elGround.classList.toggle('on', autoGround);
    elInPlace.classList.toggle('on', inPlace);
    elSkel.classList.toggle('on', showSrcSkeleton);
    elRom.classList.toggle('on', romClamp);
    elPlay.textContent = playing ? '⏸' : '▶';
    if (clip) {
      lastSyncedFrame = frameIdx;
      const fr = clip.frames[frameIdx];
      const fpsNum = Math.round(clip.fps || 30);
      elName.textContent = clip.name;
      elMeta.textContent = `${frameIdx} / ${clip.count - 1} · ${fr.t.toFixed(2)}s · ${fpsNum}fps`;
      elSlider.max = String(Math.max(0, clip.count - 1));
      if (!scrubbing) elSlider.value = String(frameIdx);
      const opt1 = elSpeed.querySelector('option[value="1"]');
      if (opt1) opt1.textContent = tx(`原速 ${fpsNum}fps`, `1× (${fpsNum}fps)`);
      elReopenTxt.textContent = tx(`展开动作条 (${frameIdx}/${clip.count - 1})`, `Motion bar (${frameIdx}/${clip.count - 1})`);
    } else {
      lastSyncedFrame = -1;
    }
    reopenPill.hidden = !(clip && clip.count > 1 && !barOpen);
  }

  function studioLegLength() {
    if (!bones.pelvis) return 0.82;
    const saved = JOINTS.map(j => bones[j.id].quaternion.clone());
    const savedP = bones.pelvis.position.clone();
    for (const j of JOINTS) bones[j.id].quaternion.identity();
    bones.pelvis.updateWorldMatrix(true, true);
    const wp = id => bones[id].getWorldPosition(new V3());
    const len = bones.leftThigh && bones.leftShin && bones.leftFoot
      ? wp('leftThigh').distanceTo(wp('leftShin')) + wp('leftShin').distanceTo(wp('leftFoot'))
      : 0.82;
    JOINTS.forEach((j, i) => bones[j.id].quaternion.copy(saved[i]));
    bones.pelvis.position.copy(savedP);
    bones.pelvis.updateWorldMatrix(true, true);
    return len;
  }

  // 播放态 0.01ms 极速最低点估算（零 CPU 顶点蒙皮，彻底消除 30fps 播放卡顿）
  const BONE_PAD = Object.freeze({
    pelvis: 0.10, spineLower: 0.09, spineUpper: 0.09, torso: 0.10, neck: 0.07, head: 0.125,
    leftUpperArm: 0.065, rightUpperArm: 0.065, leftForearm: 0.055, rightForearm: 0.055,
    leftHand: 0.078, rightHand: 0.078,
    leftThigh: 0.085, rightThigh: 0.085, leftShin: 0.065, rightShin: 0.065,
    leftFoot: 0.062, rightFoot: 0.062, leftToe: 0.032, rightToe: 0.032,
  });
  const _tmpBoneP = new V3(), _tmpPos = new V3(), _qYawTmp = new Q4(), _qA = new Q4(), _qB = new Q4();

  function fastBoneMinY() {
    let minY = Infinity;
    for (const j of JOINTS) {
      const b = bones[j.id];
      if (!b) continue;
      b.getWorldPosition(_tmpBoneP);
      const y = _tmpBoneP.y - (BONE_PAD[j.id] ?? 0.07);
      if (y < minY) minY = y;
    }
    return Number.isFinite(minY) ? minY : 0;
  }

  // 解析并缓存某一整数帧重定向后的局部四元数与贴地高度，避免每帧重复计算
  function resolvePose(idx, totalYaw, qYaw, exactGround) {
    const key = `${idx}:${totalYaw}:${romClamp ? 1 : 0}:${alignJoints3d ? 1 : 0}`;
    const cached = poseCache.get(key);
    if (cached && (!exactGround || cached.exact)) return cached;

    const fr = clip.frames[idx];
    for (const j of JOINTS) bones[j.id].quaternion.identity();
    for (const [id, qt] of Object.entries(fr.q)) {
      const b = bones[id];
      if (!b || (isForefoot(id) && !J[id])) continue;
      b.quaternion.set(qt[0], qt[1], qt[2], qt[3]).normalize();
      if (id === 'pelvis' && totalYaw) b.quaternion.premultiply(qYaw).normalize();
    }
    for (const [scId, armId] of [['leftScapula', 'leftUpperArm'], ['rightScapula', 'rightUpperArm']]) {
      const scB = bones[scId], armB = bones[armId];
      if (!scB || !armB) continue;
      const qFull = scB.quaternion.clone();
      const qKeep = _qId.clone().slerp(qFull, 0.40).normalize();
      const qRem = qKeep.clone().invert().multiply(qFull).normalize();
      scB.quaternion.copy(qKeep);
      armB.quaternion.premultiply(qRem).normalize();
    }
    alignPoseToJoints3d(fr, qYaw);
    if (romClamp) {
      for (const j of JOINTS) {
        if (j.id !== 'pelvis') applyLimit?.(j.id, { quiet: true });
      }
    }

    const qArr = new Float32Array(JOINTS.length * 4);
    for (let i = 0; i < JOINTS.length; i++) {
      const q = bones[JOINTS[i].id].quaternion;
      qArr[i * 4] = q.x; qArr[i * 4 + 1] = q.y; qArr[i * 4 + 2] = q.z; qArr[i * 4 + 3] = q.w;
    }

    let groundY = fr.pelvisWorld[1] * scale;
    const gKey = `${idx}:${romClamp ? 1 : 0}:${alignJoints3d ? 1 : 0}`;
    if (autoGround) {
      if (groundCache.has(gKey) && (!exactGround || groundCache.get(gKey).exact)) {
        groundY = groundCache.get(gKey).y;
      } else {
        _tmpPos.set(0, groundY, 0);
        bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(_tmpPos));
        bones.pelvis.updateWorldMatrix(true, true);
        let minY;
        if (exactGround) {
          preSkinSync?.();
          const S = sampleBody(false);
          minY = Infinity;
          for (let i = 0; i < S.n; i++) if (S.pos[i * 3 + 1] < minY) minY = S.pos[i * 3 + 1];
          if (!Number.isFinite(minY)) minY = fastBoneMinY();
        } else {
          minY = fastBoneMinY();
        }
        const lift = fr.airLift ?? 0;
        const targetFloorY = lift > 0.14 ? Math.min(0.55, (lift - 0.10) * scale) : 0;
        groundY = groundY + (targetFloorY - minY);
        groundCache.set(gKey, { y: groundY, exact: exactGround });
      }
    }
    const entry = { qArr, groundY, exact: exactGround };
    poseCache.set(key, entry);
    return entry;
  }

  function applyFrame(idx, { livePlay = false, subAlpha = 0 } = {}) {
    if (!clip || !bones.pelvis) return;
    frameIdx = ((Math.floor(idx) % clip.count) + clip.count) % clip.count;
    if (!livePlay) playCursor = frameIdx;
    const fr = clip.frames[frameIdx];
    const totalYaw = (baseYawDeg + yawDeg) % 360;
    _qYawTmp.setFromAxisAngle(UP, totalYaw * RAD);

    const exactGround = !livePlay;
    const p0 = resolvePose(frameIdx, totalYaw, _qYawTmp, exactGround);
    const canBlend = livePlay && subAlpha > 0.02 && subAlpha < 0.98 && (frameIdx + 1) < clip.count;

    if (canBlend) {
      const nextIdx = frameIdx + 1;
      const fr1 = clip.frames[nextIdx];
      const p1 = resolvePose(nextIdx, totalYaw, _qYawTmp, false);
      const a0 = p0.qArr, a1 = p1.qArr;
      for (let i = 0; i < JOINTS.length; i++) {
        const k = i * 4;
        _qA.set(a0[k], a0[k + 1], a0[k + 2], a0[k + 3]);
        _qB.set(a1[k], a1[k + 1], a1[k + 2], a1[k + 3]);
        if (_qA.dot(_qB) < 0) _qB.set(-_qB.x, -_qB.y, -_qB.z, -_qB.w);
        bones[JOINTS[i].id].quaternion.copy(_qA).slerp(_qB, subAlpha).normalize();
      }
      const dx0 = inPlace ? 0 : (fr.pelvisWorld[0] - clip.anchorXZ[0]) * scale;
      const dz0 = inPlace ? 0 : (fr.pelvisWorld[2] - clip.anchorXZ[1]) * scale;
      const dx1 = inPlace ? 0 : (fr1.pelvisWorld[0] - clip.anchorXZ[0]) * scale;
      const dz1 = inPlace ? 0 : (fr1.pelvisWorld[2] - clip.anchorXZ[1]) * scale;
      const y0 = autoGround ? p0.groundY : fr.pelvisWorld[1] * scale;
      const y1 = autoGround ? p1.groundY : fr1.pelvisWorld[1] * scale;
      _tmpPos.set(dx0 + (dx1 - dx0) * subAlpha, y0 + (y1 - y0) * subAlpha, dz0 + (dz1 - dz0) * subAlpha);
    } else {
      const a0 = p0.qArr;
      for (let i = 0; i < JOINTS.length; i++) {
        const k = i * 4;
        bones[JOINTS[i].id].quaternion.set(a0[k], a0[k + 1], a0[k + 2], a0[k + 3]);
      }
      const dx = inPlace ? 0 : (fr.pelvisWorld[0] - clip.anchorXZ[0]) * scale;
      const dz = inPlace ? 0 : (fr.pelvisWorld[2] - clip.anchorXZ[1]) * scale;
      const y = autoGround ? p0.groundY : fr.pelvisWorld[1] * scale;
      _tmpPos.set(dx, y, dz);
    }
    if (totalYaw && !inPlace) _tmpPos.applyQuaternion(_qYawTmp);
    bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(_tmpPos));
    bones.pelvis.updateWorldMatrix(true, true);

    updateSkelOverlay(fr, _qYawTmp);
    syncBarLabels(livePlay);
    if (livePlay) {
      markLiveShadowDirty?.(false);
      invalidateStage();
    } else {
      refreshUI();
      scheduleAnalysis(true);
      groundContact?.updateOverlay({ sync: false });
      invalidateStage();
    }
  }

  function setPlaying(on) {
    playing = !!on && !!clip && clip.count > 1;
    if (playing) {
      pauseMain?.();
      playCursor = frameIdx;
      playStartCursor = frameIdx;
      playStartTs = 0;
    } else {
      playStartTs = 0;
      if (clip) applyFrame(frameIdx, { livePlay: false });
      else { refreshUI(); scheduleAnalysis(true); }
    }
    syncBarLabels();
    invalidateStage();
  }

  function tick(ts) {
    if (!playing || !clip || scrubbing) return;
    if (!playStartTs) {
      playStartTs = ts;
      playStartCursor = playCursor;
      return;
    }
    const elapsedSec = Math.max(0, (ts - playStartTs) / 1000);
    playCursor = (playStartCursor + elapsedSec * clip.fps * speed) % clip.count;
    const baseIdx = Math.floor(playCursor);
    const alpha = playCursor - baseIdx;
    applyFrame(baseIdx, { livePlay: true, subAlpha: alpha });
  }

  function loadData(input, name = 'SMPL-X', { autoPlay = true } = {}) {
    const parsed = parseSmplxMotion(input, name);
    pauseMain?.();
    groundContact?.exitFocus({ restoreCamera: false });
    pushUndo();
    const sLeg = studioLegLength();
    scale = parsed.srcLegLen && parsed.srcLegLen > 0.35 ? THREE.MathUtils.clamp(sLeg / parsed.srcLegLen, 0.75, 1.35) : 1;
    clip = parsed;
    frameIdx = 0;
    playCursor = 0;
    scrubbing = false;
    yawDeg = 0;
    groundCache = new Map();
    poseCache = new Map();

    if (parsed.count === 1) {
      barOpen = false;
      applyFrame(0, { livePlay: false });
      clip = null;
      if (skelGroup) skelGroup.visible = false;
      bar.hidden = true;
      reopenPill.hidden = true;
      stage.classList.remove('smplx-active');
      toast(tx(
        `已导入 SMPL-X 单帧定格「${parsed.name}」· 可用「平掌撑地」精修`,
        `Imported SMPL-X pose "${parsed.name}" · refine with Plant Flat`,
      ));
      return { clip: parsed, singleFrame: true, scale };
    }

    barOpen = true;
    applyFrame(0, { livePlay: false });
    alignFrontCamera?.();
    bar.hidden = false;
    reopenPill.hidden = true;
    stage.classList.add('smplx-active');
    setPlaying(autoPlay);
    toast(tx(
      `已载入「${parsed.name}」（${parsed.count} 帧 · 原速 ${Math.round(parsed.fps)}fps），收起后可随时点左下角胶囊重新打开`,
      `Loaded "${parsed.name}" (${parsed.count} frames · ${Math.round(parsed.fps)}fps)`,
    ));
    return { clip: parsed, singleFrame: false, scale };
  }

  async function loadFile(file, opts = {}) {
    const text = await file.text();
    return loadData(text, file.name, opts);
  }

  function reopen({ play = false } = {}) {
    if (!clip || clip.count <= 1) return false;
    barOpen = true;
    bar.hidden = false;
    reopenPill.hidden = true;
    stage.classList.add('smplx-active');
    applyFrame(frameIdx, { livePlay: false });
    if (play) setPlaying(true);
    syncBarLabels();
    invalidateStage();
    return true;
  }

  function freezeCurrentFrame() {
    if (!clip) return null;
    const frozenFrame = frameIdx;
    const frozenName = clip.name;
    scrubbing = false;
    setPlaying(false);
    applyFrame(frozenFrame, { livePlay: false });
    barOpen = false;
    if (skelGroup) skelGroup.visible = false;
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    syncBarLabels();
    onFreezeCommit?.({ name: frozenName, frame: frozenFrame });
    toast(tx(
      `已定格第 ${frozenFrame} 帧 · 点左下角 SMPL-X 胶囊可随时回到原动作选其它帧`,
      `Frozen frame ${frozenFrame} · reopen the SMPL-X pill anytime to pick another frame`,
    ));
    return { name: frozenName, frame: frozenFrame };
  }

  function close({ silent = false, discard = false } = {}) {
    if (!clip) return false;
    scrubbing = false;
    setPlaying(false);
    barOpen = false;
    if (discard) {
      clip = null;
      groundCache.clear();
      poseCache.clear();
    }
    if (skelGroup) skelGroup.visible = false;
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    syncBarLabels();
    refreshUI();
    scheduleAnalysis(true);
    if (!silent) {
      toast(discard
        ? tx('已移除导入的 SMPL-X 动作（当前画面姿态保留）', 'Removed SMPL-X clip (current pose kept)')
        : tx('已收起动作播放条，点左下角 SMPL-X 胶囊可随时重新打开', 'Minimized motion bar · click the SMPL-X pill to reopen anytime'));
    }
    return true;
  }

  /* ---------- Bar Events ---------- */
  elPrev.onclick = () => { setPlaying(false); applyFrame(frameIdx - 1); };
  elNext.onclick = () => { setPlaying(false); applyFrame(frameIdx + 1); };
  elPlay.onclick = () => setPlaying(!playing);
  const startScrub = () => {
    scrubbing = true;
    if (playing) {
      playing = false;
      playStartTs = 0;
      elPlay.textContent = '▶';
    }
  };
  const endScrub = () => {
    if (!scrubbing) return;
    scrubbing = false;
    if (clip) applyFrame(frameIdx, { livePlay: false });
  };
  elSlider.addEventListener('pointerdown', startScrub);
  elSlider.addEventListener('input', () => {
    const target = Number(elSlider.value);
    if (playing) {
      playing = false;
      playStartTs = 0;
      elPlay.textContent = '▶';
    }
    scrubbing = true;
    applyFrame(target, { livePlay: true });
    if (clip) playCursor = frameIdx;
  });
  elSlider.addEventListener('change', () => {
    const target = Number(elSlider.value);
    scrubbing = false;
    if (playing) {
      playing = false;
      playStartTs = 0;
      elPlay.textContent = '▶';
    }
    applyFrame(target, { livePlay: false });
  });
  window.addEventListener('pointerup', endScrub);
  window.addEventListener('pointercancel', endScrub);
  elSpeed.onchange = () => {
    speed = Number(elSpeed.value) || 1;
    if (playing) { playStartCursor = playCursor; playStartTs = 0; }
  };
  elGround.onclick = () => {
    autoGround = !autoGround;
    groundCache.clear();
    poseCache.clear();
    applyFrame(frameIdx);
  };
  elInPlace.onclick = () => {
    inPlace = !inPlace;
    applyFrame(frameIdx);
  };
  elSkel.onclick = () => {
    showSrcSkeleton = !showSrcSkeleton;
    applyFrame(frameIdx);
  };
  elCam.onclick = () => {
    alignFrontCamera?.();
    toast(tx('已切回原视频正前方平视视角', 'Aligned camera to front video view'));
  };
  elRom.onclick = () => {
    romClamp = !romClamp;
    groundCache.clear();
    poseCache.clear();
    applyFrame(frameIdx);
  };
  elYaw.onclick = () => {
    yawDeg = (yawDeg + 90) % 360;
    applyFrame(frameIdx);
  };
  elFreeze.onclick = () => freezeCurrentFrame();
  elClose.onclick = () => close({ discard: false });
  elReopenBtn.onclick = () => reopen();
  elDropBtn.onclick = () => close({ discard: true });

  return {
    get active() { return !!clip && barOpen; },
    get hasClip() { return !!clip; },
    get playing() { return playing; },
    get scrubbing() { return scrubbing; },
    get frame() { return frameIdx; },
    get clip() { return clip; },
    get autoGround() { return autoGround; },
    get inPlace() { return inPlace; },
    get alignJoints3d() { return alignJoints3d; },
    get showSrcSkeleton() { return showSrcSkeleton; },
    get romClamp() { return romClamp; },
    get yawDeg() { return yawDeg; },
    pickFile: () => fileInput.click(),
    loadData,
    loadFile,
    applyFrame,
    setPlaying,
    reopen,
    setAutoGround(v) { autoGround = !!v; groundCache.clear(); poseCache.clear(); if (clip) applyFrame(frameIdx); },
    setInPlace(v) { inPlace = !!v; if (clip) applyFrame(frameIdx); },
    setAlignJoints3d(v) { alignJoints3d = !!v; groundCache.clear(); poseCache.clear(); if (clip) applyFrame(frameIdx); },
    setShowSrcSkeleton(v) { showSrcSkeleton = !!v; if (clip) applyFrame(frameIdx); },
    setRomClamp(v) { romClamp = !!v; groundCache.clear(); poseCache.clear(); if (clip) applyFrame(frameIdx); },
    setYaw(deg) { yawDeg = ((deg % 360) + 360) % 360; if (clip) applyFrame(frameIdx); },
    freezeCurrentFrame,
    onCharacterChanged() {
      groundCache.clear();
      poseCache.clear();
      if (!clip) return;
      const sLeg = studioLegLength();
      scale = clip.srcLegLen && clip.srcLegLen > 0.35 ? THREE.MathUtils.clamp(sLeg / clip.srcLegLen, 0.75, 1.35) : 1;
      if (barOpen) applyFrame(frameIdx, { livePlay: false });
    },
    close,
    tick,
  };
}
