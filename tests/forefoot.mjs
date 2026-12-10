// node tests/forefoot.mjs [site]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8979);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
const url = (anim = 'bboy-stand', mobile = 0) => `http://127.0.0.1:${port}/?clean=1&body=v6j&anim=${anim}&mobile=${mobile}`;
const legacy = readFileSync(new URL('./fixtures/kaige-airchair-a-01.txt', import.meta.url), 'utf8').trim();
const toeIds = ['leftToe', 'rightToe'];
const zero = [0, 0, 0, 1];
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const ready = page => page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 120000 });
const near = (value, expected, tolerance, label) => assert.ok(Math.abs(value - expected) <= tolerance, `${label}: ${value}, expected ${expected}`);

async function start(context, address, errors) {
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(address, { waitUntil: 'load', timeout: 120000 });
  await ready(page);
  return page;
}

async function body(page, expected) {
  const clicked = page.locator('#bodyBtn').click();
  await Promise.all([clicked, page.waitForURL(address => address.searchParams.get('body') === expected)]);
  await ready(page);
}

const angles = (page, id) => page.evaluate(id => window.__poseStudio.jointEuler(id), id);
const touch = (cdp, type, point) => cdp.send('Input.dispatchTouchEvent', {
  type, touchPoints: point ? [{ x: point[0], y: point[1], id: 1 }] : [],
});

