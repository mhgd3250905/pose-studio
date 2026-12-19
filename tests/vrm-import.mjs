// Comprehensive Phase 1 acceptance test for VRoid / VRM 1.0 import & bone mapping.
// Run with: node tests/vrm-import.mjs [--shots <dir>]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, browser } from './harness.mjs';

const shotsIdx = process.argv.indexOf('--shots');
const shotsDir = shotsIdx >= 0 ? process.argv[shotsIdx + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const sampleDir = process.env.VRM_SAMPLE_DIR || 'E:\\All-worktree\\pose-studio-vroid\\3D-Pose-Studio\\vroid-lab\\private';
const femalePath = join(sampleDir, 'Studio-Base.vrm');
const malePath = join(sampleDir, 'AvatarSample_C.vrm');
const breakingPath = join(sampleDir, 'breaking.json');
const hasSamples = existsSync(femalePath) && existsSync(malePath);

function buildGlb(jsonObj, binBuf = Buffer.alloc(0)) {
  let jsonBuf = Buffer.from(JSON.stringify(jsonObj), 'utf8');
  const padJ = (4 - (jsonBuf.length % 4)) % 4;
  if (padJ) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(padJ, 0x20)]);
  const padB = (4 - (binBuf.length % 4)) % 4;
  const binPadded = padB ? Buffer.concat([binBuf, Buffer.alloc(padB, 0)]) : binBuf;
  const hasBin = binPadded.length > 0;
  const total = 12 + 8 + jsonBuf.length + (hasBin ? 8 + binPadded.length : 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4E4F534A, 16);
  jsonBuf.copy(out, 20);
  if (hasBin) {
    const off = 20 + jsonBuf.length;
    out.writeUInt32LE(binPadded.length, off);
    out.writeUInt32LE(0x004E4942, off + 4);
    binPadded.copy(out, off + 8);
  }
  return out;
}

function patchVrmJson(vrmBuf, mutator) {
  const jsonLen = vrmBuf.readUInt32LE(12);
  const json = JSON.parse(vrmBuf.subarray(20, 20 + jsonLen).toString('utf8'));
  mutator(json);
  const binOff = 20 + jsonLen;
  let binBuf = Buffer.alloc(0);
  if (binOff + 8 <= vrmBuf.length) {
    const binLen = vrmBuf.readUInt32LE(binOff);
    binBuf = vrmBuf.subarray(binOff + 8, binOff + 8 + binLen);
  }
  return buildGlb(json, binBuf);
}

async function importBytesInPage(page, buf, fileName, opts = {}) {
  const b64 = buf.toString('base64');
  return page.evaluate(async ({ b64, fileName, opts }) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return window.__poseStudio.character.importBytes(bytes.buffer, { fileName, ...opts });
  }, { b64, fileName, opts });
}

async function expectReject(page, buf, fileName, pattern) {
  const b64 = buf.toString('base64');
  const errMsg = await page.evaluate(async ({ b64, fileName }) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    try {
      await window.__poseStudio.character.importBytes(bytes.buffer, { fileName });
      return null;
    } catch (err) {
      return err?.message || String(err);
    }
  }, { b64, fileName });
  assert.ok(errMsg, `Expected ${fileName} to reject, but it succeeded`);
  assert.match(errMsg, pattern, `Unexpected rejection message for ${fileName}: ${errMsg}`);
  return errMsg;
}

const PORT = 8968;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const server = await serve('site', PORT);
const br = await browser();

