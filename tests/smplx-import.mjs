// Regression test for SMPL-X motion / still pose importer (smplx-motion@1).
// Run with: node tests/smplx-import.mjs
import assert from 'node:assert/strict';
import { serve, browser } from './harness.mjs';

const JOINTS = [
  'pelvis', 'left_hip', 'right_hip', 'spine1',
  'left_knee', 'right_knee', 'spine2', 'left_ankle',
  'right_ankle', 'spine3', 'left_foot', 'right_foot',
  'neck', 'left_collar', 'right_collar', 'head',
  'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow',
  'left_wrist', 'right_wrist',
];

function makeSampleClip(frameCount = 6) {
  const idQ = () => [0, 0, 0, 1];
  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const rot = JOINTS.map(idQ);
    // Inverted handstand pose on frames >= 2 (rotate pelvis 170° around X, raise arms overhead)
    const inv = i >= 2;
    if (inv) {
      rot[0] = [0.996, 0, 0, 0.087]; // ~170° X inversion
      rot[16] = [0, 0, 0.7071, 0.7071]; // left_shoulder +90° Z overhead
      rot[17] = [0, 0, -0.7071, 0.7071]; // right_shoulder -90° Z overhead
      rot[20] = [0, 0, 0.5, 0.866]; // left_wrist bent
      rot[21] = [0, 0, -0.5, 0.866]; // right_wrist bent
    } else {
      // Standing slight knee bend
      rot[1] = [-0.12, 0, 0, 0.9928];
      rot[4] = [0.24, 0, 0, 0.9708];
    }
    const joints3d = JOINTS.map((_, j) => {
      if (j === 0) return [0.15 + i * 0.02, inv ? 1.15 : 0.91, -0.10];
      if (j === 1) return [0.06, 0.82, -0.10];
      if (j === 4) return [0.06, 0.44, -0.10];
      if (j === 7) return [0.06, 0.04, -0.10];
      if (j === 2) return [0.24, 0.82, -0.10];
      if (j === 5) return [0.24, 0.44, -0.10];
      if (j === 8) return [0.24, 0.04, -0.10];
      return [0.15, inv ? 0.05 : 1.0, -0.10];
    });
    frames.push({ f: i, t: i / 30, transl: [0.15, 1.28, -0.10], rot, joints3d });
  }
  return {
    format: 'smplx-motion@1',
    coord: 'y-up-world',
    rotation: 'quat_xyzw',
    fps: 30,
    joints: JOINTS,
    frames,
  };
}

const clipObj = makeSampleClip(6);
const aaClip = {
  ...makeSampleClip(1),
  rotation: 'axis_angle_rad',
  frames: [{ ...makeSampleClip(1).frames[0], rot: JOINTS.map((_, i) => i === 4 ? [Math.PI / 2, 0, 0] : [0, 0, 0]) }],
};

