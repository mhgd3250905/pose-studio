// node tests/wardrobe.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const port = Number(process.env.PORT || 8983);
const server = await serve(process.argv[2] || 'site', port);
const chromium = await browser();
const errors = [];
const address = (wardrobe = true, mobile = false) =>
  `http://127.0.0.1:${port}/?clean=1&body=v6j&anim=base-tpose&ssol=0&mobile=${+mobile}${wardrobe ? '' : '&wardrobe=0'}`;
const DEFAULT = { top: 'tank', bottom: 'shorts', footwear: 'none' };
const STREETWEAR = { top: 'sweatshirt', bottom: 'wide-pants', footwear: 'none' };
const BOXY = { top: 'box-tee', bottom: 'barrel-pants' };
const TOPS = [BOXY.top, 'sweatshirt', 'tank', 'tee', 'jacket', 'raglan'];
const BOTTOMS = [BOXY.bottom, 'joggers', 'shorts', 'wide-pants', 'cargo-pants', 'track-pants', 'denim-pants'];
const FOOTWEAR = ['low-sneakers', 'high-tops', 'chunky-runners', 'boots'];
const SNEAKERS = 'low-sneakers';
const GARMENTS = [...TOPS, ...BOTTOMS, ...FOOTWEAR].sort();

const UNSELECTED = GARMENTS.filter(id => id !== DEFAULT.top && id !== DEFAULT.bottom);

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
      finishChannels: mesh.geometry.getAttribute('_finish')?.itemSize ?? 0,
      sewnEdges: Object.hasOwn(mesh.material.defines || {}, 'SEWN_EDGES'),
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
const active = state => {
  const garments = new Map();
  for (const { slot, id, visible } of state.clothes) {
    const key = slot + '/' + id;
    if (garments.has(key)) assert.equal(visible, garments.get(key).visible, 'All primitives must switch together: ' + key);
    else garments.set(key, { slot, id, visible });
  }
  return [...garments.values()].filter(g => g.visible).map(g => [g.slot, g.id]).sort();
};
const optionIds = selector => selector.evaluate(el => Array.from(el.options, o => o.value));