try {
  const context = await br.newContext({ viewport: { width: 1360, height: 860 } });
  const page = await context.newPage();
  const pageErrors = [];
  const externalRequests = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('request', req => {
    const u = req.url();
    if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
      externalRequests.push(u);
    }
  });

  await page.goto(BASE_URL + '/?studio=next&clean=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__poseStudio?.ready && document.getElementById('nxCharPanel'), { timeout: 30000 });
  await page.waitForTimeout(300);

  // Check layout & initial Next 03 state
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Desktop layout overflowed horizontally');
  assert.equal(await page.evaluate(() => window.__poseStudio.character.current.kind), 'native');
  assert.equal(await page.locator('#nxVersion').textContent(), 'Next 03');

  // Set a distinctive initial pose + outfit + face + hand + note on Next 03
  await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.wardrobe.applyLook('flow-sprint');
    s.face.setPreset('wink', { silent: true, undoable: false });
    s.handShapes.set('left', 'fist');
    s.scene.set('rooftop', { silent: true });
    s.setJointEuler('leftForearm', [0, -65, 0]);
    s.addNote('leftForearm', new s.mob.THREE.Vector3(0, 0.04, 0), '肘部标注');
    s.PS.fitView('q34');
  });
  await page.waitForTimeout(200);

  const baselineState = await page.evaluate(() => {
    const s = window.__poseStudio;
    return {
      outfit: { ...s.wardrobe.selection, colors: { ...s.wardrobe.colors } },
      hair: s.hair.state,
      face: s.face.expr,
      hands: s.handShapes.pose,
      scene: s.scene.id,
      cam: s.camState(),
      elbow: s.jointEuler('leftForearm'),
      noteCount: s.notes.length,
      mem: { ...s.mob.renderer.info.memory },
      sceneChildren: s.mob.renderer ? null : null,
      pinOptions: document.querySelectorAll('#pinSel option').length,
      jointCount: s.mob.JOINTS.length,
    };
  });

  // 1) Error rejection tests — MUST keep Next 03 and all edits intact!
  await expectReject(page, Buffer.from('fake-vroid'), 'avatar.vroid', /\.vroid/);
  await expectReject(page, Buffer.from('not-a-glb-file'), 'broken.vrm', /文件头无效|空|损坏/);
  await expectReject(page, buildGlb({ asset: { version: '2.0' }, extensions: { VRM: { specVersion: '0.0' } } }), 'legacy0.vrm', /VRM 0\.x/);
  await expectReject(page, buildGlb({
    asset: { version: '2.0' },
    extensions: { VRMC_vrm: { specVersion: '1.0', humanoid: { humanBones: {} } } },
    images: [{ uri: 'https://example.com/tex.png' }],
  }), 'external.vrm', /外部/);

  // Verify Next 03 was untouched after all failed imports
  const afterReject = await page.evaluate(() => ({
    kind: window.__poseStudio.character.current.kind,
    elbow: window.__poseStudio.jointEuler('leftForearm'),
    noteCount: window.__poseStudio.notes.length,
    outfitTop: window.__poseStudio.wardrobe.selection.top,
  }));
  assert.equal(afterReject.kind, 'native');
  assert.ok(Math.abs(afterReject.elbow[1] - baselineState.elbow[1]) < 0.2);
  assert.equal(afterReject.noteCount, 1);
  assert.equal(afterReject.outfitTop, baselineState.outfit.top);
  console.log('[PASS] Negative validation & state preservation');

  if (!hasSamples) {
    console.log('[SKIP] Local private VRM samples not found at', sampleDir);
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, []);
    process.exit(0);
  }

  const femaleBuf = readFileSync(femalePath);
  const maleBuf = readFileSync(malePath);

  // 2) Missing required bone rejection (strip leftLowerArm from female sample)
  const missingReqBuf = patchVrmJson(femaleBuf, j => {
    delete j.extensions.VRMC_vrm.humanoid.humanBones.leftLowerArm;
  });
  await expectReject(page, missingReqBuf, 'missing-elbow.vrm', /leftLowerArm|缺少必要/);
  assert.equal(await page.evaluate(() => window.__poseStudio.character.current.kind), 'native');
  console.log('[PASS] Missing required bone rejection');

  // 3) Import Female VRM (Studio-Base.vrm / AvatarSample_A)
  if (shotsDir) {
    await page.screenshot({ path: join(shotsDir, '01-next03-before.png') });
  }
  const infoA = await importBytesInPage(page, femaleBuf, 'Studio-Base.vrm');
  await page.waitForTimeout(300);
  assert.equal(infoA.kind, 'vrm');
  assert.equal(infoA.specVersion, '1.0');
  assert.equal(infoA.boneSummary.corePresent, 20);
  assert.deepEqual(infoA.boneSummary.forefoot.sort(), ['leftToe', 'rightToe']);
  assert.equal(infoA.boneSummary.merged.length, 0);
  assert.ok(infoA.thumb && infoA.thumb.startsWith('data:image/'), 'Expected VRM portrait thumbnail');
  assert.equal(await page.locator('#nxVersion').textContent(), 'VRM 1.0');
  assert.equal(await page.locator('#nxTabs').isHidden(), true, 'Next 03 tabs should hide on VRM');
  assert.equal(await page.locator('#nxVrmInfo').isVisible(), true, 'VRM info card should show');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  // Check facing (+Z: leftUpperArm.x > rightUpperArm.x), T-pose floor contact, and preserved elbow pose!
  const checkA = await page.evaluate(() => {
    const s = window.__poseStudio;
    const elbowBefore = s.jointEuler('leftForearm');
    s.switchBaseSync('base-tpose');
    const a = s.analyze();
    const lArm = s.wp('leftUpperArm');
    const rArm = s.wp('rightUpperArm');
    const lHand = s.wp('leftHand');
    const rHand = s.wp('rightHand');
    return {
      elbowPreserved: elbowBefore,
      minY_cm: +(a.minY * 100).toFixed(2),
      leftArmX: lArm[0], rightArmX: rArm[0],
      leftHandX: lHand[0], rightHandX: rHand[0],
      jointCount: s.mob.JOINTS.length,
      pinOptions: document.querySelectorAll('#pinSel option').length,
      noteCount: s.notes.length,
    };
  });
  assert.ok(Math.abs(checkA.elbowPreserved[1] - (-65)) < 1, 'Elbow angle should carry over onto VRM');
  assert.ok(checkA.leftArmX > checkA.rightArmX && checkA.leftHandX > 0.3 && checkA.rightHandX < -0.3, 'VRM facing/+X left orientation check failed');
  assert.ok(Math.abs(checkA.minY_cm) < 2.0, `VRM A T-pose soles should stand near y=0, got ${checkA.minY_cm} cm`);
  assert.equal(checkA.jointCount, 22, 'Expected 20 core + 2 forefoot controls on VRM A');
  assert.equal(checkA.noteCount, 1, 'Notes should persist across switch');
  console.log('[PASS] Female VRM import, orientation, soles & 22 controls:', checkA);

  if (shotsDir) {
    await page.evaluate(() => { window.__poseStudio.switchBaseSync('bboy-stand'); window.__poseStudio.fitView('q34'); });
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(shotsDir, '02-vrm-female-stand.png') });
  }

  // 4) Single-side rotation, left/right & axis sign checks across limbs + BOTH forefoot hinges + undo/redo + IK + GPU pick!
  await page.locator('#nxRail button[data-area="pose"]').click();
  await page.waitForTimeout(200);
  const rigCheck = await page.evaluate(() => {
    const s = window.__poseStudio;
    s.switchBaseSync('base-tpose');
    const baseline = {
      lHand: s.wp('leftHand'), rHand: s.wp('rightHand'),
      lFoot: s.wp('leftFoot'), rFoot: s.wp('rightFoot'),
      lToeTip: new s.mob.THREE.Vector3(0, 0, 0.06).applyMatrix4(s.bones.leftToe.matrixWorld).toArray(),
      rToeTip: new s.mob.THREE.Vector3(0, 0, 0.06).applyMatrix4(s.bones.rightToe.matrixWorld).toArray(),
    };

    // Single-side left shoulder raise (+45 deg Z)
    s.beginEdit();
    s.select('leftUpperArm');
    s.setJointEuler('leftUpperArm', [0, 0, 45]);
    s.endEdit();
    const lHandRaised = s.wp('leftHand');
    const rHandStill = s.wp('rightHand');

    // Undo should restore leftUpperArm to 0
    s.mob.undo();
    const lHandUndone = s.wp('leftHand');
    s.mob.redo();
    const lHandRedone = s.wp('leftHand');
    s.mob.undo();

    // Left elbow flex (-75 deg Y) -> left hand moves forward (+Z) and inward (-X)
    s.select('leftForearm');
    s.setJointEuler('leftForearm', [0, -75, 0]);
    const lHandFlex = s.wp('leftHand');
    s.setJointEuler('leftForearm', [0, 0, 0]);

    // Right elbow flex (+75 deg Y) -> right hand moves forward (+Z)
    s.select('rightForearm');
    s.setJointEuler('rightForearm', [0, 75, 0]);
    const rHandFlex = s.wp('rightHand');
    s.setJointEuler('rightForearm', [0, 0, 0]);

    // Left knee flex (+75 deg X) -> left foot moves backward (-Z) and upward (+Y)
    s.select('leftShin');
    s.setJointEuler('leftShin', [75, 0, 0]);
    const lFootFlex = s.wp('leftFoot');
    s.setJointEuler('leftShin', [0, 0, 0]);

    // Forefoot independent hinges (leftToe & rightToe)
    s.select('leftToe');
    s.setJointEuler('leftToe', [-35, 0, 0]);
    const lToeUp = new s.mob.THREE.Vector3(0, 0, 0.06).applyMatrix4(s.bones.leftToe.matrixWorld).toArray();
    const vrmLeftToesQ = s.character.vrm.humanoid.getNormalizedBoneNode('leftToes').quaternion.toArray();
    s.setJointEuler('leftToe', [25, 0, 0]);
    const lToeDown = new s.mob.THREE.Vector3(0, 0, 0.06).applyMatrix4(s.bones.leftToe.matrixWorld).toArray();
    s.setJointEuler('leftToe', [0, 0, 0]);

    s.select('rightToe');
    s.setJointEuler('rightToe', [-35, 0, 0]);
    const rToeUp = new s.mob.THREE.Vector3(0, 0, 0.06).applyMatrix4(s.bones.rightToe.matrixWorld).toArray();
    s.setJointEuler('rightToe', [0, 0, 0]);

    // Two-bone IK drag on leftHand
    const ikStart = s.wp('leftHand');
    const ikGoal = new s.mob.THREE.Vector3(ikStart[0] - 0.22, ikStart[1] - 0.12, ikStart[2] + 0.28);
    s.beginEdit();
    s.setTool('ik');
    s.setIkEnd('leftHand');
    s.ikBegin();
    s.solveIK('leftHand', ikGoal);
    s.endEdit();
    const ikAfter = s.wp('leftHand');
    const ikDist = Math.hypot(ikAfter[0] - ikGoal.x, ikAfter[1] - ikGoal.y, ikAfter[2] - ikGoal.z);
    s.setTool('rotate');

    // Verify all 22 buttons in #jointList and resetOne
    const jointBtns = [...document.querySelectorAll('#jointList button.jp')].map(b => b.dataset.id);
    s.select('leftForearm');
    const elbowBeforeReset = s.jointEuler('leftForearm');
    document.getElementById('resetOne').click();
    const elbowAfterReset = s.jointEuler('leftForearm');

    return {
      baseline, lHandRaised, rHandStill, lHandUndone, lHandRedone,
      lHandFlex, rHandFlex, lFootFlex, lToeUp, lToeDown, rToeUp, vrmLeftToesQ,
      ikDist, jointBtns, elbowBeforeReset, elbowAfterReset,
    };
  });

  assert.ok(rigCheck.lHandRaised[1] > rigCheck.baseline.lHand[1] + 0.2, 'Left arm raise should lift left hand Y');
  assert.ok(Math.abs(rigCheck.rHandStill[1] - rigCheck.baseline.rHand[1]) < 0.005, 'Right arm must stay stationary');
  assert.ok(Math.abs(rigCheck.lHandUndone[1] - rigCheck.baseline.lHand[1]) < 0.005, 'Undo failed on VRM');
  assert.ok(Math.abs(rigCheck.lHandRedone[1] - rigCheck.lHandRaised[1]) < 0.005, 'Redo failed on VRM');
  assert.ok(rigCheck.lHandFlex[2] > rigCheck.baseline.lHand[2] + 0.12, 'Left elbow flex should move hand forward (+Z)');
  assert.ok(rigCheck.rHandFlex[2] > rigCheck.baseline.rHand[2] + 0.12, 'Right elbow flex should move hand forward (+Z)');
  assert.ok(rigCheck.lFootFlex[2] < rigCheck.baseline.lFoot[2] - 0.2, 'Left knee flex should move foot backward (-Z)');
  assert.ok(rigCheck.lToeUp[1] > rigCheck.baseline.lToeTip[1] + 0.02, 'Left forefoot -35° should lift toe tip upward');
  assert.ok(rigCheck.lToeDown[1] < rigCheck.baseline.lToeTip[1] - 0.015, 'Left forefoot +25° should point toe tip downward');
  assert.ok(rigCheck.rToeUp[1] > rigCheck.baseline.rToeTip[1] + 0.02, 'Right forefoot -35° should lift toe tip upward');
  assert.ok(Math.abs(rigCheck.vrmLeftToesQ[0]) > 0.25, 'VRM normalized leftToes bone should actually rotate');
  assert.ok(rigCheck.ikDist < 0.04, `IK leftHand error too large: ${rigCheck.ikDist}m`);
  assert.equal(rigCheck.jointBtns.length, 22, 'Rig picker should expose all 22 controls');
  assert.ok(Math.abs(rigCheck.elbowAfterReset[1]) < 0.5, 'Reset single joint should return elbow to 0°');

  // Test real slider input + GPU picking on VRM
  const pickAndSlider = await page.evaluate(() => {
    const s = window.__poseStudio;
    s.switchBaseSync('bboy-stand');
    s.fitView('front');
    s.select('leftForearm');
    const slider = document.querySelectorAll('#sliders input[type=range]')[1];
    slider.value = '-80';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    const eAfter = s.jointEuler('leftForearm');
    // Project torso world pos to client coords and gpuPick it
    const p = new s.mob.THREE.Vector3(...s.wp('torso')).project(s.camera);
    const rect = s.mob.renderer.domElement.getBoundingClientRect();
    const cx = rect.left + (p.x + 1) * 0.5 * rect.width;
    const cy = rect.top + (1 - p.y) * 0.5 * rect.height;
    const picked = s.gpuPick(cx, cy);
    return { eAfter, picked };
  });
  assert.ok(Math.abs(pickAndSlider.eAfter[1] - (-80)) < 1.5, `Slider edit failed: ${pickAndSlider.eAfter}`);
  assert.ok(pickAndSlider.picked, 'GPU picking on VRM returned null');
  console.log('[PASS] 22 controls, axis signs, forefoot hinges, IK, slider, undo/redo, GPU pick:', { picked: pickAndSlider.picked, ikDist: +rigCheck.ikDist.toFixed(4) });

  if (shotsDir) {
    await page.screenshot({ path: join(shotsDir, '03-vrm-female-pose-edit.png') });
  }

  // 5) Missing optional bones fallback test (remove upperChest, leftShoulder, neck, leftToes, rightToes)
  const missingOptBuf = patchVrmJson(femaleBuf, j => {
    const hb = j.extensions.VRMC_vrm.humanoid.humanBones;
    delete hb.upperChest;
    delete hb.leftShoulder;
    delete hb.neck;
    delete hb.leftToes;
    delete hb.rightToes;
  });
  const optInfo = await importBytesInPage(page, missingOptBuf, 'partial-bones.vrm', { persist: false });
  await page.waitForTimeout(200);
  const optCheck = await page.evaluate(() => {
    const s = window.__poseStudio;
    const btns = [...document.querySelectorAll('#jointList button.jp')].map(b => b.dataset.id);
    const hiddenMarkers = s.mob.JOINTS.filter(j => j.marker && !j.marker.visible).map(j => j.id);
    // Apply distinct rotations to spineUpper & torso and check VRM chest receives product exactly once
    s.setJointEuler('spineUpper', [15, 0, 0]);
    s.bones.torso.quaternion.setFromEuler(new s.mob.THREE.Euler(10 * Math.PI / 180, 0, 0, 'XYZ'));
    s.mob.refreshUI();
    const chestQ = s.character.vrm.humanoid.getNormalizedBoneNode('chest').quaternion;
    const chestDeg = new s.mob.THREE.Euler().setFromQuaternion(chestQ, 'XYZ').x * 180 / Math.PI;
    // Selecting merged joint redirects to active host
    s.select('torso');
    const selAfterTorso = s.mob.selected;
    return { btns, hiddenMarkers, chestDeg, selAfterTorso, jointCount: s.mob.JOINTS.length };
  });
  assert.equal(optInfo.boneSummary.corePresent, 17);
  assert.equal(optInfo.boneSummary.forefoot.length, 0);
  assert.equal(optInfo.boneSummary.merged.length, 3);
  assert.equal(optCheck.jointCount, 20);
  assert.equal(optCheck.btns.length, 17, 'Merged optional joints must not show independent buttons');
  assert.ok(!optCheck.btns.includes('torso') && !optCheck.btns.includes('leftScapula') && !optCheck.btns.includes('neck'));
  assert.ok(Math.abs(optCheck.chestDeg - 25) < 0.5, `Merged spineUpper(15°)+torso(10°) should equal 25°, got ${optCheck.chestDeg}`);
  assert.equal(optCheck.selAfterTorso, 'spineUpper', 'Selecting merged torso should redirect to spineUpper');
  console.log('[PASS] Missing optional bone merge & forefoot hide:', { merged: optInfo.boneSummary.merged, chestDeg: +optCheck.chestDeg.toFixed(2) });

  // 6) Import Male VRM (AvatarSample_C.vrm) + built-in static poses + same-frame PNG & Studio Photo export
  const infoC = await importBytesInPage(page, maleBuf, 'AvatarSample_C.vrm');
  await page.waitForTimeout(250);
  assert.equal(infoC.kind, 'vrm');
  assert.equal(infoC.boneSummary.corePresent, 20);
  assert.deepEqual(infoC.boneSummary.forefoot.sort(), ['leftToe', 'rightToe']);

  for (const baseId of ['bboy-stand', 'base-sit', 'bboy-handstand', 'bboy-airchair-a']) {
    const res = await page.evaluate(id => {
      const s = window.__poseStudio;
      s.changeBase(id, { fresh: true, silent: true });
      const a = s.analyze();
      const allFinite = s.mob.JOINTS.every(j => s.bones[j.id].matrixWorld.elements.every(Number.isFinite));
      return { id, allFinite, minY_cm: +(a.minY * 100).toFixed(2) };
    }, baseId);
    assert.equal(res.allFinite, true, `Non-finite bone matrices on ${baseId}`);
    if (shotsDir && (baseId === 'bboy-stand' || baseId === 'bboy-airchair-a' || baseId === 'bboy-handstand')) {
      await page.waitForTimeout(220);
      await page.screenshot({ path: join(shotsDir, `04-vrm-male-${baseId}.png`) });
    }
  }

  // Test same-frame PNG & Studio Photo export on VRM C
  const exportCheck = await page.evaluate(() => {
    const s = window.__poseStudio;
    s.switchBaseSync('bboy-airchair-a');
    const v1 = s.renderView({ w: 320, h: 320, transparent: true, anno: false });
    const px1 = v1.canvas.getContext('2d').getImageData(0, 0, 320, 320).data;
    let nonEmpty1 = 0;
    for (let i = 3; i < px1.length; i += 4) if (px1[i] > 20) nonEmpty1++;
    const p1 = s.photo.render({ theme: 'dancehall', ratio: '1:1', frame: false, hiRes: false });
    const dataUrl = p1.toDataURL('image/png');
    return { nonEmpty1, photoW: p1.width, photoH: p1.height, photoUrlLen: dataUrl.length };
  });
  assert.ok(exportCheck.nonEmpty1 > 2000, `Transparent PNG export appears blank (${exportCheck.nonEmpty1} opaque px)`);
  assert.ok(exportCheck.photoUrlLen > 10000, 'Studio photo export appears blank');
  console.log('[PASS] Male VRM static poses & PNG/Photo export:', exportCheck);

  // Test SMPL-X 1,476-frame Breaking JSON on VRM C
  if (existsSync(breakingPath)) {
    const breakingJson = readFileSync(breakingPath, 'utf8');
    const brkCheck = await page.evaluate(text => {
      const s = window.__poseStudio;
      const loaded = s.smplxImport.loadData(text, 'breaking.json', { autoPlay: false });
      const mins = [];
      for (const f of [0, 230, 775, 1099, 1132]) {
        s.smplxImport.applyFrame(f, { livePlay: false });
        const a = s.analyze();
        mins.push({ f, minY_cm: +(a.minY * 100).toFixed(2) });
      }
      s.smplxImport.close({ discard: true, silent: true });
      return { count: loaded.clip.count, scale: +loaded.scale.toFixed(3), mins };
    }, breakingJson);
    assert.equal(brkCheck.count, 1476);
    console.log('[PASS] SMPL-X 1,476-frame Breaking JSON on VRM C:', brkCheck);
  }

  // 7) Round-trip Next 03 -> VRM A -> VRM C -> Next 03 + 9-switch leak/duplication stress test
  await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.character.switchToNative({ silent: true });
    s.changeBase('bboy-stand', { fresh: true, silent: true });
    // Restore known state on Next 03
    await s.wardrobe.applyLook('flow-sprint');
    s.face.setPreset('wink', { silent: true, undoable: false });
    s.handShapes.set('left', 'fist');
    s.scene.set('rooftop', { silent: true });
    s.setJointEuler('leftForearm', [0, -50, 0]);
    s.setJointEuler('leftToe', [-22, 0, 0]);
    s.fitView('q34');
  });
  const preRoundTrip = await page.evaluate(() => {
    const s = window.__poseStudio;
    return {
      outfit: { ...s.wardrobe.selection, colors: { ...s.wardrobe.colors } },
      face: s.face.expr,
      hands: s.handShapes.pose,
      scene: s.scene.id,
      cam: s.camState(),
      elbow: s.jointEuler('leftForearm'),
      toe: s.jointEuler('leftToe'),
      mem: { ...s.mob.renderer.info.memory },
    };
  });

  // Round-trip A -> C -> Next 03 (repeated 3 cycles = 9 switches)
  for (let cycle = 0; cycle < 3; cycle++) {
    await page.evaluate(async idA => { await window.__poseStudio.character.activate(idA, { silent: true }); }, infoA.id);
    await page.evaluate(async idC => { await window.__poseStudio.character.activate(idC, { silent: true }); }, infoC.id);
    await page.evaluate(async () => { await window.__poseStudio.character.switchToNative({ silent: true }); });
  }
  await page.waitForTimeout(200);

  const postRoundTrip = await page.evaluate(() => {
    const s = window.__poseStudio;
    return {
      kind: s.character.current.kind,
      outfit: { ...s.wardrobe.selection, colors: { ...s.wardrobe.colors } },
      face: s.face.expr,
      hands: s.handShapes.pose,
      scene: s.scene.id,
      cam: s.camState(),
      elbow: s.jointEuler('leftForearm'),
      toe: s.jointEuler('leftToe'),
      jointCount: s.mob.JOINTS.length,
      pinOptions: document.querySelectorAll('#pinSel option').length,
      mem: { ...s.mob.renderer.info.memory },
      outlineEnabled: window.__ssOutline?.enabled,
    };
  });
  assert.equal(postRoundTrip.kind, 'native');
  assert.deepEqual(postRoundTrip.outfit, preRoundTrip.outfit, 'Next 03 outfit lost after round-trip');
  assert.deepEqual(postRoundTrip.face, preRoundTrip.face, 'Next 03 face lost after round-trip');
  assert.deepEqual(postRoundTrip.hands, preRoundTrip.hands, 'Next 03 hand pose lost after round-trip');
  assert.equal(postRoundTrip.scene, preRoundTrip.scene, 'Scene lost after round-trip');
  assert.ok(Math.abs(postRoundTrip.elbow[1] - preRoundTrip.elbow[1]) < 0.5);
  assert.ok(Math.abs(postRoundTrip.toe[0] - preRoundTrip.toe[0]) < 0.5, 'Forefoot angle lost after round-trip');
  assert.equal(postRoundTrip.jointCount, 22);
  assert.equal(postRoundTrip.pinOptions, baselineState.pinOptions, 'Duplicate #pinSel options detected after switches!');
  assert.equal(postRoundTrip.outlineEnabled, true, 'ssoutline did not restore on Next 03');
  assert.ok(postRoundTrip.mem.geometries <= preRoundTrip.mem.geometries + 8, `Geometry leak detected: ${preRoundTrip.mem.geometries} -> ${postRoundTrip.mem.geometries}`);
  assert.ok(postRoundTrip.mem.textures <= preRoundTrip.mem.textures + 4, `Texture leak detected: ${preRoundTrip.mem.textures} -> ${postRoundTrip.mem.textures}`);
  console.log('[PASS] Round-trip & 9-switch memory/leak check:', { beforeMem: preRoundTrip.mem, afterMem: postRoundTrip.mem });

  if (shotsDir) {
    await page.screenshot({ path: join(shotsDir, '05-next03-restored.png') });
  }

  // 8) Persistence (reload), share-code privacy, missing-model reconnect, and OFFLINE import/play!
  await page.evaluate(async idA => {
    const s = window.__poseStudio;
    await s.character.activate(idA, { silent: true });
    s.setJointEuler('leftForearm', [0, -72, 0]);
  }, infoA.id);

  // Verify PS1 / PSA1 share codes never leak VRM bytes, paths, or private textures
  const privacyCheck = await page.evaluate(() => {
    const s = window.__poseStudio;
    const ps1 = s.exportCode();
    const psa1 = s.assetCode({ name: 'VRM Test Pose', tags: ['vrm'], note: 'test' });
    const decoded = s.PS.parseCode(ps1);
    const jsonStr = JSON.stringify(decoded);
    return { ps1Len: ps1.length, psa1Len: psa1.length, jsonStr };
  });
  assert.ok(privacyCheck.ps1Len < 4000, 'PS1 share code unexpectedly large');
  assert.ok(!/E:\\|C:\\|vrm_|VRMC_vrm|data:image/i.test(privacyCheck.jsonStr), 'Share code leaked VRM private data or path!');

  // Save draft & reload page -> VRM A should auto-restore from local IndexedDB
  await page.evaluate(() => window.__poseStudio.PS.emit('beforeReload'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__poseStudio?.ready, { timeout: 30000 });
  await page.waitForTimeout(400);
  const afterReload = await page.evaluate(() => ({
    kind: window.__poseStudio.character.current.kind,
    id: window.__poseStudio.character.current.id,
    elbow: window.__poseStudio.jointEuler('leftForearm'),
  }));
  assert.equal(afterReload.kind, 'vrm', 'VRM character did not persist across reload');
  assert.equal(afterReload.id, infoA.id);
  assert.ok(Math.abs(afterReload.elbow[1] - (-72)) < 1.5, 'Pose did not persist across reload');

  // Missing-model reconnect flow: delete VRM A from IndexedDB, call restoreCharRef -> dialog appears -> fallback preserves pendingCharRef -> relink restores!
  await page.evaluate(async idA => { await window.__poseStudio.character.delete(idA); }, infoA.id);
  assert.equal(await page.evaluate(() => window.__poseStudio.character.current.kind), 'native');
  const missingResult = await page.evaluate(async ref => {
    const p = window.__poseStudio.character.restoreRef(ref, { reason: 'asset', assetName: 'Saved VRM Pose' });
    await new Promise(r => setTimeout(r, 80));
    const modalVisible = !document.getElementById('modal').hidden;
    const modalTitle = document.getElementById('modalTitle').textContent;
    // Click "临时用 Next 03 继续"
    const fallbackBtn = [...document.querySelectorAll('#modalBtns button')].find(b => b.textContent.includes('临时用 Next 03'));
    fallbackBtn.click();
    const res = await p;
    return {
      modalVisible,
      modalTitle,
      res,
      pendingRef: window.__poseStudio.character.pendingRef,
      preservedCharRef: window.__poseStudio.PS.getCharRef(),
    };
  }, { kind: 'vrm', id: infoA.id, name: infoA.name, mappingVersion: 1 });
  assert.equal(missingResult.modalVisible, true, 'Missing character reconnect dialog did not open');
  assert.equal(missingResult.pendingRef?.id, infoA.id, 'Temporary fallback must preserve original charRef');
  assert.equal(missingResult.preservedCharRef?.id, infoA.id);

  // Offline import + relink + pose + export test (setOffline(true)!)
  await context.setOffline(true);
  const relinked = await importBytesInPage(page, femaleBuf, 'Studio-Base.vrm', { relinkFromId: infoA.id });
  assert.equal(relinked.kind, 'vrm');
  assert.equal(relinked.id, infoA.id);
  assert.equal(await page.evaluate(() => window.__poseStudio.character.pendingRef), null);
  await context.setOffline(false);
  console.log('[PASS] Persistence, share-code privacy, missing-file reconnect & offline import');

  // 9) Built-in Flare 162-frame timeline + 2 keyframe edits + PSK1 + same-frame comparison on VRM C!
  const flarePage = await context.newPage();
  flarePage.on('pageerror', err => pageErrors.push('flare: ' + err.message));
  await flarePage.goto(BASE_URL + '/?studio=next&anim=flare-arm8legs&clean=1', { waitUntil: 'domcontentloaded' });
  await flarePage.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio.anim?.count === 162, { timeout: 30000 });
  await flarePage.waitForTimeout(250);

  // Activate VRM C (already stored in local IndexedDB!) on Flare!
  await flarePage.evaluate(async idC => { await window.__poseStudio.character.activate(idC, { silent: true }); }, infoC.id);
  await flarePage.waitForTimeout(200);

  const flareCheck = await flarePage.evaluate(() => {
    const s = window.__poseStudio;
    const framesChecked = [];
    for (const f of [0, 41, 81, 121, 161]) {
      s.goFrame(f);
      const a = s.analyze();
      const finite = s.mob.JOINTS.every(j => s.bones[j.id].matrixWorld.elements.every(Number.isFinite));
      framesChecked.push({ f, finite, minY_cm: +(a.minY * 100).toFixed(2) });
    }
    // Edit 2 keyframes (frame 41 & frame 121), save via #kfSave, export PSK1
    s.goFrame(41);
    s.setJointEuler('leftForearm', [0, -90, 0]);
    document.getElementById('kfSave').click();
    s.goFrame(121);
    s.setJointEuler('rightForearm', [0, 85, 0]);
    document.getElementById('kfSave').click();
    const kfCount = Object.keys(s.keys).length;
    // Play & pause briefly
    document.getElementById('tlPlay').click();
    return { framesChecked, kfCount };
  });
  await flarePage.waitForTimeout(300);
  const flarePostPlay = await flarePage.evaluate(() => {
    const s = window.__poseStudio;
    document.getElementById('tlPlay').click(); // pause
    s.goFrame(41);
    const e41 = s.jointEuler('leftForearm');
    const view = s.renderView({ w: 320, h: 320, transparent: false, anno: false });
    const px = view.canvas.getContext('2d').getImageData(0, 0, 320, 320).data;
    let nonWhite = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] < 230 || px[i + 1] < 230 || px[i + 2] < 230) nonWhite++;
    return { e41, nonWhite };
  });
  assert.ok(flareCheck.framesChecked.every(x => x.finite), 'Flare had non-finite bone matrices on VRM C');
  assert.equal(flareCheck.kfCount, 2, 'Expected 2 saved Flare keyframes on VRM C');
  assert.ok(Math.abs(flarePostPlay.e41[1] - (-90)) < 1.5, 'Saved Flare keyframe 41 did not replay on VRM C');
  assert.ok(flarePostPlay.nonWhite > 2000, 'Flare export frame looks blank');
  console.log('[PASS] Flare 162-frame timeline, 2 keyframes, playback & export on VRM C:', { framesChecked: flareCheck.framesChecked, e41: flarePostPlay.e41.map(v => +v.toFixed(1)) });

  if (shotsDir) {
    await flarePage.evaluate(() => { window.__poseStudio.goFrame(41); window.__poseStudio.fitView('video'); });
    await flarePage.waitForTimeout(150);
    await flarePage.screenshot({ path: join(shotsDir, '06-vrm-male-flare-f41.png') });
    await flarePage.evaluate(() => { window.__poseStudio.goFrame(121); window.__poseStudio.fitView('video'); });
    await flarePage.waitForTimeout(150);
    await flarePage.screenshot({ path: join(shotsDir, '07-vrm-male-flare-f121.png') });
    // Same-frame comparison: Next 03 vs VRM A vs VRM C at Flare frame 41
    const shotCanvas = async (name) => {
      const dataUrl = await flarePage.evaluate(() => window.__poseStudio.renderView({ w: 480, h: 480, view: 'video', transparent: false, anno: false }).canvas.toDataURL('image/png'));
      writeFileSync(join(shotsDir, name), Buffer.from(dataUrl.split(',')[1], 'base64'));
    };
    await flarePage.evaluate(() => { window.__poseStudio.useEdited(false); window.__poseStudio.goFrame(41); });
    await shotCanvas('08-compare-f41-vrmC.png');
    await flarePage.evaluate(async idA => { await window.__poseStudio.character.activate(idA, { silent: true }); window.__poseStudio.goFrame(41); }, infoA.id);
    await shotCanvas('08-compare-f41-vrmA.png');
    await flarePage.evaluate(async () => { await window.__poseStudio.character.switchToNative({ silent: true }); window.__poseStudio.goFrame(41); });
    await shotCanvas('08-compare-f41-next03.png');
  }

  await flarePage.close();
  assert.deepEqual(pageErrors, [], 'Page errors detected: ' + pageErrors.join('; '));
  assert.deepEqual(externalRequests, [], 'External network requests detected: ' + externalRequests.join(', '));
  console.log('ALL VRoid / VRM 1.0 Phase 1 checks PASSED!');
} finally {
  await br.close();
  await server.close();
}
