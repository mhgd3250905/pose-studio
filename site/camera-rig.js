// 地面仰拍机位、多镜头光学系统、斜拍（荷式倾斜）与子弹时间 360° 环绕镜头（camera-rig.js）
// - 地面机位模式：严格防穿地（y >= 4.5 cm，地板永不消失）+ 点地面任意位置摆放固定机位 + 高度/仰角微调
// - 光学镜头系统：标准 35mm / 广角 20mm / 鱼眼 8mm / 全景 14mm / 景深 85mm / 冲击 24mm
// - 斜拍张力（Dutch Angle）：-28° ~ +28° 真实 3D 光轴倾斜（实时视口 + 子弹时间 + 棚拍出图同步）
// - 子弹时间 360° 环绕：动作定格 + 镜头平滑环绕（平绕/波浪、三档速度、正反向）+ 一键录制无缝 360° 视频

export const LENS_CATALOG = Object.freeze([
  { id: 'standard',  short: '标准', mm: '35mm', name: '标准 35mm', sub: '自然透视 · 默认镜头',       fov: 35,  fitFov: 35, distort: 0.00, dof: 0.00, zoomBlur: 0.00, vignette: 0.00, ca: 0.0000 },
  { id: 'wide',      short: '广角', mm: '20mm', name: '广角 20mm', sub: '街头纵深 · 低机位张力',     fov: 64,  fitFov: 55, distort: 0.14, dof: 0.00, zoomBlur: 0.00, vignette: 0.07, ca: 0.0012 },
  { id: 'fisheye',   short: '鱼眼', mm: '8mm',  name: '鱼眼 8mm',  sub: '滑板/街舞经典桶形畸变',     fov: 104, fitFov: 62, distort: 0.82, dof: 0.00, zoomBlur: 0.00, vignette: 0.22, ca: 0.0042 },
  { id: 'panoramic', short: '全景', mm: '14mm', name: '全景 14mm', sub: '超广角视野 · 完整舞台',     fov: 94,  fitFov: 76, distort: 0.24, dof: 0.00, zoomBlur: 0.00, vignette: 0.10, ca: 0.0016 },
  { id: 'dof',       short: '景深', mm: '85mm', name: '景深 85mm', sub: '人物锐利 · 背景光学虚化',   fov: 26,  fitFov: 26, distort: 0.00, dof: 1.00, zoomBlur: 0.00, vignette: 0.11, ca: 0.0000 },
  { id: 'impact',    short: '冲击', mm: '24mm', name: '冲击 24mm', sub: '人物锐利 · 四周爆发冲刺感', fov: 56,  fitFov: 52, distort: 0.10, dof: 0.00, zoomBlur: 1.00, vignette: 0.16, ca: 0.0030 },
]);

export const LENS_MAP = Object.freeze(Object.fromEntries(LENS_CATALOG.map(x => [x.id, x])));
export const DEFAULT_LENS_ID = 'standard';

const MIN_FLOOR_Y = 0.045;
const DEFAULT_HEIGHT_CM = 14;
const MIN_HEIGHT_CM = 5;
const MAX_HEIGHT_CM = 80;
const MIN_ROLL_DEG = -28;
const MAX_ROLL_DEG = 28;
const FLOOR_NEAR = 0.02;
const DEFAULT_NEAR = 0.05;
const MIN_PLACE_DIST = 0.38;
const MAX_PLACE_DIST = 6.2;
const BT_SPEED_SEC = Object.freeze({ slow: 8.5, mid: 5.0, fast: 3.0 });

function pickVideoMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return null;
  const candidates = [
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    try { if (MediaRecorder.isTypeSupported(c.mime)) return c; } catch {}
  }
  return { mime: '', ext: 'webm' };
}

// 零依赖纯前端 APNG 无缝动图编码器（当浏览器不支持或拦截 MediaRecorder 时自动兜底，24位全彩无限循环）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}
function parsePngChunks(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), chunks = [];
  let off = 8;
  while (off + 8 <= u8.length) {
    const len = dv.getUint32(off, false);
    const type = String.fromCharCode(u8[off + 4], u8[off + 5], u8[off + 6], u8[off + 7]);
    chunks.push({ type, data: u8.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
    if (type === 'IEND') break;
  }
  return chunks;
}
function buildApngBlob(pngBuffers, width, height, delayMs) {
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig];
  const first = parsePngChunks(pngBuffers[0]);
  const ihdr = first.find(c => c.type === 'IHDR');
  parts.push(pngChunk('IHDR', ihdr.data));
  const actl = new Uint8Array(8);
  new DataView(actl.buffer).setUint32(0, pngBuffers.length, false);
  new DataView(actl.buffer).setUint32(4, 0, false); // 0 = 无限无缝循环
  parts.push(pngChunk('acTL', actl));
  let seq = 0;
  const makeFctl = () => {
    const b = new Uint8Array(26), dv = new DataView(b.buffer);
    dv.setUint32(0, seq++, false);
    dv.setUint32(4, width, false);
    dv.setUint32(8, height, false);
    dv.setUint16(20, Math.max(10, Math.round(delayMs)), false);
    dv.setUint16(22, 1000, false);
    return pngChunk('fcTL', b);
  };
  for (let i = 0; i < pngBuffers.length; i++) {
    const chunks = i === 0 ? first : parsePngChunks(pngBuffers[i]);
    const idats = chunks.filter(c => c.type === 'IDAT');
    parts.push(makeFctl());
    for (const idat of idats) {
      if (i === 0) {
        parts.push(pngChunk('IDAT', idat.data));
      } else {
        const fd = new Uint8Array(4 + idat.data.length);
        new DataView(fd.buffer).setUint32(0, seq++, false);
        fd.set(idat.data, 4);
        parts.push(pngChunk('fdAT', fd));
      }
    }
  }
  parts.push(pngChunk('IEND', new Uint8Array(0)));
  return new Blob(parts, { type: 'image/png' });
}

