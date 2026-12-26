// Local MoCap project manager & pipeline runner API for tools/studio-server.mjs.
// Mounted at /__mocap/* (loopback-only, per-process X-Studio-Local-Token protected).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

function readHeadUtf8(filePath, maxBytes = 8192) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(maxBytes);
    const n = fs.readSync(fd, buf, 0, maxBytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function isPoseSequenceJson(filePath) {
  const name = path.basename(filePath).toLowerCase();
  if (!name.endsWith('.json')) return false;
  if (name.endsWith('.check.json') || name.endsWith('-report.json') || name.endsWith('report.json')) return false;
  const head = readHeadUtf8(filePath, 131072);
  if (head.includes('"keyframes"')) return true;
  try {
    const st = fs.statSync(filePath);
    if (st.size > 131072 && st.size <= 8 * 1024 * 1024) {
      return fs.readFileSync(filePath, 'utf8').includes('"keyframes"');
    }
  } catch {}
  return false;
}

function peekMotionMeta(filePath) {
  const head = readHeadUtf8(filePath, 131072);
  const fpsM = head.match(/"fps"\s*:\s*([0-9.]+)/);
  const fmtM = head.match(/"format"\s*:\s*"([^"]+)"/);
  const titleM = head.match(/"title"\s*:\s*"([^"]+)"/);
  const hasTrack = head.includes('"cameraTrack"');
  return {
    fps: fpsM ? Number(fpsM[1]) : null,
    format: fmtM ? fmtM[1] : null,
    title: titleM ? titleM[1] : null,
    character: /"character"\s*:\s*"(felt04|next04)"/.test(head) ? 'felt04' : 'next03',
    hasTrack,
  };
}

function sequenceLabel(fileName) {
  const low = fileName.toLowerCase();
  if (low === 'version-c-optimized.json') return { label: '版本 C · 优化', badge: '推荐', order: 1 };
  if (low === 'next03-sequence.json') return { label: '优化版 Next 03', badge: '推荐', order: 2 };
  if (low.startsWith('styled-')) {
    const tag = fileName.slice(7, -5).replace(/[-_]+/g, ' ');
    return { label: `自定义造型 · ${tag}`, badge: '造型版', order: 3 };
  }
  if (low === 'version-b-dynamic.json') return { label: '版本 B · 原片机位', badge: '原片基线', order: 4 };
  if (low === 'version-a-fixed.json') return { label: '版本 A · 固定世界', badge: '固定基线', order: 5 };
  return { label: fileName.replace(/\.json$/i, ''), badge: '序列', order: 10 };
}

function safeFileName(name) {
  const s = String(name || '').trim();
  if (!s || s.includes('/') || s.includes('\\') || s.includes('..') || s.length > 200) {
    throw Object.assign(new Error('无效的文件名'), { status: 400 });
  }
  return s;
}

function scanOutputDir(outDir) {
  if (!outDir || !fs.existsSync(outDir)) return { exists: false, sequences: [], videos: [], linkedSource: null };
  let entries;
  try { entries = fs.readdirSync(outDir, { withFileTypes: true }); }
  catch { return { exists: false, sequences: [], videos: [], linkedSource: null }; }

  const sequences = [];
  const videos = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const fp = path.join(outDir, ent.name);
    const low = ent.name.toLowerCase();
    if (low.endsWith('.json') && isPoseSequenceJson(fp)) {
      const st = fs.statSync(fp);
      const meta = peekMotionMeta(fp);
      const info = sequenceLabel(ent.name);
      // Tail check for cameraTrack if not in head (often placed near top or bottom of JSON)
      let hasCameraTrack = meta.hasTrack;
      if (!hasCameraTrack && st.size < 40 * 1024 * 1024) {
        try {
          const tailBytes = Math.min(st.size, 65536);
          const fd = fs.openSync(fp, 'r');
          try {
            const buf = Buffer.allocUnsafe(tailBytes);
            fs.readSync(fd, buf, 0, tailBytes, Math.max(0, st.size - tailBytes));
            if (buf.toString('utf8').includes('"cameraTrack"')) hasCameraTrack = true;
          } finally { fs.closeSync(fd); }
        } catch {}
      }
      sequences.push({
        name: ent.name,
        character: meta.character,
        label: low === 'version-c-optimized.json'
          ? `${info.label} · ${meta.character === 'felt04' ? '04' : '03'}`
          : info.label,
        badge: info.badge,
        order: info.order,
        fps: meta.fps || 30,
        title: meta.title || null,
        hasCameraTrack,
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
      });
    } else if (low.endsWith('.mp4')) {
      const st = fs.statSync(fp);
      videos.push({
        name: ent.name,
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        order: low.startsWith('comparison-') ? 1 : low.includes('comparison') ? 2 : 3,
      });
    }
  }
  sequences.sort((a, b) => a.order - b.order || b.mtimeMs - a.mtimeMs);
  videos.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  const linkedSource = reportedSources(outDir).find(source => fs.existsSync(source)) || null;
  return { exists: true, sequences, videos, linkedSource };
}

// Check every recorded source before a write, even if a previous take is now offline.
function reportedSources(outDir) {
  const sources = [];
  for (const rel of ['work/version-c-pass1-report.json', 'work/version-b-report.json', 'work/version-a-report.json', 'work/pass1-report.json']) {
    const rp = path.join(outDir, rel);
    if (fs.existsSync(rp)) {
      try {
        const rep = JSON.parse(fs.readFileSync(rp, 'utf8'));
        if (rep?.source) sources.push(path.resolve(rep.source));
      } catch {}
    }
  }
  return sources;
}

