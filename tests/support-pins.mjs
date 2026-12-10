// node tests/support-pins.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8979);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
const url = (body, mobile = 0) => `http://127.0.0.1:${port}/?clean=1&body=${body}&anim=base-tpose&mobile=${mobile}${mobile ? '&ssol=0' : ''}`;
const ids = ['leftHand', 'rightHand', 'leftToe', 'rightToe'];
const pushUp = {
  v: 1, b: 'base-tpose', a: 'base-tpose', f: 0, p: [0, -0.5825, 0],
  q: {
    pelvis: [0.6067, 0, 0, 0.7949],
    leftUpperArm: [0, -0.7071, 0, 0.7071], rightUpperArm: [0, 0.7071, 0, 0.7071],
    leftForearm: [0, -0.0087, 0, 1], rightForearm: [0, 0.0087, 0, 1],
    leftHand: [0.0053, 0.0069, 0.6067, 0.7949], rightHand: [0.0053, -0.0069, -0.6067, 0.7949],
    leftFoot: [-0.1797, 0, 0, 0.9837], rightFoot: [-0.1797, 0, 0, 0.9837],
    leftToe: [-0.454, 0, 0, 0.891], rightToe: [-0.454, 0, 0, 0.891],
  },
};
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const contacts = page => page.evaluate(() => window.__poseStudio.support.saved().anchors.map(a => a.target));
const state = page => page.evaluate(() => {
  const S = window.__poseStudio;
  return { support: S.support.saved(), errors: S.support.residuals(), pitch: S.jointEuler('leftFoot')[0],
    knees: ['leftShin', 'rightShin'].map(id => S.jointEuler(id)[0]), p: S.getState().p, torso: S.getState().q.torso };
});
const toggle = async (page, enabled) => {
  const input = page.locator('#multiSupportToggle');
  if (await input.isChecked() !== enabled) await page.locator('label:has(#multiSupportToggle)').click();
  assert.equal(await input.isChecked(), enabled);
};
const select = (page, id) => page.evaluate(id => window.__poseStudio.select(id), id);
const maxError = sample => Math.max(...sample.errors.map(a => a.metres));
const toMm = metres => Math.round(metres * 10000) / 10;
function assertPlanted(sample, label) {
  assert.equal(sample.errors.length, ids.length);
  assert.ok(maxError(sample) <= 0.002, `${label}: ${JSON.stringify(sample.errors)}`);
}

const errors = [];
async function open(context, address) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  await page.goto(address, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__poseStudio?.ready || document.getElementById('loading')?.textContent.startsWith('模型加载失败'),
    null, { timeout: 60000 });
  const failure = (await page.locator('#loading').allTextContents()).find(text => text.startsWith('模型加载失败'));
  assert.equal(failure, undefined);
  return page;
}

