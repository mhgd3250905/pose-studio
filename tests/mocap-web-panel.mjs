// End-to-end browser verification for Pose Studio Web MoCap Project Panel & Instant Sequence Player.
// Verifies:
//   1. Local server mode (tools/studio-server.mjs): /__mocap/inspect, /__mocap/register, /__mocap/projects,
//      /__mocap/file, /__mocap/save-styled, left-rail "动捕" entry, 1-click sequence load, 60fps player bar,
//      dynamic cameraTrack toggle, live look restyle, freeze-to-pose editor, zero overflow, zero 4xx/page errors.
//   2. Pure static mode (no studio-server.mjs): zero /__mocap/* network errors, drag/paste sequence JSON load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { serve } from './harness.mjs';

const CHROMIUM_PATH = process.env.CHROMIUM_PATH || (
  process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : undefined
);

function launchBrowser() {
  return chromium.launch({
    executablePath: CHROMIUM_PATH,
    // System Chrome / Edge no longer ship the old headless mode requested by Playwright 1.48.
    ...(process.platform === 'win32' && CHROMIUM_PATH ? { ignoreDefaultArgs: ['--headless=old'] } : {}),
    args: process.platform === 'win32'
      ? [...(CHROMIUM_PATH ? ['--headless=new'] : []), '--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist']
      : ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
  });
}

function makeTempFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-mocap-web-'));
  const srcDir = path.join(root, 'delivery');
  const outDir = path.join(root, 'clip-next03');
  const workDir = path.join(outDir, 'work');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  fs.writeFileSync(path.join(srcDir, 'motion.json'), JSON.stringify({
    format: 'smplx-motion@1', fps: 30, joints: ['pelvis'], frames: [{ f: 0, t: 0, rot: [[0, 0, 0, 1]], joints3d: [[0, 0.9, 0]] }],
  }));
  fs.writeFileSync(path.join(srcDir, 'camera.json'), JSON.stringify({ format: 'motionlab-camera@1', frames: [] }));
  fs.writeFileSync(path.join(srcDir, 'mhr127-camera.json'), '{}');
  fs.writeFileSync(path.join(srcDir, 'keypoints70.json'), '{}');
  fs.writeFileSync(path.join(srcDir, 'full52.json'), '{}');

  const kfs = Array.from({ length: 10 }, (_, i) => ({
    t: +(i / 30).toFixed(6),
    pelvisOffset: [0.02 * i, 0.01 * Math.sin(i), 0],
    pose: {
      pelvis: [0, i * 12, 0],
      rightUpperArm: [-20 - i * 4, 0, 15],
      rightForearm: [25, 0, 0],
    },
    scapula03: 0.1,
    hands: { left: 'open', right: 'open' },
  }));
  const camKeys = kfs.map((kf, i) => ({
    t: kf.t,
    p: [0.05 * i, 1.0, 5.0],
    target: [0, 0.9, 0],
    f: 18.5,
    roll: 0.2,
  }));
  fs.writeFileSync(path.join(outDir, 'version-c-optimized.json'), JSON.stringify({
    title: 'synthetic-clip',
    base: 'bboy-stand',
    fps: 30,
    duration: +(9 / 30).toFixed(6),
    look: { art: 'court-ink', scene: 'dancehall', bodyShape: { pinHeight: true, height: -2, headSize: -6, armLength: 10, torsoLength: 8 } },
    camera: { position: [0, 1.0, 5.0], target: [0, 0.9, 0], fov: 18.5 },
    cameraTrack: { keys: camKeys },
    keyframes: kfs,
  }));
  fs.writeFileSync(path.join(workDir, 'version-c-pass1-report.json'), JSON.stringify({ source: srcDir }));
  return { root, srcDir, outDir };
}

async function startStudioServer(port, cfgPath, libDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['tools/studio-server.mjs', 'site', String(port)], {
      env: { ...process.env, STRICT_PORT: '1', POSE_CONFIG_PATH: cfgPath, POSE_LIBRARY_DIR: libDir },
      windowsHide: true,
    });
    let out = '', err = '';
    const timer = setTimeout(() => { proc.kill(); reject(new Error('studio-server timeout: ' + err)); }, 15000);
    proc.stdout.on('data', d => {
      out += d.toString();
      if (out.includes('READY ')) { clearTimeout(timer); resolve(proc); }
    });
    proc.stderr.on('data', d => { err += d.toString(); });
    proc.on('exit', code => { clearTimeout(timer); reject(new Error(`studio-server exited ${code}: ${err}`)); });
  });
}

