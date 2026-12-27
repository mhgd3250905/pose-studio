// Pose Studio Next 03 — Web MoCap Project Manager & Instant Sequence Player.
// Works in two modes seamlessly:
//   1) Local Server Mode (npm start / tools/studio-server.mjs injects __STUDIO_LOCAL_FS__):
//      Pick raw MotionLab / SAM export folders via native OS picker, inspect capabilities,
//      run Pass 1+2 optimization in background with live progress, auto-load into 3D viewport,
//      switch projects/versions in 1 click, restyle live, and export MP4 + side-by-side comparisons.
//   2) Pure Static Browser Mode (no server):
//      Zero network calls to /__mocap/*; pick or drag-drop any Pose Studio sequence JSON
//      (e.g. version-c-optimized.json) for instant 60fps playback, cameraTrack toggle, restyle & freeze.

import { createCameraTrack } from './camera-track.js';

const RAD = Math.PI / 180;
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function fmtSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(s / 60), r = s % 60;
  return m > 0 ? `${m}分${String(r).padStart(2, '0')}秒` : `${r}秒`;
}

export function looksLikeSequenceJson(text) {
  if (typeof text !== 'string') return false;
  const s = text.trim();
  if (!s.startsWith('{')) return false;
  return s.includes('"keyframes"') && !s.includes('smplx-motion@');
}

function createLocalApi() {
  const svc = globalThis.__STUDIO_LOCAL_FS__;
  if (!svc?.token || globalThis.__STUDIO_ONLINE__) return null;
  const base = svc.mocapApi || '/__mocap';
  const legacyServer = !svc.mocapApi;
  async function req(subpath, { method = 'GET', body } = {}) {
    const headers = { 'X-Studio-Local-Token': svc.token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + subpath, {
      method,
      mode: 'same-origin',
      cache: 'no-store',
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await r.json().catch(() => null);
    if (r.status === 404 && !data?.error) {
      throw new Error('当前后台运行的还是旧版 npm start 本地服务，请重启一次 npm start 后刷新页面即可使用动捕工程接口');
    }
    if (!r.ok || !data?.ok) throw new Error(data?.error || `本地动捕服务异常 (${r.status})`);
    return data;
  }
  async function fetchFileJson(projectId, fileName) {
    const url = `${base}/file?id=${encodeURIComponent(projectId)}&name=${encodeURIComponent(fileName)}`;
    const r = await fetch(url, {
      method: 'GET',
      mode: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Studio-Local-Token': svc.token },
    });
    if (!r.ok) {
      const err = await r.json().catch(() => null);
      throw new Error(err?.error || `读取序列失败 (${r.status})`);
    }
    return r.json();
  }
  async function saveRecording(blob, { projectId, ext, fps, inFps, label, prefix }) {
    const qs = new URLSearchParams({
      ...(projectId ? { projectId } : {}),
      ext: ext || 'webm',
      fps: String(fps || 30),
      ...(inFps ? { inFps: String(inFps) } : {}),
      ...(prefix ? { prefix } : {}),
      label: label || 'capture',
    });
    const r = await fetch(`${base}/save-recording?${qs}`, {
      method: 'POST',
      mode: 'same-origin',
      cache: 'no-store',
      headers: {
        'X-Studio-Local-Token': svc.token,
        'Content-Type': 'application/octet-stream',
      },
      body: blob,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data?.ok) throw new Error(data?.error || `保存录像失败 (${r.status})`);
    return data;
  }
  async function fetchAuthBlob(url) {
    const r = await fetch(url, {
      method: 'GET',
      mode: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Studio-Local-Token': svc.token },
    });
    if (!r.ok) throw new Error(`下载录像失败 (${r.status})`);
    return r.blob();
  }
  return { req, fetchFileJson, saveRecording, fetchAuthBlob, legacyServer };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function pickWebCodecsConfig(width, height, fps) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const bitrate = width * height > 1280 * 720 ? 12_000_000 : 8_000_000;
  // Prefer Baseline Profile first: OpenH264 encodes Baseline at ~250+ FPS (3.6x faster than High Profile)
  // with zero lookahead buffering, and local FFmpeg outputs standard High-Profile yuv420p MP4 cleanly.
  const codecs = ['avc1.420032', 'avc1.42002a', 'avc1.420028', 'avc1.42E01E', 'avc1.640032', 'avc1.64002a', 'avc1.640028'];
  for (const codec of codecs) {
    const cfg = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      avc: { format: 'annexb' },
      latencyMode: 'realtime',
      hardwareAcceleration: 'prefer-software',
    };
    try {
      const sup = await VideoEncoder.isConfigSupported(cfg);
      if (sup?.supported) return cfg;
    } catch {}
  }
  return null;
}

function pickRecordMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return null;
  // Prefer hardware-accelerated / low-CPU real-time codecs first; avoid CPU-heavy VP9 unless nothing else exists!
  const list = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/webm;codecs=h264', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
  ];
  for (const c of list) {
    try { if (MediaRecorder.isTypeSupported(c.mime)) return c; } catch {}
  }
  return { mime: '', ext: 'webm' };
}

const ASPECT_MAP = {
  viewport: { label: '全画布', ratio: null },
  '9:16': { label: '9:16 竖屏', ratio: 9 / 16 },
  '1:1': { label: '1:1 方形', ratio: 1 },
  '16:9': { label: '16:9 横屏', ratio: 16 / 9 },
};

function computeCropRect(srcW, srcH, aspectId) {
  const ratio = ASPECT_MAP[aspectId]?.ratio || null;
  if (!ratio || srcW <= 0 || srcH <= 0) return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  const srcRatio = srcW / srcH;
  if (srcRatio > ratio) {
    const sw = Math.max(2, Math.round(srcH * ratio));
    return { sx: Math.floor((srcW - sw) * 0.5), sy: 0, sw, sh: srcH };
  }
  const sh = Math.max(2, Math.round(srcW / ratio));
  return { sx: 0, sy: Math.floor((srcH - sh) * 0.5), sw: srcW, sh };
}

