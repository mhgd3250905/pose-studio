// node tests/hand-shapes.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8981);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
const address = (body = 'v6j', mobile = 0) => `http://127.0.0.1:${port}/?clean=1&body=${body}&anim=base-tpose&mobile=${mobile}&ssol=0`;
const errors = [];
const opened = { left: 'open', right: 'open' };
const pair = { left: 'fist', right: 'support' };

async function open(context, url) {
  const page = await context.newPage();
  const runtimeError = page.waitForEvent('pageerror', { timeout: 0 }).then(err => { throw err; });
  page.on('pageerror', err => errors.push(err.message));
  const boot = (async () => {
    await page.goto(url);
    await page.waitForFunction(() => window.__poseStudio?.ready || document.getElementById('loading')?.textContent.startsWith('模型加载失败'), null, { timeout: 60000 });
    const loadFailure = await page.locator('#loading').allTextContents();
    if (loadFailure.some(message => message.startsWith('模型加载失败'))) throw new Error(loadFailure[0]);
  })();
  await Promise.race([runtimeError, boot]);
  return page;
}

const shape = page => page.evaluate(() => window.__poseStudio.handShapes.pose);
const coefficients = page => page.evaluate(() => {
  const S = window.__poseStudio;
  let root = S.bones.pelvis;
  while (root.parent) root = root.parent;
  const names = ['leftHandRelaxed', 'leftHandSupport', 'leftHandFist', 'rightHandRelaxed', 'rightHandSupport', 'rightHandFist'];
  let mesh, hull;
  root.traverse(o => {
    if (!o.isSkinnedMesh || !names.every(name => name in (o.morphTargetDictionary || {}))) return;
    if (o.userData.__outline) hull = o;
    else mesh = o;
  });
  if (!mesh) throw new Error('Named hand shape targets were stripped from the loaded mesh');
  const read = o => names.map(name => o.morphTargetInfluences[o.morphTargetDictionary[name]]);
  const attr = mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary.leftHandFist];
  let index = 0, max = 0;
  for (let i = 0; i < attr.count; i++) {
    const length = Math.hypot(attr.getX(i), attr.getY(i), attr.getZ(i));
    if (length > max) { max = length; index = i; }
  }
  const point = mesh.getVertexPosition(index, new S.mob.THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  return { mesh: read(mesh), hull: hull ? read(hull) : null, point: point.toArray(), wrist: S.wp('leftHand') };
});

try {
  const desktop = await chromium.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await open(desktop, address());
  assert.equal(await page.evaluate(() => window.__poseStudio.handShapes.available), true);
  assert.deepEqual(await shape(page), opened);
  const before = await coefficients(page);
  assert.deepEqual(before.mesh, [0, 0, 0, 0, 0, 0]);

  await page.locator('#jointList .jp[data-id="leftHand"]').click();
  await page.locator('#handShape').selectOption('fist');
  await page.locator('#jointList .jp[data-id="rightHand"]').click();
  await page.locator('#handShape').selectOption('support');
  assert.deepEqual(await shape(page), pair);
  const after = await coefficients(page);
  assert.deepEqual(after.mesh, [0, 0, 1, 0, 1, 0]);
  assert.deepEqual(after.hull, after.mesh);
  assert.ok(Math.hypot(...after.point.map((v, i) => v - before.point[i])) > 0.002, 'The selected shape moves a real fingertip vertex');
  assert.ok(Math.hypot(...after.wrist.map((v, i) => v - before.wrist[i])) < 1e-6, 'Hand poses leave the wrist joint in place');
  await page.locator('#undo').click();
  assert.deepEqual(await shape(page), { ...opened, left: 'fist' });
  await page.locator('#redo').click();
  assert.deepEqual(await shape(page), pair);
  console.log('PASS independent wrist pickers, geometry and outline morphs, undo and redo');

  const codes = await page.evaluate(() => {
    const S = window.__poseStudio;
    return [S.exportCode(), S.assetCode({ name: '手型回归' })];
  });
  for (const code of codes) {
    await page.locator('#resetAll').click();
    assert.deepEqual(await shape(page), opened);
    await page.evaluate(value => window.__poseStudio.loadCode(value), code);
    assert.deepEqual(await shape(page), pair);
  }
  await page.evaluate(code => {
    const S = window.__poseStudio;
    const legacy = S.PS.parseCode(code).pose; delete legacy.h;
    S.PS.importObj(legacy);
  }, codes[0]);
  assert.deepEqual(await shape(page), opened);
  assert.equal(await page.evaluate(() => 'h' in window.__poseStudio.PS.poseObj()), false);
  await page.evaluate(code => window.__poseStudio.loadCode(code), codes[0]);
  await page.locator('#saveBtn').click();
  await page.locator('#modalBody [name="name"]').fill('手型回归');
  await page.locator('#modalBtns button.primary').click();
  await page.waitForFunction(() => !window.__poseStudio.PS.lib.isDirty());
  const asset = await page.evaluate(async () => {
    const S = window.__poseStudio;
    const { store } = await import('./store.js');
    return await store.get(S.PS.lib.doc.id);
  });
  assert.ok(asset?.code);
  await page.locator('#resetAll').click();
  const reopen = page.evaluate(data => window.__poseStudio.PS.lib.open(data, { force: true }), asset);
  await page.getByRole('button', { name: '不保存', exact: true }).click();
  await reopen;
  assert.deepEqual(await shape(page), pair);
  console.log('PASS PS1, PSA1, legacy defaults and saved pose library round-trips');

  const legacy = await open(desktop, address('v5'));
  assert.equal(await legacy.evaluate(() => window.__poseStudio.handShapes.available), false);
  assert.equal(await legacy.locator('#handShape').count(), 0);
  await legacy.evaluate(code => window.__poseStudio.loadCode(code), codes[0]);
  assert.deepEqual(await legacy.evaluate(() => window.__poseStudio.PS.poseObj().h), pair);
  await desktop.close();

  const touch = await chromium.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await open(touch, address('v6j', 1));
  await phone.waitForFunction(() => window.__psMobile?.on);
  const handDot = phone.locator('#mMap .jp[data-id="leftHand"]');
  await handDot.waitFor();
  const dot = await handDot.boundingBox();
  await phone.touchscreen.tap(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await phone.locator('#mGoTune').click();
  await phone.locator('#mHandShape').selectOption('relaxed');
  assert.deepEqual(await shape(phone), { ...opened, left: 'relaxed' });
  await phone.waitForFunction(() => document.getElementById('mHandShapeTxt').textContent === '放松');
  assert.deepEqual(errors, []);
  console.log('PASS mobile wrist picker and legacy model without morph targets');
} finally {
  await chromium.close();
  server.close();
}