try {
  const desk = await chromium.newContext({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  let page = await start(desk, url(), errors);

  const startContract = await page.evaluate(() => {
    const S = window.__poseStudio;
    return { body: S.body, joints: S.mob.JOINTS.map(j => j.id),
      parent: ['leftToe', 'rightToe'].map(id => S.bones[id]?.parent?.name),
      choices: [...document.querySelector('#pinSel').options].map(o => o.value) };
  });
  assert.equal(startContract.body, 'v6j');
  assert.equal(startContract.joints.length, 22);
  assert.deepEqual(startContract.joints.slice(-2), toeIds);
  assert.deepEqual(startContract.parent, ['leftFoot', 'rightFoot']);
  assert.ok(toeIds.every(id => startContract.choices.includes(id)), 'Both front-foot pin choices are available');

  await page.locator('#jointList button[data-id="leftToe"]').click();
  const slider = page.locator('#sliders input[type="range"]');
  assert.equal(await slider.count(), 1);
  const range = await slider.evaluate(el => [+el.min, +el.max]);
  near(range[0], -90, 0.1, 'Front-foot minimum');
  near(range[1], 40, 0.1, 'Front-foot maximum');
  const num = page.locator('#sliders input[type="number"]');
  await num.fill('-35');
  await num.dispatchEvent('change');
  assert.deepEqual(await angles(page, 'leftToe'), [-35, 0, 0]);
  await page.evaluate(() => window.__poseStudio.setJointEuler('leftToe', [-120, 12, 18]));
  const stopped = await angles(page, 'leftToe');
  near(stopped[0], -90, 0.1, 'Front-foot clamp');
  assert.deepEqual(stopped.slice(1), [0, 0]);
  console.log('PASS both v6j forefeet use a one-axis editor and limits');

  await page.evaluate(() => {
    const S = window.__poseStudio;
    const state = S.getState();
    const tilt = degrees => new S.mob.THREE.Quaternion().setFromAxisAngle(
      new S.mob.THREE.Vector3(1, 0, 0), degrees * Math.PI / 180,
    ).toArray();
    S.setState({ ...state, q: { ...state.q, leftFoot: tilt(55), rightFoot: tilt(55),
      leftToe: tilt(-55), rightToe: tilt(-55) } });
  });
  await page.locator('#groundBtn').click();
  const support = await page.evaluate(() => {
    const S = window.__poseStudio;
    S.pinSet('leftToe');
    S.select('leftFoot');
    return { pin: S.pinPoint(), ankle: S.wp('leftFoot'), analysis: S.analyze(), pitch: S.jointEuler('leftFoot')[0] };
  });
  near(support.analysis.minY, 0, 0.002, 'Lowest skinned vertex after grounding');
  assert.ok(support.analysis.contacts.includes('左前脚掌'), `Actual half-foot ground contact: ${support.analysis.contacts}`);
  near(support.pin[1], 0, 0.025, 'Left forefoot support on the ground');
  assert.ok(support.ankle[1] - support.pin[1] > 0.08, 'Ankle is lifted above the planted forefoot');
  await page.locator('#sliders .ax-x button[aria-label="加"]').click();
  const after = await page.evaluate(() => {
    const S = window.__poseStudio;
    return { pin: S.pinPoint(), ankle: S.wp('leftFoot'), pitch: S.jointEuler('leftFoot')[0] };
  });
  assert.ok(after.pitch > support.pitch + 0.7 && distance(after.ankle, support.ankle) > 0.001, 'The actual ankle edit raises the heel');
  assert.ok(distance(after.pin, support.pin) < 0.0002, `Fixed forefoot shifted ${distance(after.pin, support.pin) * 1000} mm`);
  console.log('PASS grounded forefoot stays fixed while the heel moves');

  const share = await page.evaluate(async legacy => {
    const S = window.__poseStudio;
    S.pinSet('');
    const before = S.jointEuler('leftToe')[0], code = S.exportCode();
    const raw = S.PS.parseCode(code).pose;
    await S.loadCode(legacy);
    const reset = ['leftToe', 'rightToe'].map(id => S.bones[id].quaternion.toArray());
    await S.loadCode(code);
    const exported = S.v5Pose();
    return { before, saved: raw.q.leftToe, reset, after: S.jointEuler('leftToe')[0],
      v5: { joints: exported.rig.joints, rest: Object.keys(exported.rig.restWorld), local: Object.keys(exported.pose.local),
        world: Object.keys(exported.pose.world), euler: Object.keys(exported.pose.eulerXYZdeg) } };
  }, legacy);
  assert.ok(Math.abs(share.before) > 40 && share.saved?.length === 4, 'PS1 includes a non-neutral toe');
  assert.deepEqual(share.reset, [zero, zero]);
  near(share.after, share.before, 0.015, 'PS1 restores toe flexion');
  for (const list of Object.values(share.v5)) assert.deepEqual(list, startContract.joints.slice(0, 20));
  console.log('PASS PS1 round trip, old pre-forefoot code and V5 JSON compatibility');

  await body(page, 'v5');
  const legacyContract = await page.evaluate(() => {
    const S = window.__poseStudio;
    return { joints: S.mob.JOINTS.map(j => j.id), toes: [!!S.bones.leftToe, !!S.bones.rightToe],
      choices: [...document.querySelector('#pinSel').options].map(o => o.value) };
  });
  assert.deepEqual(legacyContract.joints, share.v5.joints);
  assert.deepEqual(legacyContract.toes, [false, false]);
  assert.ok(toeIds.every(id => !legacyContract.choices.includes(id)), 'V5 does not expose a non-existent forefoot');
  await body(page, 'v6j');
  near((await angles(page, 'leftToe'))[0], share.before, 0.02, 'A model switch preserves the saved forefoot');
  console.log('PASS model switch keeps the original 20-joint V5 editor and preserves forefoot angles');

  await page.close();
  page = await start(desk, url('flare-arm8legs'), errors);
  await page.evaluate(() => {
    const S = window.__poseStudio;
    const q = new S.mob.THREE.Quaternion().setFromAxisAngle(new S.mob.THREE.Vector3(1, 0, 0), -Math.PI / 5).toArray();
    S.setKeys({ 8: { q: { leftToe: q } } });
  });
  await page.locator('#kfExport').click();
  const project = await page.locator('#modalBody textarea').inputValue();
  assert.equal(project.slice(0, 5), 'PSK1.');
  const decoder = fileURLToPath(new URL('../tools/decode.mjs', import.meta.url));
  const decodedProject = JSON.parse(execFileSync(process.execPath, [decoder, project], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const decodedToe = decodedProject.keys.find(k => k.frame === 8)?.changedJoints.find(j => j.joint === 'leftToe');
  assert.equal(decodedToe?.name, '左前脚掌');
  near(decodedToe.eulerAfter[0], -36, 0.015, 'CLI decoder reads the forefoot extension');
  const timeline = await page.evaluate(async code => {
    const S = window.__poseStudio;
    const raw = JSON.parse(LZString.decompressFromEncodedURIComponent(code.slice(5)));
    S.mob.closeModal();
    S.setKeys({});
    await S.loadCode(code);
    S.goFrame(8, { silent: true });
    return { extension: raw.forefoot?.[8]?.leftToe, legacy: raw.k?.[8]?.q?.leftToe,
      frame: S.frame, angle: S.jointEuler('leftToe')[0] };
  }, project);
  assert.ok(timeline.extension?.length === 4);
  assert.equal(timeline.legacy, undefined);
  assert.equal(timeline.frame, 8);
  near(timeline.angle, -36, 0.015, 'PSK1 restores the forefoot key');
  console.log('PASS PSK1 forefoot keys are isolated from legacy joint keys');
  await desk.close();

  const phone = await chromium.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobile = await start(phone, url('bboy-stand', 1), errors);
  const joint = mobile.locator('#mMap button[data-id="rightToe"]');
  await joint.scrollIntoViewIfNeeded();
  const jointBox = await joint.boundingBox();
  assert.ok(jointBox, 'The mobile skeleton shows the right forefoot');
  // The skeleton handles taps on the shared SVG/button container and selects the nearest center.
  await mobile.touchscreen.tap(jointBox.x + jointBox.width / 2, jointBox.y + jointBox.height / 2);
  assert.equal(await mobile.evaluate(() => window.__poseStudio.mob.selected), 'rightToe');
  await mobile.locator('#mTabs [data-mtab="tune"]').tap();
  assert.equal(await mobile.locator('#mSl input[type="range"]').count(), 1);
  const track = mobile.locator('#mSl .m-trk');
  await track.scrollIntoViewIfNeeded();
  const rect = await track.boundingBox();
  assert.ok(rect && rect.width > 65, 'The mobile forefoot slider is touchable');
  const cdp = await phone.newCDPSession(mobile);
  const startPoint = [rect.x + rect.width * 0.65, rect.y + rect.height / 2];
  await touch(cdp, 'touchStart', startPoint);
  for (const dx of [12, 24, 36, 48]) await touch(cdp, 'touchMove', [startPoint[0] - dx, startPoint[1]]);
  await touch(cdp, 'touchEnd');
  const mobileAngle = await angles(mobile, 'rightToe');
  assert.ok(mobileAngle[0] < -5, `Touch slider did not visibly raise the forefoot: ${mobileAngle}`);
  assert.deepEqual(mobileAngle.slice(1), [0, 0]);
  await mobile.locator('#mTabs [data-mtab="tool"]').tap();
  const mobilePin = mobile.locator('#mPin');
  const options = await mobilePin.evaluate(el => [...el.options].map(option => option.value));
  assert.ok(toeIds.every(id => options.includes(id)), 'The mobile pin picker exposes both forefeet');
  await mobilePin.selectOption('rightToe');
  const mobileSupport = await mobile.evaluate(() => ({ selected: document.querySelector('#pinSel').value,
    point: window.__poseStudio.pinPoint() }));
  assert.equal(mobileSupport.selected, 'rightToe');
  assert.ok(mobileSupport.point?.length === 3 && mobileSupport.point.every(Number.isFinite));
  assert.deepEqual(errors, []);
  console.log('PASS mobile bone tap, real touch forefoot slider and active pin picker');
} finally {
  await chromium.close();
  await new Promise(resolve => server.close(resolve));
}
