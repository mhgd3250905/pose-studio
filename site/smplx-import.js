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
    return { f: fNum, t: tSec, q, pelvisWorld, srcMinY, joints3d: j3 };
  });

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

  const label = String(fileName || 'SMPL-X').replace(/\.json$/i, '');
  return {
    name: label,
    format: raw.format || 'smplx-motion@1',
    coord,
    fps,
    count: frames.length,
    frames,
    srcLegLen,
    anchorXZ: [frames[0].pelvisWorld[0], frames[0].pelvisWorld[2]],
  };
}

export function createSmplxImporter(ctx) {
  const {
    stage, bones, JOINTS, isForefoot, J, sampleBody, preSkinSync,
    applyLimit, pushUndo, pauseMain, refreshUI, scheduleAnalysis,
    invalidateStage, toast, groundContact, onFreezeCommit, isEnglish,
    markLiveShadowDirty,
  } = ctx;

  const tx = (zh, en) => (isEnglish?.() ? en : zh);

  let clip = null;
  let frameIdx = 0;
  let playing = false;
  let playCursor = 0;
  let lastTick = 0;
  let speed = 1;
  let autoGround = true;
  let romClamp = false;
  // GVHMR y-up-world has +Z along camera viewing ray (away from viewer) and +X to screen left,
  // which is exactly Ry(180°) from 3D Pose Studio's +Z camera facing -Z. Align by default!
  let baseYawDeg = 180;
  let yawDeg = 0;
  let scale = 1;
  let groundCache = new Map();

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
          <button type="button" class="sx-chip on" data-sx-ground title="按源动作近地状态自动补偿臂/腿比例差，消除倒立浮空">贴地</button>
          <button type="button" class="sx-chip" data-sx-rom title="按当前生理限位柔和收回轻微超限关节">防反折</button>
          <button type="button" class="sx-chip" data-sx-yaw title="绕舞台中心顺时针旋转 90°（点两次即面向镜头 180°）">转90°</button>
          <button type="button" class="sx-freeze" data-sx-freeze title="把当前这一帧定格成普通姿势继续精修（平掌撑地/换装/拍照）">定格此帧</button>
          <button type="button" class="sx-close" data-sx-close title="关闭动作播放条（保留当前画面姿态，可 Ctrl+Z 撤销）" aria-label="关闭">✕</button>
        </div>
      </div>
      <div class="smplx-row smplx-ctrl">
        <button type="button" class="sx-btn" data-sx-prev title="上一帧 (←)">◀</button>
        <button type="button" class="sx-btn sx-play" data-sx-play title="播放 / 暂停 (空格)">▶</button>
        <button type="button" class="sx-btn" data-sx-next title="下一帧 (→)">▶|</button>
        <input type="range" class="sx-slider" data-sx-slider min="0" max="0" step="1" value="0" aria-label="动作帧进度">
        <select class="sx-speed" data-sx-speed title="播放倍速">
          <option value="0.25">0.25×</option>
          <option value="0.5">0.5×</option>
          <option value="1" selected>1×</option>
        </select>
      </div>
    </div>`;
  stage.append(bar);

  const elName = bar.querySelector('[data-sx-name]');
  const elMeta = bar.querySelector('[data-sx-meta]');
  const elGround = bar.querySelector('[data-sx-ground]');
  const elRom = bar.querySelector('[data-sx-rom]');
  const elYaw = bar.querySelector('[data-sx-yaw]');
  const elFreeze = bar.querySelector('[data-sx-freeze]');
  const elClose = bar.querySelector('[data-sx-close]');
  const elPrev = bar.querySelector('[data-sx-prev]');
  const elPlay = bar.querySelector('[data-sx-play]');
  const elNext = bar.querySelector('[data-sx-next]');
  const elSlider = bar.querySelector('[data-sx-slider]');
  const elSpeed = bar.querySelector('[data-sx-speed]');

  function syncBarLabels() {
    elGround.textContent = tx('贴地', 'Ground');
    elRom.textContent = tx('防反折', 'ROM');
    elYaw.textContent = yawDeg ? `${tx('转', 'Yaw ')}${yawDeg}°` : tx('转90°', 'Turn 90°');
    elFreeze.textContent = tx('定格此帧', 'Freeze frame');
    elGround.classList.toggle('on', autoGround);
    elRom.classList.toggle('on', romClamp);
    elPlay.textContent = playing ? '⏸' : '▶';
    if (clip) {
      const fr = clip.frames[frameIdx];
      elName.textContent = clip.name;
      elMeta.textContent = `${frameIdx} / ${clip.count - 1} · ${fr.t.toFixed(2)}s`;
      elSlider.max = String(Math.max(0, clip.count - 1));
      elSlider.value = String(frameIdx);
    }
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

  function applyFrame(idx, { livePlay = false } = {}) {
    if (!clip || !bones.pelvis) return;
    frameIdx = ((idx % clip.count) + clip.count) % clip.count;
    const fr = clip.frames[frameIdx];
    const totalYaw = (baseYawDeg + yawDeg) % 360;
    const qYaw = new Q4().setFromAxisAngle(UP, totalYaw * RAD);

    for (const j of JOINTS) bones[j.id].quaternion.identity();
    for (const [id, qt] of Object.entries(fr.q)) {
      const b = bones[id];
      if (!b || (isForefoot(id) && !J[id])) continue;
      b.quaternion.set(qt[0], qt[1], qt[2], qt[3]).normalize();
      if (id === 'pelvis' && totalYaw) b.quaternion.premultiply(qYaw).normalize();
    }
    if (romClamp) {
      for (const j of JOINTS) {
        if (j.id !== 'pelvis') applyLimit?.(j.id, { quiet: true });
      }
    }

    const dx = (fr.pelvisWorld[0] - clip.anchorXZ[0]) * scale;
    const dz = (fr.pelvisWorld[2] - clip.anchorXZ[1]) * scale;
    const pos = new V3(dx, fr.pelvisWorld[1] * scale, dz);
    if (totalYaw) pos.applyQuaternion(qYaw);

    const cacheKey = `${frameIdx}:${romClamp ? 1 : 0}`;
    if (autoGround && groundCache.has(cacheKey)) {
      pos.y = groundCache.get(cacheKey);
    }
    bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(pos.clone()));
    bones.pelvis.updateWorldMatrix(true, true);

    if (autoGround && !groundCache.has(cacheKey)) {
      preSkinSync?.();
      const S = sampleBody(false);
      if (S.n) {
        let minY = Infinity;
        for (let i = 0; i < S.n; i++) if (S.pos[i * 3 + 1] < minY) minY = S.pos[i * 3 + 1];
        // Keep genuine airtime jumps while eliminating proportion-induced float on grounded/handstand frames.
        const targetFloorY = (fr.srcMinY != null && fr.srcMinY > 0.14) ? (fr.srcMinY - 0.10) * scale : 0;
        const dy = targetFloorY - minY;
        const correctedY = pos.y + dy;
        groundCache.set(cacheKey, correctedY);
        pos.y = correctedY;
        bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(pos));
        bones.pelvis.updateWorldMatrix(true, true);
      }
    }

    syncBarLabels();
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
      lastTick = 0;
    } else {
      refreshUI();
      scheduleAnalysis(true);
    }
    syncBarLabels();
    invalidateStage();
  }

  function tick(ts) {
    if (!playing || !clip) return;
    if (lastTick) {
      const dt = Math.min(0.1, (ts - lastTick) / 1000);
      playCursor = (playCursor + dt * clip.fps * speed) % clip.count;
      const nextIdx = Math.floor(playCursor);
      if (nextIdx !== frameIdx) applyFrame(nextIdx, { livePlay: true });
    }
    lastTick = ts;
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
    yawDeg = 0;
    groundCache = new Map();

    applyFrame(0, { livePlay: false });

    if (parsed.count === 1) {
      // Single-frame image pose: apply directly as an editable static freeze without player clutter.
      clip = null;
      bar.hidden = true;
      stage.classList.remove('smplx-active');
      toast(tx(
        `已导入 SMPL-X 单帧定格「${parsed.name}」· 可用「平掌撑地」精修`,
        `Imported SMPL-X pose "${parsed.name}" · refine with Plant Flat`,
      ));
      return { clip: parsed, singleFrame: true, scale };
    }

    bar.hidden = false;
    stage.classList.add('smplx-active');
    setPlaying(autoPlay);
    toast(tx(
      `已载入 SMPL-X 动作「${parsed.name}」（${parsed.count} 帧 · ${parsed.fps} fps），拖滑条选帧点「定格此帧」`,
      `Loaded SMPL-X clip "${parsed.name}" (${parsed.count} frames · ${parsed.fps} fps)`,
    ));
    return { clip: parsed, singleFrame: false, scale };
  }

  async function loadFile(file, opts = {}) {
    const text = await file.text();
    return loadData(text, file.name, opts);
  }

  function freezeCurrentFrame() {
    if (!clip) return null;
    const frozenFrame = frameIdx;
    const frozenName = clip.name;
    setPlaying(false);
    applyFrame(frozenFrame, { livePlay: false });
    clip = null;
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    onFreezeCommit?.({ name: frozenName, frame: frozenFrame });
    toast(tx(
      `已定格第 ${frozenFrame} 帧 · 点选撑地手/脚可用「平掌撑地」精修`,
      `Frozen frame ${frozenFrame} · select a hand or foot to plant flat`,
    ));
    return { name: frozenName, frame: frozenFrame };
  }

  function close({ silent = false } = {}) {
    if (!clip) return false;
    setPlaying(false);
    clip = null;
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    refreshUI();
    scheduleAnalysis(true);
    if (!silent) toast(tx('已关闭 SMPL-X 播放条（当前帧已保留，可 Ctrl+Z 撤销）', 'Closed SMPL-X player (current pose kept, Ctrl+Z to undo)'));
    return true;
  }

  /* ---------- Bar Events ---------- */
  elPrev.onclick = () => { setPlaying(false); applyFrame(frameIdx - 1); };
  elNext.onclick = () => { setPlaying(false); applyFrame(frameIdx + 1); };
  elPlay.onclick = () => setPlaying(!playing);
  elSlider.addEventListener('input', () => {
    setPlaying(false);
    applyFrame(Number(elSlider.value));
  });
  elSpeed.onchange = () => { speed = Number(elSpeed.value) || 1; };
  elGround.onclick = () => {
    autoGround = !autoGround;
    groundCache.clear();
    applyFrame(frameIdx);
  };
  elRom.onclick = () => {
    romClamp = !romClamp;
    groundCache.clear();
    applyFrame(frameIdx);
  };
  elYaw.onclick = () => {
    yawDeg = (yawDeg + 90) % 360;
    applyFrame(frameIdx);
  };
  elFreeze.onclick = () => freezeCurrentFrame();
  elClose.onclick = () => close();

  return {
    get active() { return !!clip; },
    get playing() { return playing; },
    get frame() { return frameIdx; },
    get clip() { return clip; },
    get autoGround() { return autoGround; },
    get romClamp() { return romClamp; },
    get yawDeg() { return yawDeg; },
    pickFile: () => fileInput.click(),
    loadData,
    loadFile,
    applyFrame,
    setPlaying,
    setAutoGround(v) { autoGround = !!v; groundCache.clear(); if (clip) applyFrame(frameIdx); },
    setRomClamp(v) { romClamp = !!v; groundCache.clear(); if (clip) applyFrame(frameIdx); },
    setYaw(deg) { yawDeg = ((deg % 360) + 360) % 360; if (clip) applyFrame(frameIdx); },
    freezeCurrentFrame,
    close,
    tick,
  };
}
