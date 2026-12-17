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
    sx.setPlaying(false);
    // Jump to inverted frame 3 with autoGround ON
    sx.applyFrame(3);
    const invAnalysis = s.analyze();
    const headY = s.wp('head')[1], pelvisY = s.wp('pelvis')[1];

    // Rotate 180° via UI Turn 90° button twice
    document.querySelector('[data-sx-yaw]').click();
    document.querySelector('[data-sx-yaw]').click();
    const yawAfter = sx.yawDeg;

    // Freeze current frame -> closes player bar and switches to Pose Edit mode
    document.querySelector('[data-sx-freeze]').click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const barHiddenAfterFreeze = document.querySelector('.smplx-bar').hidden;
    const inEditMode = document.getElementById('app').classList.contains('nx-edit');

    // Follow up with 1-click Plant Flat on rightHand!
    s.select('rightHand');
    const plant = s.groundContact.plantFlat('rightHand', { silent: true });
    return {
      barVisible, active, invMinY: invAnalysis.minY, headY, pelvisY,
      yawAfter, barHiddenAfterFreeze, inEditMode,
      plantTilt: plant?.report?.tiltDeg, plantMinY: plant?.report?.minY,
    };
  }, JSON.stringify(clipObj));

  assert.equal(multiRes.barVisible, true, 'SMPL-X player bar should open for multi-frame clip');
  assert.equal(multiRes.active, true);
  assert.ok(multiRes.headY < multiRes.pelvisY, `Inverted frame should have head (${multiRes.headY}) below pelvis (${multiRes.pelvisY})`);
  assert.ok(Math.abs(multiRes.invMinY) <= 0.012, `Auto-ground should keep inverted frame near y=0, got minY=${multiRes.invMinY}`);
  assert.equal(multiRes.yawAfter, 180);
  assert.equal(multiRes.barHiddenAfterFreeze, true, 'Freezing frame should dismiss SMPL-X bar');
  assert.equal(multiRes.inEditMode, true, 'Freezing frame should enter Pose Edit mode');
  assert.ok(multiRes.plantTilt <= 5.0, `Plant flat after freeze tilt=${multiRes.plantTilt}`);
  assert.ok(Math.abs(multiRes.plantMinY) <= 0.004, `Plant flat after freeze minY=${multiRes.plantMinY}`);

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