export function createCameraRig({
  THREE,
  persp,
  renderer,
  getCamera,
  setOrtho,
  orbit,
  stage,
  cvs,
  helpers,
  getBodyCenterAndRadius,
  getBodyBounds,
  getCamState,
  applyCamState,
  hideLiveAux,
  pauseMain,
  renderFrame,
  resizeViewport,
  downloadBlob,
  getExportBaseName,
  isBlocked,
  onBeforeEnterFloor,
  onLensChange,
  onFloorChange,
  toast,
  invalidateStage,
}) {
  const V3 = THREE.Vector3;
  const DEG2RAD = Math.PI / 180;
  const FLOOR_PLANE = new THREE.Plane(new V3(0, 1, 0), 0);
  const _ray = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _hit = new V3();
  const _aim = new V3();
  const _proj = new V3();

  let lensId = DEFAULT_LENS_ID;
  let rollDeg = 0;
  let floorActive = false;
  let placing = false;
  let heightCm = DEFAULT_HEIGHT_CM;
  let aimMode = 'mid'; // 'low' | 'mid' | 'high'
  let savedCamera = null;
  let prePlaceCam = null;
  let lastSpot = null;
  let barEl = null;
  let popEl = null;
  let btBarEl = null;
  let popOpen = false;
  let downPt = null;
  let syncingSlider = false;

  // 子弹时间 360° 环绕状态
  let btActive = false;
  let btPlaying = false;
  let btRecording = false;
  let btCancelRec = false;
  let btSpeed = 'mid'; // 'slow' | 'mid' | 'fast'
  let btPath = 'flat'; // 'flat' | 'wave'
  let btDir = 1; // 1 顺时针 | -1 逆时针
  let btPhase = 0;
  let btLastTs = 0;
  let btAnchor = null;
  let btCleanRestore = null;

  // 3D 地面机位摆放指示环（仅在摆放模式显示，挂在 helpers 下随导出自动隐藏）
  const reticle = new THREE.Group();
  reticle.name = 'floorCamReticle';
  reticle.visible = false;
  {
    const ringGeo = new THREE.RingGeometry(0.11, 0.155, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.006;
    reticle.add(ring);

    const dotGeo = new THREE.CircleGeometry(0.042, 24);
    dotGeo.rotateX(-Math.PI / 2);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.y = 0.007;
    reticle.add(dot);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([new V3(0, 0.009, 0), new V3(0, 0.009, -0.5)]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xff8a65, transparent: true, opacity: 0.85, depthWrite: false });
    const sight = new THREE.Line(lineGeo, lineMat);
    sight.name = 'sight';
    reticle.add(sight);

    helpers.add(reticle);
  }

  function getLens(id = lensId) {
    return LENS_MAP[id] || LENS_MAP[DEFAULT_LENS_ID];
  }

  function bodyAimPoint(mode = aimMode) {
    const b = getBodyBounds?.();
    const cr = getBodyCenterAndRadius?.() || { center: new V3(0, 0.88, 0), radius: 1.0 };
    const cx = cr.center.x, cz = cr.center.z;
    if (b && isFinite(b.min.y) && isFinite(b.max.y)) {
      const lo = Math.max(0.18, b.min.y + 0.08);
      const hi = Math.max(lo + 0.35, b.max.y - 0.10);
      const span = hi - lo;
      const y = mode === 'low' ? lo + span * 0.28 : mode === 'high' ? lo + span * 0.78 : lo + span * 0.52;
      return _aim.set(cx, Math.max(0.24, y), cz);
    }
    const y = mode === 'low' ? 0.52 : mode === 'high' ? 1.24 : Math.max(0.68, cr.center.y + 0.06);
    return _aim.set(cx, y, cz);
  }

  function syncNearPlane() {
    const wantNear = (floorActive || btActive) ? FLOOR_NEAR : DEFAULT_NEAR;
    if (Math.abs(persp.near - wantNear) > 1e-4) {
      persp.near = wantNear;
      persp.updateProjectionMatrix();
    }
  }

  function applyRoll(cam = getCamera?.() || persp, target = orbit.target, degOverride = null) {
    if (!cam || cam.isOrthographicCamera) return;
    const deg = degOverride != null ? (+degOverride || 0) : rollDeg;
    if (Math.abs(deg) <= 0.01) return;
    cam.up.set(0, 1, 0);
    if (target) cam.lookAt(target);
    cam.rotateZ(-deg * DEG2RAD);
    cam.updateMatrixWorld();
  }

  function setRollDeg(deg, { silent = true } = {}) {
    const val = Math.round(Math.max(MIN_ROLL_DEG, Math.min(MAX_ROLL_DEG, Number(deg) || 0)));
    const prev = rollDeg;
    rollDeg = val;
    if (Math.abs(val) > 0 && getCamera?.() !== persp) setOrtho?.(false, true);
    persp.up.set(0, 1, 0);
    persp.lookAt(orbit.target);
    if (Math.abs(val) > 0) persp.rotateZ(-val * DEG2RAD);
    persp.updateMatrixWorld();
    syncUI();
    onLensChange?.(getLens(lensId), rollDeg);
    invalidateStage?.();
    if (!silent && val !== prev) {
      toast?.(val === 0 ? '斜拍角度已归零' : `斜拍角度：${val > 0 ? '+' : ''}${val}°`);
    }
    return rollDeg;
  }

  function syncLensToRenderer(cam = getCamera?.() || persp, overrideLensId = null, centerOverride = null, blurOverride = null) {
    const ss = window.__ssOutline;
    if (!ss?.setLens) return;
    const l = getLens(overrideLensId || lensId);
    const center = centerOverride || getBodyCenterAndRadius?.()?.center;
    const focusDist = (cam && center) ? Math.max(0.35, cam.position.distanceTo(center)) : 3.0;
    let focusUv = [0.5, 0.5];
    if (cam && center) {
      cam.updateMatrixWorld();
      _proj.copy(center).project(cam);
      if (Number.isFinite(_proj.x) && Number.isFinite(_proj.y)) {
        focusUv = [
          Math.max(0.15, Math.min(0.85, _proj.x * 0.5 + 0.5)),
          Math.max(0.15, Math.min(0.85, _proj.y * 0.5 + 0.5)),
        ];
      }
    }
    let dof = l.dof || 0;
    let zoomBlur = l.zoomBlur || 0;
    let ca = l.ca || 0;
    if (blurOverride === 'off') { dof = 0; zoomBlur = 0; }
    else if (blurOverride === 'soft') { dof = Math.max(dof, 0.72); }
    else if (blurOverride === 'cinema') { dof = Math.max(dof, 1.55); }
    else if (blurOverride === 'burst') { dof = Math.max(dof, 0.55); zoomBlur = Math.max(zoomBlur, 1.55); ca = Math.max(ca, 0.0055); }
    ss.setLens({
      distort: l.distort,
      dof,
      zoomBlur,
      vignette: l.vignette,
      ca,
      focusDist,
      focusUv,
    });
    return { focusDist, focusUv };
  }

  function setLens(id, { silent = false } = {}) {
    const next = LENS_MAP[id] ? id : DEFAULT_LENS_ID;
    const prev = lensId;
    lensId = next;
    const l = getLens(next);
    if (next !== DEFAULT_LENS_ID && getCamera?.() !== persp) {
      setOrtho?.(false, true);
    }
    if (Math.abs(persp.fov - l.fov) > 0.05) {
      persp.fov = l.fov;
      persp.updateProjectionMatrix();
    }
    syncLensToRenderer();
    syncUI();
    onLensChange?.(l, rollDeg);
    invalidateStage?.();
    if (!silent && next !== prev) {
      toast?.(`镜头：${l.name}（${l.sub}）`);
    }
    return l;
  }

  function enforceFloorBeforeOrbit() {
    if (!floorActive || placing || btActive || getCamera?.() !== persp || isBlocked?.()) {
      if (orbit.maxPolarAngle !== Math.PI) orbit.maxPolarAngle = Math.PI;
      return;
    }
    syncNearPlane();
    if (orbit.target.y < 0.18) orbit.target.y = 0.18;
    const r = Math.max(0.22, persp.position.distanceTo(orbit.target));
    const cosMax = Math.max(-0.998, Math.min(0.998, (MIN_FLOOR_Y - orbit.target.y) / r));
    orbit.maxPolarAngle = Math.acos(cosMax);
  }

  function enforceFloorAfterOrbit() {
    if (getCamera?.() !== persp || isBlocked?.()) return;
    if (floorActive && !placing && !btActive) {
      if (orbit.target.y < 0.18) orbit.target.y = 0.18;
      if (persp.position.y < MIN_FLOOR_Y) {
        persp.position.y = MIN_FLOOR_Y;
        persp.lookAt(orbit.target);
      }
      const curCm = Math.round(Math.max(MIN_HEIGHT_CM, Math.min(MAX_HEIGHT_CM, persp.position.y * 100)));
      if (!syncingSlider && Math.abs(curCm - heightCm) >= 1) {
        heightCm = curCm;
        syncHeightUI();
      }
    }
    applyRoll(persp, orbit.target);
  }

  function placeAt(x, z, { height = heightCm, aim = aimMode, silent = false } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (btActive) stopBulletTime({ restoreCamera: false, silent: true });
    onBeforeEnterFloor?.();
    if (getCamera?.() !== persp) setOrtho?.(false, true);
    if (!floorActive && !savedCamera) savedCamera = getCamState?.() || null;

    const target = bodyAimPoint(aim);
    let dx = x - target.x;
    let dz = z - target.z;
    let d = Math.hypot(dx, dz);
    if (d < MIN_PLACE_DIST) {
      if (d < 1e-4) { dx = 0.25; dz = 0.97; d = 1; }
      dx = dx / d * MIN_PLACE_DIST;
      dz = dz / d * MIN_PLACE_DIST;
      d = MIN_PLACE_DIST;
    } else if (d > MAX_PLACE_DIST) {
      dx = dx / d * MAX_PLACE_DIST;
      dz = dz / d * MAX_PLACE_DIST;
      d = MAX_PLACE_DIST;
    }
    const px = target.x + dx;
    const pz = target.z + dz;
    heightCm = Math.round(Math.max(MIN_HEIGHT_CM, Math.min(MAX_HEIGHT_CM, Number(height) || DEFAULT_HEIGHT_CM)));
    const py = Math.max(MIN_FLOOR_Y, heightCm / 100);
    aimMode = aim;
    lastSpot = [px, pz];

    floorActive = true;
    placing = false;
    prePlaceCam = null;
    reticle.visible = false;
    stage.classList.remove('cam-placing');
    syncNearPlane();

    persp.position.set(px, py, pz);
    persp.up.set(0, 1, 0);
    orbit.target.copy(target);
    enforceFloorBeforeOrbit();
    orbit.update();
    enforceFloorAfterOrbit();
    syncLensToRenderer();
    syncUI();
    onFloorChange?.(true);
    invalidateStage?.();
    if (!silent) {
      toast?.(`地面机位已就位（离地 ${heightCm} cm · 距人物 ${d.toFixed(1)} m）`);
    }
    return true;
  }

  function enterFloorCam({ silent = false } = {}) {
    if (btActive) stopBulletTime({ restoreCamera: false, silent: true });
    onBeforeEnterFloor?.();
    if (getCamera?.() !== persp) setOrtho?.(false, true);
    if (!floorActive) savedCamera = getCamState?.() || null;

    const target = bodyAimPoint(aimMode);
    let dx = persp.position.x - target.x;
    let dz = persp.position.z - target.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.15) { dx = 0.35; dz = 1.65; d = Math.hypot(dx, dz); }
    const dist = Math.max(1.15, Math.min(2.35, d * 0.72));
    const px = target.x + (dx / d) * dist;
    const pz = target.z + (dz / d) * dist;
    const ok = placeAt(px, pz, { height: heightCm || DEFAULT_HEIGHT_CM, aim: aimMode, silent: true });
    if (ok && !silent) toast?.('已进入地面仰拍模式：地板不会消失，点「点地面摆机位」可把镜头放到任意地面位置');
    return ok;
  }

  function exitFloorCam({ restoreCamera = false, silent = false } = {}) {
    if (placing) cancelPlacement({ restore: false, silent: true });
    const wasActive = floorActive;
    floorActive = false;
    orbit.maxPolarAngle = Math.PI;
    syncNearPlane();
    if (restoreCamera && savedCamera) {
      const snap = savedCamera;
      savedCamera = null;
      applyCamState?.(snap);
      const l = getLens(lensId);
      if (Math.abs(persp.fov - l.fov) > 0.05) {
        persp.fov = l.fov;
        persp.updateProjectionMatrix();
      }
      applyRoll(persp, orbit.target);
    } else if (!restoreCamera) {
      savedCamera = null;
    }
    syncLensToRenderer();
    syncUI();
    if (wasActive) onFloorChange?.(false);
    invalidateStage?.();
    if (!silent && wasActive) {
      toast?.(restoreCamera ? '已退出地面机位并还原原视角' : '已退出地面机位，恢复自由视角');
    }
  }

  function setFloorActive(on, { silent = true } = {}) {
    const next = !!on;
    if (placing) cancelPlacement({ restore: false, silent: true });
    const wasActive = floorActive;
    floorActive = next;
    if (!floorActive) {
      orbit.maxPolarAngle = Math.PI;
      savedCamera = null;
    } else if (getCamera?.() !== persp) {
      setOrtho?.(false, true);
    }
    syncNearPlane();
    enforceFloorBeforeOrbit();
    syncHeightUI();
    syncUI();
    if (wasActive !== floorActive) onFloorChange?.(floorActive);
    invalidateStage?.();
    if (!silent && wasActive !== floorActive) {
      toast?.(floorActive ? '已进入地面仰拍模式' : '已退出地面机位，恢复自由视角');
    }
  }

  function toggleFloorCam() {
    if (floorActive) exitFloorCam({ restoreCamera: false });
    else enterFloorCam();
  }

  function restoreSavedCam() {
    if (!savedCamera) { exitFloorCam({ restoreCamera: false }); return; }
    exitFloorCam({ restoreCamera: true });
  }

  function setHeightCm(cm, { silent = true } = {}) {
    const val = Math.round(Math.max(MIN_HEIGHT_CM, Math.min(MAX_HEIGHT_CM, Number(cm) || DEFAULT_HEIGHT_CM)));
    heightCm = val;
    if (!floorActive) enterFloorCam({ silent: true });
    syncingSlider = true;
    try {
      persp.position.y = Math.max(MIN_FLOOR_Y, val / 100);
      enforceFloorBeforeOrbit();
      orbit.update();
      enforceFloorAfterOrbit();
    } finally {
      syncingSlider = false;
    }
    syncHeightUI();
    syncLensToRenderer();
    invalidateStage?.();
    if (!silent) toast?.(`机位高度：${val} cm`);
  }

  function setAimMode(mode) {
    if (!['low', 'mid', 'high'].includes(mode)) return;
    aimMode = mode;
    if (!floorActive) enterFloorCam({ silent: true });
    const target = bodyAimPoint(mode);
    orbit.target.copy(target);
    enforceFloorBeforeOrbit();
    orbit.update();
    enforceFloorAfterOrbit();
    syncLensToRenderer();
    syncUI();
    invalidateStage?.();
  }

  function startPlacement() {
    if (placing) { cancelPlacement({ restore: true }); return; }
    if (btActive) stopBulletTime({ restoreCamera: false, silent: true });
    onBeforeEnterFloor?.();
    if (getCamera?.() !== persp) setOrtho?.(false, true);
    if (!floorActive && !savedCamera) savedCamera = getCamState?.() || null;
    prePlaceCam = getCamState?.() || null;
    placing = true;
    orbit.maxPolarAngle = Math.PI;

    if (persp.position.y < 0.85) {
      const c = getBodyCenterAndRadius?.()?.center || new V3(0, 0.85, 0);
      if (savedCamera && savedCamera.p && savedCamera.p[1] >= 0.95) {
        applyCamState?.(savedCamera);
        const l = getLens(lensId);
        persp.fov = l.fov;
        persp.updateProjectionMatrix();
      } else {
        const dx = persp.position.x - c.x, dz = persp.position.z - c.z;
        const d = Math.hypot(dx, dz) || 1;
        const dist = 3.2;
        persp.position.set(c.x + (dx / d) * dist, 1.95, c.z + (dz / d) * dist);
        orbit.target.set(c.x, Math.max(0.5, c.y * 0.72), c.z);
        orbit.update();
      }
      applyRoll(persp, orbit.target);
    }

    stage.classList.add('cam-placing');
    syncUI();
    invalidateStage?.();
    toast?.('在地面任意位置点一下即可放下仰拍机位（拖动可先转视角，Esc 取消）');
  }

  function cancelPlacement({ restore = true, silent = false } = {}) {
    if (!placing) return;
    placing = false;
    reticle.visible = false;
    stage.classList.remove('cam-placing');
    if (restore && prePlaceCam) {
      applyCamState?.(prePlaceCam);
      const l = getLens(lensId);
      persp.fov = l.fov;
      persp.updateProjectionMatrix();
    }
    prePlaceCam = null;
    enforceFloorBeforeOrbit();
    orbit.update();
    enforceFloorAfterOrbit();
    syncUI();
    invalidateStage?.();
    if (!silent) toast?.('已取消摆放机位');
  }

  /* ---------- 子弹时间 360° 环绕镜头 & 无缝视频录制 ---------- */
  function captureBulletAnchor() {
    const cr = getBodyCenterAndRadius?.() || { center: new V3(0, 0.85, 0), radius: 1.0 };
    const cx = cr.center.x, cz = cr.center.z;
    let dx = persp.position.x - cx;
    let dz = persp.position.z - cz;
    let radius = Math.hypot(dx, dz);
    if (radius < 0.75) {
      const ang = radius > 1e-4 ? Math.atan2(dx, dz) : 0.35;
      radius = 1.85;
      dx = Math.sin(ang) * radius;
      dz = Math.cos(ang) * radius;
    }
    const baseY = Math.max(MIN_FLOOR_Y, persp.position.y);
    const targetY = Math.max(0.32, orbit.target.y || cr.center.y);
    const waveAmp = baseY < 0.45 ? Math.min(0.65, radius * 0.32) : Math.min(0.48, baseY * 0.45);
    return {
      cx, cz, targetY, radius, baseY, waveAmp,
      startAngle: Math.atan2(dx, dz),
      savedCam: getCamState?.() || null,
    };
  }

  function stepBulletAt(phase01) {
    if (!btAnchor) return;
    const p = ((Number(phase01) || 0) % 1 + 1) % 1;
    btPhase = p;
    const ang = btAnchor.startAngle + btDir * p * Math.PI * 2;
    const x = btAnchor.cx + Math.sin(ang) * btAnchor.radius;
    const z = btAnchor.cz + Math.cos(ang) * btAnchor.radius;
    let y = btAnchor.baseY;
    if (btPath === 'wave') {
      // 起伏波浪：phase=0 与 phase=1 均回到 exact baseY，且永不低于地面，确保 360° 首尾绝对无缝循环
      const lift = btAnchor.baseY < 0.45
        ? (0.5 - 0.5 * Math.cos(p * Math.PI * 2)) * btAnchor.waveAmp
        : Math.sin(p * Math.PI * 2) * btAnchor.waveAmp;
      y = Math.max(MIN_FLOOR_Y, btAnchor.baseY + lift);
    }
    persp.position.set(x, y, z);
    orbit.target.set(btAnchor.cx, btAnchor.targetY, btAnchor.cz);
    persp.up.set(0, 1, 0);
    persp.lookAt(orbit.target);
    applyRoll(persp, orbit.target);
    syncLensToRenderer(persp);
    invalidateStage?.();
  }

  function startBulletTime({ play = true, silent = false } = {}) {
    if (placing) cancelPlacement({ restore: false, silent: true });
    onBeforeEnterFloor?.();
    pauseMain?.();
    if (getCamera?.() !== persp) setOrtho?.(false, true);
    if (!btActive) {
      btAnchor = captureBulletAnchor();
      btPhase = 0;
      btCleanRestore = hideLiveAux?.() || null;
    }
    btActive = true;
    btPlaying = !!play;
    btLastTs = 0;
    syncNearPlane();
    stepBulletAt(btPhase);
    syncUI();
    onFloorChange?.(floorActive);
    if (!silent) toast?.('已开启子弹时间 360° 环绕：可叠加鱼眼/景深/冲击/斜拍，点「录 360° 视频」一键导出');
    return true;
  }

  function stopBulletTime({ restoreCamera = false, silent = false } = {}) {
    if (btRecording) btCancelRec = true;
    const was = btActive;
    btActive = false;
    btPlaying = false;
    btLastTs = 0;
    const snap = btAnchor?.savedCam || null;
    btAnchor = null;
    if (btCleanRestore) {
      const r = btCleanRestore;
      btCleanRestore = null;
      try { r(); } catch {}
    }
    syncNearPlane();
    if (restoreCamera && snap) {
      applyCamState?.(snap);
      const l = getLens(lensId);
      if (Math.abs(persp.fov - l.fov) > 0.05) {
        persp.fov = l.fov;
        persp.updateProjectionMatrix();
      }
      applyRoll(persp, orbit.target);
    } else {
      enforceFloorBeforeOrbit();
      orbit.update();
      enforceFloorAfterOrbit();
    }
    syncLensToRenderer();
    syncUI();
    invalidateStage?.();
    if (was && !silent) toast?.('已退出子弹时间环绕');
  }

  function toggleBulletTime() {
    if (btActive) stopBulletTime({ restoreCamera: false });
    else startBulletTime({ play: true });
  }

  function tickBulletTime(ts) {
    if (!btActive || !btPlaying || btRecording) { btLastTs = 0; return false; }
    if (!btLastTs) { btLastTs = ts; return true; }
    const dt = Math.min(0.08, Math.max(0, (ts - btLastTs) / 1000));
    btLastTs = ts;
    const dur = BT_SPEED_SEC[btSpeed] || 5.0;
    stepBulletAt(btPhase + dt / dur);
    return true;
  }

  async function recordBulletVideo({ durationSec = null, width = null, height = null, fps = 30, download = true } = {}) {
    if (btRecording) {
      btCancelRec = true;
      return null;
    }
    const fmt = pickVideoMime();
    const canMedia = !!fmt && typeof HTMLCanvasElement.prototype.captureStream === 'function';
    const wasActive = btActive;
    const wasPlaying = btPlaying;
    if (!btActive) startBulletTime({ play: false, silent: true });
    else btPlaying = false;

    const dur = Math.max(1.2, Math.min(12, Number(durationSec) || BT_SPEED_SEC[btSpeed] || 5.0));
    const totalFrames = Math.max(18, Math.round(dur * fps));
    const sw = Math.max(320, stage.clientWidth || 1280);
    const sh = Math.max(240, stage.clientHeight || 720);
    const aspect = sw / sh;
    let recW = width || Math.min(1280, Math.max(640, sw));
    let recH = height || Math.round(recW / aspect);
    if (recH > 1080) { recH = 1080; recW = Math.round(recH * aspect); }
    recW = Math.max(320, recW - (recW % 2));
    recH = Math.max(240, recH - (recH % 2));

    const recCanvas = document.createElement('canvas');
    recCanvas.width = recW;
    recCanvas.height = recH;
    const rCtx = recCanvas.getContext('2d', { alpha: false });
    rCtx.fillStyle = '#000000';
    rCtx.fillRect(0, 0, recW, recH);

    const prevPr = renderer.getPixelRatio();
    const prevOrbit = orbit.enabled;
    const prevAspect = persp.aspect;
    const startPhase = btPhase;
    const recBtn = btBarEl?.querySelector('#btRecBtn');

    btRecording = true;
    btCancelRec = false;
    orbit.enabled = false;
    syncUI();

    let stream = null;
    try {
      renderer.setDrawingBufferSize(recW, recH, 1);
      persp.aspect = recW / recH;
      persp.updateProjectionMatrix();

      let blob = null, mimeType = 'video/webm', ext = 'webm', outFrames = totalFrames;

      if (canMedia) {
        stepBulletAt(startPhase);
        renderFrame?.();
        rCtx.drawImage(renderer.domElement, 0, 0, recW, recH);

        stream = recCanvas.captureStream(fps);
        const chunks = [];
        let recorder;
        try {
          const opts = { videoBitsPerSecond: 6_000_000 };
          if (fmt.mime) opts.mimeType = fmt.mime;
          recorder = new MediaRecorder(stream, opts);
        } catch {
          recorder = new MediaRecorder(stream);
        }
        recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const stopped = new Promise(resolve => { recorder.onstop = resolve; });

        recorder.start(100);
        const frameMs = 1000 / fps;
        const track = stream.getVideoTracks?.()[0];
        for (let i = 0; i < totalFrames; i++) {
          if (btCancelRec) break;
          const t0 = performance.now();
          stepBulletAt(startPhase + i / totalFrames);
          renderFrame?.();
          rCtx.drawImage(renderer.domElement, 0, 0, recW, recH);
          if (track && typeof track.requestFrame === 'function') {
            try { track.requestFrame(); } catch {}
          }
          if (recBtn) recBtn.textContent = `录制 ${Math.round(((i + 1) / totalFrames) * 100)}%`;
          await new Promise(r => requestAnimationFrame(r));
          const wait = Math.round(frameMs - (performance.now() - t0));
          if (wait > 2) await new Promise(r => setTimeout(r, wait));
        }
        if (recorder.state === 'recording') {
          try { recorder.requestData(); } catch {}
          recorder.stop();
        }
        await stopped;
        for (const t of stream.getTracks()) t.stop();
        stream = null;

        if (!btCancelRec && chunks.length) {
          mimeType = recorder.mimeType || fmt.mime || 'video/webm';
          ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
          blob = new Blob(chunks, { type: mimeType });
        }
      }

      // 兜底：若当前浏览器不支持 MediaRecorder 或未输出视频块（如 Safari / WebView / 无头环境），自动生成全彩无缝 APNG 动图
      if (!btCancelRec && (!blob || blob.size === 0)) {
        const apngW = Math.min(640, recW);
        const apngH = Math.max(180, Math.round(apngW / aspect) & ~1);
        recCanvas.width = apngW;
        recCanvas.height = apngH;
        renderer.setDrawingBufferSize(apngW, apngH, 1);
        persp.aspect = apngW / apngH;
        persp.updateProjectionMatrix();
        const apngFrames = Math.min(36, Math.max(18, Math.round(dur * 14)));
        const bufs = [];
        for (let i = 0; i < apngFrames; i++) {
          if (btCancelRec) break;
          stepBulletAt(startPhase + i / apngFrames);
          renderFrame?.();
          rCtx.drawImage(renderer.domElement, 0, 0, apngW, apngH);
          const fBlob = await new Promise(res => recCanvas.toBlob(res, 'image/png'));
          bufs.push(await fBlob.arrayBuffer());
          if (recBtn) recBtn.textContent = `合成 ${Math.round(((i + 1) / apngFrames) * 100)}%`;
        }
        if (!btCancelRec && bufs.length) {
          blob = buildApngBlob(bufs, apngW, apngH, (dur * 1000) / apngFrames);
          mimeType = 'image/png';
          ext = 'png';
          outFrames = bufs.length;
          recW = apngW;
          recH = apngH;
        }
      }

      if (btCancelRec) {
        toast?.('已取消子弹时间录制');
        return null;
      }
      if (download && blob && blob.size > 0) {
        const base = getExportBaseName?.() || 'pose';
        const l = getLens(lensId);
        const rollTag = rollDeg ? `-tilt${rollDeg > 0 ? 'p' : 'm'}${Math.abs(rollDeg)}` : '';
        const name = `${base}-bullet360-${l.id}${rollTag}.${ext}`;
        downloadBlob?.(name, blob);
        toast?.(`子弹时间 360° ${ext === 'png' ? '动图' : '视频'}已保存（${recW}×${recH} · ${dur.toFixed(1)}s · .${ext}）`);
      }
      return { blob, mimeType, ext, frames: outFrames, width: recW, height: recH, durationSec: dur };
    } finally {
      if (stream) for (const t of stream.getTracks()) t.stop();
      btRecording = false;
      btCancelRec = false;
      orbit.enabled = prevOrbit;
      persp.aspect = prevAspect;
      persp.updateProjectionMatrix();
      resizeViewport?.(prevPr);
      stepBulletAt(startPhase);
      if (!wasActive) stopBulletTime({ restoreCamera: true, silent: true });
      else btPlaying = wasPlaying;
      syncUI();
      invalidateStage?.();
    }
  }

  function warpClientPoint(clientX, clientY) {
    const k = getLens(lensId).distort;
    if (k <= 0.0001 || getCamera?.() !== persp) return [clientX, clientY];
    const r = cvs.getBoundingClientRect();
    if (!r.width || !r.height) return [clientX, clientY];
    const u = (clientX - r.left) / r.width;
    const v = (clientY - r.top) / r.height;
    const asp = r.width / Math.max(r.height, 1);
    const px = (u - 0.5) * 2 * asp;
    const py = (v - 0.5) * 2;
    const rn2 = (px * px + py * py) / Math.max(asp * asp + 1, 0.0001);
    const warp = (1 + k * rn2 + 0.35 * k * rn2 * rn2) / (1 + 1.35 * k);
    return [
      r.left + (0.5 + (u - 0.5) * warp) * r.width,
      r.top + (0.5 + (v - 0.5) * warp) * r.height,
    ];
  }

  function raycastFloor(clientX, clientY) {
    const r = cvs.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const [wx, wy] = warpClientPoint(clientX, clientY);
    const u = (wx - r.left) / r.width;
    const v = (wy - r.top) / r.height;
    _ndc.set(u * 2 - 1, -(v * 2 - 1));
    _ray.setFromCamera(_ndc, getCamera?.() || persp);
    if (!_ray.ray.intersectPlane(FLOOR_PLANE, _hit)) return null;
    if (_hit.distanceTo((getCamera?.() || persp).position) > 30) return null;
    return _hit;
  }

  function updateReticle(clientX, clientY) {
    const pt = raycastFloor(clientX, clientY);
    if (!pt) { reticle.visible = false; return; }
    const c = getBodyCenterAndRadius?.()?.center || new V3(0, 0.85, 0);
    let dx = pt.x - c.x, dz = pt.z - c.z;
    let d = Math.hypot(dx, dz);
    if (d < MIN_PLACE_DIST) {
      if (d < 1e-4) { dx = 0; dz = 1; d = 1; }
      dx = dx / d * MIN_PLACE_DIST; dz = dz / d * MIN_PLACE_DIST;
    } else if (d > MAX_PLACE_DIST) {
      dx = dx / d * MAX_PLACE_DIST; dz = dz / d * MAX_PLACE_DIST;
    }
    const rx = c.x + dx, rz = c.z + dz;
    reticle.position.set(rx, 0, rz);
    const sight = reticle.getObjectByName('sight');
    if (sight) {
      const len = Math.min(0.65, Math.hypot(c.x - rx, c.z - rz) * 0.45);
      const ang = Math.atan2(c.x - rx, c.z - rz);
      sight.rotation.y = ang;
      const pos = sight.geometry.attributes.position;
      pos.setXYZ(1, 0, 0.009, len);
      pos.needsUpdate = true;
    }
    reticle.visible = true;
    invalidateStage?.();
  }

  function handlePointerDown(e) {
    if (btActive && btPlaying && !btRecording) {
      btPlaying = false;
      syncUI();
      return false;
    }
    if (!placing) return false;
    if (e.button === 0) downPt = [e.clientX, e.clientY];
    return false;
  }

  function handlePointerMove(e) {
    if (!placing) return false;
    if (!e.buttons) updateReticle(e.clientX, e.clientY);
    return true;
  }

  function handlePointerUp(e) {
    if (!placing) return false;
    const pt0 = downPt;
    downPt = null;
    if (e.button !== 0 || !pt0 || Math.hypot(e.clientX - pt0[0], e.clientY - pt0[1]) > 6) return true;
    const hit = raycastFloor(e.clientX, e.clientY);
    if (!hit) { toast?.('请点在地面区域上'); return true; }
    placeAt(hit.x, hit.z, { height: heightCm, aim: aimMode });
    return true;
  }

  function closePop() {
    if (!popOpen) return;
    popOpen = false;
    if (popEl) popEl.hidden = true;
    const btn = document.getElementById('lensBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function positionPop() {
    if (!popEl) return;
    const btn = document.getElementById('lensBtn');
    const sr = stage.getBoundingClientRect();
    if (!btn || !sr.width || !sr.height) return;
    const br = btn.getBoundingClientRect();
    const pw = popEl.offsetWidth || 242;
    const ph = popEl.offsetHeight || 320;
    const nearBottom = (br.top - sr.top) > sr.height * 0.55;
    const left = Math.round(Math.max(8, Math.min(sr.width - pw - 8, br.right - sr.left - pw)));
    popEl.style.left = left + 'px';
    if (nearBottom) {
      popEl.style.top = 'auto';
      popEl.style.bottom = Math.round(Math.max(8, sr.bottom - br.top + 8)) + 'px';
    } else {
      popEl.style.bottom = 'auto';
      popEl.style.top = Math.round(Math.max(8, Math.min(sr.height - ph - 8, br.bottom - sr.top + 8))) + 'px';
    }
  }

  function togglePop(force) {
    const next = force != null ? !!force : !popOpen;
    if (next === popOpen) return;
    popOpen = next;
    if (popEl) {
      popEl.hidden = !popOpen;
      if (popOpen) positionPop();
    }
    const btn = document.getElementById('lensBtn');
    if (btn) btn.setAttribute('aria-expanded', popOpen ? 'true' : 'false');
  }

  function syncHeightUI() {
    if (!barEl) return;
    const rng = barEl.querySelector('#camRigH');
    const lbl = barEl.querySelector('#camRigHVal');
    if (rng && document.activeElement !== rng) rng.value = String(heightCm);
    if (lbl) lbl.textContent = heightCm + 'cm';
  }

  function syncUI() {
    const l = getLens(lensId);
    const fBtn = document.getElementById('floorCamBtn');
    if (fBtn) {
      fBtn.classList.toggle('on', floorActive || placing);
      fBtn.setAttribute('aria-pressed', (floorActive || placing) ? 'true' : 'false');
    }
    const bBtn = document.getElementById('bulletBtn');
    if (bBtn) {
      bBtn.classList.toggle('on', btActive);
      bBtn.setAttribute('aria-pressed', btActive ? 'true' : 'false');
    }
    const lBtn = document.getElementById('lensBtn');
    if (lBtn) {
      const hasEffect = lensId !== DEFAULT_LENS_ID || Math.abs(rollDeg) >= 1;
      lBtn.classList.toggle('on', hasEffect);
      const lbl = lBtn.querySelector('span');
      if (lbl) {
        if (lensId !== DEFAULT_LENS_ID) lbl.textContent = l.short;
        else if (Math.abs(rollDeg) >= 1) lbl.textContent = `斜${rollDeg > 0 ? '+' : ''}${rollDeg}°`;
        else lbl.textContent = '镜头';
      }
    }
    if (popEl) {
      popEl.querySelectorAll('[data-lens]').forEach(b => b.classList.toggle('on', b.dataset.lens === lensId));
      popEl.querySelectorAll('[data-roll-preset]').forEach(b => b.classList.toggle('on', +b.dataset.rollPreset === rollDeg));
      const rr = popEl.querySelector('#lensRollRng');
      const rv = popEl.querySelector('#lensRollVal');
      if (rr && document.activeElement !== rr) rr.value = String(rollDeg);
      if (rv) rv.textContent = `${rollDeg > 0 ? '+' : ''}${rollDeg}°`;
    }
    if (barEl) {
      barEl.hidden = btActive || !(floorActive || placing);
      stage.classList.toggle('cam-floor-on', floorActive || placing);
      const placeBtn = barEl.querySelector('#camRigPlace');
      if (placeBtn) {
        placeBtn.classList.toggle('on', placing);
        placeBtn.textContent = placing ? '点击地面放下…' : '点地面摆机位';
      }
      barEl.querySelectorAll('[data-aim]').forEach(b => b.classList.toggle('on', b.dataset.aim === aimMode));
      barEl.querySelectorAll('[data-lens-chip]').forEach(b => b.classList.toggle('on', b.dataset.lensChip === lensId));
      barEl.querySelectorAll('[data-roll-chip]').forEach(b => b.classList.toggle('on', +b.dataset.rollChip === rollDeg));
      const rst = barEl.querySelector('#camRigRestore');
      if (rst) rst.hidden = !savedCamera;
      syncHeightUI();
    }
    if (btBarEl) {
      btBarEl.hidden = !btActive;
      stage.classList.toggle('cam-bullet-on', btActive);
      const pBtn = btBarEl.querySelector('#btPlayBtn');
      if (pBtn) {
        pBtn.textContent = btPlaying ? '⏸ 暂停' : '▶ 继续';
        pBtn.disabled = btRecording;
      }
      const dBtn = btBarEl.querySelector('#btDirBtn');
      if (dBtn) dBtn.textContent = btDir > 0 ? '↻ 顺转' : '↺ 逆转';
      btBarEl.querySelectorAll('[data-bt-path]').forEach(b => b.classList.toggle('on', b.dataset.btPath === btPath));
      btBarEl.querySelectorAll('[data-bt-spd]').forEach(b => b.classList.toggle('on', b.dataset.btSpd === btSpeed));
      btBarEl.querySelectorAll('[data-bt-roll]').forEach(b => b.classList.toggle('on', +b.dataset.btRoll === rollDeg));
      const recBtn = btBarEl.querySelector('#btRecBtn');
      if (recBtn) {
        recBtn.classList.toggle('recording', btRecording);
        if (!btRecording) recBtn.textContent = '录 360° 视频';
      }
    }
  }

  function mountUI() {
    if (barEl) return;
    // 1) 镜头 & 斜拍弹出菜单
    popEl = document.createElement('div');
    popEl.id = 'lensPop';
    popEl.className = 'ov lens-pop';
    popEl.hidden = true;
    popEl.setAttribute('role', 'menu');
    popEl.setAttribute('aria-label', '镜头焦段与光学效果');
    popEl.innerHTML = `<div class="lp-head">光学镜头</div>` + LENS_CATALOG.map(l =>
      `<button type="button" data-lens="${l.id}" class="${l.id === lensId ? 'on' : ''}" role="menuitem">
        <span class="lp-mm">${l.mm}</span>
        <span class="lp-info"><b>${l.short}</b><small>${l.sub}</small></span>
      </button>`
    ).join('') + `
      <div class="lp-sep"></div>
      <div class="lp-roll">
        <div class="lp-roll-top">
          <span>斜拍角度</span>
          <div class="lp-roll-chips">
            <button type="button" data-roll-preset="-15">-15°</button>
            <button type="button" data-roll-preset="0" class="on">0°</button>
            <button type="button" data-roll-preset="15">+15°</button>
          </div>
        </div>
        <div class="lp-roll-sl">
          <input id="lensRollRng" type="range" min="${MIN_ROLL_DEG}" max="${MAX_ROLL_DEG}" step="1" value="0" aria-label="荷式斜拍角度">
          <b id="lensRollVal">0°</b>
        </div>
      </div>`;
    popEl.addEventListener('pointerdown', e => e.stopPropagation());
    popEl.addEventListener('click', e => {
      const lb = e.target.closest('[data-lens]');
      if (lb) { e.stopPropagation(); setLens(lb.dataset.lens); closePop(); return; }
      const rb = e.target.closest('[data-roll-preset]');
      if (rb) { e.stopPropagation(); setRollDeg(+rb.dataset.rollPreset, { silent: false }); }
    });
    popEl.querySelector('#lensRollRng').addEventListener('input', e => setRollDeg(+e.target.value, { silent: true }));
    stage.appendChild(popEl);

    // 2) 地面机位悬浮操控条
    barEl = document.createElement('div');
    barEl.id = 'camRigBar';
    barEl.className = 'ov cam-rig-bar';
    barEl.hidden = true;
    barEl.setAttribute('aria-label', '地面仰拍机位控制条');
    barEl.innerHTML = `
      <span class="cr-tag">地面机位</span>
      <button type="button" id="camRigPlace" class="cr-btn primary" title="在地面任意位置点击放下固定机位">点地面摆机位</button>
      <label class="cr-h" title="镜头离地高度（地板永不消失）">
        <span>高度</span>
        <input id="camRigH" type="range" min="${MIN_HEIGHT_CM}" max="${MAX_HEIGHT_CM}" step="1" value="${heightCm}">
        <b id="camRigHVal">${heightCm}cm</b>
      </label>
      <div class="cr-seg" title="仰拍瞄准人物高低">
        <button type="button" data-aim="low">低仰</button>
        <button type="button" data-aim="mid" class="on">中</button>
        <button type="button" data-aim="high">高仰</button>
      </div>
      <div class="cr-seg cr-lenses" title="在当前固定机位切换镜头">
        ${LENS_CATALOG.map(l => `<button type="button" data-lens-chip="${l.id}" class="${l.id === lensId ? 'on' : ''}" title="${l.name}：${l.sub}">${l.short}</button>`).join('')}
      </div>
      <div class="cr-seg cr-roll" title="荷式斜拍角度（瞬间提升动势张力）">
        <button type="button" data-roll-chip="-15">-15°</button>
        <button type="button" data-roll-chip="0" class="on">平</button>
        <button type="button" data-roll-chip="15">+15°</button>
      </div>
      <button type="button" id="camRigRestore" class="cr-btn" title="回到进入地面机位前的原视角">原视角</button>
      <button type="button" id="camRigExit" class="cr-btn" title="退出地面机位，恢复自由视角">退出</button>
    `;
    barEl.addEventListener('pointerdown', e => e.stopPropagation());
    barEl.querySelector('#camRigPlace').onclick = () => startPlacement();
    barEl.querySelector('#camRigH').addEventListener('input', e => setHeightCm(+e.target.value, { silent: true }));
    barEl.querySelectorAll('[data-aim]').forEach(b => { b.onclick = () => setAimMode(b.dataset.aim); });
    barEl.querySelectorAll('[data-lens-chip]').forEach(b => { b.onclick = () => setLens(b.dataset.lensChip); });
    barEl.querySelectorAll('[data-roll-chip]').forEach(b => { b.onclick = () => setRollDeg(+b.dataset.rollChip, { silent: true }); });
    barEl.querySelector('#camRigRestore').onclick = () => restoreSavedCam();
    barEl.querySelector('#camRigExit').onclick = () => exitFloorCam({ restoreCamera: false });
    stage.appendChild(barEl);

    // 3) 子弹时间 360° 环绕控制条
    btBarEl = document.createElement('div');
    btBarEl.id = 'bulletBar';
    btBarEl.className = 'ov cam-rig-bar bullet-bar';
    btBarEl.hidden = true;
    btBarEl.setAttribute('aria-label', '子弹时间 360° 环绕控制条');
    btBarEl.innerHTML = `
      <span class="cr-tag bt-tag">子弹时间 360°</span>
      <button type="button" id="btPlayBtn" class="cr-btn">⏸ 暂停</button>
      <div class="cr-seg" title="环绕轨迹：平绕保持当前高度，波浪带高低起伏">
        <button type="button" data-bt-path="flat" class="on">平绕</button>
        <button type="button" data-bt-path="wave">波浪</button>
      </div>
      <div class="cr-seg" title="环绕一圈速度">
        <button type="button" data-bt-spd="slow">慢</button>
        <button type="button" data-bt-spd="mid" class="on">中</button>
        <button type="button" data-bt-spd="fast">快</button>
      </div>
      <button type="button" id="btDirBtn" class="cr-btn" title="切换顺时针/逆时针环绕方向">↻ 顺转</button>
      <div class="cr-seg cr-roll" title="环绕时叠加斜拍角度">
        <button type="button" data-bt-roll="-15">-15°</button>
        <button type="button" data-bt-roll="0" class="on">平</button>
        <button type="button" data-bt-roll="15">+15°</button>
      </div>
      <button type="button" id="btRecBtn" class="cr-btn primary" title="录制无缝 360° 子弹时间环绕视频">录 360° 视频</button>
      <button type="button" id="btExitBtn" class="cr-btn" title="退出子弹时间环绕">退出</button>
    `;
    btBarEl.addEventListener('pointerdown', e => e.stopPropagation());
    btBarEl.querySelector('#btPlayBtn').onclick = () => { btPlaying = !btPlaying; btLastTs = 0; syncUI(); invalidateStage?.(); };
    btBarEl.querySelectorAll('[data-bt-path]').forEach(b => { b.onclick = () => { btPath = b.dataset.btPath; stepBulletAt(btPhase); syncUI(); }; });
    btBarEl.querySelectorAll('[data-bt-spd]').forEach(b => { b.onclick = () => { btSpeed = b.dataset.btSpd; syncUI(); }; });
    btBarEl.querySelector('#btDirBtn').onclick = () => { btDir = -btDir; syncUI(); };
    btBarEl.querySelectorAll('[data-bt-roll]').forEach(b => { b.onclick = () => { setRollDeg(+b.dataset.btRoll, { silent: true }); stepBulletAt(btPhase); }; });
    btBarEl.querySelector('#btRecBtn').onclick = () => { recordBulletVideo(); };
    btBarEl.querySelector('#btExitBtn').onclick = () => stopBulletTime({ restoreCamera: false });
    stage.appendChild(btBarEl);

    const fBtn = document.getElementById('floorCamBtn');
    if (fBtn) fBtn.onclick = e => { e.stopPropagation(); closePop(); toggleFloorCam(); };
    const bBtn = document.getElementById('bulletBtn');
    if (bBtn) bBtn.onclick = e => { e.stopPropagation(); closePop(); toggleBulletTime(); };
    const lBtn = document.getElementById('lensBtn');
    if (lBtn) lBtn.onclick = e => { e.stopPropagation(); togglePop(); };
    addEventListener('click', e => {
      if (popOpen && !e.target.closest('#lensPop') && !e.target.closest('#lensBtn')) closePop();
    });
    syncUI();
  }

  function handleEscape() {
    if (btRecording) { btCancelRec = true; return true; }
    if (btActive) { stopBulletTime({ restoreCamera: false }); return true; }
    if (placing) { cancelPlacement({ restore: true }); return true; }
    if (popOpen) { closePop(); return true; }
    return false;
  }

  const bulletTime = {
    get active() { return btActive; },
    get playing() { return btPlaying; },
    get recording() { return btRecording; },
    get speed() { return btSpeed; },
    get path() { return btPath; },
    get dir() { return btDir; },
    get phase() { return btPhase; },
    start: startBulletTime,
    stop: stopBulletTime,
    toggle: toggleBulletTime,
    setPlaying(on) { btPlaying = !!on; btLastTs = 0; syncUI(); invalidateStage?.(); },
    setSpeed(s) { if (BT_SPEED_SEC[s]) { btSpeed = s; syncUI(); } },
    setPath(p) { if (p === 'flat' || p === 'wave') { btPath = p; if (btActive) stepBulletAt(btPhase); syncUI(); } },
    setDirection(d) { btDir = d < 0 ? -1 : 1; syncUI(); },
    stepAt: stepBulletAt,
    tick: tickBulletTime,
    recordVideo: recordBulletVideo,
  };

  return {
    mountUI,
    LENS_CATALOG,
    LENS_MAP,
    get lensId() { return lensId; },
    get lens() { return getLens(lensId); },
    get rollDeg() { return rollDeg; },
    get floorActive() { return floorActive; },
    get placing() { return placing; },
    get heightCm() { return heightCm; },
    get aimMode() { return aimMode; },
    get lastSpot() { return lastSpot ? [...lastSpot] : null; },
    get minFloorY() { return MIN_FLOOR_Y; },
    bulletTime,
    setLens,
    getLens,
    setRollDeg,
    applyRoll,
    syncLensToRenderer,
    enterFloorCam,
    exitFloorCam,
    setFloorActive,
    toggleFloorCam,
    restoreSavedCam,
    startPlacement,
    cancelPlacement,
    placeAt,
    setHeightCm,
    setAimMode,
    enforceFloorBeforeOrbit,
    enforceFloorAfterOrbit,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleEscape,
    warpClientPoint,
    closePop,
    syncUI,
  };
}
