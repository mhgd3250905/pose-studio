// Regression test for Next 03 Ground Contact & Plant Flat system.
// Run with: node tests/ground-contact.mjs
import assert from 'node:assert/strict';
import { serve, browser } from './harness.mjs';

const server = await serve('site', 0);
const br = await browser();
try {
  const page = await br.newPage({ viewport: { width: 1460, height: 920 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error('[pageerror]', e.message); });
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text().slice(-600)); console.error('[console.error]', m.text().slice(-400)); } });

  const url = `http://127.0.0.1:${server.address().port}/?studio=next&anim=bboy-onehand&mobile=0&gldebug=1`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.groundContact && document.querySelector('#nxRail [data-area="pose"]'), null, { timeout: 60000 });
  await page.click('#nxRail [data-area="pose"]');
  await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.PS.whenLookReady();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  // 1. Skew & sink supporting rightHand, verify red/tilted detection, then 1-click Plant Flat + Undo.
  const handRes = await page.evaluate(async () => {
    const s = window.__poseStudio, gc = s.groundContact;
    s.select('rightHand');
    const beforeState = JSON.stringify(s.getState());
    // Intentionally twist wrist 24° and sink 1.6 cm underground, reset hand to 'open'
    s.handShapes.set('right', 'open');
    const e = s.mob.jointEuler('rightHand');
    s.mob.bones.rightHand.quaternion.setFromEuler(
      new s.mob.THREE.Euler((e[0] + 24) * Math.PI / 180, e[1] * Math.PI / 180, (e[2] - 18) * Math.PI / 180, 'XYZ'),
    );
    s.mob.bones.pelvis.position.y -= 0.016;
    s.mob.refreshUI();
    const bad = gc.inspectLimb('rightHand', { sync: true });

    // Click UI button
    document.getElementById('contactPlantBtn').click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const good = gc.inspectLimb('rightHand', { sync: true });
    const shapeAfter = s.handShapes.pose.right;
    const badgeText = document.getElementById('contactStat').textContent;

    // Undo should restore pre-plant state cleanly
    s.mob.undo();
    await new Promise(r => requestAnimationFrame(r));
    const afterUndo = gc.inspectLimb('rightHand', { sync: true });
    // Redo back to planted state for focus test
    s.mob.redo();
    await new Promise(r => requestAnimationFrame(r));
    return { bad, good, shapeAfter, badgeText, afterUndo, boxHidden: document.getElementById('contactBox').hidden };
  });

  assert.equal(handRes.boxHidden, false, 'contactBox should show for rightHand');
  assert.ok(handRes.bad.status === 'penetrating' || handRes.bad.tiltDeg > 12, `Expected bad hand status, got ${JSON.stringify(handRes.bad)}`);
  assert.equal(handRes.shapeAfter, 'support', 'Plant flat should switch open hand to support spread');
  assert.ok(handRes.good.tiltDeg <= 5.0, `Expected planted hand tilt <= 5°, got ${handRes.good.tiltDeg}`);
  assert.ok(Math.abs(handRes.good.minY) <= 0.003, `Expected planted hand minY within ±3 mm, got ${handRes.good.minY}`);
  assert.equal(handRes.good.status, 'planted', `Expected planted status, got ${handRes.good.status}`);
  assert.ok(handRes.good.contactAreaCm2 >= 14, `Expected palm contact area >= 14 cm², got ${handRes.good.contactAreaCm2}`);
  assert.ok(handRes.afterUndo.tiltDeg > 10 || handRes.afterUndo.penetration > 0.004, 'Undo should restore skewed hand');

  // 2. Ground close-up focus, yaw spin in place, 90° orbit, and exact camera restoration.
  const focusRes = await page.evaluate(async () => {
    const s = window.__poseStudio, gc = s.groundContact;
    const camBefore = s.camState();
    document.getElementById('contactFocusBtn').click();
    await new Promise(r => requestAnimationFrame(r));
    const camZoomed = s.camState();
    const active = gc.focusActive;
    const barVisible = !document.querySelector('.contact-focus').hidden;

    // Spin planted hand +15° in place
    document.querySelector('[data-cf-yaw="15"]').click();
    await new Promise(r => requestAnimationFrame(r));
    const afterSpin = gc.inspectLimb('rightHand', { sync: true });

    // Orbit 90° around contact
    document.querySelector('[data-cf-orbit]').click();
    await new Promise(r => requestAnimationFrame(r));
    const camOrbit = s.camState();

    // Exit close-up -> exact saved camera restored
    document.querySelector('[data-cf-exit]').click();
    await new Promise(r => requestAnimationFrame(r));
    const camAfter = s.camState();
    return { camBefore, camZoomed, camOrbit, camAfter, active, barVisible, afterSpin, activeAfter: gc.focusActive };
  });

  assert.equal(focusRes.active, 'rightHand');
  assert.equal(focusRes.barVisible, true);
  assert.equal(focusRes.activeAfter, null);
  assert.ok(Math.abs(focusRes.afterSpin.minY) <= 0.004, `Spinning yaw lifted hand: minY=${focusRes.afterSpin.minY}`);
  assert.ok(focusRes.camZoomed.p[1] < 0.45, `Close-up camera should be low to ground, got y=${focusRes.camZoomed.p[1]}`);
  assert.notDeepEqual(focusRes.camZoomed.p, focusRes.camOrbit.p, 'Orbit 90° should move camera');
  assert.deepEqual(focusRes.camAfter.p.map(v => +v.toFixed(3)), focusRes.camBefore.p.map(v => +v.toFixed(3)), 'Exit close-up must restore exact camera');

  // 3. Two-point Freeze IK plant (handstand: lift leftHand 6 cm, plant it flat without unplanting rightHand).
  const twoHandRes = await page.evaluate(async () => {
    const s = window.__poseStudio, gc = s.groundContact;
    s.switchBaseSync('bboy-handstand');
    gc.plantFlat('rightHand', { silent: true });
    // Lift leftHand ~6 cm above floor by bending left elbow/upperArm cleanly
    s.mob.bones.leftForearm.quaternion.multiply(
      new s.mob.THREE.Quaternion().setFromAxisAngle(new s.mob.THREE.Vector3(0, -1, 0), 0.75),
    );
    s.mob.bones.pelvis.updateWorldMatrix(true, true);
    s.mob.refreshUI();
    const leftBefore = gc.inspectLimb('leftHand', { sync: true });
    const rightBefore = gc.inspectLimb('rightHand', { sync: true });
    const res = gc.plantFlat('leftHand', { silent: true });
    const rightAfter = gc.inspectLimb('rightHand', { sync: true });
    return { leftBefore, rightBefore, res, rightAfter };
  });

  assert.ok(twoHandRes.leftBefore.gap > 0.02, `Expected lifted leftHand > 2 cm, got ${twoHandRes.leftBefore.gap}`);
  assert.equal(twoHandRes.res.usedIK, true, 'Two-point freeze should use IK to plant second hand without lifting first');
  assert.ok(Math.abs(twoHandRes.res.report.minY) <= 0.004, `Second hand minY=${twoHandRes.res.report.minY}`);
  assert.ok(Math.abs(twoHandRes.rightAfter.minY) <= 0.005, `First hand stayed planted: minY=${twoHandRes.rightAfter.minY}`);

  // 4. Tilted sneaker sole -> 1-click Plant Flat + Clean Preview hides overlay cleanly.
  const footRes = await page.evaluate(async () => {
    const s = window.__poseStudio, gc = s.groundContact;
    s.switchBaseSync('bboy-stand');
    s.select('rightFoot');
    s.mob.bones.rightFoot.quaternion.setFromEuler(new s.mob.THREE.Euler(0.32, 0, 0.25, 'XYZ'));
    s.mob.refreshUI();
    const bad = gc.inspectLimb('rightFoot', { sync: true });
    const planted = gc.plantFlat('rightFoot', { silent: true });

    // Clean Preview must hide overlay and close any focus
    gc.enterFocus('rightFoot');
    s.viewOverlay.setClean(true, { silent: true });
    const hiddenInClean = !gc.group.visible && gc.focusActive === null;
    s.viewOverlay.setClean(false, { silent: true });
    const restoredOutClean = gc.group.visible;
    return { bad, planted, hiddenInClean, restoredOutClean };
  });

  assert.ok(footRes.bad.tiltDeg > 14, `Expected tilted foot > 14°, got ${footRes.bad.tiltDeg}`);
  assert.ok(footRes.planted.report.tiltDeg <= 4.5, `Expected planted foot <= 4.5°, got ${footRes.planted.report.tiltDeg}`);
  assert.ok(Math.abs(footRes.planted.report.minY) <= 0.003, `Expected planted foot minY within ±3 mm, got ${footRes.planted.report.minY}`);
  assert.ok(footRes.planted.report.contactAreaCm2 >= 45, `Expected shoe sole contact >= 45 cm², got ${footRes.planted.report.contactAreaCm2}`);
  assert.equal(footRes.hiddenInClean, true, 'Clean Preview must hide floor overlay & exit focus');
  assert.equal(footRes.restoredOutClean, true, 'Leaving Clean Preview must restore floor overlay');

  // 5. Phone viewport: #mContactCard visible for hand & plant button works.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    window.__psMobile.set(true);
    await new Promise(r => setTimeout(r, 120));
    window.__poseStudio.viewOverlay.setClean(false, { silent: true });
    window.__psMobile.select('leftHand');
    window.__psMobile.setTab('tune');
    await new Promise(r => requestAnimationFrame(r));
  });
  const mobVisible = await page.evaluate(() => {
    const card = document.getElementById('mContactCard');
    return !!card && !card.hidden && document.getElementById('mContactPlant').textContent.length > 0;
  });
  assert.equal(mobVisible, true, 'Mobile #mContactCard should appear for selected hand');

  assert.deepEqual(errors, [], `Console/page errors: ${errors.join('\n')}`);
  console.log('PASS ground-contact', {
    handTilt: +handRes.good.tiltDeg.toFixed(1),
    handAreaCm2: Math.round(handRes.good.contactAreaCm2),
    twoHandIK: twoHandRes.res.usedIK,
    footTilt: +footRes.planted.report.tiltDeg.toFixed(1),
    footAreaCm2: Math.round(footRes.planted.report.contactAreaCm2),
  });
} finally {
  await br.close();
  server.close();
}