function inspectSourceDir(sourceDir) {
  if (!sourceDir || !fs.existsSync(sourceDir)) return null;
  const motionPath = path.join(sourceDir, 'motion.json');
  const mhrPath = path.join(sourceDir, 'native', 'mhr127.json');
  if (fs.existsSync(motionPath)) {
    const meta = peekMotionMeta(motionPath);
    const cameraJson = path.join(sourceDir, 'camera.json');
    const hasCamera = fs.existsSync(cameraJson);
    const header = hasCamera ? readHeadUtf8(cameraJson, 131072) : '';
    const fixed = /"cameraMode"\s*:\s*"fixed"|"samplingInterval"\s*:\s*-1(?:\.0+)?(?=\s*[,}])/.test(header);
    const inputMp4 = [path.join(sourceDir, 'input.mp4'), path.join(sourceDir, 'reference', 'input.mp4')].find(p => fs.existsSync(p)) || null;
    return {
      kind: 'motionlab',
      kindLabel: 'MotionLab',
      sourceDir: path.resolve(sourceDir),
      fps: meta.fps || 30,
      hasCamera,
      cameraMode: !hasCamera ? 'none' : fixed ? 'fixed' : 'moving',
      hasViews: fs.existsSync(path.join(sourceDir, 'views.npz')),
      hasMhr127: fs.existsSync(path.join(sourceDir, 'mhr127-camera.json')),
      hasKeypoints: fs.existsSync(path.join(sourceDir, 'keypoints70.json')),
      hasFingers: fs.existsSync(path.join(sourceDir, 'sam-full.npz')) || fs.existsSync(path.join(sourceDir, 'full52.json')),
      hasTracking: fs.existsSync(path.join(sourceDir, 'tracking.json')),
      hasInputMp4: !!inputMp4,
      inputMp4,
      cameraJson: hasCamera ? cameraJson : null,
    };
  }
  if (fs.existsSync(mhrPath)) {
    const inputMp4 = [path.join(sourceDir, 'reference', 'input.mp4'), path.join(sourceDir, 'input.mp4')].find(p => fs.existsSync(p)) || null;
    return {
      kind: 'mhr127',
      kindLabel: 'SAM MHR127',
      sourceDir: path.resolve(sourceDir),
      fps: 30,
      hasCamera: false,
      cameraMode: 'none',
      hasViews: false,
      hasMhr127: true,
      hasKeypoints: fs.existsSync(path.join(sourceDir, 'native', 'keypoints70.json')),
      hasFingers: fs.existsSync(path.join(sourceDir, 'native', 'sam-full.npz')),
      hasTracking: false,
      hasInputMp4: !!inputMp4,
      inputMp4,
      cameraJson: null,
    };
  }
  return null;
}

function defaultOutDirFor(sourceDir) {
  const resolved = path.resolve(sourceDir);
  const base = path.basename(resolved);
  const parent = path.dirname(resolved);
  if (/^(delivery|export|output|mocap)$/i.test(base) && path.basename(parent)) {
    return path.join(parent, `${path.basename(parent)}-next03`);
  }
  return path.join(parent, `${base}-next03`);
}

export function mocapRig(character) {
  if (['next04', 'felt04'].includes(character)) return 'felt04';
  if (['native', 'next3', 'next03'].includes(character)) return 'next03';
  return null;
}

function hasOtherRig(outDir, character) {
  return ['version-a-fixed.json', 'version-b-dynamic.json', 'version-c-optimized.json', 'next03-sequence.json']
    .some(name => {
      const file = path.join(outDir, name);
      return fs.existsSync(file) && peekMotionMeta(file).character !== character;
    });
}

// Shared by direct pipeline, pose CLI and web jobs, before writing even the first pass.
export function checkMocapOutput(sourceDir, outDir, character) {
  const conflict = message => { throw Object.assign(new Error(message), { status: 409 }); };
  if (!path.relative(sourceDir, outDir) || inspectSourceDir(outDir)) {
    conflict('输出目录不能用动捕源目录，请指定独立的 --out-dir');
  }
  if (hasOtherRig(outDir, mocapRig(character) || 'next03')) {
    conflict('输出目录含其他模型的动捕结果，请指定独立输出目录');
  }
  if (reportedSources(outDir).some(source => path.relative(sourceDir, source))) {
    conflict('输出目录已有其他动捕源的结果，请指定独立输出目录');
  }
}

// Preserve the other rig's work (including pass reports) on a re-run of the same take.
function outputForCharacter(outDir, character) {
  character = mocapRig(character);
  if (!character) return outDir;
  const other = character === 'felt04' ? 'next03' : 'felt04';
  const suffix = new RegExp(`-${other}(-v\\d+)?$`, 'i');
  outDir = outDir.replace(suffix, `-${character}$1`);
  if (hasOtherRig(outDir, character)) return `${outDir}-${character}`;
  return outDir;
}

function checkStyleRig(sequence, look) {
  const target = mocapRig(look?.character);
  if (!target) return;
  const isFelt = mocapRig(sequence.look?.character) === 'felt04';
  if (isFelt !== (target === 'felt04')) {
    throw Object.assign(new Error(`该序列按 ${isFelt ? '04' : '03'} 求解。请先用当前模型重跑优化，再保存造型或导出视频。`), { status: 409 });
  }
}

function defaultNameFor(sourceDir, outDir) {
  const ref = sourceDir || outDir || 'mocap';
  const resolved = path.resolve(ref);
  const base = path.basename(resolved);
  if (/^(delivery|export|output|mocap)$/i.test(base)) {
    return path.basename(path.dirname(resolved)) || base;
  }
  return base.replace(/-(?:next03|felt04)(-v\d+)?$/i, '') || base;
}

