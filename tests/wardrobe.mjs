// node tests/wardrobe.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8983);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
const errors = [];
const address = (wardrobe = true, mobile = false) =>
  `http://127.0.0.1:${port}/?clean=1&body=v6j&anim=base-tpose&ssol=0&mobile=${+mobile}${wardrobe ? '&wardrobe=1' : ''}`;
const DEFAULT = { top: 'tank', bottom: 'shorts' };
const STREETWEAR = { top: 'sweatshirt', bottom: 'wide-pants' };
const TOPS = ['sweatshirt', 'tank', 'tee'];
const BOTTOMS = ['joggers', 'shorts', 'wide-pants'];
const GARMENTS = [...TOPS, ...BOTTOMS].sort();

async function open(context, { wardrobe, mobile, blockCatalog } = {}) {
  const page = await context.newPage();
  const requests = new Set();
  page.on('request', request => requests.add(new URL(request.url()).pathname));
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  if (blockCatalog) await page.route('**/model/wardrobe/index.json', route => route.abort());
  await page.goto(address(wardrobe, mobile), { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__poseStudio?.ready || document.getElementById('loading')?.textContent.startsWith('模型加载失败'),
    null, { timeout: 180000 });
  const failure = (await page.locator('#loading').allTextContents()).find(text => text.startsWith('模型加载失败'));
  assert.equal(failure, undefined);
  return { page, requests };
}

const config = page => page.evaluate(() => {
  const S = window.__poseStudio, state = S.getState();
  let root = S.bones.pelvis;
  while (root.parent) root = root.parent;
  const body = [], clothes = [];
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh || mesh.userData.__outline) return;
    const item = mesh.userData.wardrobe;
    if (!item) { body.push(mesh); return; }
    clothes.push({
      ...item, mesh: mesh.uuid, visible: mesh.visible, boneCount: mesh.skeleton.bones.length,
      skeleton: mesh.skeleton.uuid, shaded: mesh.geometry.hasAttribute('toonW'),
      pickable: mesh.geometry.hasAttribute('pickJ'),
      outline: mesh.children.some(child => child.userData.__outline),
    });
  });
  return {
    selection: S.wardrobe?.selection ?? null, bodyCount: body.length,
    skeleton: body[0]?.skeleton.uuid, skeletons: new Set(body.map(mesh => mesh.skeleton.uuid)).size,
    q: state.q, p: state.p, camera: S.camState(), clothes,
  };
});
const active = state => state.clothes.filter(mesh => mesh.visible).map(({ slot, id }) => [slot, id]).sort();
const optionIds = selector => selector.evaluate(el => Array.from(el.options, o => o.value));

