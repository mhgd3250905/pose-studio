// node tests/next02-inspect.mjs [site]
import assert from 'node:assert/strict';
import { browser, serve } from './harness.mjs';

const saved = { top: 'tank', bottom: 'barrel-pants', footwear: 'low-sneakers' };
const selected = { ...saved, top: 'box-tee' };
const colors = { top: 'sage', bottom: 'jet', footwear: 'panda' };
const server = await serve(process.argv[2] || 'site', 0);
const base = 'http://127.0.0.1:' + server.address().port + '/?anim=bboy-stand&ssol=0&body=';
let b;
try {
  b = await browser();
  const page = await b.newPage({ viewport: { width: 1280, height: 840 } });
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('THREE.')) errors.push(msg.text());
  });
  await page.addInitScript(({ saved, colors }) => {
    localStorage.setItem('ps4-wardrobe', JSON.stringify(saved));
    localStorage.setItem('ps4-wardrobe-colors', JSON.stringify(colors));
  }, { saved, colors });
  let missing = true;
  await page.route(/\/model\/wardrobe\/.+\.glb$/, route => {
    const file = new URL(route.request().url()).pathname.split('/wardrobe/')[1];
    requests.push(file);
    if (missing && file.endsWith('low-sneakers.glb')) return route.fulfill({ status: 404 });
    return route.continue();
  });
  async function open(query) {
    requests.length = 0;
    await page.goto(base + query, { timeout: 120000 });
    await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 120000 });
  }
  const inspect = value => page.evaluate(on => window.__poseStudio.inspectBody(on), value);
  const snapshot = () => page.evaluate(() => {
    const s = window.__poseStudio, w = s.wardrobe, mounted = new Set(), visible = new Set();
    s.bones.pelvis.parent.traverse(mesh => {
      const item = mesh.userData.wardrobe;
      if (!mesh.isSkinnedMesh || !item || mesh.userData.__outline) return;
      mounted.add(item.id);
      if (mesh.visible) visible.add(item.id);
      if (!mesh.geometry.hasAttribute('pickJ') || !mesh.geometry.hasAttribute('toonW')) throw Error('Missing garment setup');
    });
    return {
      model: w.catalog.body, tissue: s.tissue.version, error: s.wardrobeError || null, inspecting: w.inspecting,
      inspectUrl: new URL(location.href).searchParams.get('inspect'), pose: s.getState().q,
      busy: w.busy, selection: w.selection, colors: w.colors, saved: JSON.parse(localStorage.getItem('ps4-wardrobe')),
      masked: w.coverageStats.body.some(p => p.culled > 0), mounted: [...mounted].sort(), visible: [...visible].sort(),
    };
  });

  await open('next2&inspect=1&top=box-tee');
  const bare = await snapshot();
  assert.deepEqual(requests, ['body-next2.glb']);
  assert.deepEqual(bare, {
    model: 'body-next2.glb', tissue: 2, error: null, inspecting: true, inspectUrl: '1', pose: bare.pose,
    busy: false, selection: selected, colors, saved, masked: false, mounted: [], visible: [],
  });
  const canceled = await page.evaluate(async () => {
    const s = window.__poseStudio;
    const attempt = s.inspectBody(false);
    await s.inspectBody(true);
    return attempt;
  });
  assert.equal(canceled, false);
  assert.deepEqual(await snapshot(), bare);
  assert.deepEqual(requests, ['body-next2.glb']);
  assert.equal(await inspect(false), false, 'Missing shoes should leave the body available');
  const staged = ['barrel-pants', 'box-tee'];
  assert.deepEqual(await snapshot(), { ...bare, mounted: staged });
  assert.deepEqual(requests.slice(1).sort(), ['low-sneakers.glb', 'next2/barrel-pants.glb', 'next2/box-tee.glb', 'next2/low-sneakers.glb']);

  missing = false;
  const all = Object.values(selected).sort();
  assert.deepEqual(await page.evaluate(() => Promise.all([false, false].map(v => window.__poseStudio.inspectBody(v)))), [true, true]);
  const dressed = { ...bare, inspecting: false, inspectUrl: null, masked: true, mounted: all, visible: all };
  assert.deepEqual(await snapshot(), dressed);
  assert.deepEqual(requests.slice(5), ['next2/low-sneakers.glb'], 'Retry must reuse already bound pieces');
  await inspect(true);
  assert.deepEqual(await snapshot(), { ...bare, mounted: all });
  await inspect(false);
  assert.deepEqual(await snapshot(), dressed);
  assert.equal(requests.length, 6, 'Reopening inspection should not reload clothing');

  await open('next2&clean=1&inspect=1');
  assert.deepEqual(requests, ['body-next2.glb']);
  await page.click('#wardrobePickBtn');
  await page.click('#wardrobePanel .wd-chip[data-slot="top"][data-id="box-tee"]');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.inspecting);
  assert.deepEqual(requests.sort(), ['body-next2.glb', 'next2/box-tee.glb', 'next2/shorts.glb']);
  assert.deepEqual((await snapshot()).visible, ['box-tee', 'shorts']);

  await open('next2&inspect=1&top=box-tee');
  await page.click('#wardrobePickBtn');
  await page.click('#wardrobePanel .wd-look[data-look="studio-train"]');
  await page.waitForFunction(() => !window.__poseStudio.wardrobe.inspecting);
  assert.deepEqual(requests.sort(), ['body-next2.glb', 'next2/shorts.glb', 'next2/tank.glb']);
  assert.deepEqual((await snapshot()).visible, ['shorts', 'tank']);

  for (const [query, files] of [
    ['next2&clean=1', ['body-next2.glb', 'next2/shorts.glb', 'next2/tank.glb']],
    ['next&clean=1&inspect=1', ['body-next.glb', 'next/shorts.glb', 'next/tank.glb']],
    ['v6j&clean=1', ['body.glb', 'shorts.glb', 'tank.glb']],
  ]) {
    await open(query);
    assert.deepEqual(requests.sort(), files, query + ' must retain initial garment loading');
  }
  assert.deepEqual(errors, []);
  console.log('PASS Next 02 inspection, deferred clothing, missing GLB, retry, new selection and legacy paths');
} finally {
  await b?.close();
  server.close();
}