export function inspectDirectory(rawDir, character) {
  if (!rawDir || !String(rawDir).trim()) {
    throw Object.assign(new Error('目录路径不能为空'), { status: 400 });
  }
  const dir = path.resolve(String(rawDir).trim());
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw Object.assign(new Error(`目录不存在：${dir}`), { status: 400 });
  }

  // 1. Direct source dir
  let sourceInfo = inspectSourceDir(dir);
  let outDir = null;
  let outScan = null;

  if (sourceInfo) {
    const candidateOut = outputForCharacter(defaultOutDirFor(dir), character);
    outDir = candidateOut;
    // A sibling with no source report may belong to an entirely different take.
    if (!fs.existsSync(candidateOut)) {
      const parent = path.dirname(dir);
      try {
        const sibs = fs.readdirSync(parent, { withFileTypes: true })
          .filter(d => d.isDirectory() && path.resolve(parent, d.name).toLowerCase() !== dir.toLowerCase())
          .map(d => path.join(parent, d.name));
        for (const sib of sibs) {
          const sc = scanOutputDir(sib);
          if (sc.sequences.length && outputForCharacter(sib, character) === sib &&
              sc.linkedSource && path.resolve(sc.linkedSource).toLowerCase() === dir.toLowerCase()) {
            outDir = sib;
            outScan = sc;
            break;
          }
        }
      } catch {}
    }
    if (!outScan) outScan = scanOutputDir(outDir);
  } else {
    // 2. Direct output dir (already contains Pose Studio sequence JSONs)
    const directOut = scanOutputDir(dir);
    if (directOut.sequences.length) {
      outDir = dir;
      outScan = directOut;
      if (directOut.linkedSource) sourceInfo = inspectSourceDir(directOut.linkedSource);
    } else {
      // 3. Smart parent folder scan (1 level deep: e.g. user picked F:\RGB-test\second10 containing delivery/ & *-next03/)
      const subs = fs.readdirSync(dir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => path.join(dir, d.name));
      // Prefer 'delivery' first for source
      subs.sort((a, b) => (path.basename(a).toLowerCase() === 'delivery' ? -1 : path.basename(b).toLowerCase() === 'delivery' ? 1 : 0));
      // Bind only outputs associated with the selected source, never an unrelated sibling.
      for (const sub of subs) {
        if (inspectSourceDir(sub)) return { ...inspectDirectory(sub, character), dir };
      }
      for (const sub of subs) {
        const sc = scanOutputDir(sub);
        if (sc.sequences.length && outputForCharacter(sub, character) === sub) {
          outDir = sub;
          outScan = sc;
          break;
        }
      }
    }
  }

  if (!sourceInfo && (!outScan || !outScan.sequences.length)) {
    return {
      ok: true,
      recognized: false,
      dir,
      message: '未在该目录中检测到 MotionLab (motion.json)、SAM MHR127 (native/mhr127.json) 或 Pose Studio 动作序列 JSON。',
    };
  }

  return {
    ok: true,
    recognized: true,
    dir,
    name: defaultNameFor(sourceInfo?.sourceDir, outDir),
    kind: sourceInfo?.kind || 'output-only',
    kindLabel: sourceInfo?.kindLabel || '已导出序列',
    sourceDir: sourceInfo?.sourceDir || null,
    outDir,
    sourceInfo,
    sequences: outScan?.sequences || [],
    videos: outScan?.videos || [],
  };
}

function readRawBody(req, limitBytes = 300 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limitBytes) {
        req.destroy();
        reject(Object.assign(new Error('录制视频文件过大'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function transcodeToMp4(inputPath, outputPath, fps = 30, rawExt = 'webm', inFps = null) {
  return new Promise((resolve, reject) => {
    const safeOutFps = Math.max(10, Math.min(60, Math.round(Number(fps) || 30)));
    const safeInFps = Math.max(1, Math.min(60, Number(inFps) || safeOutFps));
    const isMjpeg = rawExt === 'mjpeg';
    const isH264 = rawExt === 'h264';
    const vfParts = [];
    if (isH264) {
      // Raw Annex-B H.264 carries encoder VUI ticks that can differ from wall-clock capture rate;
      // retiming by exact captured frame cadence guarantees 1:1 real-time playback speed!
      vfParts.push(`setpts=N/(${safeInFps.toFixed(4)}*TB)`);
    }
    vfParts.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    const args = [
      '-y',
      ...(isMjpeg ? ['-f', 'mjpeg', '-framerate', safeInFps.toFixed(2)] : []),
      ...(isH264 ? ['-f', 'h264'] : []),
      '-i', inputPath,
      '-vf', vfParts.join(','),
      '-fps_mode', 'cfr',
      '-r', String(safeOutFps),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-crf', '17', '-preset', 'veryfast', '-movflags', '+faststart',
      outputPath,
    ];
    execFile('ffmpeg', args, { windowsHide: true, timeout: 120000, maxBuffer: 4 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message || 'ffmpeg 封装失败'));
      else resolve();
    });
  });
}

function killProcessTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true }, () => {});
  } else {
    try { proc.kill('SIGTERM'); } catch {}
  }
}