function fmtRecClock(ms) {
  const totalSec = Math.max(0, (ms || 0) / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function captureCurrentLook(s) {
  const current = s.character?.current;
  if(current?.kind==='next06')return {character:'next06',next06Id:current.id,scene:s.scene?.id,
    ...(current.next06Look?{next06Look:{...current.next06Look}}:{})};
  const face = s.face?.expr;
  const preset = s.face?.matchPreset?.();
  const expression = face ? { face: { eye: face.eye, mouth: face.mouth, brow: face.brow, ...(preset ? { preset } : {}) } } : {};
  if (current?.kind === 'felt04' || s.character?.isFelt04) {
    const look = { character: 'felt04', scene: s.scene?.id, ...expression };
    for (const key of [
      'feltMaterial', 'feltSuit', 'feltTop', 'feltBottom', 'feltTopColor', 'feltBottomColor',
      'feltShoes', 'feltShoeStyle', 'feltShoeColor', 'feltFace', 'feltHair', 'feltHairColor',
    ]) {
      const value = current?.[key] ?? s.character[key];
      if (value !== undefined) look[key] = value;
    }
    return look;
  }
  const w = s.wardrobe;
  const hair = s.hair?.state;
  return {
    ...(current?.kind === 'native' ? { character: 'next03' } : {}),
    art: s.art?.style,
    scene: s.scene?.id,
    ...(w ? {
      wardrobe: {
        ...(w.selection?.top ? { top: w.selection.top } : {}),
        ...(w.selection?.bottom ? { bottom: w.selection.bottom } : {}),
        ...(w.selection?.footwear ? { footwear: w.selection.footwear } : {}),
        colors: { ...(w.colors || {}) },
      },
    } : {}),
    ...(hair ? { hair: { style: hair.style, color: hair.color, ...(hair.cap ? { cap: hair.cap } : {}) } } : {}),
    ...expression,
  };
}

// MotionLab solves still belong to 03 or 04. A local 06 display model
// must never select an unknown solver or write into another rig's folder.
function solverLook(s) {
  return s.character?.isNext06 ? {character:'next03'} : captureCurrentLook(s);
}

function describeCurrentLook(s) {
  const artName = s.art?.names?.[s.art?.style] || s.art?.style || '默认画风';
  const sceneName = s.scene?.names?.[s.scene?.id] || s.scene?.id || '默认场景';
  if(s.character?.isNext06)return `Next 06 · ${s.character.current.name} · ${sceneName}`;
  if (s.character?.isFelt04) return `Next 04 · ${sceneName} · ${captureCurrentLook(s).feltShoes ? '穿鞋' : '赤脚'}`;
  let wearName = '默认穿搭';
  const w = s.wardrobe;
  if (w) {
    if (w.inspecting) {
      wearName = '素模';
    } else {
      const sel = w.selection || {};
      const col = w.colors || {};
      const matched = w.palettes?.looks?.find(x =>
        ['top', 'bottom', 'footwear'].every(k => x[k] === sel[k] && x.colors?.[k] === col[k]),
      );
      if (matched?.name) {
        wearName = matched.name;
      } else {
        const topItem = w.catalog?.slots?.top?.find(x => x.id === sel.top);
        const botItem = w.catalog?.slots?.bottom?.find(x => x.id === sel.bottom);
        wearName = [topItem?.name || sel.top, botItem?.name || sel.bottom].filter(Boolean).join(' + ') || '自定义穿搭';
      }
    }
  }
  return `${artName} · ${sceneName} · ${wearName}`;
}

function captureCurrentBodyShape(s) {
  if (s.character?.isFelt04 || s.character?.isNext06 || !s.bodyShape?.state) return null;
  return { ...s.bodyShape.state };
}

export function createMocapController(s) {
  const api = createLocalApi();
  const host = s.mocapHost;
  const { THREE, bones, JOINTS, J, stage, toast, dialog, refreshUI, pause } = s.mob;

  // ---------- Instant 60fps Sequence Player ----------
  let seq = null; // { title, fps, duration, tStart, tEnd, keyframes, track, rawSeq, meta }
  let barOpen = false;
  let frameIdx = 0;
  let playing = false;
  let scrubbing = false;
  let playCursor = 0;
  let playStartCursor = 0;
  let playStartTs = 0;
  let speed = 1;
  let followCam = true;
  // Preserve user's chosen wardrobe, art style, and scene by default when loading ordinary MoCap sequences
  // (only explicitly saved `styled-*.json` files or manual opt-in override the user's current styling).
  let syncLookOnLoad = false;
  let savedFreeCam = null;
  let activeProjectRef = null; // { projectId, sequenceName }

  const _qA = new THREE.Quaternion();
  const _qB = new THREE.Quaternion();
  const _vPos = new THREE.Vector3();
  const _eul = new THREE.Euler(0, 0, 0, 'XYZ');

  // Hidden file picker for direct sequence JSON loading
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.hidden = true;
  document.body.append(fileInput);

  // Floating bottom playback bar (matches .smplx-bar aesthetics)
  const bar = document.createElement('div');
  bar.className = 'smplx-bar mc-bar ov';
  bar.hidden = true;
  bar.innerHTML = `
    <div class="sx-row sx-top">
      <button type="button" class="sx-btn" data-mc-prev title="上一帧 (←)">◀</button>
      <button type="button" class="sx-btn sx-play" data-mc-play title="播放/暂停 (空格)">▶</button>
      <button type="button" class="sx-btn" data-mc-next title="下一帧 (→)">▶|</button>
      <input type="range" class="sx-slider" data-mc-slider min="0" max="1" step="1" value="0">
      <span class="sx-meta" data-mc-meta>0/0</span>
      <select class="sx-speed" data-mc-speed title="播放倍速">
        <option value="0.25">0.25×</option>
        <option value="0.5">0.5×</option>
        <option value="1" selected>1× 原速</option>
        <option value="1.5">1.5×</option>
      </select>
    </div>
    <div class="sx-row sx-opts">
      <span class="sx-name" data-mc-name>动捕序列</span>
      <button type="button" class="sx-chip" data-mc-cam title="开启后跟随原视频动态运镜；关闭后可自由旋转镜头观察 3D 动作">原视频运镜</button>
      <button type="button" class="sx-chip" data-mc-fit title="全身居中取景">居中</button>
      <button type="button" class="sx-chip mc-direct-chip" data-mc-direct title="免手动录制：直接按当前镜头视角（或原视频运镜）、当前画风与画幅逐帧导出完整成片 MP4">导出当前镜头成片</button>
      <button type="button" class="sx-chip mc-rec-btn" data-mc-rec title="像摄像机一样实时拍摄 3D 画布，录制中可固定机位或自由旋转镜头">● 拍摄</button>
      <button type="button" class="sx-freeze" data-mc-freeze title="将本帧复制到工作台，编辑不会写回原动画">复制单帧</button>
      <button type="button" class="sx-chip mc-export-btn" data-mc-export hidden title="离线逐帧渲染工程 MP4 与原视频对比">离线出对比 MP4</button>
      <button type="button" class="sx-close" data-mc-close title="收起播放条（保留当前序列）">✕</button>
    </div>`;
  stage.append(bar);

  const reopenPill = document.createElement('div');
  reopenPill.className = 'smplx-reopen mc-reopen ov';
  reopenPill.hidden = true;
  reopenPill.innerHTML = `
    <button type="button" class="sx-pill-open" data-mc-reopen title="重新打开动捕序列播放条">
      <span class="sx-pill-dot"></span>
      <span data-mc-pill-label>动捕序列</span>
    </button>
    <button type="button" class="sx-pill-drop" data-mc-drop title="移除当前动捕序列">✕</button>`;
  stage.append(reopenPill);

  const elPrev = bar.querySelector('[data-mc-prev]');
  const elPlay = bar.querySelector('[data-mc-play]');
  const elNext = bar.querySelector('[data-mc-next]');
  const elSlider = bar.querySelector('[data-mc-slider]');
  const elMeta = bar.querySelector('[data-mc-meta]');
  const elSpeed = bar.querySelector('[data-mc-speed]');
  const elName = bar.querySelector('[data-mc-name]');
  const elCam = bar.querySelector('[data-mc-cam]');
  const elFit = bar.querySelector('[data-mc-fit]');
  const elDirect = bar.querySelector('[data-mc-direct]');
  const elRec = bar.querySelector('[data-mc-rec]');
  const elFreeze = bar.querySelector('[data-mc-freeze]');
  const elExport = bar.querySelector('[data-mc-export]');
  const elClose = bar.querySelector('[data-mc-close]');
  const elReopen = reopenPill.querySelector('[data-mc-reopen]');
  const elPillLabel = reopenPill.querySelector('[data-mc-pill-label]');
  const elDrop = reopenPill.querySelector('[data-mc-drop]');

  // ---------- Live 3D Camera Recorder, Direct Exporter & Viewfinder Overlay ----------
  let recAspect = 'viewport'; // 'viewport' | '9:16' | '1:1' | '16:9'
  let recMode = 'free';       // 'free' (manual start/stop, CFR slot-paced) | 'full' (0 -> N-1 frame-locked)
  let recFpsPref = 'auto';    // 'auto' (match sequence original FPS!) | 24 | 30 | 60
  let recRunFps = 30;
  let recHideAux = true;
  let recording = false;
  let recSaving = false;
  let directExporting = false;
  let directExportCancel = false;
  let directExportDone = 0;
  let directExportTotal = 0;
  let recLockStep = false;
  let recLockIdx = 0;
  let recLockTotal = 0;
  let recLockReady = false;
  let recEncodedSlots = 0;
  let recFullPassStopping = false;
  let recStartMs = 0;
  let recNextCapTs = 0;
  let recFirstFrameMs = 0;
  let recLastFrameMs = 0;
  let recFrames = 0;
  let recCanvas = null;
  let recCtx = null;
  let recDirectStream = false;
  let recOutW = 0;
  let recOutH = 0;
  let recEncoder = null;
  let recH264Chunks = null;
  let recEncoderErr = null;
  let recStream = null;
  let recRecorder = null;
  let recChunks = [];
  let recFallbackJpegs = null;
  let recFallbackStartMs = 0;
  let recJpegPending = false;
  let recJpegPromise = null;
  let recMimeInfo = null;
  let recStopPromise = null;
  let recPrevClean = null;
  let recHudTimer = null;
  let lastCapture = null; // { filename, dir, sizeBytes, downloadUrl, blobUrl? }

  function getSeqFps() {
    const f = Number(seq?.fps);
    return Number.isFinite(f) && f >= 10 && f <= 120 ? +f.toFixed(3) : 30;
  }

  function getOutFps() {
    if (recFpsPref === 'auto') return Math.max(12, Math.min(60, Math.round(getSeqFps())));
    return Math.max(12, Math.min(60, Math.round(Number(recFpsPref) || 30)));
  }

  const vfOverlay = document.createElement('div');
  vfOverlay.className = 'mc-vf';
  vfOverlay.hidden = true;
  vfOverlay.innerHTML = `<div class="mc-vf-box"><span class="mc-vf-tag" data-mc-vf-tag></span><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i></div>`;
  stage.append(vfOverlay);
  const vfBox = vfOverlay.querySelector('.mc-vf-box');
  const vfTag = vfOverlay.querySelector('[data-mc-vf-tag]');

  const recHud = document.createElement('div');
  recHud.className = 'mc-rec-hud ov';
  recHud.hidden = true;
  recHud.innerHTML = `
    <span class="mc-rec-dot"></span>
    <span class="mc-rec-time" data-mc-rec-time>REC 00:00.0</span>
    <span class="mc-rec-hint" data-mc-rec-hint>自由运镜中</span>
    <button type="button" class="mc-rec-stop" data-mc-rec-stop>■ 停止并保存</button>`;
  stage.append(recHud);
  const elHudTime = recHud.querySelector('[data-mc-rec-time]');
  const elHudHint = recHud.querySelector('[data-mc-rec-hint]');
  const elHudStop = recHud.querySelector('[data-mc-rec-stop]');

  function syncViewfinder() {
    const busyShoot = recording || directExporting;
    const show = recAspect !== 'viewport' && (busyShoot || document.getElementById('app')?.dataset.area === 'mocap');
    vfOverlay.hidden = !show;
    if (!show) return;
    const sw = Math.max(1, stage.clientWidth || 1);
    const sh = Math.max(1, stage.clientHeight || 1);
    const crop = computeCropRect(sw, sh, recAspect);
    vfBox.style.left = crop.sx + 'px';
    vfBox.style.top = crop.sy + 'px';
    vfBox.style.width = crop.sw + 'px';
    vfBox.style.height = crop.sh + 'px';
    vfBox.classList.toggle('rec', busyShoot);
    const label = ASPECT_MAP[recAspect]?.label || recAspect;
    vfTag.textContent = directExporting ? `导出成片中 · ${label}` : recording ? `● 拍摄中 · ${label}` : `${label}取景框 · 可拖拽旋转镜头`;
  }
  new ResizeObserver(syncViewfinder).observe(stage);
  const appEl = document.getElementById('app');
  if (appEl) new MutationObserver(syncViewfinder).observe(appEl, { attributes: true, attributeFilter: ['data-area'] });

  function syncRecHud() {
    recHud.hidden = !recording && !directExporting && !recSaving;
    if (recSaving) {
      recHud.classList.add('saving');
      elHudTime.textContent = '封装中…';
      elHudHint.textContent = '正在生成标准 MP4 视频';
      elHudStop.hidden = true;
      return;
    }
    recHud.classList.remove('saving');
    elHudStop.hidden = false;
    if (directExporting) {
      const pct = Math.min(100, Math.round((directExportDone / Math.max(1, directExportTotal)) * 100));
      elHudTime.textContent = `导出 ${pct}%`;
      elHudHint.textContent = `逐帧直出当前镜头成片 (${directExportDone}/${directExportTotal} 帧)`;
      elHudStop.textContent = '■ 取消导出';
      return;
    }
    elHudStop.textContent = '■ 停止并保存';
    if (!recording) return;
    if (recLockStep && seq) {
      const pct = Math.min(100, Math.round((recLockIdx / Math.max(1, recLockTotal || seq.keyframes.length)) * 100));
      elHudTime.textContent = `REC ${pct}%`;
      elHudHint.textContent = `锁帧拍摄 ${recLockIdx}/${recLockTotal || seq.keyframes.length} · ${followCam && seq.track ? '原视频运镜' : '可自由转镜头'}`;
    } else {
      elHudTime.textContent = 'REC ' + fmtRecClock(performance.now() - recStartMs);
      elHudHint.textContent = followCam && seq?.track ? '原视频运镜拍摄中' : '自由/固定机位 · 可拖拽转镜头';
    }
    if (elRec) {
      elRec.textContent = recLockStep && seq
        ? `■ ${Math.min(100, Math.round((recLockIdx / Math.max(1, recLockTotal || seq.keyframes.length)) * 100))}%`
        : '■ ' + fmtRecClock(performance.now() - recStartMs);
    }
  }

  function encodeWebCodecsFrame(srcCanvas, timestampUs, keyFrame) {
    const sw = srcCanvas.width, sh = srcCanvas.height;
    let vf = null;
    try {
      if (recDirectStream) {
        vf = new VideoFrame(srcCanvas, {
          timestamp: timestampUs,
          visibleRect: { x: 0, y: 0, width: Math.min(recOutW, sw & ~1), height: Math.min(recOutH, sh & ~1) },
        });
      } else if (recCtx && recCanvas) {
        const crop = computeCropRect(sw, sh, recAspect);
        recCtx.drawImage(srcCanvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, recCanvas.width, recCanvas.height);
        vf = new VideoFrame(recCanvas, { timestamp: timestampUs });
      }
      if (vf && recEncoder && recEncoder.state === 'configured') {
        recEncoder.encode(vf, { keyFrame });
        return true;
      }
    } catch (e) {
      recEncoderErr = String(e);
    } finally {
      try { vf?.close(); } catch {}
    }
    return false;
  }

  function captureFrame(srcCanvas, ts) {
    if (!recording || !srcCanvas) return;
    const sw = srcCanvas.width, sh = srcCanvas.height;
    if (!sw || !sh) return;

    // Tier 1A: Frame-locked full-clip shooting (0 -> totalOut-1 exact 1:1 duration sync, ZERO clock drift!)
    if (recEncoder && recLockStep && seq) {
      if (!recLockReady || recEncoder.state !== 'configured') return;
      recLockReady = false;
      const outFps = recRunFps;
      const idx = recLockIdx;
      const timestampUs = Math.round(idx * (1_000_000 / outFps));
      if (encodeWebCodecsFrame(srcCanvas, timestampUs, idx % Math.max(15, Math.round(outFps * 2)) === 0)) {
        recFrames++;
        recLockIdx++;
        if (recLockIdx >= recLockTotal && !recFullPassStopping) {
          recFullPassStopping = true;
          stopRecording();
        }
      }
      return;
    }

    // Tier 1B: Free manual shooting with exact CFR time-slot pacing (NEVER drifts even across lag spikes!)
    if (recEncoder) {
      if (recEncoder.state !== 'configured' || recEncoder.encodeQueueSize > 8) return;
      const tNow = performance.now();
      if (!recFirstFrameMs) recFirstFrameMs = tNow;
      recLastFrameMs = tNow;
      const outFps = recRunFps;
      const targetSlot = Math.floor((tNow - recFirstFrameMs) * (outFps / 1000));
      if (recEncodedSlots > 0 && targetSlot < recEncodedSlots) return;
      // Fill any missed slots (up to 8 frames per hiccup) so elapsed time stays strictly 1:1 locked!
      const fillCount = Math.max(1, Math.min(8, targetSlot - recEncodedSlots + 1));
      const keyEvery = Math.max(15, Math.round(outFps * 2));
      for (let k = 0; k < fillCount; k++) {
        if (recEncoder.encodeQueueSize > 10) break;
        const slot = recEncodedSlots;
        const timestampUs = Math.round(slot * (1_000_000 / outFps));
        if (encodeWebCodecsFrame(srcCanvas, timestampUs, slot % keyEvery === 0)) {
          recEncodedSlots++;
          recFrames++;
        }
      }
      return;
    }

    const now = ts || performance.now();
    const stepMs = 1000 / recRunFps;
    if (!recNextCapTs) {
      recNextCapTs = now + stepMs;
    } else if (now < recNextCapTs - 6) {
      return;
    } else {
      recNextCapTs += stepMs;
      if (now - recNextCapTs > stepMs * 2) recNextCapTs = now + stepMs;
    }

    recFrames++;

    // Tier 2/3 fallback: MediaRecorder (with lazy MJPEG fallback if MediaRecorder stays empty)
    if (recDirectStream) {
      if (recChunks.length > 0) {
        recFallbackJpegs = null;
        return;
      }
      if (!recFallbackJpegs || (performance.now() - recStartMs) < 450) return;
      if (!recCanvas) {
        recCanvas = document.createElement('canvas');
        recCanvas.width = recOutW;
        recCanvas.height = recOutH;
        recCtx = recCanvas.getContext('2d', { alpha: false, desynchronized: true });
      }
    }

    if (!recCtx || !recCanvas) return;
    const crop = computeCropRect(sw, sh, recAspect);
    recCtx.drawImage(srcCanvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, recCanvas.width, recCanvas.height);
    if (!recDirectStream) {
      const track = recStream?.getVideoTracks?.()[0];
      if (track?.requestFrame) {
        try { track.requestFrame(); } catch {}
      }
    }
    if (recChunks.length > 0) {
      recFallbackJpegs = null;
    } else if (recFallbackJpegs && (performance.now() - recStartMs) >= 450 && !recJpegPending && recFallbackJpegs.length < 1800) {
      if (!recFallbackStartMs) recFallbackStartMs = performance.now();
      recJpegPending = true;
      const targetArr = recFallbackJpegs;
      recJpegPromise = new Promise(resolve => {
        recCanvas.toBlob(blob => {
          recJpegPending = false;
          if (blob && targetArr === recFallbackJpegs) targetArr.push(blob);
          resolve();
        }, 'image/jpeg', 0.88);
      });
    }
  }

  async function startRecording(opts = {}) {
    if (recording || directExporting || recSaving) return false;
    const mode = opts.mode || recMode;
    if (mode === 'full' && (!seq || seq.keyframes.length < 2)) {
      toast('「拍完整一遍」需要先载入一个动捕序列；已自动切为自由拍摄模式');
      recMode = 'free';
    } else {
      recMode = mode;
    }
    const useLocalServer = !!(api && !api.legacyServer);
    const srcCanvas = s.mob.renderer?.domElement;
    if (!srcCanvas) {
      dialog({ title: '无法启动拍摄', desc: '未找到 3D 渲染画布，请刷新页面后重试。' });
      return false;
    }

    // Ensure any freshly selected garment, art style shader, or 3D scene has finished loading before frame 0!
    try { await s.PS?.whenLookReady?.(); } catch {}
    try { await s.art?.whenReady?.(); } catch {}
    host.markLiveShadowDirty(true);

    const outFps = getOutFps();
    const srcFps = getSeqFps();
    recRunFps = outFps;

    const crop = computeCropRect(srcCanvas.width || 1280, srcCanvas.height || 720, recAspect);
    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(crop.sw, crop.sh, 1));
    const outW = Math.max(128, Math.round(crop.sw * scale) & ~1);
    const outH = Math.max(128, Math.round(crop.sh * scale) & ~1);
    recOutW = outW;
    recOutH = outH;
    recDirectStream = (recAspect === 'viewport' && scale >= 0.999);

    recEncoder = null;
    recH264Chunks = null;
    recEncoderErr = null;
    recLockStep = false;
    recLockIdx = 0;
    recLockTotal = 0;
    recLockReady = false;
    recEncodedSlots = 0;
    recStream = null;
    recRecorder = null;
    recStopPromise = null;
    recChunks = [];
    recFallbackJpegs = null;
    recFallbackStartMs = 0;
    recJpegPending = false;
    recMimeInfo = null;

    // Tier 1: Prefer WebCodecs VideoEncoder (prefer-software OpenH264: 0ms startup, 180+ FPS throughput)
    const wcCfg = useLocalServer ? await pickWebCodecsConfig(outW, outH, outFps) : null;
    if (wcCfg) {
      const h264Buf = [];
      recH264Chunks = h264Buf;
      if (recDirectStream) {
        recCanvas = null;
        recCtx = null;
      } else {
        recCanvas = document.createElement('canvas');
        recCanvas.width = outW;
        recCanvas.height = outH;
        recCtx = recCanvas.getContext('2d', { alpha: false, desynchronized: true });
      }
      recEncoder = new VideoEncoder({
        output: chunk => {
          const u8 = new Uint8Array(chunk.byteLength);
          chunk.copyTo(u8);
          h264Buf.push(u8);
        },
        error: e => { recEncoderErr = String(e); },
      });
      recEncoder.configure(wcCfg);
      if (recMode === 'full' && seq && seq.keyframes.length > 1) {
        const sameFps = Math.abs(outFps - srcFps) < 0.05;
        recLockTotal = sameFps ? seq.keyframes.length : Math.max(2, Math.round(seq.keyframes.length * outFps / srcFps));
        recLockStep = true;
      }
    } else {
      const fmt = pickRecordMime();
      if (!fmt || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
        dialog({ title: '无法启动拍摄', desc: '当前浏览器不支持画布实时录像（WebCodecs / MediaRecorder）。请使用最新版 Chrome 或 Edge。' });
        return false;
      }
      if (recDirectStream) {
        recCanvas = null;
        recCtx = null;
        recStream = srcCanvas.captureStream(outFps);
      } else {
        recCanvas = document.createElement('canvas');
        recCanvas.width = outW;
        recCanvas.height = outH;
        recCtx = recCanvas.getContext('2d', { alpha: false, desynchronized: true });
        recCtx.drawImage(srcCanvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);
        recStream = recCanvas.captureStream(0);
        const tr0 = recStream.getVideoTracks?.()[0];
        if (tr0?.requestFrame) { try { tr0.requestFrame(); } catch {} }
      }
      recFallbackJpegs = useLocalServer ? [] : null;
      recMimeInfo = fmt;
      try {
        const mOpts = { videoBitsPerSecond: outW * outH > 1280 * 720 ? 10_000_000 : 7_000_000 };
        if (fmt.mime) mOpts.mimeType = fmt.mime;
        recRecorder = new MediaRecorder(recStream, mOpts);
      } catch {
        recRecorder = new MediaRecorder(recStream);
      }
      recRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) {
          recChunks.push(e.data);
          recFallbackJpegs = null;
        }
      };
      recStopPromise = new Promise(resolve => { recRecorder.onstop = resolve; });
    }

    // Cleanly hide gizmos/markers/balance rings during the shoot if enabled
    recPrevClean = null;
    if (recHideAux && s.viewOverlay && !s.viewOverlay.clean) {
      recPrevClean = false;
      s.viewOverlay.setClean(true, { silent: true });
    }

    recFullPassStopping = false;
    recFrames = 0;
    recNextCapTs = 0;
    recFirstFrameMs = 0;
    recLastFrameMs = 0;
    recStartMs = performance.now();
    recording = true;

    if (seq && seq.keyframes.length > 1) {
      if (recLockStep) {
        // Frame-locked stepping owns frame advancement inside tick() -> captureFrame()!
        playing = false;
        playStartTs = 0;
        recLockIdx = 0;
        recLockReady = false;
      } else if (recMode === 'full') {
        applyFrame(0, { livePlay: false });
        playCursor = 0;
        setPlaying(true);
      } else if (!playing) {
        setPlaying(true);
      }
    }

    if (recRecorder) recRecorder.start(200);
    syncBar();
    syncViewfinder();
    syncRecHud();
    renderPanel();
    host.invalidateStage();
    recHudTimer = setInterval(syncRecHud, 120);
    toast(recLockStep
      ? `开始锁帧拍摄整段（${outW}×${outH} · 输出 ${outFps}fps · 零时长误差）`
      : recMode === 'full'
        ? `开始整段拍摄（${outW}×${outH} @ ${outFps}fps），播完自动停止并保存`
        : `开始拍摄（${outW}×${outH} @ ${outFps}fps）· 可固定机位或随时拖拽旋转镜头`);
    return true;
  }

  async function stopRecording({ cancel = false } = {}) {
    if (!recording) return null;
    recording = false;
    const wasLockStep = recLockStep;
    recLockStep = false;
    recLockReady = false;
    recFullPassStopping = false;
    if (recHudTimer) { clearInterval(recHudTimer); recHudTimer = null; }

    if (recPrevClean !== null && s.viewOverlay) {
      s.viewOverlay.setClean(recPrevClean, { silent: true });
      recPrevClean = null;
    }

    const encoder = recEncoder;
    const h264Chunks = recH264Chunks;
    const outFps = recRunFps;
    const srcFps = getSeqFps();
    const recorder = recRecorder;
    const stopP = recStopPromise;
    const stream = recStream;
    const chunks = recChunks;
    const jpegs = recFallbackJpegs;
    const fbStart = recFallbackStartMs;
    const nowStop = performance.now();
    const elapsedSec = Math.max(0.2, (nowStop - (fbStart && !chunks.length ? fbStart : recStartMs)) / 1000);
    const fmt = recMimeInfo;
    recEncoder = null;
    recH264Chunks = null;
    recRecorder = null;
    recStopPromise = null;
    recStream = null;
    recDirectStream = false;
    recCanvas = null;
    recCtx = null;

    if (encoder) {
      try {
        if (encoder.state === 'configured') await encoder.flush();
      } catch {}
      try { encoder.close(); } catch {}
    }
    if (recorder && recorder.state !== 'inactive') {
      try { if (recorder.state === 'recording') recorder.requestData(); } catch {}
      try { recorder.stop(); } catch {}
    }
    if (stopP) await stopP;
    if (recJpegPromise) {
      try { await recJpegPromise; } catch {}
      recJpegPromise = null;
    }
    recFallbackJpegs = null;
    if (stream) {
      for (const tr of stream.getTracks()) { try { tr.stop(); } catch {} }
    }

    syncBar();
    syncViewfinder();

    const useWebCodecs = !!(h264Chunks && h264Chunks.length);
    const useMjpegFallback = !useWebCodecs && !chunks.length && !!(jpegs && jpegs.length);
    if (cancel || (!useWebCodecs && !chunks.length && !useMjpegFallback)) {
      syncRecHud();
      renderPanel();
      toast(cancel ? '已取消拍摄' : '未捕获到有效画面，请重试');
      return null;
    }

    let mimeType, rawExt, inFps, rawBlob;
    if (useWebCodecs) {
      mimeType = 'application/octet-stream';
      rawExt = 'h264';
      // Both frame-locked full shoot (sub-frame SLERP sampled at outFps) and CFR free shoot are strictly paced at `outFps`!
      inFps = outFps;
      rawBlob = new Blob(h264Chunks, { type: mimeType });
    } else if (useMjpegFallback) {
      mimeType = 'application/octet-stream';
      rawExt = 'mjpeg';
      inFps = Math.max(1, Math.min(outFps, +(jpegs.length / elapsedSec).toFixed(2)));
      rawBlob = new Blob(jpegs, { type: mimeType });
    } else {
      mimeType = recorder?.mimeType || fmt?.mime || 'video/webm';
      rawExt = mimeType.includes('mp4') ? 'mp4' : 'webm';
      inFps = outFps;
      rawBlob = new Blob(chunks, { type: mimeType });
    }
    const baseLabel = (seq?.title || 'pose-shoot').replace(/[^\w\u4e00-\u9fa5-]+/g, '-').slice(0, 40) || 'shoot';

    recSaving = true;
    syncRecHud();
    renderPanel();

    try {
      if (api && !api.legacyServer) {
        const res = await api.saveRecording(rawBlob, {
          projectId: activeProjectRef?.projectId || '',
          ext: rawExt,
          fps: outFps,
          inFps,
          prefix: 'shoot',
          label: baseLabel,
        });
        lastCapture = {
          filename: res.filename,
          dir: res.dir,
          sizeBytes: res.sizeBytes,
          downloadUrl: res.downloadUrl,
          projectId: res.projectId,
        };
        try {
          const mp4Blob = await api.fetchAuthBlob(res.downloadUrl);
          triggerBlobDownload(mp4Blob, res.filename);
        } catch {}
        await refreshProjects();
        toast(`拍摄完成！已保存并下载：${res.filename}（${fmtSize(res.sizeBytes)}）`);
        return lastCapture;
      } else {
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
        const fname = `shoot-${baseLabel}-${stamp}.${rawExt}`;
        triggerBlobDownload(rawBlob, fname);
        lastCapture = { filename: fname, dir: null, sizeBytes: rawBlob.size, downloadUrl: null };
        toast(`拍摄完成！已下载：${fname}（${fmtSize(rawBlob.size)}）`);
        return lastCapture;
      }
    } catch (err) {
      // Fallback: never lose the user's recorded footage even if server save fails!
      const fname = `shoot-${baseLabel}.${rawExt}`;
      triggerBlobDownload(rawBlob, fname);
      toast(`服务端封装失败，已直接下载原始录像：${fname}（${err.message}）`);
      return null;
    } finally {
      recSaving = false;
      syncRecHud();
      syncBar();
      renderPanel();
    }
  }

  // Turbo Direct Current-Camera Full-Clip Exporter (zero manual recording, zero clock drift, 100% WYSIWYG!)
  async function directExportCurrentCamera() {
    if (recording || directExporting || recSaving) return null;
    if (!seq || seq.keyframes.length < 2) {
      dialog({ title: '请先载入动捕序列', desc: '先在左侧点开任意动捕工程序列，再点「直接导出当前镜头成片」。' });
      return null;
    }
    if (!api || api.legacyServer) {
      dialog({ title: '需要本地服务', desc: '「直接导出当前镜头成片」需要通过本机 npm start 封装标准 MP4，请先启动最新 npm start 后重试。' });
      return null;
    }
    const srcCanvas = s.mob.renderer?.domElement;
    if (!srcCanvas) return null;

    // Ensure any freshly selected garment, art style shader, or 3D scene has finished loading before frame 0!
    try { await s.PS?.whenLookReady?.(); } catch {}
    try { await s.art?.whenReady?.(); } catch {}
    host.markLiveShadowDirty(true);

    const srcFps = getSeqFps();
    const outFps = getOutFps();
    const srcN = seq.keyframes.length;
    const sameFps = Math.abs(outFps - srcFps) < 0.05;
    const totalOut = sameFps ? srcN : Math.max(2, Math.round(srcN * outFps / srcFps));
    const crop = computeCropRect(srcCanvas.width || 1280, srcCanvas.height || 720, recAspect);
    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(crop.sw, crop.sh, 1));
    const outW = Math.max(128, Math.round(crop.sw * scale) & ~1);
    const outH = Math.max(128, Math.round(crop.sh * scale) & ~1);

    const wcCfg = await pickWebCodecsConfig(outW, outH, outFps);
    if (!wcCfg) {
      dialog({ title: '无法启动直出导片', desc: '当前浏览器不支持 WebCodecs H.264 编码，请使用最新版 Chrome 或 Edge。' });
      return null;
    }

    const prevFrame = frameIdx;
    const prevPlaying = playing;
    const prevOrbit = s.mob.orbit ? s.mob.orbit.enabled : null;
    const prevClean = recHideAux && s.viewOverlay && !s.viewOverlay.clean ? false : null;
    if (prevClean === false) s.viewOverlay.setClean(true, { silent: true });
    if (s.mob.orbit) s.mob.orbit.enabled = false;
    playing = false;
    playStartTs = 0;

    const directNoCopy = (recAspect === 'viewport' && scale >= 0.999);
    const c2 = directNoCopy ? null : document.createElement('canvas');
    if (c2) { c2.width = outW; c2.height = outH; }
    const ctx2 = c2 ? c2.getContext('2d', { alpha: false, desynchronized: true }) : null;

    const chunks = [];
    let encErr = null;
    const enc = new VideoEncoder({
      output: ch => {
        const u8 = new Uint8Array(ch.byteLength);
        ch.copyTo(u8);
        chunks.push(u8);
      },
      error: e => { encErr = String(e); },
    });
    enc.configure(wcCfg);

    directExporting = true;
    directExportCancel = false;
    directExportDone = 0;
    directExportTotal = totalOut;
    syncBar();
    syncViewfinder();
    syncRecHud();
    renderPanel();
    toast(`开始直出当前镜头成片（${totalOut} 帧 · ${outW}×${outH} @ ${outFps}fps）…`);

    let result = null;
    try {
      const keyEvery = Math.max(15, Math.round(outFps * 2));
      const waitDequeue = () => new Promise(resolve => {
        let done = false;
        const fin = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
        const t = setTimeout(fin, 40);
        enc.addEventListener('dequeue', fin, { once: true });
      });
      for (let f = 0; f < totalOut; f++) {
        if (directExportCancel || encErr) break;
        while (enc.encodeQueueSize > 16 && !directExportCancel && !encErr) {
          await waitDequeue();
        }
        if (directExportCancel || encErr) break;
        if (sameFps) {
          applyFrame(f, { livePlay: true, subAlpha: 0, skipInvalidate: true });
        } else {
          // Exact SLERP sub-frame sampling at outFps: silky motion, zero drop-frame judder, exact total duration!
          const cursor = Math.min(srcN - 1, f * (srcFps / outFps));
          const baseIdx = Math.floor(cursor);
          const alpha = baseIdx < srcN - 1 ? cursor - baseIdx : 0;
          applyFrame(baseIdx, { livePlay: true, subAlpha: alpha, skipInvalidate: true });
        }
        host.renderFrameNow();
        const tsUs = Math.round(f * (1_000_000 / outFps));
        let vf = null;
        try {
          if (directNoCopy) {
            vf = new VideoFrame(srcCanvas, {
              timestamp: tsUs,
              visibleRect: { x: 0, y: 0, width: Math.min(outW, srcCanvas.width & ~1), height: Math.min(outH, srcCanvas.height & ~1) },
            });
          } else {
            const cRect = computeCropRect(srcCanvas.width, srcCanvas.height, recAspect);
            ctx2.drawImage(srcCanvas, cRect.sx, cRect.sy, cRect.sw, cRect.sh, 0, 0, outW, outH);
            vf = new VideoFrame(c2, { timestamp: tsUs });
          }
          enc.encode(vf, { keyFrame: f % keyEvery === 0 });
        } finally {
          try { vf?.close(); } catch {}
        }
        directExportDone = f + 1;
        if ((f % 8) === 7 || f === totalOut - 1) {
          syncRecHud();
          syncBar();
          await new Promise(r => setTimeout(r, 0));
        }
      }
      if (enc.state === 'configured') await enc.flush();
      enc.close();

      if (directExportCancel) {
        toast('已取消成片导出');
        return null;
      }
      if (encErr || !chunks.length) {
        throw new Error(encErr || '未生成有效视频流');
      }

      directExporting = false;
      recSaving = true;
      syncRecHud();
      renderPanel();

      const rawBlob = new Blob(chunks, { type: 'application/octet-stream' });
      const baseLabel = (seq.title || 'pose-export').replace(/[^\w\u4e00-\u9fa5-]+/g, '-').slice(0, 40) || 'export';
      const res = await api.saveRecording(rawBlob, {
        projectId: activeProjectRef?.projectId || '',
        ext: 'h264',
        fps: outFps,
        inFps: outFps,
        prefix: 'export',
        label: baseLabel,
      });
      lastCapture = {
        filename: res.filename,
        dir: res.dir,
        sizeBytes: res.sizeBytes,
        downloadUrl: res.downloadUrl,
        projectId: res.projectId,
      };
      try {
        const mp4Blob = await api.fetchAuthBlob(res.downloadUrl);
        triggerBlobDownload(mp4Blob, res.filename);
      } catch {}
      await refreshProjects();
      toast(`当前镜头成片已导出：${res.filename}（${fmtSize(res.sizeBytes)} · ${outFps}fps 精确同步）`);
      result = lastCapture;
    } catch (err) {
      try { enc.close(); } catch {}
      dialog({ title: '导出当前镜头成片失败', desc: err.message });
    } finally {
      directExporting = false;
      directExportCancel = false;
      recSaving = false;
      if (prevOrbit !== null && s.mob.orbit) s.mob.orbit.enabled = prevOrbit;
      if (prevClean === false && s.viewOverlay) s.viewOverlay.setClean(false, { silent: true });
      if (seq) {
        applyFrame(prevFrame, { livePlay: false });
        if (prevPlaying) setPlaying(true);
      }
      syncRecHud();
      syncViewfinder();
      syncBar();
      renderPanel();
    }
    return result;
  }

  elHudStop.onclick = () => {
    if (directExporting) { directExportCancel = true; return; }
    stopRecording();
  };

  const uiListeners = new Set();
  const notifyUI = () => { for (const fn of uiListeners) { try { fn(); } catch {} } };

  function syncBar() {
    const has = !!seq && seq.keyframes.length > 0;
    reopenPill.hidden = !has || barOpen;
    if (!has) return;
    const n = seq.keyframes.length;
    elSlider.max = String(Math.max(0, n - 1));
    elSlider.value = String(frameIdx);
    const tSec = seq.keyframes[frameIdx]?.t ?? (frameIdx / seq.fps);
    elMeta.textContent = `${frameIdx}/${n - 1} · ${tSec.toFixed(2)}s`;
    elPlay.textContent = playing ? '⏸' : '▶';
    elName.textContent = seq.title;
    elName.title = seq.title;
    elCam.hidden = !seq.track;
    elCam.classList.toggle('on', !!seq.track && followCam);
    elCam.textContent = followCam ? seq.cameraLabel : '自由镜头';
    elCam.title = followCam ? '切到自由镜头并保留当前视角' : '回到序列的原片机位';
    if (elDirect) {
      elDirect.disabled = recording || directExporting || recSaving || !(api && !api.legacyServer);
      elDirect.textContent = directExporting ? `导出中 ${Math.min(100, Math.round((directExportDone / Math.max(1, directExportTotal)) * 100))}%` : '导出当前镜头成片';
    }
    if (elRec) {
      elRec.classList.toggle('recording', recording);
      elRec.disabled = recSaving || directExporting;
      elRec.textContent = recSaving ? '封装中…' : recording ? (recLockStep ? `■ ${Math.min(100, Math.round((recLockIdx / Math.max(1, recLockTotal || n)) * 100))}%` : ('■ ' + fmtRecClock(performance.now() - recStartMs))) : '● 拍摄';
    }
    elExport.hidden = s.character?.isNext06 || !(api && activeProjectRef?.projectId && activeProjectRef?.sequenceName);
    elPillLabel.textContent = `动捕：${seq.title} · ${frameIdx}/${n - 1}`;
  }

  function normalizeCamSpec(cam, fallbackKeys = null) {
    const p = Array.isArray(cam?.p) ? cam.p : Array.isArray(cam?.position) ? cam.position : null;
    const t = Array.isArray(cam?.t) ? cam.t : Array.isArray(cam?.target) ? cam.target : null;
    const f = Number.isFinite(cam?.f) ? cam.f : Number.isFinite(cam?.fov) ? cam.fov : null;
    const r = Number.isFinite(cam?.r) ? cam.r : Number.isFinite(cam?.roll) ? cam.roll : 0;
    const l = cam?.l || cam?.lens || null;
    if (p && t) {
      return { p: p.slice(0, 3), t: t.slice(0, 3), f: f || 32, ...(Math.abs(r) > 1e-4 ? { r } : {}), ...(l ? { l } : {}) };
    }
    if (Array.isArray(fallbackKeys) && fallbackKeys.length) {
      const k0 = fallbackKeys[0];
      if (Array.isArray(k0?.p) && Array.isArray(k0?.target)) {
        return {
          p: k0.p.slice(0, 3),
          t: k0.target.slice(0, 3),
          f: Number.isFinite(k0.f) ? k0.f : 32,
          ...(Number.isFinite(k0.roll) && Math.abs(k0.roll) > 1e-4 ? { r: k0.roll } : {}),
        };
      }
    }
    const cur = s.camState();
    // Strip transient lens/ortho/floor overrides so a MoCap track never inherits fisheye/ortho from prior viewport state.
    return { p: cur.p, t: cur.t, f: Number.isFinite(cur.f) ? cur.f : 32 };
  }

  function decodeKeyframes(rawSeq) {
    const kfsIn = Array.isArray(rawSeq?.keyframes) ? rawSeq.keyframes : [];
    if (!kfsIn.length) throw new Error('动作序列缺少 keyframes 数组');
    // CLI output fps can differ from the calibrated keyframe rate. This
    // player advances a key at a time and needs the original sample rate.
    const fps = host.prepareSequence?.(rawSeq) ??
      (Number.isFinite(rawSeq.fps) && rawSeq.fps > 0 ? rawSeq.fps : 30);
    const n = kfsIn.length;
    const defaultDur = Number.isFinite(rawSeq.duration) && rawSeq.duration > 0 ? rawSeq.duration : Math.max(0.1, (n - 1) / fps);
    const jointIds = JOINTS.map(j => j.id);

    const decoded = kfsIn.map((kf, i) => {
      const t = Number.isFinite(kf.t) ? kf.t : (n > 1 ? i / (n - 1) * defaultDur : 0);
      const qMap = {};
      const poseObj = kf.pose || {};
      for (const id of jointIds) {
        const deg = poseObj[id];
        if (Array.isArray(deg) && deg.length >= 3) {
          const x = (+deg[0] || 0) * RAD;
          const y = J[id]?.hinge ? 0 : (+deg[1] || 0) * RAD;
          const z = J[id]?.hinge ? 0 : (+deg[2] || 0) * RAD;
          _eul.set(x, y, z, 'XYZ');
          qMap[id] = new THREE.Quaternion().setFromEuler(_eul);
        } else {
          qMap[id] = J[id]?.restQ ? J[id].restQ.clone() : new THREE.Quaternion();
        }
      }
      const off = Array.isArray(kf.pelvisOffset) && kf.pelvisOffset.length >= 3
        ? new THREE.Vector3(+kf.pelvisOffset[0] || 0, +kf.pelvisOffset[1] || 0, +kf.pelvisOffset[2] || 0)
        : new THREE.Vector3();
      return {
        t,
        q: qMap,
        off,
        scapula03: Number.isFinite(kf.scapula03) ? kf.scapula03 : 0,
        hands: kf.hands || null,
        fingers: kf.fingers || null,
      };
    }).sort((a, b) => a.t - b.t);

    const tStart = decoded[0].t;
    const tEnd = decoded.length > 1 ? decoded[decoded.length - 1].t : tStart + defaultDur;

    let track = null;
    if (rawSeq.cameraTrack && typeof rawSeq.cameraTrack === 'object') {
      try {
        const initCam = normalizeCamSpec(rawSeq.camera, rawSeq.cameraTrack.keys);
        track = createCameraTrack(rawSeq.cameraTrack, initCam, {
          start: tStart,
          end: Math.max(tEnd, tStart + 1e-4),
          joints: jointIds,
        });
      } catch (err) {
        console.warn('[mocap] cameraTrack parse warning:', err);
      }
    }

    const keys = rawSeq.cameraTrack?.keys;
    const locked = Array.isArray(keys) && keys.length && keys.every(k =>
      ['p','target','f','roll'].every(field => JSON.stringify(k[field]) === JSON.stringify(keys[0][field])));
    return {
      title: String(rawSeq.title || '动捕序列'),
      cameraLabel: locked ? '原片固定机位' : '原片运镜',
      fps,
      duration: Math.max(0.01, tEnd - tStart),
      tStart,
      tEnd,
      keyframes: decoded,
      track,
      rawSeq,
    };
  }

  let lastHandIdx = -1;

  function applyFrame(idx, { livePlay = false, subAlpha = 0, skipInvalidate = false } = {}) {
    if (!seq || !bones.pelvis) return;
    const kfs = seq.keyframes;
    const n = kfs.length;
    frameIdx = Math.max(0, Math.min(n - 1, Math.round(idx)));
    const a = kfs[frameIdx];
    const canBlend = livePlay && subAlpha > 0 && (frameIdx + 1) < n;
    const b = canBlend ? kfs[frameIdx + 1] : a;
    const u = canBlend ? subAlpha : 0;

    for (let i = 0; i < JOINTS.length; i++) {
      const id = JOINTS[i].id;
      const qa = a.q[id];
      if (!canBlend) {
        bones[id].quaternion.copy(qa);
      } else {
        _qA.copy(qa);
        _qB.copy(b.q[id]);
        if (_qA.dot(_qB) < 0) _qB.set(-_qB.x, -_qB.y, -_qB.z, -_qB.w);
        bones[id].quaternion.copy(_qA).slerp(_qB, u).normalize();
      }
    }

    _vPos.copy(a.off);
    if (canBlend) _vPos.lerp(b.off, u);
    host.setPelvisOffset(_vPos);

    const scap = canBlend ? a.scapula03 + (b.scapula03 - a.scapula03) * u : a.scapula03;
    host.updateGlide(scap);

    if (!livePlay || frameIdx !== lastHandIdx) {
      if (a.hands || a.fingers) host.restoreHandPose(a.hands || { left: 'open', right: 'open' }, a.fingers || {});
      lastHandIdx = frameIdx;
    }

    s.armContact?.update();
    host.cueSequence?.(seq.rawSeq,canBlend ? a.t + (b.t - a.t) * u : a.t);
    bones.pelvis.updateWorldMatrix(true, true);

    if (seq.track && followCam) {
      const tVal = canBlend ? a.t + (b.t - a.t) * u : a.t;
      try {
        const camSt = seq.track(tVal, id => s.wp(id));
        if (camSt) {
          // Respect whatever optical lens the user explicitly chose in the viewport (default 'standard'),
          // instead of fighting their lens picker on every playback frame.
          const liveLens = s.cameraRig?.lensId || 'standard';
          camSt.l = liveLens;
          if (liveLens !== 'standard' && s.cameraRig?.getLens) {
            const lInfo = s.cameraRig.getLens(liveLens);
            if (Number.isFinite(lInfo?.fov)) camSt.f = lInfo.fov;
          }
          s.applyCamState(camSt);
        }
      } catch {}
    }

    syncBar();
    if (livePlay) {
      host.markLiveShadowDirty(false);
      if (!skipInvalidate) host.invalidateStage();
    } else {
      refreshUI();
      host.scheduleAnalysis(true);
      s.groundContact?.updateOverlay({ sync: false });
      if (!skipInvalidate) host.invalidateStage();
    }
  }

  function setPlaying(on) {
    playing = !!on && !!seq && seq.keyframes.length > 1;
    if (playing) {
      pause?.();
      playCursor = frameIdx;
      playStartCursor = frameIdx;
      playStartTs = 0;
    } else {
      playStartTs = 0;
      if (seq) applyFrame(frameIdx, { livePlay: false });
      else { refreshUI(); host.scheduleAnalysis(true); }
    }
    syncBar();
    host.invalidateStage();
  }

  function tick(ts) {
    // Frame-locked deterministic full-clip shooting: advance strictly 0 -> recLockTotal-1 (SLERP sub-frame sampled at outFps!)
    if (recording && recLockStep && seq) {
      if (recLockIdx >= recLockTotal || recFullPassStopping) return;
      if (recEncoder && recEncoder.encodeQueueSize > 6) return;
      const srcN = seq.keyframes.length;
      const srcFps = getSeqFps();
      const outFps = recRunFps;
      if (Math.abs(outFps - srcFps) < 0.05) {
        applyFrame(recLockIdx, { livePlay: true, subAlpha: 0 });
      } else {
        const cursor = Math.min(srcN - 1, recLockIdx * (srcFps / outFps));
        const baseIdx = Math.floor(cursor);
        const alpha = baseIdx < srcN - 1 ? cursor - baseIdx : 0;
        applyFrame(baseIdx, { livePlay: true, subAlpha: alpha });
      }
      recLockReady = true;
      return;
    }
    if (!playing || !seq || scrubbing || directExporting) return;
    if (!playStartTs) {
      playStartTs = ts;
      playStartCursor = playCursor;
      return;
    }
    const elapsedSec = Math.max(0, (ts - playStartTs) / 1000);
    const n = seq.keyframes.length;
    const rawCursor = playStartCursor + elapsedSec * seq.fps * speed;
    if (recording && recMode === 'full' && rawCursor >= n - 1) {
      playCursor = n - 1;
      applyFrame(n - 1, { livePlay: true, subAlpha: 0 });
      if (!recFullPassStopping) {
        recFullPassStopping = true;
        playing = false;
        playStartTs = 0;
        syncBar();
        setTimeout(() => { if (recording) stopRecording(); }, Math.max(40, Math.round(1000 / recRunFps) + 15));
      }
      return;
    }
    playCursor = rawCursor % n;
    const baseIdx = Math.floor(playCursor);
    const alpha = playCursor - baseIdx;
    applyFrame(baseIdx, { livePlay: true, subAlpha: alpha });
  }

  function extractSeqBodyShape(rawSeq) {
    if (!rawSeq || typeof rawSeq !== 'object') return null;
    if (rawSeq.look?.bodyShape && typeof rawSeq.look.bodyShape === 'object') return rawSeq.look.bodyShape;
    if (rawSeq.bodyShape && typeof rawSeq.bodyShape === 'object') return rawSeq.bodyShape;
    return null;
  }

  function syncBodyShapeFromSeq(rawSeq) {
    if (!s.bodyShape) return;
    const shapePatch = extractSeqBodyShape(rawSeq);
    const target = shapePatch ? { ...s.bodyShape.defaults, ...shapePatch } : { ...s.bodyShape.defaults };
    const prev = s.bodyShape.state;
    if (!prev || Object.keys(target).some(k => prev[k] !== target[k])) {
      s.bodyShape.set(target);
    }
  }

  async function applyLookFromSeq(rawSeq) {
    if (!rawSeq || typeof rawSeq !== 'object') return;
    const lk = rawSeq.look;
    if (lk && typeof lk === 'object') {
      if(lk.character==='next06') {
        await s.character?.activateNext06?.(lk.next06Id,{preservePose:true,persistActive:false,silent:true,look:lk.next06Look});
      }
      if (['felt04','next04'].includes(lk.character) && s.character?.activateFelt04) {
        await s.character.activateFelt04({ preservePose: true, persistActive: false, silent: true });
        if (lk.feltMaterial && s.character?.setFeltMaterial) s.character.setFeltMaterial(lk.feltMaterial, { silent: true });
        if (lk.feltSuit && s.character?.setFeltSuit) s.character.setFeltSuit(lk.feltSuit, { silent: true, syncDefaults: lk.feltShoes === undefined && !lk.feltShoeStyle && !lk.feltShoeColor && lk.feltFace === undefined && !lk.feltTop && !lk.feltBottom });
        if (lk.feltTop !== undefined && s.character?.setFeltTop) s.character.setFeltTop(lk.feltTop, { silent: true });
        if (lk.feltBottom !== undefined && s.character?.setFeltBottom) s.character.setFeltBottom(lk.feltBottom, { silent: true });
        if (lk.feltTopColor && s.character?.setFeltTopColor) s.character.setFeltTopColor(lk.feltTopColor, { silent: true });
        if (lk.feltBottomColor && s.character?.setFeltBottomColor) s.character.setFeltBottomColor(lk.feltBottomColor, { silent: true });
        if (lk.feltShoeStyle && s.character?.setFeltShoeStyle) s.character.setFeltShoeStyle(lk.feltShoeStyle, { color: lk.feltShoeColor || null, autoEnable: lk.feltShoes !== false, silent: true });
        else if (lk.feltShoeColor && s.character?.setFeltShoeColor) s.character.setFeltShoeColor(lk.feltShoeColor, { autoEnable: lk.feltShoes !== false, silent: true });
        if (lk.feltShoes !== undefined && s.character?.setFeltShoes) s.character.setFeltShoes(lk.feltShoes, { silent: true });
        if (lk.feltFace && s.character?.setFeltFace) s.character.setFeltFace(lk.feltFace, { silent: true });
        if (lk.feltHair !== undefined && s.character?.setFeltHair) s.character.setFeltHair(lk.feltHair, { silent: true });
        if (lk.feltHairColor && s.character?.setFeltHairColor) s.character.setFeltHairColor(lk.feltHairColor, { autoEnable: lk.feltHair === undefined, silent: true });
      }
    }
    const isNative = !s.character || s.character.current?.kind === 'native';
    if (isNative) syncBodyShapeFromSeq(rawSeq);
    if (!lk || typeof lk !== 'object') return;
    if (lk.scene && s.scene?.ids?.includes(lk.scene)) s.scene.set(lk.scene, { silent: true });
    if (lk.face && s.face?.set && (isNative || s.character?.caps?.face)) {
      const opts = { silent: true, autoShow: lk.feltFace !== 'none', undoable: false };
      if (typeof lk.face === 'string') s.face.setPreset?.(lk.face, opts);
      else s.face.set(lk.face, opts);
    }
    if (!isNative) return;
    if (lk.art && s.art?.modes?.includes(lk.art)) s.art.set(lk.art, { silent: true });
    if (lk.hair && s.hair?.set) s.hair.set(lk.hair, { silent: true });
    if (lk.wardrobe && s.wardrobe) {
      const w = s.wardrobe;
      try {
        if (w.inspecting) await s.inspectBody(false);
        if (typeof w.restoreOutfit === 'function') {
          await w.restoreOutfit(lk.wardrobe);
        } else {
          if (lk.wardrobe.look && typeof w.applyLook === 'function') await w.applyLook(lk.wardrobe.look);
          for (const slot of ['top', 'bottom', 'footwear']) {
            if (lk.wardrobe[slot] && w.selection?.[slot] !== lk.wardrobe[slot]) {
              await w.setGarment(slot, lk.wardrobe[slot]);
            }
          }
          if (lk.wardrobe.colors) {
            for (const slot of ['top', 'bottom', 'footwear']) {
              if (lk.wardrobe.colors[slot]) await w.setColor(slot, lk.wardrobe.colors[slot]);
            }
          }
        }
      } catch (err) {
        console.warn('[mocap] wardrobe apply warning:', err);
      }
    }
    try { await s.PS?.whenLookReady?.(); } catch {}
    try { await s.art?.whenReady?.(); } catch {}
  }

  async function loadSequenceData(input, label = '动捕序列', { autoPlay = true, projectRef = null, applyLook = syncLookOnLoad } = {}) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    const raw = data?.look?.character==='next06' && data.camera?.state
      ? {...data,camera:{...data.camera,...data.camera.state}} : data;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.keyframes) || !raw.keyframes.length) {
      if (raw?.format === 'smplx-motion@1') {
        throw new Error('这是 MotionLab 骨骼数据。要按当前模型优化，请选解压后的完整包目录。只看原始骨架可用「导入原始 SMPL-X」。');
      }
      throw new Error('需要带 keyframes 的 Pose Studio 序列，例如 version-c-optimized.json。');
    }
    pause?.();
    s.smplxImport?.close?.({ silent: true });
    s.groundContact?.exitFocus?.({ restoreCamera: false });
    if (!s.anim?.static && s.switchBaseSync) s.switchBaseSync(raw.base || 'bboy-stand', { keepPose: false });
    host.pushUndo();

    // Legacy fitted 03 recordings can predate look.character. Untagged
    // generic poses without a fitted body still follow the current rig.
    const target = raw.look?.character ?? (extractSeqBodyShape(raw) ? 'next03' : null);
    // Keep an explicitly selected 06 branch when trying 03/04 recordings.
    // Only an explicit look override should change the presentation model.
    const keep06=s.character?.isNext06 && !applyLook;
    if (!keep06 && ['next03','next3','native'].includes(target) && s.character?.current?.kind !== 'native') {
      await s.character?.switchToNative?.({ preservePose: true, persistActive: false, silent: true });
    }
    if (applyLook) {
      await applyLookFromSeq(raw);
    } else {
      // A solved sequence addresses a specific skeleton. Switching only
      // that skeleton preserves each character's own styling and the scene.
      if (target==='next06' && !keep06) {
        await s.character?.activateNext06?.(raw.look.next06Id,{preservePose:true,persistActive:false,silent:true});
      }
      if (!keep06 && ['felt04', 'next04'].includes(target) && !s.character?.isFelt04) {
        await s.character?.activateFelt04?.({ preservePose:true, persistActive:false, silent:true });
      }
    }
    if (!applyLook && (!s.character || s.character.current?.kind === 'native')) {
      // Even when keeping custom art/outfit, always sync the dancer's fitted skeletal proportions!
      syncBodyShapeFromSeq(raw);
    }

    const decoded = decodeKeyframes(raw);
    if (label && (!raw.title || raw.title === 'motion')) decoded.title = String(label).replace(/\.json$/i, '');

    seq = decoded;
    activeProjectRef = projectRef;
    frameIdx = 0;
    playCursor = 0;
    lastHandIdx = -1;
    scrubbing = false;
    followCam = !!decoded.track;
    savedFreeCam = s.camState();
    barOpen = true;
    bar.hidden = false;
    reopenPill.hidden = true;
    stage.classList.add('smplx-active');

    // Reset lens to sequence's explicit lens (or clean 'standard' rectilinear optics) on load,
    // preventing prior fisheye/ortho/floor-cam state from distorting real video camera playback.
    const wantInitialLens = raw.camera?.l || raw.camera?.lens || 'standard';
    if (s.cameraRig) {
      s.cameraRig.bulletTime?.stop?.({ restoreCamera: false, silent: true });
      s.cameraRig.setFloorActive?.(false, { silent: true });
      if (s.cameraRig.lensId !== wantInitialLens) s.cameraRig.setLens(wantInitialLens, { silent: true });
    }

    if (!decoded.track) {
      const normCam = normalizeCamSpec(raw.camera);
      if (raw.camera && (Array.isArray(raw.camera.p) || Array.isArray(raw.camera.position))) {
        s.applyCamState(normCam);
      } else {
        s.fitView?.('front');
      }
    }

    applyFrame(0, { livePlay: false });
    setPlaying(autoPlay);
    notifyUI();
    const rigLabel=s.character?.isNext06?'06 '+s.character.current.name:s.character?.isFelt04?'04':'03';
    toast(`已载入 ${rigLabel} · ${decoded.keyframes.length} 帧 · ${Math.round(decoded.fps)} fps${decoded.track ? ' · '+decoded.cameraLabel : ''}`);
    return decoded;
  }

  async function loadSequenceFile(file, opts = {}) {
    const text = await file.text();
    return loadSequenceData(text, file.name, opts);
  }

  function reopen({ play = false } = {}) {
    if (!seq) return false;
    barOpen = true;
    bar.hidden = false;
    reopenPill.hidden = true;
    stage.classList.add('smplx-active');
    applyFrame(frameIdx, { livePlay: false });
    if (play) setPlaying(true);
    syncBar();
    return true;
  }

  function freezeCurrentFrame() {
    if (!seq) return null;
    const f = frameIdx;
    const title = seq.title;
    scrubbing = false;
    setPlaying(false);
    applyFrame(f, { livePlay: false });
    barOpen = false;
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    syncBar();
    if (document.getElementById('app')?.dataset.area === 'mocap') {
      document.querySelector('#nxRail [data-area="pose"]')?.click();
    }
    toast(`已复制第 ${f} 帧到工作台。修改可另存为单姿势，原动画保持不变。`);
    return { title, frame: f };
  }

  function close({ silent = false, discard = false } = {}) {
    if (!seq) return false;
    scrubbing = false;
    setPlaying(false);
    barOpen = false;
    if (discard) {
      seq = null;
      activeProjectRef = null;
    }
    bar.hidden = true;
    stage.classList.remove('smplx-active');
    syncBar();
    refreshUI();
    host.scheduleAnalysis(true);
    notifyUI();
    if (!silent) {
      toast(discard ? '已移除当前动捕序列（画面姿态保留）' : '已收起动捕播放条，点左下角胶囊可随时重新打开');
    }
    return true;
  }

  // Player bar interactions
  elPrev.onclick = () => { setPlaying(false); applyFrame(frameIdx - 1); };
  elNext.onclick = () => { setPlaying(false); applyFrame(frameIdx + 1); };
  elPlay.onclick = () => setPlaying(!playing);
  elSlider.addEventListener('pointerdown', () => {
    scrubbing = true;
    if (playing) { playing = false; playStartTs = 0; elPlay.textContent = '▶'; }
  });
  elSlider.addEventListener('input', () => {
    const target = Number(elSlider.value);
    if (playing) { playing = false; playStartTs = 0; elPlay.textContent = '▶'; }
    scrubbing = true;
    applyFrame(target, { livePlay: true });
    playCursor = frameIdx;
  });
  elSlider.addEventListener('change', () => {
    scrubbing = false;
    applyFrame(Number(elSlider.value), { livePlay: false });
  });
  const endScrub = () => {
    if (!scrubbing) return;
    scrubbing = false;
    if (seq) applyFrame(frameIdx, { livePlay: false });
  };
  window.addEventListener('pointerup', endScrub);
  window.addEventListener('pointercancel', endScrub);
  elSpeed.onchange = () => {
    speed = Number(elSpeed.value) || 1;
    if (playing) { playStartCursor = playCursor; playStartTs = 0; }
  };
  elCam.onclick = () => {
    if (!seq?.track) return;
    followCam = !followCam;
    if (!followCam) {
      toast('已切换为自由镜头：可鼠标拖动环绕观察 3D 动作');
    } else {
      applyFrame(frameIdx, { livePlay: false });
      toast('已切换到' + seq.cameraLabel);
    }
    syncBar();
    renderPanel();
  };
  elFit.onclick = () => {
    if (seq?.track && followCam) {
      followCam = false;
      syncBar();
      renderPanel();
    }
    s.fitView?.('front');
  };
  if (elDirect) {
    elDirect.onclick = () => {
      if (directExporting) { directExportCancel = true; return; }
      directExportCurrentCamera();
    };
  }
  elRec.onclick = () => {
    if (recording) stopRecording();
    else startRecording();
  };
  elFreeze.onclick = () => {
    if (recording) stopRecording();
    freezeCurrentFrame();
  };
  elClose.onclick = () => {
    if (recording) stopRecording();
    close({ discard: false });
  };
  elReopen.onclick = () => reopen();
  elDrop.onclick = () => close({ discard: true });
  fileInput.onchange = () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    loadSequenceFile(f).catch(err => dialog({ title: '导入序列失败', desc: err.message }));
  };

  // Register player with app.js RAF & keyboard loop
  const playerApi = {
    get active() { return !!seq && barOpen; },
    get hasClip() { return !!seq; },
    get playing() { return playing; },
    get scrubbing() { return scrubbing; },
    get recording() { return recording; },
    get directExporting() { return directExporting; },
    get recFrames() { return recFrames; },
    get recCaptured() { return recEncoder ? (recH264Chunks ? recH264Chunks.length : recFrames) : (recChunks.length ? recFrames : (recFallbackJpegs ? recFallbackJpegs.length : recFrames)); },
    get frame() { return frameIdx; },
    get followCam() { return followCam; },
    get activeRef() { return activeProjectRef; },
    pickSequenceFile: () => fileInput.click(),
    loadSequenceData,
    loadSequenceFile,
    applyFrame,
    setPlaying,
    startRecording,
    stopRecording,
    directExportCurrentCamera,
    captureFrame,
    syncViewfinder,
    reopen,
    freezeCurrentFrame,
    close,
    tick,
  };
  host.setPlayer(playerApi);

  // ---------- Sidebar Project Panel ----------
  let projects = [];
  let currentJob = null;
  let inspected = null;
  let scanRevision = 0;
  let options = {};
  function selectInput(info) {
    inspected = info;
    const si = info?.sourceInfo;
    options = {
      mcOptCam: !!si?.hasCamera,
      mcOptRay: !!(si?.hasCamera && si.cameraMode !== 'fixed' && (si.hasKeypoints || si.hasViews)),
      mcOptCompare: false, mcOptGrab: false, advanced: false,
    };
  }
  let pollTimer = null;
  let lastAutoLoadedJobId = null;
  let panelEl = null;

  async function refreshProjects() {
    if (!api) return;
    try {
      const data = await api.req('/projects');
      projects = data.projects || [];
      currentJob = data.job || null;
      if (currentJob?.status === 'running') ensurePolling();
      renderPanel();
    } catch (err) {
      console.warn('[mocap] refreshProjects failed:', err);
    }
  }

  function ensurePolling() {
    if (pollTimer || !api) return;
    pollTimer = setInterval(async () => {
      try {
        const res = await api.req('/job');
        currentJob = res.job || null;
        if (!currentJob || currentJob.status !== 'running') {
          clearInterval(pollTimer);
          pollTimer = null;
          const full = await api.req('/projects');
          projects = full.projects || [];
          if (currentJob?.status === 'done') {
            if (currentJob.autoLoadSequence && currentJob.id !== lastAutoLoadedJobId) {
              lastAutoLoadedJobId = currentJob.id;
              await loadProjectSequence(currentJob.projectId, currentJob.autoLoadSequence);
            } else if (currentJob.renderedVideo) {
              toast(`视频已导出：${currentJob.renderedVideo}（可在工程卡片点击「打开目录」查看）`);
            }
          }
        }
        renderPanel();
      } catch {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }, 1000);
  }

  async function loadProjectSequence(projectId, sequenceName) {
    if (!api) return;
    try {
      toast(`正在载入 ${sequenceName}…`);
      const json = await api.fetchFileJson(projectId, sequenceName);
      const proj = projects.find(p => p.id === projectId);
      const label = proj ? `${proj.name} · ${sequenceName.replace(/\.json$/i, '')}` : sequenceName;
      const isSavedStyle = /^styled-/i.test(sequenceName);
      // The registry needs the source solver in look.character. Resolve the
      // presentation model only in the copy used by the local player.
      if (/^styled-next06-/i.test(sequenceName) && ['yellow','black'].includes(json.look?.next06Id)) {
        json.look={...json.look,character:'next06'};
      }
      if (/^(version-[abc]-|next03-sequence\.json$)/i.test(sequenceName)) {
        // Older 03 outputs have no look.character. Do not present their poses as a 04 solve.
        const rig = json.look?.character==='next06'?'next06':['felt04', 'next04'].includes(json.look?.character) ? 'felt04' : 'next03';
        json.look = { ...json.look, character: rig };
      }
      await loadSequenceData(json, label, {
        autoPlay: true,
        projectRef: { projectId, sequenceName },
        applyLook: syncLookOnLoad || (isSavedStyle && (!s.character?.isNext06 || json.look?.character==='next06')),
      });
      renderPanel();
    } catch (err) {
      dialog({ title: '载入动捕序列失败', desc: err.message });
    }
  }

  async function exportStyledVideo(projectId, sequenceName) {
    if (!api) return;
    try {
      const lookOverride = captureCurrentLook(s);
      const bodyShapeOverride = captureCurrentBodyShape(s);
      const res = await api.req('/run', {
        method: 'POST',
        body: {
          mode: 'render',
          projectId,
          sequenceName,
          cameraMode: 'dynamic',
          lookOverride,
          bodyShapeOverride,
        },
      });
      currentJob = res.job;
      ensurePolling();
      renderPanel();
      toast('已开始按当前画风与穿搭渲染 MP4 视频…');
    } catch (err) {
      dialog({ title: '启动视频导出失败', desc: err.message });
    }
  }

  elExport.onclick = () => {
    if (activeProjectRef?.projectId && activeProjectRef?.sequenceName) {
      exportStyledVideo(activeProjectRef.projectId, activeProjectRef.sequenceName);
      window.dispatchEvent(new Event('studio-open-mocap'));
    }
  };

  function renderJobCard() {
    if (!currentJob) return '';
    const running = currentJob.status === 'running';
    const done = currentJob.status === 'done';
    const err = currentJob.status === 'error';
    const cls = running ? 'running' : done ? 'done' : err ? 'error' : 'cancelled';
    const logs = (currentJob.logs || []).slice(-8).join('\n');
    return `<div class="mc-job ${cls}">
      <div class="mc-job-head">
        <b>${esc(currentJob.projectName || '动捕任务')}</b>
        <span>${running ? `${currentJob.percent || 0}% · ${fmtElapsed(currentJob.elapsedMs)}` : esc(currentJob.stage)}</span>
      </div>
      ${running ? `<div class="mc-job-stage">${esc(currentJob.stage)}</div>` : ''}
      <div class="mc-progress"><i style="width:${Math.max(2, Math.min(100, currentJob.percent || 0))}%"></i></div>
      ${currentJob.error ? `<div class="mc-job-err">${esc(currentJob.error)}</div>` : ''}
      <div class="mc-job-acts">
        ${running ? `<button type="button" data-mc-act="cancel">取消任务</button>` : ''}
        ${done && currentJob.autoLoadSequence ? `<button type="button" class="primary" data-mc-load="${esc(currentJob.projectId)}" data-mc-seq="${esc(currentJob.autoLoadSequence)}">载入画布</button>` : ''}
        ${currentJob.outDir ? `<button type="button" data-mc-open-dir="${esc(currentJob.outDir)}">打开输出目录</button>` : ''}
        ${!running ? `<button type="button" data-mc-act="dismiss-job">关闭提示</button>` : ''}
      </div>
      ${logs ? `<details class="mc-logs"><summary>查看运行日志</summary><pre>${esc(logs)}</pre></details>` : ''}
    </div>`;
  }

  function renderInspectBox() {
    if (!inspected) return '';
    if (!inspected.recognized) {
      return `<div class="mc-inspect warn">
        <b>未识别到动捕数据</b>
        <p>${esc(inspected.message || '请选择包含 motion.json 或动作序列 JSON 的文件夹。')}</p>
      </div>`;
    }
    const si = inspected.sourceInfo;
    const badges = [];
    const fixed = si?.cameraMode === 'fixed';
    const motionLab = si?.kind === 'motionlab';
    const rig = solverLook(s).character === 'felt04' ? '04' : '03';
    if (si) {
      badges.push(`${Math.round(si.fps || 30)} fps`);
      if (si.hasCamera) badges.push(fixed ? '固定机位' : '动态运镜');
      else badges.push('无相机数据');
      if (si.hasFingers) badges.push('手指数据');
      if (si.hasInputMp4) badges.push('原视频');
    } else {
      badges.push(`已有 ${inspected.sequences.length} 个序列`);
    }
    const busy = currentJob?.status === 'running';
    return `<div class="mc-inspect ok">
      <div class="mc-ins-head">
        <b>${esc(inspected.name)}</b>
        <span class="mc-tag">${esc(inspected.kindLabel)}</span>
      </div>
      <div class="mc-badges">${badges.map(b => `<span>${esc(b)}</span>`).join('')}</div>
      ${si ? `
        <div class="mc-plan">
          <b>${motionLab ? 'Next ' + rig + ' 骨架' : 'MHR127 · 03 比例'} · ${options.mcOptCam ? (fixed ? '原片固定机位' : '跟随原片') : '固定全景'}</b>
          <span>${motionLab ? '先预览支撑和换手，确认后可直接导出当前视角。' : '旧格式采用 03 骨架比例。04 精修建议使用 MotionLab 完整包。'}</span>
        </div>
        ${motionLab ? `<details class="mc-advanced" data-mc-advanced ${options.advanced ? 'open' : ''}>
          <summary>机位与高级选项</summary>
          <div class="mc-opts">
          ${si.hasCamera ? `<label><input type="checkbox" id="mcOptCam" ${options.mcOptCam ? 'checked' : ''}><span>${fixed ? '保留原片固定构图' : '跟随原片运镜'}，关闭则用固定全景</span></label>` : ''}
          ${!fixed && si.hasCamera && (si.hasKeypoints || si.hasViews) && options.mcOptCam ? `<label><input type="checkbox" id="mcOptRay" ${options.mcOptRay ? 'checked' : ''}><span>按人物位置微调相机构图</span></label>` : ''}
          <label><input type="checkbox" id="mcOptCompare" ${options.mcOptCompare ? 'checked' : ''}><span>额外生成${si.hasCamera ? ' A / B' : ' A'} 基线对比，会增加耗时</span></label>
          ${si.hasCamera && si.hasMhr127 ? `<label><input type="checkbox" id="mcOptGrab" ${options.mcOptGrab ? 'checked' : ''}><span>辅助抓脚，仅在确有抓脚动作时开启</span></label>` : ''}
          </div>
        </details>` : ''}
        <div class="mc-ins-acts">
          <button type="button" class="primary" data-mc-act="run-optimize" ${busy ? 'disabled' : ''}>优化并预览</button>
          <button type="button" data-mc-act="run-full" ${busy ? 'disabled' : ''} title="重新求解并离线渲染，使用工程机位">优化并导出 MP4</button>
        </div>` : ''}
      <details class="mc-advanced"><summary>输出目录</summary><div class="mc-path">${esc(inspected.outDir || inspected.dir)}</div></details>
      ${inspected.sequences?.length ? `
        <div class="mc-ins-existing">
          <div class="mc-mini-lab">该目录已有可用序列（点一下直接播放）：</div>
          <div class="mc-seq-pills">
            ${inspected.sequences.map(sq => `<button type="button" data-mc-register-load="${esc(sq.name)}">${esc(sq.label)}</button>`).join('')}
          </div>
        </div>` : ''}
    </div>`;
  }

  function renderProjectList() {
    if (!projects.length) {
      return `<div class="mc-empty">
        <p>还没有已导入的动捕工程。</p>
        <p>点上方<b>「选择导出目录…」</b>选中 MotionLab 解压后的文件夹（或直接选中之前已经跑好的结果目录），就能像切工程一样随时载入播放、换画风、导视频。</p>
      </div>`;
    }
    const busy = currentJob?.status === 'running';
    return projects.map(p => {
      const si = p.sourceInfo;
      const isCurProj = activeProjectRef?.projectId === p.id;
      const primarySeq = p.sequences?.[0]?.name || null;
      return `<div class="mc-card${isCurProj ? ' active' : ''}" data-proj-id="${esc(p.id)}">
        <div class="mc-card-top">
          <div class="mc-card-title">
            <b title="${esc(p.outDir || p.sourceDir || '')}">${esc(p.name)}</b>
            <small>${esc(p.kindLabel)}${si?.hasCamera ? (si.cameraMode === 'fixed' ? ' · 固定机位' : ' · 动态运镜') : ''}${p.videos?.length ? ` · ${p.videos.length} 支 MP4` : ''}</small>
          </div>
          <button type="button" class="mc-icon-del" data-mc-del="${esc(p.id)}" title="从列表中移除（不删除磁盘文件）" aria-label="移除">✕</button>
        </div>
        ${p.sequences?.length ? `
          <div class="mc-seq-pills">
            ${p.sequences.map(sq => {
              const on = isCurProj && activeProjectRef?.sequenceName === sq.name;
              return `<button type="button" class="${on ? 'on' : ''}" data-mc-load="${esc(p.id)}" data-mc-seq="${esc(sq.name)}" title="${esc(sq.name)} · ${fmtSize(sq.sizeBytes)}">
                <span>${esc(sq.label)}</span>
                ${sq.badge ? `<em>${esc(sq.badge)}</em>` : ''}
              </button>`;
            }).join('')}
          </div>` : `<div class="mc-card-empty">尚未生成 Pose Studio 序列${si ? '，点下方设置并优化' : ''}</div>`}
        <div class="mc-card-foot">
          ${primarySeq ? `<button type="button" data-mc-render="${esc(p.id)}" data-mc-seq="${esc(isCurProj ? activeProjectRef.sequenceName : primarySeq)}" ${busy ? 'disabled' : ''} title="使用工程机位和当前造型。要保留手调视角，请用上方的导出当前镜头">按工程机位导出</button>` : ''}
          ${primarySeq ? `<button type="button" data-mc-save-style="${esc(p.id)}" data-mc-seq="${esc(isCurProj ? activeProjectRef.sequenceName : primarySeq)}" title="把当前画风/穿搭另存为该工程的新序列 JSON">存造型</button>` : ''}
          ${!primarySeq && si ? `<button type="button" class="primary" data-mc-reopt="${esc(p.id)}" ${busy ? 'disabled' : ''}>设置并优化</button>` : ''}
          ${primarySeq && si ? `<button type="button" data-mc-reopt="${esc(p.id)}" ${busy ? 'disabled' : ''} title="调出源目录，按当前模型和机位重新优化">重新设置</button>` : ''}
          <button type="button" data-mc-open-proj="${esc(p.id)}" title="在资源管理器中打开输出目录">打开目录</button>
        </div>
      </div>`;
    }).join('');
  }

  function renderRecorderCard() {
    const hasTrack = !!seq?.track;
    const camTrackOn = hasTrack && followCam;
    const busyAny = recording || directExporting || recSaving;
    const origFps = Math.round(getSeqFps());
    const outFps = getOutFps();
    const canDirect = !!(seq && seq.keyframes.length >= 2 && api && !api.legacyServer);
    const statusTxt = recSaving ? '封装 MP4…' : directExporting ? `导出 ${Math.min(100, Math.round((directExportDone / Math.max(1, directExportTotal)) * 100))}%` : recording ? '录制中' : `${outFps}fps`;
    return `<div class="mc-box mc-rec-card${recording || directExporting ? ' is-rec' : ''}">
      <div class="nx-subhead">
        <span>当前画布导出</span>
        <span class="mc-tag${recording || directExporting ? ' rec' : ''}">${statusTxt}</span>
      </div>
      <div class="mc-seg-row" title="选择输出画幅，选非全画布时画布上会显示取景框">
        ${Object.entries(ASPECT_MAP).map(([id, info]) =>
          `<button type="button" class="${recAspect === id ? 'on' : ''}" data-mc-aspect="${id}" ${busyAny ? 'disabled' : ''}>${info.label}</button>`
        ).join('')}
      </div>
      <div class="mc-seg-row two">
        <button type="button" class="${!camTrackOn ? 'on' : ''}" data-mc-cam-mode="free" ${directExporting ? 'disabled' : ''} title="不动鼠标即为固定当前镜头视角；拍摄中拖拽鼠标/滚轮即可自由旋转推拉运镜">当前 / 自由机位</button>
        <button type="button" class="${camTrackOn ? 'on' : ''}" data-mc-cam-mode="track" ${hasTrack && !directExporting ? '' : 'disabled'} title="使用序列内保存的机位">${hasTrack ? seq.cameraLabel : '无原片机位'}</button>
      </div>
      <div class="mc-rec-meta-row">
        <label class="mc-sync-look"><input type="checkbox" id="mcRecHideAux" ${recHideAux ? 'checked' : ''} ${busyAny ? 'disabled' : ''}><span>隐藏辅助圆球/坐标轴</span></label>
        <select id="mcRecFps" class="mc-fps-sel" ${busyAny ? 'disabled' : ''} title="输出帧率，默认按原序列帧率且总时长与原片精确 1:1 同步">
          <option value="auto" ${recFpsPref === 'auto' ? 'selected' : ''}>原帧率 (${origFps}fps)</option>
          <option value="24" ${recFpsPref === 24 ? 'selected' : ''}>24fps</option>
          <option value="30" ${recFpsPref === 30 ? 'selected' : ''}>30fps</option>
          <option value="60" ${recFpsPref === 60 ? 'selected' : ''}>60fps</option>
        </select>
      </div>
      <div class="mc-look-bar" title="导出与拍摄都会直接按当前画布里的服装、画风和场景出片">
        <span class="mc-look-txt" data-mc-look-txt>${esc(describeCurrentLook(s))}</span>
        <div class="mc-look-jumps">
          <button type="button" data-mc-jump="style" ${busyAny ? 'disabled' : ''}>换服装</button>
          <button type="button" data-mc-jump="art" ${busyAny ? 'disabled' : ''}>换画风</button>
          <button type="button" data-mc-jump="scene" ${busyAny ? 'disabled' : ''}>换场景</button>
        </div>
      </div>
      <button type="button" class="mc-direct-btn${directExporting ? ' busy' : ''}" data-mc-act="direct-export" ${(!canDirect && !directExporting) || recording || recSaving ? 'disabled' : ''} title="免手动录制：直接按当前摆好的镜头视角（或原视频运镜）全速逐帧导出完整成片 MP4">
        ${directExporting ? `■ 取消导出（${directExportDone}/${directExportTotal} 帧）` : `⚡ 直接导出当前镜头成片 (${outFps}fps)`}
      </button>
      <div class="mc-seg-row two">
        <button type="button" class="${recMode === 'free' ? 'on' : ''}" data-mc-rec-mode="free" ${busyAny ? 'disabled' : ''} title="点击开拍后随时手动停止，录制中可任意手持运镜，精确时间轴不漂移">手动起停拍摄</button>
        <button type="button" class="${recMode === 'full' ? 'on' : ''}" data-mc-rec-mode="full" ${busyAny || !seq ? 'disabled' : ''} title="锁帧从第 0 帧拍到末帧自动停录，不漏帧零时长误差（期间可手动转镜头）">锁帧拍完整一遍</button>
      </div>
      <div class="mc-rec-cta">
        <button type="button" class="mc-shoot-btn${recording ? ' stop' : ''}" data-mc-act="toggle-rec" ${recSaving || directExporting ? 'disabled' : ''}>
          ${recSaving ? '正在封装 MP4…' : recording ? '■ 停止并保存拍摄' : '● 开始实时拍摄'}
        </button>
        ${recording ? `<button type="button" data-mc-act="cancel-rec">取消</button>` : ''}
      </div>
      ${lastCapture ? `<div class="mc-last-cap">
        <span title="${esc(lastCapture.filename)}">最新：${esc(lastCapture.filename)} (${fmtSize(lastCapture.sizeBytes)})</span>
        ${lastCapture.downloadUrl ? `<button type="button" data-mc-act="dl-last">下载</button>` : ''}
        ${lastCapture.dir ? `<button type="button" data-mc-open-dir="${esc(lastCapture.dir)}">打开目录</button>` : ''}
      </div>` : ''}
    </div>`;
  }

  function renderPanel() {
    if (!panelEl) return;
    const savedInput = panelEl.querySelector('#mcDirInput')?.value || inspected?.dir || '';
    if (!api || api.legacyServer) {
      const isLegacy = !!api?.legacyServer;
      panelEl.innerHTML = `
        <div class="mc-box">
          ${isLegacy ? `<div class="mc-inspect warn">
            <b>本地服务需要重启一次</b>
            <p>当前浏览器连到的是更新前启动的 <code>npm start</code> 进程（尚未加载 <code>/__mocap</code> 动捕接口）。请在终端按 <code>Ctrl+C</code> 停掉旧服务，重新运行 <code>npm start</code> 再刷新本页，即可解锁文件夹导入与工程管理。</p>
          </div>` : ''}
          <div class="nx-subhead"><span>动捕序列播放</span></div>
          <p class="mc-tip">你可以直接选择或拖入 Pose Studio 动捕序列 JSON（如 <code>version-c-optimized.json</code>）在浏览器里流畅播放、切换原视频运镜与换画风。</p>
          <div class="mc-btn-row">
            <button type="button" class="primary" data-mc-act="pick-seq">选择序列 JSON…</button>
            <button type="button" data-mc-act="pick-smplx">导入原始 SMPL-X…</button>
          </div>
          ${!isLegacy ? '<p class="mc-tip">提示：使用本机 <code>npm start</code> 打开工作台时，可直接在网页里选 MotionLab 整个导出文件夹一键优化并导出 MP4。</p>' : ''}
        </div>
        <div class="mc-proj-sec">${renderRecorderCard()}</div>`;
      syncViewfinder();
      return;
    }

    panelEl.innerHTML = `
      ${renderJobCard()}
      ${seq || recording || lastCapture ? renderRecorderCard() : ''}
      <div class="mc-box mc-proj-sec">
        <div class="nx-subhead">
          <span>导入动作</span>
          <button type="button" class="nx-link-btn" data-mc-act="pick-seq" title="播放已求解的 version-c-optimized.json">播放 Studio 序列</button>
        </div>
        <div class="mc-pick-row">
          <button type="button" class="primary mc-pick-btn" data-mc-act="pick-dir">选择完整包目录</button>
          <button type="button" data-mc-act="pick-existing" title="把之前已经生成好的动捕结果目录添加到下方工程列表">＋ 已有工程</button>
        </div>
        <p class="mc-tip">${s.character?.isNext06 ? '06 可播放已有序列。新动捕包用 03 骨架求解，预览时请复查手脚支撑。出片用「导出当前镜头成片」。' : '选解压后的完整包，按当前模型优化。'}只有 motion.json 时可<button type="button" class="nx-link-btn" data-mc-act="pick-smplx">导入原始 SMPL-X</button>。</p>
        <div class="mc-input-row">
          <input id="mcDirInput" type="text" placeholder="粘贴导出目录路径，回车扫描" value="${esc(savedInput)}" autocomplete="off">
          <button type="button" data-mc-act="scan-input">扫描</button>
        </div>
        ${renderInspectBox()}
      </div>
      ${!seq && !recording && !lastCapture ? renderRecorderCard() : ''}
      <div class="mc-box mc-proj-sec">
        <div class="nx-subhead">
          <span>动捕工程 (${projects.length})</span>
          <label class="mc-sync-look" title="载入时自动使用求解模型。勾选后也应用序列保存的服装和场景">
            <input type="checkbox" id="mcSyncLook" ${syncLookOnLoad ? 'checked' : ''}><span>载入时覆盖造型</span>
          </label>
        </div>
        <div class="mc-proj-list">${renderProjectList()}</div>
      </div>`;
    syncViewfinder();
  }

  function mountPanel(container) {
    panelEl = container;
    renderPanel();
    panelEl.addEventListener('toggle', e => {
      if (e.target.matches('[data-mc-advanced]') && e.target.isConnected) options.advanced = e.target.open;
    }, true);
    panelEl.addEventListener('input', e => {
      if (e.target.id !== 'mcDirInput') return;
      ++scanRevision;
      // A pasted path is not yet a verified source. Never launch the previous take.
      selectInput(null);
      panelEl.querySelector('.mc-inspect')?.remove();
    }, true);

    panelEl.addEventListener('keydown', e => {
      if (e.target.id === 'mcDirInput' && e.key === 'Enter') {
        e.preventDefault();
        panelEl.querySelector('[data-mc-act="scan-input"]')?.click();
      }
    });

    panelEl.addEventListener('change', e => {
      if (e.target.id.startsWith('mcOpt')) {
        options[e.target.id] = e.target.checked;
        options.advanced = true;
        if (e.target.id === 'mcOptCam') renderPanel();
      } else if (e.target.id === 'mcSyncLook') {
        syncLookOnLoad = e.target.checked;
      } else if (e.target.id === 'mcRecHideAux') {
        recHideAux = e.target.checked;
      } else if (e.target.id === 'mcRecFps') {
        const v = e.target.value;
        recFpsPref = v === 'auto' ? 'auto' : (Number(v) || 'auto');
        renderPanel();
      }
    });

    panelEl.addEventListener('click', async e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const act = btn.dataset.mcAct;

      if (btn.dataset.mcJump) {
        document.querySelector(`#nxRail [data-area="${btn.dataset.mcJump}"]`)?.click();
        return;
      }
      if (btn.dataset.mcAspect) {
        recAspect = btn.dataset.mcAspect;
        renderPanel();
        syncViewfinder();
        return;
      }
      if (btn.dataset.mcCamMode) {
        const wantTrack = btn.dataset.mcCamMode === 'track' && !!seq?.track;
        if (followCam !== wantTrack) {
          followCam = wantTrack;
          if (!followCam) {
            toast('已切为自由/固定机位：不动鼠标即固定拍摄，拖动画面可自由运镜');
          } else {
            applyFrame(frameIdx, { livePlay: false });
            toast('已切换到' + seq.cameraLabel);
          }
          syncBar();
          renderPanel();
        }
        return;
      }
      if (btn.dataset.mcRecMode) {
        recMode = btn.dataset.mcRecMode === 'full' ? 'full' : 'free';
        renderPanel();
        return;
      }
      if (act === 'direct-export') {
        if (directExporting) { directExportCancel = true; return; }
        await directExportCurrentCamera();
        return;
      }
      if (act === 'toggle-rec') {
        if (recording) await stopRecording();
        else await startRecording();
        return;
      }
      if (act === 'cancel-rec') {
        await stopRecording({ cancel: true });
        return;
      }
      if (act === 'dl-last' && lastCapture?.downloadUrl && api) {
        try {
          const b = await api.fetchAuthBlob(lastCapture.downloadUrl);
          triggerBlobDownload(b, lastCapture.filename);
        } catch (err) { dialog({ title: '下载失败', desc: err.message }); }
        return;
      }
      if (act === 'pick-seq') { fileInput.click(); return; }
      if (act === 'pick-smplx') { s.smplxImport?.pickFile?.(); return; }
      if (!api) return;

      try {
        if (act === 'pick-dir') {
          btn.disabled = true;
          const revision = ++scanRevision;
          const res = await api.req('/pick-dir', {
            method: 'POST',
            body: { title: '选择 MotionLab 或 SAM 动捕导出文件夹', initialDir: inspected?.dir || undefined, character: solverLook(s).character },
          });
          if (revision === scanRevision && !res.cancelled && res.inspection) {
            selectInput(res.inspection);
            renderPanel();
            const inp = panelEl.querySelector('#mcDirInput');
            if (inp) inp.value = res.dir || '';
          }
          return;
        }
        if (act === 'pick-existing') {
          btn.disabled = true;
          const res = await api.req('/pick-dir', {
            method: 'POST',
            body: { title: '选择已生成的动捕工程/结果文件夹' },
          });
          if (!res.cancelled && res.dir) {
            const reg = await api.req('/register', { method: 'POST', body: { dir: res.dir } });
            await refreshProjects();
            const seq0 = reg.project?.sequences?.[0]?.name;
            if (seq0) await loadProjectSequence(reg.project.id, seq0);
            else toast(`已添加工程「${reg.project?.name || ''}」`);
          }
          return;
        }
        if (act === 'scan-input') {
          const val = panelEl.querySelector('#mcDirInput')?.value?.trim();
          if (!val) { toast('请先输入或选择目录路径'); return; }
          const revision = ++scanRevision;
          const info = await api.req('/inspect', { method: 'POST', body: { dir: val, character: solverLook(s).character } });
          if (revision !== scanRevision) return;
          selectInput(info);
          renderPanel();
          return;
        }
        if (act === 'run-optimize' || act === 'run-full') {
          if (!inspected?.sourceDir) return;
          const camOn = !!panelEl.querySelector('#mcOptCam')?.checked;
          const rayOn = camOn && !!panelEl.querySelector('#mcOptRay')?.checked;
          const incCmp = !!panelEl.querySelector('#mcOptCompare')?.checked;
          const grabOn = !!panelEl.querySelector('#mcOptGrab')?.checked;
          const res = await api.req('/run', {
            method: 'POST',
            body: {
              mode: act === 'run-full' ? 'full' : 'optimize',
              name: inspected.name,
              sourceDir: inspected.sourceDir,
              outDir: inspected.outDir,
              cameraMode: camOn ? 'dynamic' : 'fixed',
              rayAlign: rayOn ? 1.0 : 0,
              includeCompare: incCmp,
              autoGrab: grabOn,
              versions: incCmp ? 'a,b,c' : 'c',
              lookOverride: solverLook(s),
            },
          });
          currentJob = res.job;
          ensurePolling();
          await refreshProjects();
          toast(act === 'run-full' ? '已启动全套优化与视频渲染…' : '已启动一键优化，完成后将自动载入 3D 画布…');
          return;
        }
        if (act === 'cancel') {
          const res = await api.req('/cancel', { method: 'POST' });
          currentJob = res.job;
          renderPanel();
          toast('正在取消任务…');
          return;
        }
        if (act === 'dismiss-job') {
          currentJob = null;
          renderPanel();
          return;
        }
        if (btn.dataset.mcRegisterLoad && inspected) {
          // Loading an existing solve follows its rig. New solves still use the active model.
          const sequence = inspected.sequences.find(sq => sq.name === btn.dataset.mcRegisterLoad);
          if (!sequence) return;
          const reg = await api.req('/register', {
            method: 'POST',
            body: { dir: inspected.outDir || inspected.dir, name: inspected.name, character: sequence.character },
          });
          await refreshProjects();
          await loadProjectSequence(reg.project.id, btn.dataset.mcRegisterLoad);
          return;
        }
        if (btn.dataset.mcLoad && btn.dataset.mcSeq) {
          await loadProjectSequence(btn.dataset.mcLoad, btn.dataset.mcSeq);
          return;
        }
        if (btn.dataset.mcRender && btn.dataset.mcSeq) {
          await exportStyledVideo(btn.dataset.mcRender, btn.dataset.mcSeq);
          return;
        }
        if (btn.dataset.mcSaveStyle && btn.dataset.mcSeq) {
          const look=captureCurrentLook(s);
          let outName;
          if(look.character==='next06'){
            outName='styled-next06-'+look.next06Id+'-'+Date.now()+'.json';
            delete look.character;
          }
          const res = await api.req('/save-styled', {
            method: 'POST',
            body: {
              id: btn.dataset.mcSaveStyle,
              sequenceName: btn.dataset.mcSeq,
              look, outName,
              bodyShape: captureCurrentBodyShape(s),
            },
          });
          await refreshProjects();
          toast(`已将当前造型另存为 ${res.name}`);
          return;
        }
        if (btn.dataset.mcReopt) {
          const proj = projects.find(p => p.id === btn.dataset.mcReopt);
          if (!proj?.sourceDir) return;
          const revision = ++scanRevision;
          const info = await api.req('/inspect', { method:'POST', body: {
            dir:proj.sourceDir, character:solverLook(s).character,
          } });
          if (revision !== scanRevision) return;
          const prev = inspected?.sourceDir === info.sourceDir && options;
          selectInput(info);
          if (prev) options = prev;
          inspected.name = proj.name;
          options.advanced = true;
          panelEl.querySelector('#mcDirInput').value = proj.sourceDir;
          renderPanel();
          panelEl.querySelector('.mc-inspect')?.scrollIntoView({block:'nearest'});
          toast('已载入源目录，请核对模型和机位后开始优化。');
          return;
        }
        if (btn.dataset.mcOpenProj) {
          await api.req('/open-dir', { method: 'POST', body: { id: btn.dataset.mcOpenProj } });
          return;
        }
        if (btn.dataset.mcOpenDir) {
          await api.req('/open-dir', { method: 'POST', body: { dir: btn.dataset.mcOpenDir } });
          return;
        }
        if (btn.dataset.mcDel) {
          await api.req('/project?id=' + encodeURIComponent(btn.dataset.mcDel), { method: 'DELETE' });
          await refreshProjects();
          toast('已从工程列表移除（磁盘文件未删除）');
          return;
        }
      } catch (err) {
        dialog({ title: '动捕操作失败', desc: err.message });
      } finally {
        btn.disabled = false;
      }
    });

    uiListeners.add(() => renderPanel());
    const syncLookLabel = () => {
      const el = panelEl?.querySelector('[data-mc-look-txt]');
      if (el) el.textContent = describeCurrentLook(s);
    };
    for (const ev of ['ps-art', 'ps-scene', 'pose-wardrobe', 'ps-hair', 'ps-face']) {
      window.addEventListener(ev, syncLookLabel);
    }
    if (api && !api.legacyServer) refreshProjects();
  }

  let rigKind = s.character?.current?.kind;
  window.addEventListener('ps-character', () => {
    const next = s.character?.current?.kind;
    if (next === rigKind) return;
    ++scanRevision;
    rigKind = next;
    if(seq)syncBar();
    if (next!=='next06' && seq && seq.rawSeq.look?.character && !recording && !directExporting) {
      close({silent:true, discard:true});
      toast('模型已切换。原序列仍保留，需要按新模型重新优化。');
    }
    // The scan includes the output folder and cached results for a specific model.
    if (inspected?.sourceDir) selectInput(null);
    if (panelEl) renderPanel();
  });
  return {
    player: playerApi,
    mountPanel,
    refreshProjects,
  };
}