try {
  const desktop = await chromium.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await open(desktop, url('v6j'));
  const importPose = () => page.evaluate(o => window.__poseStudio.PS.importObj(o, false), pushUp);
  await importPose();
  await toggle(page, true);
  const original = await state(page);
  const exactContacts = await contacts(page);
  assert.deepEqual(original.support.anchors.map(a => a.id), ids);
  assert.ok(exactContacts.slice(0, 2).every(p => Math.abs(p[1]) < 0.002), `Palm pads near the ground: ${JSON.stringify(exactContacts)}`);
  assert.ok(exactContacts.slice(2).every(p => Math.abs(p[1]) < 0.006), `Forefoot metadata points near the ground: ${JSON.stringify(exactContacts)}`);
  assert.equal(await page.locator('#pinSel').isDisabled(), true);
  await toggle(page, false);
  assert.equal(await page.locator('#pinSel').isEnabled(), true);
  await page.locator('#pinSel').selectOption('leftToe');
  await select(page, 'leftFoot');
  const anklePlus = page.locator('#sliders .ax-x button[aria-label="加"]');
  await anklePlus.click();
  await toggle(page, true);
  const singleShift = (await contacts(page)).map((p, i) => distance(p, exactContacts[i]));
  assert.ok(singleShift[2] < 0.0002 && Math.max(...singleShift) > 0.01, `Legacy left forefoot only: ${singleShift.map(toMm)} mm`);
  await importPose();
  const baseline = await state(page);
  await anklePlus.click();
  const shifted = await state(page);
  assert.ok(Math.abs(shifted.pitch - baseline.pitch - 5) < 0.05, 'Four-contact mode preserves the authored +5° ankle edit');
  const kneeShift = shifted.knees.map((a, i) => Math.abs(a - baseline.knees[i]));
  assert.ok(Math.max(...kneeShift) < 6, `Ankle edit avoids folding both knees: ${kneeShift}`);
  const pelvisCompensation = distance(shifted.p, baseline.p);
  assert.ok(pelvisCompensation <= 0.025, 'Ankle-only pelvis accommodation stays within 25 mm');
  assert.deepEqual(await contacts(page), exactContacts);
  assertPlanted(shifted, 'Ankle +5°');
  console.log(`PASS press-up 5° ankle, legacy ${singleShift.map(toMm).join(', ')} mm, four supports ${shifted.errors.map(x => toMm(x.metres)).join(', ')} mm, knees ${kneeShift.map(a => a.toFixed(1)).join(', ')}°, pelvis ${toMm(pelvisCompensation)} mm`);

  await select(page, 'torso');
  const chest = page.locator('#chestSliders input[type=number]');
  await chest.fill('-8');
  await chest.press('Tab');
  const bent = await state(page);
  assert.notDeepEqual(bent.torso, baseline.torso);
  assert.deepEqual(bent.support, shifted.support);
  assertPlanted(bent, 'Chest -8% after ankle +5°');
  await page.locator('#undo').click();
  assert.deepEqual((await state(page)).support, shifted.support);
  await page.locator('#undo').click();
  assert.deepEqual(await state(page), baseline);

  await select(page, 'pelvis');
  await page.locator('#moveSliders .ax-y button[aria-label="减"]').click();
  const moved = await state(page);
  assert.ok(Math.abs(baseline.p[1] - moved.p[1] - 0.01) < 1e-8, 'The user-requested pelvis translation is preserved');
  assertPlanted(moved, 'Pelvis down 1 cm');
  await page.locator('#undo').click();
  const z = page.locator('#moveSliders .ax-z input[type=number]');
  await z.fill('80');
  await z.press('Tab');
  const unreachable = await state(page);
  assert.ok(maxError(unreachable) > 0.05);
  const warning = page.locator('#multiSupportStatus');
  assert.ok((await warning.textContent()).includes(`${Math.round(maxError(unreachable) * 1000)} 毫米`));
  assert.match(await warning.textContent(), /够不到/);
  await page.locator('#undo').click();
  assert.deepEqual(await state(page), baseline);
  assert.match(await warning.textContent(), /已固定 4 个/);
  console.log(`PASS chest ${toMm(maxError(bent))} mm and pelvis ${toMm(maxError(moved))} mm, unreachable ${toMm(maxError(unreachable))} mm and undo`);

  await page.close();
  const legacy = await open(desktop, url('v5'));
  await toggle(legacy, true);
  assert.deepEqual(await legacy.locator('#multiSupportChoices label:visible input').evaluateAll(inputs => inputs.map(i => i.value)), ids.slice(0, 2));
  assert.equal((await contacts(legacy)).length, 2);
  console.log('PASS V5 has no forefoot support options');
  await desktop.close();

  const phone = await chromium.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const mobile = await open(phone, url('v6j', 1));
  mobile.setDefaultTimeout(30000);
  await mobile.waitForFunction(() => window.__psMobile?.on);
  await mobile.evaluate(o => window.__poseStudio.PS.importObj(o, false), pushUp);
  await mobile.locator('button[data-mtab=tool]').tap();
  await mobile.locator('label:has(#mSupportToggle)').tap();
  assert.equal(await mobile.locator('#mSupportToggle').isChecked(), true);
  assert.equal(await mobile.locator('#mPin').isDisabled(), true);
  assert.deepEqual((await state(mobile)).support.anchors.map(a => a.id), ids);
  await mobile.locator('#mSupportChoices input[value=rightHand]').uncheck();
  assert.deepEqual((await state(mobile)).support.anchors.map(a => a.id), ['leftHand', 'leftToe', 'rightToe']);
  assert.equal(await mobile.locator('#mSupportStatus').textContent(), '已固定 3 个支撑点');
  await phone.close();
  console.log('PASS mobile real toggles update the available supports');
  assert.deepEqual(errors, []);
} finally {
  await chromium.close();
  await new Promise(resolve => server.close(resolve));
}