export function createMocapApi({ projectRoot, configDir, pickFolderNative, openFolderNative, readJsonBody, sendJson, checkToken }) {
  const registryPath = path.join(configDir, 'mocap-projects.json');
  const mocapDir = path.join(projectRoot, 'tools', 'mocap');

  function readRegistry() {
    try {
      if (fs.existsSync(registryPath)) {
        const data = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
        if (data && Array.isArray(data.projects)) return data.projects;
      }
    } catch {}
    return [];
  }

  function writeRegistry(projects) {
    fs.mkdirSync(configDir, { recursive: true });
    const tmp = registryPath + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), projects }, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, registryPath);
  }

  function upsertProject({ name, sourceDir, outDir, kind }) {
    const projects = readRegistry();
    const normOut = outDir ? path.resolve(outDir).toLowerCase() : null;
    const normSrc = sourceDir ? path.resolve(sourceDir).toLowerCase() : null;
    let rec = projects.find(p =>
      (normOut && p.outDir && path.resolve(p.outDir).toLowerCase() === normOut) ||
      ((!normOut || !p.outDir) && normSrc && p.sourceDir && path.resolve(p.sourceDir).toLowerCase() === normSrc),
    );
    const now = new Date().toISOString();
    if (rec) {
      if (name) rec.name = String(name).trim();
      if (sourceDir) rec.sourceDir = path.resolve(sourceDir);
      if (outDir) rec.outDir = path.resolve(outDir);
      if (kind) rec.kind = kind;
      rec.updatedAt = now;
    } else {
      rec = {
        id: 'mc_' + crypto.randomBytes(6).toString('hex'),
        name: String(name || defaultNameFor(sourceDir, outDir)).trim(),
        sourceDir: sourceDir ? path.resolve(sourceDir) : null,
        outDir: outDir ? path.resolve(outDir) : null,
        kind: kind || 'motionlab',
        createdAt: now,
        updatedAt: now,
      };
      projects.unshift(rec);
    }
    projects.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    writeRegistry(projects);
    return rec;
  }

  function hydrateProject(rec) {
    const sourceInfo = rec.sourceDir ? inspectSourceDir(rec.sourceDir) : null;
    const outScan = rec.outDir ? scanOutputDir(rec.outDir) : { exists: false, sequences: [], videos: [], linkedSource: null };
    const effectiveSource = sourceInfo || (outScan.linkedSource ? inspectSourceDir(outScan.linkedSource) : null);
    return {
      id: rec.id,
      name: rec.name,
      kind: effectiveSource?.kind || rec.kind || 'output-only',
      kindLabel: effectiveSource?.kindLabel || '已导出序列',
      sourceDir: effectiveSource?.sourceDir || rec.sourceDir || null,
      outDir: rec.outDir || null,
      updatedAt: rec.updatedAt || rec.createdAt || null,
      sourceInfo: effectiveSource,
      sequences: outScan.sequences,
      videos: outScan.videos,
      exists: !!(effectiveSource || outScan.exists),
    };
  }

  let activeJob = null;
  let activeProc = null;

  function publicJob() {
    if (!activeJob) return null;
    return {
      id: activeJob.id,
      status: activeJob.status,
      mode: activeJob.mode,
      projectId: activeJob.projectId,
      projectName: activeJob.projectName,
      stage: activeJob.stage,
      percent: activeJob.percent,
      startedAt: activeJob.startedAt,
      elapsedMs: (activeJob.finishedAt || Date.now()) - activeJob.startedAt,
      outDir: activeJob.outDir,
      autoLoadSequence: activeJob.autoLoadSequence || null,
      renderedVideo: activeJob.renderedVideo || null,
      error: activeJob.error || null,
      logs: activeJob.logs.slice(-30),
    };
  }

  function pushLog(job, line) {
    const clean = String(line || '').replace(/\r/g, '').trimEnd();
    if (!clean) return;
    job.logs.push(clean);
    if (job.logs.length > 80) job.logs.splice(0, job.logs.length - 80);

    // Parse live progress milestones from refine / render logs
    const mPrim = clean.match(/primary\s+(\d+)\s*\/\s*(\d+)/i);
    if (mPrim) {
      const frac = Number(mPrim[1]) / Math.max(1, Number(mPrim[2]));
      job.stage = `正在渲染主视角视频 (${mPrim[1]}/${mPrim[2]})…`;
      job.percent = Math.min(96, Math.round(job.stepBase + frac * job.stepSpan * 0.65));
      return;
    }
    const mSide = clean.match(/side\s+(\d+)\s*\/\s*(\d+)/i);
    if (mSide) {
      const frac = Number(mSide[1]) / Math.max(1, Number(mSide[2]));
      job.stage = `正在渲染侧面参考视角 (${mSide[1]}/${mSide[2]})…`;
      job.percent = Math.min(97, Math.round(job.stepBase + job.stepSpan * (0.65 + frac * 0.30)));
      return;
    }
    const mRef = clean.match(/\b(2A|2C)?\s*(\d+)\s*\/\s*(\d+)/);
    if ((clean.includes('[refine]') || clean.includes('[refine-page]')) && mRef) {
      const sub = mRef[1] || '2A';
      const frac = Number(mRef[2]) / Math.max(1, Number(mRef[3]));
      const overall = sub === '2C' ? (0.5 + frac * 0.45) : (frac * 0.5);
      job.stage = `Pass 2：Pose Studio 网格/IK/接地精修 ${sub} (${mRef[2]}/${mRef[3]})…`;
      job.percent = Math.min(97, Math.round(job.stepBase + overall * job.stepSpan));
    }
  }

  function runStepAsync(job, label, cmd, args, { base, span }) {
    return new Promise((resolve, reject) => {
      if (job.cancelled) return reject(new Error('已取消'));
      job.stage = label;
      job.stepBase = base;
      job.stepSpan = span;
      job.percent = Math.max(job.percent, base);
      pushLog(job, `>>> ${label}`);
      const env = { ...process.env };
      if (!env.CHROMIUM_PATH && process.platform === 'win32') {
        const winChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        if (fs.existsSync(winChrome)) env.CHROMIUM_PATH = winChrome;
      }
      const proc = spawn(cmd, args, { cwd: projectRoot, env, windowsHide: true });
      activeProc = proc;
      let bufOut = '', bufErr = '';
      const flushLines = (chunk, isErr) => {
        const txt = (isErr ? bufErr : bufOut) + chunk.toString('utf8');
        const parts = txt.split(/\r?\n/);
        const rest = parts.pop() || '';
        if (isErr) bufErr = rest; else bufOut = rest;
        for (const ln of parts) pushLog(job, ln);
      };
      proc.stdout.on('data', c => flushLines(c, false));
      proc.stderr.on('data', c => flushLines(c, true));
      proc.on('error', err => {
        activeProc = null;
        reject(err);
      });
      proc.on('close', code => {
        if (bufOut) pushLog(job, bufOut);
        if (bufErr) pushLog(job, bufErr);
        activeProc = null;
        if (job.cancelled) return reject(new Error('任务已取消'));
        if (code !== 0) return reject(new Error(`${label} 失败（退出码 ${code}）`));
        job.percent = Math.max(job.percent, Math.min(99, base + span));
        resolve();
      });
    });
  }

  async function executeJob(job, opts) {
    try {
      const workDir = path.join(job.outDir, 'work');
      fs.mkdirSync(workDir, { recursive: true });
      const lookArgs = [];
      if (opts.mode !== 'render' && opts.lookOverride && typeof opts.lookOverride === 'object') {
        const lookPath = path.join(workDir, 'web-look-override.json');
        fs.writeFileSync(lookPath, JSON.stringify(opts.lookOverride, null, 2), 'utf8');
        lookArgs.push('--look-json', lookPath);
      }
      const camMode = opts.cameraMode === 'fixed' || !opts.hasCamera ? 'fixed' : 'dynamic';

      if (opts.mode === 'optimize') {
        if (opts.kind === 'motionlab') {
          const pass1Seq = path.join(workDir, 'version-c-pass1.json');
          const pass1Rep = path.join(workDir, 'version-c-pass1-report.json');
          const finalSeq = path.join(job.outDir, 'version-c-optimized.json');
          const pass2Rep = path.join(workDir, 'version-c-pass2-report.json');
          const pyArgs = [
            path.join(mocapDir, 'retarget_motionlab.py'), opts.sourceDir,
            '--out', pass1Seq, '--report', pass1Rep,
            '--mode', 'optimized', '--camera', camMode,
            ...lookArgs,
            '--ray-align', String(opts.rayAlign ?? 1.0),
            ...(opts.autoGrab ? ['--auto-grab'] : []),
          ];
          await runStepAsync(job, 'Pass 1/2：骨架重定向、体型拟合与相机运镜同步…', 'python', pyArgs, { base: 5, span: 25 });

          if (opts.includeCompare) {
            await runStepAsync(job, '附加：生成版本 A（固定世界基线）序列…', 'python', [
              path.join(mocapDir, 'retarget_motionlab.py'), opts.sourceDir,
              '--out', path.join(job.outDir, 'version-a-fixed.json'),
              '--report', path.join(workDir, 'version-a-report.json'),
              '--mode', 'baseline', '--camera', 'fixed',
              ...lookArgs,
            ], { base: 30, span: 5 });
            if (opts.hasCamera) {
              await runStepAsync(job, '附加：生成版本 B（原片机位基线）序列…', 'python', [
                path.join(mocapDir, 'retarget_motionlab.py'), opts.sourceDir,
                '--out', path.join(job.outDir, 'version-b-dynamic.json'),
                '--report', path.join(workDir, 'version-b-report.json'),
                '--mode', 'baseline', '--camera', 'dynamic',
                ...lookArgs,
              ], { base: 35, span: 5 });
            }
          }

          await runStepAsync(job, 'Pass 2/2：Pose Studio 真实网格、IK、ROM 与 QP 接地精修…', process.execPath, [
            path.join(mocapDir, 'refine_in_studio.mjs'), pass1Seq,
            '--out', finalSeq, '--report', pass2Rep,
          ], { base: opts.includeCompare ? 40 : 30, span: opts.includeCompare ? 58 : 68 });

          job.autoLoadSequence = 'version-c-optimized.json';
        } else {
          const pass1Seq = path.join(workDir, 'pass1-sequence.json');
          const pass1Rep = path.join(workDir, 'pass1-report.json');
          const finalSeq = path.join(job.outDir, 'next03-sequence.json');
          const pass2Rep = path.join(workDir, 'pass2-report.json');
          await runStepAsync(job, 'Pass 1/2：MHR127 骨架重定向与体型拟合…', 'python', [
            path.join(mocapDir, 'retarget_mhr127.py'), opts.sourceDir,
            '--out', pass1Seq, '--report', pass1Rep,
            ...lookArgs,
          ], { base: 5, span: 25 });
          await runStepAsync(job, 'Pass 2/2：Pose Studio 网格、IK、ROM 与 QP 接地精修…', process.execPath, [
            path.join(mocapDir, 'refine_in_studio.mjs'), pass1Seq,
            '--out', finalSeq, '--report', pass2Rep,
          ], { base: 30, span: 68 });
          job.autoLoadSequence = 'next03-sequence.json';
        }
      } else if (opts.mode === 'render') {
        const seqPath = opts.sequencePath;
        const prefix = opts.prefix || path.basename(seqPath, '.json').replace(/[^a-zA-Z0-9_-]+/g, '-');
        const renderArgs = [
          path.join(mocapDir, 'render_mocap_deliverables.mjs'), seqPath,
          '--out-dir', job.outDir,
          '--camera-mode', opts.renderCameraMode || 'auto',
          '--char', opts.renderCharacter,
          '--prefix', prefix,
          '--label', opts.label || job.projectName,
          ...(opts.renderCameraMode === 'track' && opts.cameraJson ? ['--camera-json', opts.cameraJson, '--no-side'] : []),
          ...(opts.inputMp4 ? ['--input-mp4', opts.inputMp4] : []),
          ...(opts.reportPath && fs.existsSync(opts.reportPath) ? ['--report', opts.reportPath] : []),
          ...(opts.hires ? ['--hires'] : []),
        ];
        await runStepAsync(job, '正在渲染 Pose Studio 动画视频与对比视频…', process.execPath, renderArgs, { base: 5, span: 93 });
        const suffix = opts.renderCameraMode === 'track' ? 'dynamic' : 'front';
        const cmpPath = `${prefix}-comparison-input-vs-${suffix}.mp4`;
        const soloPath = `${prefix}-${opts.renderCharacter}-${suffix}.mp4`;
        job.renderedVideo = opts.inputMp4 && fs.existsSync(path.join(job.outDir, cmpPath)) ? cmpPath : soloPath;
      } else if (opts.mode === 'full') {
        const pipeArgs = [
          path.join(mocapDir, 'run_pipeline.mjs'), opts.sourceDir,
          '--out-dir', job.outDir,
          '--versions', opts.versions || 'c',
          '--camera', camMode,
          '--ray-align', String(opts.rayAlign ?? 1.0),
          ...(opts.autoGrab ? ['--auto-grab'] : []),
          ...lookArgs,
          ...(opts.hires ? ['--hires'] : []),
        ];
        await runStepAsync(job, '正在运行全套动捕优化与多视角视频渲染管线…', process.execPath, pipeArgs, { base: 3, span: 95 });
        const outScan = scanOutputDir(job.outDir);
        const requested = opts.kind === 'motionlab'
          ? (opts.versions || 'c').toLowerCase().split(',').map(v => `version-${v.trim()}-`)
          : ['next03-sequence.json'];
        job.autoLoadSequence = outScan.sequences.find(sq => requested.some(v => sq.name.startsWith(v)))?.name || null;
        const prefix = job.autoLoadSequence?.match(/^version-[abc]-/)?.[0] || '';
        const tag = mocapRig(opts.lookOverride?.character) || 'next03';
        const track = prefix === 'version-b-' || (prefix === 'version-c-' && camMode === 'dynamic');
        const suffix = track ? 'dynamic' : 'front';
        const candidates = [
          ...(opts.inputMp4 ? [`${prefix}comparison-input-vs-${suffix}.mp4`] : []),
          `${prefix}${tag}-${suffix}.mp4`,
        ];
        job.renderedVideo = candidates.find(name => outScan.videos.some(v => v.name === name)) || null;
      }

      job.status = 'done';
      job.stage = '已完成';
      job.percent = 100;
      job.finishedAt = Date.now();
      upsertProject({ name: job.projectName, sourceDir: opts.sourceDir || null, outDir: job.outDir, kind: opts.kind });
    } catch (err) {
      job.status = job.cancelled ? 'cancelled' : 'error';
      job.stage = job.cancelled ? '已取消' : '执行失败';
      job.error = err.message || String(err);
      job.finishedAt = Date.now();
    }
  }

  async function handle(req, res, pathname, query) {
    try {
      checkToken(req);

      if (pathname === '/__mocap/projects' && req.method === 'GET') {
        const list = readRegistry().map(hydrateProject);
        return sendJson(res, 200, {
          ok: true,
          canPick: process.platform === 'win32' || process.platform === 'darwin',
          projects: list,
          job: publicJob(),
        });
      }

      if (pathname === '/__mocap/job' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, job: publicJob() });
      }

      if (pathname === '/__mocap/pick-dir' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const picked = await pickFolderNative(body.initialDir || undefined, body.title || '选择 MotionLab / 动捕导出文件夹');
        if (!picked) return sendJson(res, 200, { ok: true, cancelled: true, dir: null });
        const inspection = inspectDirectory(picked, body.character);
        return sendJson(res, 200, { ok: true, cancelled: false, dir: picked, inspection });
      }

      if (pathname === '/__mocap/inspect' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const inspection = inspectDirectory(body.dir, body.character);
        return sendJson(res, 200, inspection);
      }

      if (pathname === '/__mocap/register' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const info = inspectDirectory(body.dir || body.outDir || body.sourceDir, body.character);
        if (!info.recognized) {
          throw Object.assign(new Error(info.message || '未识别到有效的动捕目录或序列目录'), { status: 400 });
        }
        const outDir = body.outDir ? path.resolve(body.outDir) : info.outDir;
        if (outputForCharacter(outDir, body.character) !== outDir) {
          throw Object.assign(new Error('该结果目录与当前模型不匹配。请选原始动捕目录重新优化。'), { status: 409 });
        }
        const rec = upsertProject({
          name: body.name || info.name,
          sourceDir: info.sourceDir,
          outDir,
          kind: info.kind,
        });
        return sendJson(res, 200, { ok: true, project: hydrateProject(rec) });
      }

      if (pathname === '/__mocap/project' && req.method === 'DELETE') {
        const id = String(query.get('id') || '').trim();
        const next = readRegistry().filter(p => p.id !== id);
        writeRegistry(next);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/__mocap/open-dir' && req.method === 'POST') {
        const body = await readJsonBody(req);
        let targetDir = null;
        if (body.id) {
          const rec = readRegistry().find(p => p.id === body.id);
          if (!rec) throw Object.assign(new Error('未找到该动捕工程'), { status: 404 });
          targetDir = body.target === 'source' ? (rec.sourceDir || rec.outDir) : (rec.outDir || rec.sourceDir);
        } else if (body.dir) {
          targetDir = path.resolve(String(body.dir));
        }
        if (!targetDir || !fs.existsSync(targetDir)) {
          throw Object.assign(new Error('目标目录尚未创建或不存在'), { status: 404 });
        }
        openFolderNative(targetDir, { createLibSubdirs: false });
        return sendJson(res, 200, { ok: true, dir: targetDir });
      }

      if (pathname === '/__mocap/file' && req.method === 'GET') {
        const id = String(query.get('id') || '').trim();
        const name = safeFileName(query.get('name'));
        const rec = readRegistry().find(p => p.id === id);
        if (!rec || !rec.outDir) throw Object.assign(new Error('未找到工程或输出目录'), { status: 404 });
        const base = path.resolve(rec.outDir);
        const file = path.resolve(base, name);
        if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          throw Object.assign(new Error('文件不存在'), { status: 404 });
        }
        const ext = path.extname(file).toLowerCase();
        const ct = ext === '.json' ? 'application/json; charset=utf-8'
          : ext === '.png' ? 'image/png'
          : ext === '.mp4' ? 'video/mp4'
          : null;
        if (!ct) throw Object.assign(new Error('不支持的文件类型'), { status: 403 });
        const st = fs.statSync(file);
        res.writeHead(200, { 'content-type': ct, 'cache-control': 'no-store', 'content-length': st.size });
        fs.createReadStream(file).pipe(res);
        return;
      }

      if (pathname === '/__mocap/save-styled' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rec = readRegistry().find(p => p.id === body.id);
        if (!rec || !rec.outDir) throw Object.assign(new Error('未找到该动捕工程'), { status: 404 });
        const srcName = safeFileName(body.sequenceName || 'version-c-optimized.json');
        const base = path.resolve(rec.outDir);
        const srcFile = path.resolve(base, srcName);
        if (!srcFile.startsWith(base + path.sep) || !fs.existsSync(srcFile)) {
          throw Object.assign(new Error(`序列文件不存在：${srcName}`), { status: 404 });
        }
        const seq = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
        if (body.look && typeof body.look === 'object') {
          checkStyleRig(seq, body.look);
          const prevShape = seq.look?.bodyShape || seq.bodyShape || null;
          seq.look = { ...(seq.look || {}), ...body.look };
          if (!seq.look.bodyShape && prevShape) seq.look.bodyShape = prevShape;
        }
        if (body.bodyShape && typeof body.bodyShape === 'object') {
          const mergedShape = { ...(seq.look?.bodyShape || seq.bodyShape || {}), ...body.bodyShape };
          seq.look = { ...(seq.look || {}), bodyShape: mergedShape };
          delete seq.bodyShape;
        }
        const artSlug = String(seq.look?.art || 'custom').replace(/[^a-zA-Z0-9_-]/g, '');
        const sceneSlug = String(seq.look?.scene || 'stage').replace(/[^a-zA-Z0-9_-]/g, '');
        const outName = safeFileName(body.outName || `styled-${artSlug}-${sceneSlug}.json`);
        const outFile = path.resolve(base, outName);
        if (!outFile.startsWith(base + path.sep)) throw Object.assign(new Error('输出路径非法'), { status: 400 });
        fs.writeFileSync(outFile, JSON.stringify(seq), 'utf8');
        return sendJson(res, 200, { ok: true, name: outName, project: hydrateProject(rec) });
      }

      if (pathname === '/__mocap/cancel' && req.method === 'POST') {
        if (activeJob && activeJob.status === 'running') {
          activeJob.cancelled = true;
          killProcessTree(activeProc);
          return sendJson(res, 200, { ok: true, job: publicJob() });
        }
        return sendJson(res, 200, { ok: true, job: publicJob() });
      }

      if (pathname === '/__mocap/run' && req.method === 'POST') {
        if (activeJob && activeJob.status === 'running') {
          throw Object.assign(new Error('当前已有动捕任务正在运行，请等待完成或先取消'), { status: 409 });
        }
        const body = await readJsonBody(req);
        const mode = ['optimize', 'render', 'full'].includes(body.mode) ? body.mode : 'optimize';

        let rec = null;
        if (body.projectId) {
          rec = readRegistry().find(p => p.id === body.projectId) || null;
        }
        let sourceDir = body.sourceDir ? path.resolve(String(body.sourceDir)) : (rec?.sourceDir || null);
        let outDir = body.outDir ? path.resolve(String(body.outDir)) : (rec?.outDir || null);
        let sourceInfo = sourceDir ? inspectSourceDir(sourceDir) : null;

        if (!sourceInfo && sourceDir) {
          // Try smart inspection in case user pasted parent folder
          const info = inspectDirectory(sourceDir, body.lookOverride?.character);
          if (info.sourceInfo) {
            sourceInfo = info.sourceInfo;
            sourceDir = info.sourceDir;
            if (!outDir) outDir = info.outDir;
          }
        }
        if ((mode === 'optimize' || mode === 'full') && !sourceInfo) {
          throw Object.assign(new Error('未在源目录中找到 motion.json 或 native/mhr127.json'), { status: 400 });
        }
        if (!outDir) {
          if (sourceDir) outDir = defaultOutDirFor(sourceDir);
          else throw Object.assign(new Error('缺少输出目录'), { status: 400 });
        }
        if (mode !== 'render') {
          outDir = outputForCharacter(outDir, body.lookOverride?.character || 'next03');
          checkMocapOutput(sourceDir, outDir, body.lookOverride?.character);
        }
        fs.mkdirSync(outDir, { recursive: true });

        const projectName = String(body.name || rec?.name || defaultNameFor(sourceDir, outDir)).trim();
        rec = upsertProject({ name: projectName, sourceDir, outDir, kind: sourceInfo?.kind || rec?.kind || 'output-only' });

        // For render mode: prepare target sequence (optionally applying live web UI look/bodyShape!)
        let sequencePath = null;
        let renderCameraMode = body.cameraMode === 'fixed' ? 'fixed' : 'auto';
        let renderCharacter = null;
        let prefix = null;
        if (mode === 'render') {
          const base = path.resolve(outDir);
          const reqSeq = safeFileName(body.sequenceName || 'version-c-optimized.json');
          const origPath = path.resolve(base, reqSeq);
          if (!origPath.startsWith(base + path.sep) || !fs.existsSync(origPath)) {
            throw Object.assign(new Error(`待渲染的序列不存在：${reqSeq}`), { status: 404 });
          }
          const seqObj = JSON.parse(fs.readFileSync(origPath, 'utf8'));
          if (body.lookOverride || body.bodyShapeOverride) {
            if (body.lookOverride) {
              checkStyleRig(seqObj, body.lookOverride);
              const prevShape = seqObj.look?.bodyShape || seqObj.bodyShape || null;
              seqObj.look = { ...(seqObj.look || {}), ...body.lookOverride };
              if (!seqObj.look.bodyShape && prevShape) seqObj.look.bodyShape = prevShape;
            }
            if (body.bodyShapeOverride) {
              const mergedShape = { ...(seqObj.look?.bodyShape || seqObj.bodyShape || {}), ...body.bodyShapeOverride };
              seqObj.look = { ...(seqObj.look || {}), bodyShape: mergedShape };
              delete seqObj.bodyShape;
            }
            const artSlug = String(seqObj.look?.art || 'custom').replace(/[^a-zA-Z0-9_-]/g, '');
            const sceneSlug = String(seqObj.look?.scene || 'stage').replace(/[^a-zA-Z0-9_-]/g, '');
            const styledName = `styled-${artSlug}-${sceneSlug}.json`;
            sequencePath = path.resolve(base, styledName);
            fs.writeFileSync(sequencePath, JSON.stringify(seqObj), 'utf8');
            prefix = `styled-${artSlug}-${sceneSlug}`;
          } else {
            sequencePath = origPath;
            prefix = path.basename(reqSeq, '.json').replace(/[^a-zA-Z0-9_-]+/g, '-');
          }
          renderCharacter = mocapRig(seqObj.look?.character) || 'next03';
          const hasTrack = seqObj.cameraTrack?.keys?.length > 0;
          renderCameraMode = (body.cameraMode === 'fixed' || !hasTrack) ? 'fixed' : 'track';
        }

        const job = {
          id: 'job_' + crypto.randomBytes(5).toString('hex'),
          status: 'running',
          mode,
          projectId: rec.id,
          projectName,
          stage: '准备启动…',
          percent: 2,
          stepBase: 0,
          stepSpan: 100,
          startedAt: Date.now(),
          finishedAt: null,
          outDir,
          autoLoadSequence: null,
          renderedVideo: null,
          error: null,
          cancelled: false,
          logs: [],
        };
        activeJob = job;

        const hydrated = hydrateProject(rec);
        const reportPath = [
          path.join(outDir, 'work', 'version-c-pass1-report.json'),
          path.join(outDir, 'work', 'pass1-report.json'),
        ].find(p => fs.existsSync(p)) || null;

        executeJob(job, {
          mode,
          kind: sourceInfo?.kind || hydrated.kind,
          sourceDir: sourceDir || hydrated.sourceDir,
          hasCamera: !!sourceInfo?.hasCamera,
          cameraMode: body.cameraMode || 'dynamic',
          rayAlign: Number.isFinite(Number(body.rayAlign)) ? Number(body.rayAlign) : 1.0,
          autoGrab: !!body.autoGrab,
          includeCompare: !!body.includeCompare,
          versions: body.versions || 'c',
          hires: !!body.hires,
          lookOverride: body.lookOverride || null,
          sequencePath,
          renderCameraMode,
          renderCharacter,
          prefix,
          cameraJson: hydrated.sourceInfo?.cameraJson || null,
          inputMp4: hydrated.sourceInfo?.inputMp4 || null,
          reportPath,
          label: projectName,
        });

        return sendJson(res, 200, { ok: true, project: hydrated, job: publicJob() });
      }

      if (pathname === '/__mocap/save-recording' && req.method === 'POST') {
        const rawBuf = await readRawBody(req);
        if (!rawBuf.length) throw Object.assign(new Error('录制数据为空'), { status: 400 });
        const projectId = String(query.get('projectId') || '').trim();
        const rawExt = String(query.get('ext') || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '') || 'webm';
        const fps = Number(query.get('fps') || 30) || 30;
        const inFps = Number(query.get('inFps') || 0) || null;
        const rawPrefix = String(query.get('prefix') || 'shoot').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'shoot';
        const filePrefix = rawPrefix === 'export' ? 'export' : 'shoot';
        const slug = String(query.get('label') || 'capture').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'capture';
        const now = new Date();
        const stamp = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, '0'),
          String(now.getDate()).padStart(2, '0'),
          '-',
          String(now.getHours()).padStart(2, '0'),
          String(now.getMinutes()).padStart(2, '0'),
          String(now.getSeconds()).padStart(2, '0'),
        ].join('');

        const rec = projectId ? readRegistry().find(p => p.id === projectId) : null;
        const targetDir = rec?.outDir ? path.resolve(rec.outDir) : path.join(configDir, 'recordings');
        fs.mkdirSync(targetDir, { recursive: true });

        const tmpPath = path.join(targetDir, `.shoot-tmp-${crypto.randomBytes(4).toString('hex')}.${rawExt}`);
        const mp4Name = `${filePrefix}-${slug}-${stamp}.mp4`;
        const mp4Path = path.join(targetDir, mp4Name);
        fs.writeFileSync(tmpPath, rawBuf);

        let finalName = mp4Name;
        let transcoded = false;
        try {
          await transcodeToMp4(tmpPath, mp4Path, fps, rawExt, inFps);
          transcoded = true;
          try { fs.unlinkSync(tmpPath); } catch {}
        } catch {
          // Graceful fallback if ffmpeg is absent: preserve raw browser recording directly
          finalName = `${filePrefix}-${slug}-${stamp}.${rawExt}`;
          fs.renameSync(tmpPath, path.join(targetDir, finalName));
        }
        const finalSize = fs.statSync(path.join(targetDir, finalName)).size;
        return sendJson(res, 200, {
          ok: true,
          filename: finalName,
          dir: targetDir,
          projectId: rec?.id || null,
          sizeBytes: finalSize,
          transcoded,
          downloadUrl: rec?.id
            ? `/__mocap/file?id=${encodeURIComponent(rec.id)}&name=${encodeURIComponent(finalName)}`
            : `/__mocap/recording?name=${encodeURIComponent(finalName)}`,
        });
      }

      if (pathname === '/__mocap/recording' && req.method === 'GET') {
        const name = safeFileName(query.get('name'));
        const recDir = path.resolve(configDir, 'recordings');
        const file = path.resolve(recDir, name);
        if (!file.startsWith(recDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          throw Object.assign(new Error('录像文件不存在'), { status: 404 });
        }
        const ext = path.extname(file).toLowerCase();
        const ct = ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : null;
        if (!ct) throw Object.assign(new Error('不支持的文件类型'), { status: 403 });
        const st = fs.statSync(file);
        res.writeHead(200, { 'content-type': ct, 'cache-control': 'no-store', 'content-length': st.size });
        fs.createReadStream(file).pipe(res);
        return;
      }

      return sendJson(res, 404, { ok: false, error: 'Unknown MoCap API endpoint' });
    } catch (err) {
      return sendJson(res, err.status || 500, { ok: false, error: err.message || String(err) });
    }
  }

  return { handle, upsertProject };
}