const fx = makeTempFixture();
const cfgPath = path.join(fx.root, 'studio-local-config.json');
const libDir = path.join(fx.root, 'pose-library');
const port = 18310 + Math.floor(Math.random() * 400);
let srvProc = null;
let staticSrv = null;
let browser = null;

try {
  srvProc = await startStudioServer(port, cfgPath, libDir);
  browser = await launchBrowser();

  // ===== Part 1: Full Local Server Mode =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

    await page.goto(`http://127.0.0.1:${port}/?studio=next&mobile=0`, { timeout: 60000 });
    await page.waitForFunction(() => window.__poseStudio?.ready && document.querySelector('#nxRail [data-area="mocap"]'), null, { timeout: 60000 });
    await page.evaluate(() => window.__poseStudio.PS.whenLookReady());

    // Open MoCap rail panel
    await page.click('#nxRail [data-area="mocap"]');
    await page.waitForSelector('[data-shelf="mocap"] #mcDirInput', { timeout: 15000 });
    assert.equal(await page.locator('#nxTitle').textContent(), '动捕工程');
    assert.equal(await page.locator('#nxVersion').textContent(), '本机联调');

    // Paste parent folder (tests smart 1-level parent auto-detection!) and click Scan
    await page.fill('#mcDirInput', fx.root);
    await page.click('[data-mc-act="scan-input"]');
    await page.waitForSelector('.mc-inspect.ok', { timeout: 10000 });
    const inspectText = await page.locator('.mc-inspect.ok').innerText();
    assert.match(inspectText, /MotionLab/);
    assert.match(inspectText, /动态运镜/);
    assert.match(inspectText, /版本 C/);
    await page.click('[data-mc-advanced] summary');
    assert.equal(await page.isChecked('#mcOptRay'), true);
    await page.uncheck('#mcOptCam');
    assert.equal(await page.locator('#mcOptRay').count(), 0);
    assert.match(await page.locator('.mc-plan').innerText(), /固定全景/);
    // Editing a path must invalidate the old run target, even before a new scan.
    await page.fill('#mcDirInput', fx.srcDir);
    assert.equal(await page.locator('[data-mc-act="run-optimize"]').count(), 0);
    fs.writeFileSync(path.join(fx.srcDir, 'camera.json'), JSON.stringify({cameraMode:'fixed'}));
    await page.fill('#mcDirInput', fx.root);
    await page.click('[data-mc-act="scan-input"]');
    await page.waitForSelector('.mc-inspect.ok');
    assert.match(await page.locator('.mc-plan').innerText(), /原片固定机位/);
    assert.equal(await page.locator('#mcOptRay').count(), 0);
    fs.writeFileSync(path.join(fx.srcDir, 'camera.json'), JSON.stringify({cameraMode:'moving'}));
    await page.fill('#mcDirInput', fx.root);
    await page.click('[data-mc-act="scan-input"]');
    await page.waitForSelector('.mc-inspect.ok');

    // Regression 1: pre-select custom wardrobe + art + scene AND fisheye BEFORE loading standard MoCap sequence ->
    // MUST preserve user's chosen wardrobe/art/scene (NOT overwrite with sequence's default look!),
    // MUST still apply sequence's fitted bodyShape, and MUST reset fisheye to 'standard'!
    await page.evaluate(async () => {
      const s = window.__poseStudio;
      s.art.set('vinyl-toy', { silent: true });
      s.scene.set('neon-block', { silent: true });
      await s.wardrobe.setGarment('top', 'fitted-tank');
      await s.PS.whenLookReady();
      s.cameraRig.setLens('fisheye', { silent: true });
    });
    assert.equal(await page.evaluate(() => window.__poseStudio.cameraRig.lensId), 'fisheye');

    // Register & 1-click load sequence from inspect box
    const t0 = Date.now();
    await page.click('[data-mc-register-load="version-c-optimized.json"]');
    await page.waitForSelector('.mc-bar:not([hidden])', { timeout: 15000 });
    const loadMs = Date.now() - t0;
    assert.ok(loadMs < 5000, `Expected instant sequence load (<5s), took ${loadMs}ms`);

    // Verify player bar, preserved user look, bodyShape, cameraTrack, seek, lens reset & live lens switching
    const st = await page.evaluate(() => {
      const s = window.__poseStudio;
      const pl = s.mocap.player;
      pl.setPlaying(false);
      pl.applyFrame(5);
      const lensAfterLoad = s.cameraRig.lensId;
      const camTracked = s.camState();
      // User manually switches lens to 'wide' then back to 'standard' while cameraTrack is active
      s.cameraRig.setLens('wide', { silent: true });
      pl.applyFrame(6);
      const lensAfterWide = s.cameraRig.lensId;
      s.cameraRig.setLens('standard', { silent: true });
      pl.applyFrame(7);
      const lensAfterBackStd = s.cameraRig.lensId;
      const fovyBackStd = s.camState().f;
      return {
        active: pl.active,
        frame: pl.frame,
        followCam: pl.followCam,
        fovy: camTracked.f,
        artAfterLoad: s.art.style,
        sceneAfterLoad: s.scene.id,
        topAfterLoad: s.wardrobe.selection.top,
        lookBadge: document.querySelector('[data-mc-look-txt]')?.textContent || '',
        lensAfterLoad,
        lensAfterWide,
        lensAfterBackStd,
        fovyBackStd,
        bodyArm: s.bodyShape.state.armLength,
        bodyTorso: s.bodyShape.state.torsoLength,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.equal(st.active, true);
    assert.equal(st.frame, 7);
    assert.equal(st.followCam, true);
    assert.equal(st.artAfterLoad, 'vinyl-toy', 'Loading ordinary MoCap sequence must preserve user art style');
    assert.equal(st.sceneAfterLoad, 'neon-block', 'Loading ordinary MoCap sequence must preserve user scene');
    assert.equal(st.topAfterLoad, 'fitted-tank', 'Loading ordinary MoCap sequence must preserve user wardrobe');
    assert.match(st.lookBadge, /霓虹/, 'Live look badge in recorder card must show active scene');
    assert.equal(st.lensAfterLoad, 'standard', 'Loading MoCap sequence must reset prior fisheye to standard');
    assert.equal(st.lensAfterWide, 'wide', 'Manual lens switch must persist during cameraTrack playback');
    assert.equal(st.lensAfterBackStd, 'standard', 'Switching back to standard lens must persist');
    assert.ok(Math.abs(st.fovy - 18.5) < 0.05, `Expected fovy ~18.5, got ${st.fovy}`);
    assert.ok(Math.abs(st.fovyBackStd - 18.5) < 0.05, `Expected standard lens to restore exact track fovy ~18.5, got ${st.fovyBackStd}`);
    assert.equal(st.bodyArm, 10, 'look.bodyShape armLength must apply in web player');
    assert.equal(st.bodyTorso, 8, 'look.bodyShape torsoLength must apply in web player');
    assert.equal(st.overflow, false, 'No horizontal overflow on desktop');

    // Toggle camera off -> free camera
    await page.click('[data-mc-cam]');
    assert.equal(await page.evaluate(() => window.__poseStudio.mocap.player.followCam), false);

    // Save styled copy via project card button, switch away, then click saved styled-*.json -> MUST restore saved look!
    await page.evaluate(() => window.__poseStudio.art.set('wool-felt', { silent: true }));
    await page.click('[data-mc-save-style]');
    await page.waitForSelector('[data-mc-seq^="styled-wool-felt"]', { timeout: 10000 });
    await page.evaluate(() => {
      window.__poseStudio.art.set('court-ink', { silent: true });
      window.__poseStudio.scene.set('dancehall', { silent: true });
    });
    await page.click('[data-mc-seq^="styled-wool-felt"]');
    await page.waitForFunction(
      () => window.__poseStudio.art.style === 'wool-felt' && window.__poseStudio.scene.id === 'neon-block',
      null,
      { timeout: 10000 },
    );
    await page.evaluate(() => window.__poseStudio.mocap.player.setPlaying(false));

    // Live 3D Camera Recorder test: switch back to fast style, turn on 9:16 portrait viewfinder + free/orbit camera,
    // record live while orbiting the camera, stop, and verify real H.264 MP4 saved in outDir!
    await page.evaluate(() => window.__poseStudio.art.set('court-ink', { silent: true }));
    await page.click('[data-mc-aspect="9:16"]');
    await page.waitForSelector('.mc-vf:not([hidden])', { timeout: 5000 });
    await page.click('[data-mc-cam-mode="free"]');
    await page.click('[data-mc-act="toggle-rec"]');
    await page.waitForSelector('.mc-rec-hud:not([hidden])', { timeout: 5000 });
    // Simulate hand-held camera orbit while recording until >=6 encoded frames captured (even on software WebGL)
    for (let step = 0; step < 30; step++) {
      await page.evaluate(() => window.__poseStudio.agent.orbitCamera({ yawDeg: 4, pitchDeg: 0.5 }));
      await page.waitForTimeout(120);
      const nc = await page.evaluate(() => window.__poseStudio.mocap.player.recCaptured);
      if (nc >= 6) break;
    }
    await page.click('[data-mc-rec-stop]');
    await page.waitForSelector('.mc-last-cap', { timeout: 25000 });
    const mp4Files = fs.readdirSync(fx.outDir).filter(f => f.startsWith('shoot-') && f.endsWith('.mp4'));
    assert.ok(mp4Files.length === 1, `Expected 1 saved shoot-*.mp4 in outDir, got ${JSON.stringify(mp4Files)}`);
    const shotMp4 = path.join(fx.outDir, mp4Files[0]);
    const pr = spawnSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-count_frames',
      '-show_entries', 'stream=codec_name,pix_fmt,width,height,nb_read_frames',
      '-of', 'json', shotMp4,
    ], { encoding: 'utf8' });
    assert.equal(pr.status, 0, 'ffprobe must succeed on recorded MP4');
    const stInfo = JSON.parse(pr.stdout).streams?.[0] || {};
    assert.equal(stInfo.codec_name, 'h264');
    assert.equal(stInfo.pix_fmt, 'yuv420p');
    assert.ok(Number(stInfo.height) > Number(stInfo.width), `9:16 recording must be portrait, got ${stInfo.width}x${stInfo.height}`);
    assert.ok(Number(stInfo.nb_read_frames) >= 8, `Expected >=8 recorded frames, got ${stInfo.nb_read_frames}`);
    // Reset aspect to viewport so viewfinder clears cleanly
    await page.click('[data-mc-aspect="viewport"]');
    assert.equal(await page.locator('.mc-vf').isHidden(), true);

    // One-click Direct Current-Camera Full-Clip Export test (default original FPS = 30, exact 10 frames!)
    await page.click('[data-mc-act="direct-export"]');
    await page.waitForSelector('.mc-rec-hud[hidden]', { state: 'attached', timeout: 25000 });
    await page.waitForFunction(
      () => document.querySelector('.mc-last-cap')?.textContent?.includes('export-'),
      null,
      { timeout: 25000 },
    );
    const expFiles = fs.readdirSync(fx.outDir).filter(f => f.startsWith('export-') && f.endsWith('.mp4'));
    assert.ok(expFiles.length === 1, `Expected 1 saved export-*.mp4 in outDir, got ${JSON.stringify(expFiles)}`);
    const expPr = spawnSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-count_frames',
      '-show_entries', 'stream=codec_name,pix_fmt,r_frame_rate,nb_read_frames,duration',
      '-of', 'json', path.join(fx.outDir, expFiles[0]),
    ], { encoding: 'utf8' });
    assert.equal(expPr.status, 0);
    const expInfo = JSON.parse(expPr.stdout).streams?.[0] || {};
    assert.equal(expInfo.codec_name, 'h264');
    assert.equal(expInfo.pix_fmt, 'yuv420p');
    assert.equal(expInfo.r_frame_rate, '30/1');
    assert.equal(Number(expInfo.nb_read_frames), 10, `Direct export must match exact 10 source frames, got ${expInfo.nb_read_frames}`);

    // Freeze current frame -> switches cleanly to Pose editor & shows reopen pill
    await page.click('[data-mc-freeze]');
    await page.waitForSelector('.mc-reopen:not([hidden])', { timeout: 10000 });
    assert.equal(await page.evaluate(() => document.getElementById('app').dataset.area), 'pose');

    // Reopen bar via floating pill
    await page.click('[data-mc-reopen]');
    await page.waitForSelector('.mc-bar:not([hidden])', { timeout: 5000 });

    // Check Import modal button opens MoCap panel cleanly
    await page.click('#nxRail [data-area="style"]');
    await page.click('#importBtn');
    await page.waitForSelector('#modal:not([hidden])');
    await page.locator('#modalBtns button', { hasText: '动捕工程' }).click();
    await page.waitForSelector('[data-shelf="mocap"]:not([hidden])', { timeout: 5000 });

    assert.deepEqual(errors, [], 'Zero console/page/HTTP errors in local server mode');
    await ctx.close();
  }

  // ===== Part 2: Pure Static Browser Mode (Zero /__mocap/* 404s!) =====
  {
    staticSrv = await serve('site', 0);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

    await page.goto(`http://127.0.0.1:${staticSrv.address().port}/?studio=next&mobile=0`, { timeout: 60000 });
    await page.waitForFunction(() => window.__poseStudio?.ready && document.querySelector('#nxRail [data-area="mocap"]'), null, { timeout: 60000 });
    await page.click('#nxRail [data-area="mocap"]');
    await page.waitForSelector('[data-shelf="mocap"] [data-mc-act="pick-seq"]', { timeout: 10000 });
    assert.equal(await page.locator('#nxVersion').textContent(), '序列播放');

    // Paste sequence JSON into Import modal -> loads cleanly without server!
    const seqJson = fs.readFileSync(path.join(fx.outDir, 'version-c-optimized.json'), 'utf8');
    await page.click('#importBtn');
    await page.fill('#modalBody textarea', seqJson);
    await page.click('#modalBtns button.primary');
    await page.waitForSelector('.mc-bar:not([hidden])', { timeout: 15000 });

    const rigs = await page.evaluate(async raw => {
      const s = window.__poseStudio;
      const player = s.mocapHost.getPlayer();
      const seen = [];
      for (const [character, applyLook] of [['next04',true], ['native',false]]) {
        await player.loadSequenceData({...raw,look:{character}}, character, {autoPlay:false,applyLook});
        seen.push(s.character.current.kind);
      }
      return seen;
    }, JSON.parse(seqJson));
    assert.deepEqual(rigs, ['felt04','native']);
    const replay = await page.evaluate(async raw => {
      const { captureCurrentLook } = await import('/mocap-panel.js');
      const s = window.__poseStudio;
      const player = s.mocapHost.getPlayer();
      const load = (look, applyLook = true) =>
        player.loadSequenceData({ ...raw, look }, 'look', { autoPlay: false, applyLook });
      await load({ character: 'felt04', feltFace: 'bead', face: 'laugh' });
      const visible = captureCurrentLook(s);
      await load({ character: 'felt04', feltFace: 'none', face: 'smile' });
      const hidden = captureCurrentLook(s);
      await load(raw.look, false);
      const legacy = [s.character.current.kind, s.bodyShape.state.armLength];
      await load(visible);
      const restored = captureCurrentLook(s);
      await load({ character: 'next3' });
      return { visible, hidden, legacy, restored, alias: s.character.current.kind };
    }, JSON.parse(seqJson));
    assert.deepEqual(replay.visible.face, { eye: 'happy', mouth: 'grin', brow: 'up', preset: 'laugh' }, JSON.stringify(replay));
    assert.equal(replay.hidden.feltFace, 'none');
    assert.deepEqual(replay.restored.face, replay.visible.face);
    assert.deepEqual(replay.legacy, ['native', 10]);
    assert.equal(replay.alias, 'native');
    assert.deepEqual(errors, [], 'Zero console/page/HTTP errors in static mode');
    await ctx.close();
  }

  console.log('PASS tests/mocap-web-panel.mjs (local server + static browser mode)');
} finally {
  if (browser) await browser.close();
  if (staticSrv) staticSrv.close();
  if (srvProc) srvProc.kill();
  try { fs.rmSync(fx.root, { recursive: true, force: true }); } catch {}
}