try {
  const desktop = await chromium.newContext({ viewport: { width: 1366, height: 850 } });
  const { page, requests } = await open(desktop);
  await page.locator('#wardrobePickBtn').click();
  const top = page.locator('#wardrobePanel select[data-slot=top]');
  const bottom = page.locator('#wardrobePanel select[data-slot=bottom]');
  const footwear = page.locator('#wardrobePanel select[data-slot=footwear]');
  await top.waitFor({ state: 'visible' });
  assert.deepEqual((await optionIds(top)).sort(), [...TOPS, 'none'].sort());
  assert.deepEqual((await optionIds(bottom)).sort(), [...BOTTOMS, 'none'].sort());
  assert.deepEqual((await optionIds(footwear)).sort(), [...FOOTWEAR, 'none'].sort());
  assert.equal(await footwear.inputValue(), DEFAULT.footwear);
  assert.equal(await top.inputValue(), 'tank');
  assert.equal(await bottom.inputValue(), 'shorts');
  assert.deepEqual(await page.evaluate(() => window.__poseStudio.wardrobe.selection), DEFAULT);
  assert.deepEqual(await page.evaluate(() => window.__poseStudio.wardrobe.colors), { top: 'cream', bottom: 'slate', footwear: 'vintage' });
  for (const name of ['index.json', 'body.glb', 'tank.glb', 'shorts.glb']) {
    assert.ok(requests.has(`/model/wardrobe/${name}`), `Boot loads required ${name}`);
  }
  for (const id of UNSELECTED) {
    assert.ok(!requests.has(`/model/wardrobe/${id}.glb`), `Boot must NOT preload unselected ${id}.glb`);
  }
  assert.ok(!requests.has('/model/coach-v6j.glb'), 'Opt-in loads the independent complete body');

  const initial = await config(page);
  assert.ok(initial.bodyCount > 0);
  assert.equal(initial.skeletons, 1);
  assert.deepEqual(active(initial), [['bottom', 'shorts'], ['top', 'tank']]);
  assert.deepEqual([...new Set(initial.clothes.map(mesh => mesh.id))].sort(), ['shorts', 'tank']);
  assert.ok(initial.clothes.every(mesh => mesh.skeleton === initial.skeleton && mesh.boneCount === 56 && mesh.pickable && mesh.shaded && mesh.outline));
  const contactCheck = await page.evaluate(async () => {
    const S = window.__poseStudio, W = S.wardrobe, contact = S.armContact;
    const orig = S.getState();
    await W.setGarment('top','box-tee');
    contact.setEnabled(false);
    const T = S.mob.THREE, pose = { ...orig, q: { ...orig.q } };
    for (const [id,angle] of Object.entries({leftScapula:-25,rightScapula:25,leftUpperArm:-130,
      rightUpperArm:130,leftForearm:-20,rightForearm:20})) {
      pose.q[id] = new T.Quaternion().setFromEuler(new T.Euler(0,angle*Math.PI/180,0)).toArray();
    }
    S.setState(pose);
    const before = contact.measure().maxDepth;
    const input = S.getState().q;
    contact.setEnabled(true);
    const after = contact.measure().maxDepth, solved = S.getState().q;
    for (let i=0;i<10;i++) contact.update();
    const stable = JSON.stringify(solved) === JSON.stringify(S.getState().q);
    await W.setGarment('top','tank');
    const restored = JSON.stringify(input) === JSON.stringify(S.getState().q);
    await W.setGarment('top','box-tee');
    contact.setEnabled(false);
    const close = {...orig, q: Object.fromEntries(Object.keys(orig.q).map(id => [id,[0,0,0,1]]))};
    for (const [id,e] of Object.entries({leftUpperArm:[0,-83,3.25],rightUpperArm:[0,83,3.25],
      leftForearm:[0,-97,0],rightForearm:[0,97,0]})) {
      close.q[id] = new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x*Math.PI/180))).toArray();
    }
    S.setState(close);
    const nearBefore = S.getState().q, contactDepth = contact.measure();
    contact.setEnabled(true);
    const nearUnchanged = JSON.stringify(nearBefore) === JSON.stringify(S.getState().q);
    await W.setGarment('top','tank');
    S.setState(orig);
    return {before, after, stable, restored, nearUnchanged, contactDepth};
  });
  assert.ok(contactCheck.before > .005 && contactCheck.after < .002, JSON.stringify(contactCheck));
  assert.ok(contactCheck.stable && contactCheck.restored, 'Contact must neither drift nor overwrite the source pose on undress');
  assert.ok(contactCheck.nearUnchanged && contactCheck.contactDepth.maxDepth < .001
    && contactCheck.contactDepth.soft.maxDepth > .01, 'Soft contact alone must preserve every joint angle');
  await page.locator('#wardrobePanel .wd-swatch[data-color-slot=top][data-color-id=cobalt]').click();
  await page.locator('#wardrobePanel .wd-swatch[data-color-slot=bottom][data-color-id=denim]').click();
  const colorCheck = await page.evaluate(() => {
    const S = window.__poseStudio;
    let tankHex = null;
    S.bones.pelvis.traverseAncestors(() => {});
    let root = S.bones.pelvis; while (root.parent) root = root.parent;
    root.traverse(m => {
      if (m.userData.wardrobe?.id === 'tank' && m.material?.name === 'fabric-tank' && !tankHex) tankHex = '#' + m.material.uniforms.uBase.value[1].getHexString();
    });
    return { colors: S.wardrobe.colors, tankHex };
  });
  assert.deepEqual(colorCheck.colors, { top: 'cobalt', bottom: 'denim', footwear: 'vintage' });
  assert.equal(colorCheck.tankHex, '#3b6bd6');

  await page.locator('#wardrobePanel .wd-look[data-look=street-hood]').click();
  await page.waitForFunction(() => {
    const w = window.__poseStudio.wardrobe;
    return !w.busy && w.selection.top === 'sweatshirt' && w.selection.bottom === 'cargo-pants' && w.selection.footwear === 'high-tops';
  });
  const streetState = await config(page);
  assert.deepEqual(streetState.selection, { top: 'sweatshirt', bottom: 'cargo-pants', footwear: 'high-tops' });
  assert.equal(streetState.clothes.filter(m => m.slot === 'top' && m.id === 'sweatshirt').length, 2, 'sweatshirt needs 2 primitives (main+rib)');
  assert.equal(streetState.clothes.filter(m => m.slot === 'bottom' && m.id === 'cargo-pants').length, 2, 'cargo-pants needs 2 primitives (main+trim)');
  assert.ok(streetState.clothes.filter(m => m.slot === 'footwear' && m.id === 'high-tops').length > 1,
    'The high-tops contain multiple skinned primitives');
  assert.ok(streetState.clothes.every(mesh => mesh.skeleton === initial.skeleton && mesh.boneCount === 56 && mesh.pickable && mesh.shaded && mesh.outline));
  const streetCover = await page.evaluate(() => window.__poseStudio.wardrobe.coverageStats);
  assert.equal(streetCover.enabled, true, 'Anti-clipping body mask must be enabled by default');
  assert.ok(streetCover.body.find(b => b.prim === 0)?.culled > 15000, `Expected prim 0 arm masking: ${JSON.stringify(streetCover)}`);
  assert.ok(streetCover.body.find(b => b.prim === 1)?.culled > 100000, `Expected prim 1 torso/leg masking: ${JSON.stringify(streetCover)}`);
  assert.ok(streetCover.bottom.culled > 0, `Expected buried waistband masking: ${JSON.stringify(streetCover)}`);

  const agentLook = await page.evaluate(async () => {
    await window.__poseStudio.agent.applySpec({ look: { wardrobe: { look: 'city-boy' } } });
    return window.__poseStudio.agent.inspect().look.wardrobe;
  });
  assert.deepEqual(agentLook, {
    top: 'jacket', bottom: 'denim-pants', footwear: 'chunky-runners',
    colors: { top: 'navy', bottom: 'denim', footwear: 'panda' },
  });
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
  const cityState = await config(page);
  assert.equal(cityState.clothes.filter(m => m.slot === 'top' && m.id === 'jacket').length, 3, 'jacket needs 3 primitives (jacket+trim+inner)');
  assert.equal(cityState.clothes.filter(m => m.slot === 'bottom' && m.id === 'denim-pants').length, 2, 'denim-pants needs 2 primitives (main+trim)');
  await top.selectOption('raglan');
  await bottom.selectOption('track-pants');
  await page.waitForFunction(() => {
    const w = window.__poseStudio.wardrobe;
    return !w.busy && w.selection.top === 'raglan' && w.selection.bottom === 'track-pants';
  });
  const sportState = await config(page);
  assert.equal(sportState.clothes.filter(m => m.slot === 'top' && m.id === 'raglan').length, 2);
  assert.equal(sportState.clothes.filter(m => m.slot === 'bottom' && m.id === 'track-pants').length, 2);
  await top.selectOption('tee');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy && window.__poseStudio.wardrobe.selection.top === 'tee');
  for (const shoeId of ['high-tops', 'chunky-runners', 'boots']) {
    await footwear.selectOption(shoeId);
    await page.waitForFunction(id => !window.__poseStudio.wardrobe.busy && window.__poseStudio.wardrobe.selection.footwear === id, shoeId);
    const sState = await config(page);
    const shoeMeshes = sState.clothes.filter(m => m.slot === 'footwear' && m.id === shoeId);
    assert.equal(shoeMeshes.length, 3, `${shoeId} needs 3 primitives (trim, upper, sole)`);
    assert.ok(shoeMeshes.every(m => m.skeleton === initial.skeleton && m.pickable && m.shaded && m.outline));
  }
  const teeLoaded = await config(page);
  const teeShirt = teeLoaded.clothes.find(mesh => mesh.id === 'tee');
  assert.ok(teeShirt?.finishChannels === 2 && teeShirt?.sewnEdges, 'tee needs independent collar and cuff distances');
  await top.selectOption('box-tee');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy && window.__poseStudio.wardrobe.selection.top === 'box-tee');
  const boxyLoaded = await config(page);
  const boxyShirt = boxyLoaded.clothes.find(mesh => mesh.id === 'box-tee');
  assert.ok(boxyShirt?.finishChannels === 2 && boxyShirt?.sewnEdges, 'box-tee needs independent collar and cuff distances');
  assert.ok(boxyLoaded.clothes.every(m => m.visible), 'Replaced garments must be evicted instead of kept invisible in scene');
  const memStat = await page.evaluate(() => {
    const S = window.__poseStudio, info = S.mob.renderer.info;
    let morphBytes = 0;
    const seen = new Set();
    let root = S.bones.pelvis; while (root.parent) root = root.parent;
    root.traverse(o => {
      if (!o.isSkinnedMesh || o.userData.__outline || seen.has(o.geometry)) return;
      seen.add(o.geometry);
      const v = o.geometry.attributes.position?.count || 0;
      const mPos = o.geometry.morphAttributes.position?.length || 0;
      const mNrm = o.geometry.morphAttributes.normal?.length || 0;
      morphBytes += v * (mPos + mNrm) * 16;
    });
    return { texs: info.memory.textures, morphTexMB: +(morphBytes / 1048576).toFixed(1) };
  });
  assert.ok(memStat.texs <= 22 && memStat.morphTexMB <= 380, `Unexpected GPU memory accumulation: ${JSON.stringify(memStat)}`);
  await top.selectOption('tank');
  await bottom.selectOption('shorts');
  await footwear.selectOption('none');
  await page.waitForFunction(() => {
    const w = window.__poseStudio.wardrobe;
    return !w.busy && w.selection.top === 'tank' && w.selection.bottom === 'shorts' && w.selection.footwear === 'none';
  });
  await page.locator('#wardrobePanel .wd-swatch[data-color-slot=top][data-color-id=cream]').click();
  await page.locator('#wardrobePanel .wd-swatch[data-color-slot=bottom][data-color-id=slate]').click();
  await page.locator('#wardrobePanel .wd-swatch[data-color-slot=footwear][data-color-id=vintage]').click();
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
  const expected = { ...DEFAULT };
  for (const [slot, id] of [
    ['top', BOXY.top], ['bottom', BOXY.bottom], ['footwear', SNEAKERS],
    ['top', DEFAULT.top], ['bottom', DEFAULT.bottom], ['footwear', DEFAULT.footwear],
  ]) {
    await ({ top, bottom, footwear }[slot]).selectOption(id);
    await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
    expected[slot] = id;
    const state = await config(page);
    assert.deepEqual(state.selection, expected);
    assert.deepEqual(active(state), Object.entries(expected).filter(([, value]) => value !== 'none').sort());
    assert.deepEqual(state.q, posed.q);
    assert.deepEqual(state.p, posed.p);
    assert.deepEqual(state.camera, posed.camera);
    assert.equal(state.skeleton, posed.skeleton);
  }
  await top.selectOption(STREETWEAR.top);
  await bottom.selectOption(STREETWEAR.bottom);
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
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
  const bareCover = await page.evaluate(() => window.__poseStudio.wardrobe.coverageStats);
  assert.ok(bareCover.body.every(b => b.culled === 0) && bareCover.bottom.culled === 0,
    `Undressing must restore all original triangles: ${JSON.stringify(bareCover)}`);
  await top.selectOption('tank');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy && window.__poseStudio.wardrobe.selection.top === 'tank');
  assert.deepEqual(active(await config(page)), [['top', 'tank']]);
  await bottom.selectOption('shorts');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.busy && window.__poseStudio.wardrobe.selection.bottom === 'shorts');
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
  const hairIds = await page.evaluate(() => {
    const H = window.__poseStudio.hair;
    const ids = H.styles.map(s => s.id);
    for (const id of ids) {
      H.set({ style: id });
      if (id !== 'none') {
        const cur = H.state.style;
        if (cur !== id) throw new Error(`Failed hair switch to ${id}`);
      }
    }
    H.set({ style: 'spiky' });
    return ids;
  });
  for (const id of ['dreads', 'ekko', 'afro', 'wolf', 'slick', 'curly', 'bun', 'cap']) {
    assert.ok(hairIds.includes(id), `Missing hair style ${id} in catalog`);
  }
  const arcaneCheck = await page.evaluate(async () => {
    const S = window.__poseStudio;
    S.art.set('arcane', { silent: true });
    S.scene.set('zaun', { silent: true });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const res = { art: S.art.style, scene: S.scene.id };
    S.scene.set('none', { silent: true });
    S.art.set('cel', { silent: true });
    return res;
  });
  assert.deepEqual(arcaneCheck, { art: 'arcane', scene: 'zaun' });
  console.log('PASS independent clothes share the live body skeleton, preserve pose and camera, and participate in picking/grounding');
  await page.close();

  const original = await open(desktop, { wardrobe: false });
  assert.equal((await config(original.page)).selection, null);
  assert.equal(await original.page.locator('#wardrobePickBtn').isHidden(), true);
  assert.equal(await original.page.locator('#wardrobePanel').isHidden(), true);
  assert.ok(original.requests.has('/model/coach-v6j.glb'));
  assert.ok([...original.requests].every(url => !url.startsWith('/model/wardrobe/')));
  await original.page.close();

  const fallback = await open(desktop, { blockCatalog: true });
  assert.equal((await config(fallback.page)).selection, null);
  assert.ok(fallback.requests.has('/model/coach-v6j.glb'));
  await fallback.page.locator('#wardrobePickBtn').click();
  await fallback.page.locator('#wardrobePanel .wardrobe-status.is-error').waitFor({ state: 'visible' });
  await desktop.close();
  console.log('PASS legacy default loads no wardrobe files, and a catalog failure preserves the original body');

  const touch = await chromium.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const { page: phone } = await open(touch, { mobile: true });
  await phone.waitForFunction(() => window.__psMobile?.on);
  await phone.locator('#mWardrobeTab').tap();
  await phone.locator('#mWardrobePanel select[data-slot=top]').selectOption(STREETWEAR.top);
  await phone.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
  assert.deepEqual((await config(phone)).selection, { ...DEFAULT, top: STREETWEAR.top });
  await phone.locator('#mWardrobePanel select[data-slot=bottom]').selectOption(STREETWEAR.bottom);
  await phone.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
  assert.deepEqual((await config(phone)).selection, STREETWEAR);
  const phoneShoes = phone.locator('#mWardrobePanel select[data-slot=footwear]');
  assert.deepEqual((await optionIds(phoneShoes)).sort(), [...FOOTWEAR, 'none'].sort());
  await phoneShoes.selectOption(SNEAKERS);
  await phone.waitForFunction(() => !window.__poseStudio.wardrobe.busy);
  const shod = await config(phone);
  assert.deepEqual(shod.selection, { ...STREETWEAR, footwear: SNEAKERS });
  assert.deepEqual(active(shod), Object.entries(shod.selection).sort());
  await phone.locator('#mWardrobePanel select[data-slot=bottom]').selectOption('none');
  assert.deepEqual(active(await config(phone)), [['footwear', SNEAKERS], ['top', STREETWEAR.top]]);
  await phoneShoes.selectOption('none');
  assert.deepEqual(active(await config(phone)), [['top', STREETWEAR.top]]);
  await touch.close();

  // Verify #artBar press-and-hold drag + short-click popover behavior
  const dragCtx = await chromium.newContext({ viewport: { width: 1280, height: 850 } });
  const { page: dragPage } = await open(dragCtx);
  const artBarBox0 = await dragPage.locator('#artBar').boundingBox();
  const artPickBox = await dragPage.locator('#artPickBtn').boundingBox();
  const sx = artPickBox.x + artPickBox.width / 2, sy = artPickBox.y + artPickBox.height / 2;
  await dragPage.mouse.move(sx, sy);
  await dragPage.mouse.down();
  await dragPage.waitForTimeout(320);
  await dragPage.mouse.move(sx - 140, sy - 120, { steps: 6 });
  await dragPage.mouse.up();
  const artBarBox1 = await dragPage.locator('#artBar').boundingBox();
  assert.ok(Math.abs(artBarBox1.x - artBarBox0.x) > 80 && Math.abs(artBarBox1.y - artBarBox0.y) > 50,
    `#artBar should move after long-press drag: ${JSON.stringify([artBarBox0, artBarBox1])}`);
  assert.equal(await dragPage.locator('#artPop').isHidden(), true, 'Long-press drag release must not toggle popover');
  await dragPage.locator('#artPickBtn').click();
  assert.equal(await dragPage.locator('#artPop').isHidden(), false, 'Short click after drag must still open popover');
  await dragPage.locator('#abGrip').dblclick();
  await dragCtx.close();

  assert.deepEqual(errors, []);
  console.log('PASS phone selectors & artBar long-press drag');
} finally {
  await chromium.close();
  await new Promise(resolve => server.close(resolve));
}