try {
  const desktop = await chromium.newContext({ viewport: { width: 1366, height: 850 } });
  const { page, requests } = await open(desktop);
  const top = page.locator('#wardrobePanel select[data-slot=top]');
  const bottom = page.locator('#wardrobePanel select[data-slot=bottom]');
  await top.waitFor({ state: 'visible' });
  assert.deepEqual((await optionIds(top)).sort(), [...TOPS, 'none'].sort());
  assert.deepEqual((await optionIds(bottom)).sort(), [...BOTTOMS, 'none'].sort());
  assert.equal(await top.inputValue(), 'tank');
  assert.equal(await bottom.inputValue(), 'shorts');
  assert.deepEqual(await page.evaluate(() => window.__poseStudio.wardrobe.selection), DEFAULT);
  for (const name of ['index.json', 'body.glb', ...GARMENTS.map(id => `${id}.glb`)]) {
    assert.ok(requests.has(`/model/wardrobe/${name}`), `Independently requested ${name}`);
  }
  assert.ok(!requests.has('/model/coach-v6j.glb'), 'Opt-in loads the independent complete body');

  const initial = await config(page);
  assert.ok(initial.bodyCount > 0);
  assert.equal(initial.skeletons, 1);
  assert.deepEqual(active(initial), [['bottom', 'shorts'], ['top', 'tank']]);
  assert.deepEqual([...new Set(initial.clothes.map(mesh => mesh.id))].sort(), GARMENTS);
  assert.ok(initial.clothes.every(mesh => mesh.skeleton === initial.skeleton && mesh.boneCount === 56 && mesh.pickable && mesh.shaded && mesh.outline));
  assert.equal(await page.evaluate(() => window.__poseStudio.handShapes.available), true);

  await page.evaluate(() => {
    const S = window.__poseStudio;
    S.select('leftForearm');
    S.setJointEuler('leftForearm', [0, -55, 0]);
    S.setJointEuler('rightThigh', [-42, 0, 0]);
    S.fitView('front');
  });
  const posed = await config(page);
  assert.notDeepEqual(posed.q, initial.q);
  await top.selectOption(STREETWEAR.top);
  await bottom.selectOption(STREETWEAR.bottom);
  const swapped = await config(page);
  assert.deepEqual(swapped.selection, STREETWEAR);
  assert.deepEqual(active(swapped), [['bottom', STREETWEAR.bottom], ['top', STREETWEAR.top]]);
  assert.deepEqual({ q: swapped.q, p: swapped.p, camera: swapped.camera }, { q: posed.q, p: posed.p, camera: posed.camera });
  assert.equal(swapped.skeleton, posed.skeleton);
  await assert.rejects(page.evaluate(() => window.__poseStudio.wardrobe.setGarment('top', 'joggers')), /不属于/);
  await top.selectOption('none');
  const undressed = await config(page);
  assert.deepEqual(active(undressed), [['bottom', STREETWEAR.bottom]]);
  assert.deepEqual(undressed.q, posed.q);
  await bottom.selectOption('none');
  const bare = await config(page);
  assert.deepEqual(active(bare), []);
  assert.equal(bare.bodyCount, initial.bodyCount);
  await top.selectOption('tank');
  assert.deepEqual(active(await config(page)), [['top', 'tank']]);
  await bottom.selectOption('shorts');
  await page.locator('#groundBtn').click();
  await page.waitForFunction(() => Math.abs(window.__poseStudio.analyze().minY) < 0.004);
  const picked = await page.evaluate(() => {
    const S = window.__poseStudio;
    const box = S.mob.renderer.domElement.getBoundingClientRect();
    const chest = new S.mob.THREE.Vector3(...S.wp('torso')).project(S.camera);
    return S.gpuPick(box.left + (chest.x + 1) * box.width / 2, box.top + (1 - chest.y) * box.height / 2);
  });
  assert.ok(picked, 'The active dressed body participates in GPU joint picking');
  assert.equal(await page.evaluate(() => {
    const S = window.__poseStudio, p = S.PS.parseCode(S.exportCode()).pose;
    return !('wardrobe' in p) && !('outfit' in p);
  }), true);
  console.log('PASS independent clothes share the live body skeleton, preserve pose and camera, and participate in picking/grounding');
  await page.close();

  const original = await open(desktop, { wardrobe: false });
  assert.equal((await config(original.page)).selection, null);
  assert.equal(await original.page.locator('#wardrobePanel').isHidden(), true);
  assert.ok(original.requests.has('/model/coach-v6j.glb'));
  assert.ok([...original.requests].every(url => !url.startsWith('/model/wardrobe/')));
  await original.page.close();

  const fallback = await open(desktop, { blockCatalog: true });
  assert.equal((await config(fallback.page)).selection, null);
  assert.ok(fallback.requests.has('/model/coach-v6j.glb'));
  await fallback.page.locator('#wardrobePanel .wardrobe-status.is-error').waitFor({ state: 'visible' });
  await desktop.close();
  console.log('PASS legacy default loads no wardrobe files, and a catalog failure preserves the original body');

  const touch = await chromium.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const { page: phone } = await open(touch, { mobile: true });
  await phone.waitForFunction(() => window.__psMobile?.on);
  await phone.locator('#mWardrobeTab').tap();
  await phone.locator('#mWardrobePanel select[data-slot=top]').selectOption(STREETWEAR.top);
  assert.deepEqual((await config(phone)).selection, { top: STREETWEAR.top, bottom: 'shorts' });
  await phone.locator('#mWardrobePanel select[data-slot=bottom]').selectOption(STREETWEAR.bottom);
  assert.deepEqual((await config(phone)).selection, STREETWEAR);
  await phone.locator('#mWardrobePanel select[data-slot=bottom]').selectOption('none');
  assert.deepEqual(active(await config(phone)), [['top', STREETWEAR.top]]);
  await touch.close();
  assert.deepEqual(errors, []);
  console.log('PASS phone selectors change only their own clothing slot');
} finally {
  await chromium.close();
  await new Promise(resolve => server.close(resolve));
}