// End-to-end browser verification in Next 03 Studio
const server = await serve('site', 0);
const br = await browser();
try {
  const page = await br.newPage({ viewport: { width: 1460, height: 920 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error('[pageerror]', e.message); });
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text().slice(-500)); console.error('[console.error]', m.text().slice(-400)); } });

  const url = `http://127.0.0.1:${server.address().port}/?studio=next&anim=bboy-stand&mobile=0&gldebug=1`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.smplxImport && document.querySelector('#nxRail [data-area="pose"]'), null, { timeout: 60000 });
  await page.evaluate(async () => { await window.__poseStudio.PS.whenLookReady(); });

  // 1. Pure parser checks (quat_xyzw + axis_angle_rad) via live ESM module
  const parseRes = await page.evaluate(async ({ clipObj, aaClip }) => {
    const { parseSmplxMotion, looksLikeSmplxJson } = await import('/smplx-import.js');
    const isJson = looksLikeSmplxJson(JSON.stringify(clipObj));
    const isNotPs1 = !looksLikeSmplxJson('PS1.abc123');
    const parsed = parseSmplxMotion(clipObj, 'test-clip.json');
    const parsedAA = parseSmplxMotion(aaClip, 'aa.json');
    return {
      isJson, isNotPs1,
      name: parsed.name, count: parsed.count, srcLegLen: parsed.srcLegLen,
      p0: parsed.frames[0].pelvisWorld,
      aaShin: parsedAA.frames[0].q.leftShin,
    };
  }, { clipObj, aaClip });
  assert.equal(parseRes.isJson, true);
  assert.equal(parseRes.isNotPs1, true);
  assert.equal(parseRes.name, 'test-clip');
  assert.equal(parseRes.count, 6);
  assert.ok(parseRes.srcLegLen > 0.7 && parseRes.srcLegLen < 0.85);
  assert.deepEqual(parseRes.p0, [0.15, 0.91, -0.10]);
  assert.ok(Math.abs(parseRes.aaShin[0] - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(parseRes.aaShin[3] - Math.SQRT1_2) < 1e-6);

  // Multi-frame load via Import modal JSON paste -> player bar appears, auto-ground keeps inverted frame on floor
  const multiRes = await page.evaluate(async (jsonText) => {
    const s = window.__poseStudio, sx = s.smplxImport;
    document.getElementById('importBtn').click();
    await new Promise(r => setTimeout(r, 50));
    const ta = document.querySelector('#modalBody textarea');
    ta.value = jsonText;
    // Click primary '确定' button
    document.querySelector('#modalBtns button.primary').click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    const barVisible = !document.querySelector('.smplx-bar').hidden;
    const active = sx.active;
    const speed1Label = document.querySelector('[data-sx-speed] option[value="1"]')?.textContent || '';

    // Verify native-FPS wall-clock tick + fast livePlay frame update (no CPU full-mesh skinning)
    sx.setPlaying(true);
    sx.tick(1000);
    const t0 = performance.now();
    sx.tick(1050); // +50ms @ 30fps = +1.5 frames (sub-frame SLERP)
    const liveMs = performance.now() - t0;
    const frameAfter50ms = sx.frame;
    sx.tick(1100); // +100ms @ 30fps = +3.0 frames
    const frameAfter100ms = sx.frame;

    sx.setPlaying(false);
    // Jump to inverted frame 3 with autoGround ON
    sx.applyFrame(3);
    const invAnalysis = s.analyze();
    const headY = s.wp('head')[1], pelvisY = s.wp('pelvis')[1];

    // Clicking X minimizes the bar and reveals the floating reopen pill (does NOT destroy clip)
    document.querySelector('[data-sx-close]').click();
    const barHiddenAfterClose = document.querySelector('.smplx-bar').hidden;
    const activeAfterClose = sx.active;
    const hasClipAfterClose = sx.hasClip;
    const pillVisibleAfterClose = !document.querySelector('.smplx-reopen').hidden;

    // Clicking the reopen pill restores the bar at the exact same frame
    document.querySelector('[data-sx-reopen]').click();
    const barVisibleAfterReopen = !document.querySelector('.smplx-bar').hidden;
    const activeAfterReopen = sx.active;
    const pillHiddenAfterReopen = document.querySelector('.smplx-reopen').hidden;
    const frameAfterReopen = sx.frame;

    // Rotate 180° via UI Turn 90° button twice
    document.querySelector('[data-sx-yaw]').click();
    document.querySelector('[data-sx-yaw]').click();
    const yawAfter = sx.yawDeg;

    // Freeze current frame -> minimizes player bar, keeps reopen pill, and switches to Pose Edit mode
    document.querySelector('[data-sx-freeze]').click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const barHiddenAfterFreeze = document.querySelector('.smplx-bar').hidden;
    const pillVisibleAfterFreeze = !document.querySelector('.smplx-reopen').hidden;
    const inEditMode = document.getElementById('app').classList.contains('nx-edit');

    // Clicking tiny X on reopen pill permanently discards the clip
    document.querySelector('[data-sx-drop]').click();
    const hasClipAfterDrop = sx.hasClip;
    const pillHiddenAfterDrop = document.querySelector('.smplx-reopen').hidden;

    // Follow up with 1-click Plant Flat on rightHand!
    s.select('rightHand');
    const plant = s.groundContact.plantFlat('rightHand', { silent: true });
    return {
      barVisible, active, speed1Label, liveMs, frameAfter50ms, frameAfter100ms,
      invMinY: invAnalysis.minY, headY, pelvisY,
      barHiddenAfterClose, activeAfterClose, hasClipAfterClose, pillVisibleAfterClose,
      barVisibleAfterReopen, activeAfterReopen, pillHiddenAfterReopen, frameAfterReopen,
      yawAfter, barHiddenAfterFreeze, pillVisibleAfterFreeze, inEditMode,
      hasClipAfterDrop, pillHiddenAfterDrop,
      plantTilt: plant?.report?.tiltDeg, plantMinY: plant?.report?.minY,
    };
  }, JSON.stringify(clipObj));

  assert.equal(multiRes.barVisible, true, 'SMPL-X player bar should open for multi-frame clip');
  assert.equal(multiRes.active, true);
  assert.ok(multiRes.speed1Label.includes('30fps'), `1x speed option should show native fps, got "${multiRes.speed1Label}"`);
  assert.ok(multiRes.frameAfter100ms >= 2, `Native-FPS playback should advance ~3 frames in 100ms, got ${multiRes.frameAfter100ms}`);
  assert.ok(multiRes.liveMs < 25, `Live playback frame step should be lightweight, got ${multiRes.liveMs.toFixed(2)}ms`);
  assert.ok(multiRes.headY < multiRes.pelvisY, `Inverted frame should have head (${multiRes.headY}) below pelvis (${multiRes.pelvisY})`);
  assert.ok(Math.abs(multiRes.invMinY) <= 0.012, `Auto-ground should keep inverted frame near y=0, got minY=${multiRes.invMinY}`);
  assert.equal(multiRes.barHiddenAfterClose, true, 'Clicking X should minimize SMPL-X bar');
  assert.equal(multiRes.activeAfterClose, false);
  assert.equal(multiRes.hasClipAfterClose, true, 'Clicking X should retain imported clip for reopen');
  assert.equal(multiRes.pillVisibleAfterClose, true, 'Reopen pill should appear after minimizing bar');
  assert.equal(multiRes.barVisibleAfterReopen, true, 'Clicking reopen pill should reopen SMPL-X bar');
  assert.equal(multiRes.activeAfterReopen, true);
  assert.equal(multiRes.pillHiddenAfterReopen, true);
  assert.equal(multiRes.frameAfterReopen, 3, 'Reopening bar should stay on frame 3');
  assert.equal(multiRes.yawAfter, 180);
  assert.equal(multiRes.barHiddenAfterFreeze, true, 'Freezing frame should dismiss SMPL-X bar');
  assert.equal(multiRes.pillVisibleAfterFreeze, true, 'Freezing frame should keep reopen pill so user can pick other frames');
  assert.equal(multiRes.inEditMode, true, 'Freezing frame should enter Pose Edit mode');
  assert.equal(multiRes.hasClipAfterDrop, false, 'Clicking pill X should discard imported clip');
  assert.equal(multiRes.pillHiddenAfterDrop, true);
  assert.ok(multiRes.plantTilt <= 5.0, `Plant flat after freeze tilt=${multiRes.plantTilt}`);
  assert.ok(Math.abs(multiRes.plantMinY) <= 0.004, `Plant flat after freeze minY=${multiRes.plantMinY}`);

  // Real pointer drag test on progress slider WHILE actively playing (regression for slider snap-back & 4px hit target)
  const dragBox = await page.evaluate((jsonText) => {
    const sx = window.__poseStudio.smplxImport;
    sx.loadData(jsonText, 'scrub-clip.json', { autoPlay: true });
    const r = document.querySelector('[data-sx-slider]').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, JSON.stringify(makeSampleClip(100)));
  assert.ok(dragBox.h >= 20, `Slider hit area height should be >= 20px, got ${dragBox.h}`);
  const cy = dragBox.y + dragBox.h / 2;
  await page.mouse.move(dragBox.x + dragBox.w * 0.15, cy);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + dragBox.w * 0.78, cy, { steps: 10 });
  const midDrag = await page.evaluate(() => ({
    frame: window.__poseStudio.smplxImport.frame,
    playing: window.__poseStudio.smplxImport.playing,
    scrubbing: window.__poseStudio.smplxImport.scrubbing,
    val: Number(document.querySelector('[data-sx-slider]').value),
  }));
  await page.mouse.up();
  await page.waitForTimeout(40);
  const afterDrag = await page.evaluate(() => ({
    frame: window.__poseStudio.smplxImport.frame,
    playing: window.__poseStudio.smplxImport.playing,
    scrubbing: window.__poseStudio.smplxImport.scrubbing,
    val: Number(document.querySelector('[data-sx-slider]').value),
  }));
  assert.equal(midDrag.playing, false, 'Dragging slider while playing should pause immediately');
  assert.ok(midDrag.frame >= 65 && midDrag.frame <= 90, `Dragging to ~78% should scrub to frame 65..90, got ${midDrag.frame}`);
  assert.equal(afterDrag.scrubbing, false, 'Releasing slider should end scrubbing');
  assert.equal(afterDrag.frame, midDrag.frame, `Released frame should stay at scrubbed frame ${midDrag.frame}, got ${afterDrag.frame}`);
  assert.equal(afterDrag.val, afterDrag.frame, 'Slider thumb value should match frame after release');

  // Single-frame load applies directly without opening player bar
  const singleRes = await page.evaluate((jsonText) => {
    const sx = window.__poseStudio.smplxImport;
    const r = sx.loadData(jsonText, 'still-freeze.json');
    return { singleFrame: r.singleFrame, barHidden: document.querySelector('.smplx-bar').hidden, active: sx.active };
  }, JSON.stringify(makeSampleClip(1)));
  assert.equal(singleRes.singleFrame, true);
  assert.equal(singleRes.barHidden, true);
  assert.equal(singleRes.active, false);

  assert.deepEqual(errors, [], `Console/page errors: ${errors.join('\n')}`);
  console.log('PASS smplx-import', {
    invMinYmm: Math.round(multiRes.invMinY * 1000),
    plantTilt: +multiRes.plantTilt.toFixed(1),
    yawAfter: multiRes.yawAfter,
  });
} finally {
  await br.close();
  server.close();
}
