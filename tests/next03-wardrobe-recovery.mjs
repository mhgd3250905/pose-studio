// node tests/next03-wardrobe-recovery.mjs [site]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { serve } from './harness.mjs';

const site = process.argv[2] || 'site';
const assets = join(site, 'model/wardrobe');
const server = await serve(site, 0);
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=angle', process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=swiftshader-webgl',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const p = await browser.newPage({ viewport: { width: 1240, height: 820 } });
  const errors = [], files = [];
  p.on('pageerror', e => errors.push(e.message));
  let fault = 'missing';
  await p.route('**/model/wardrobe/**', route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    files.push(file);
    if (fault === 'missing' && file === 'loose-pants.glb') return route.fulfill({ status: 404, body: 'missing' });
    if (fault === 'html' && file === 'fitted-tank.glb') return route.fulfill({ contentType: 'text/html', body: '<html>missing</html>' });
    if (fault === 'wrong' && file === 'fitted-long.glb') return route.fulfill({ path: join(assets, 'next3/fitted-tee.glb') });
    if (fault === 'stale' && file === 'index.json') {
      const old = JSON.parse(readFileSync(join(assets, 'index.json')));
      delete old.next3;
      return route.fulfill({ json: old });
    }
    return route.continue();
  });
  const panel = '#wardrobePanel ';
  const ready = () => p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 90000 });
  async function open(query) {
    await p.goto(origin + '/?body=next3&anim=bboy-stand&clean=1&' + query);
    await ready();
    await p.click('#wardrobePickBtn');
  }
  const settled = () => p.waitForFunction(() => !window.__poseStudio.wardrobe?.busy &&
    document.querySelector('#wardrobePanel .wardrobe-fields[aria-busy=false]'));
  async function state() {
    await settled();
    return p.evaluate(() => {
      const s = window.__poseStudio, w = s.wardrobe, visible = new Set();
      s.bones.pelvis.parent.traverse(m => {
        if (m.visible && m.userData.wardrobe) visible.add(m.userData.wardrobe.id);
      });
      return [s.tissue?.version, w.selection, [...visible].sort(), s.getState().q, w.coverageStats.body];
    });
  }
  const retry = panel + '.wardrobe-status button';
  const status = panel + '.wardrobe-status';
  await open('inspect=0&art=pen&ssol=0');
  const cold = await state();
  assert.equal(cold[0], 3);
  assert.deepEqual(cold[2], ['fitted-tee', 'flow-shoes']);
  assert.match(await p.textContent(status), /宽松长裤/);
  fault = '';
  await p.click(retry);
  const dressed = await state();
  assert.deepEqual(dressed[2], ['fitted-tee', 'flow-shoes', 'loose-pants']);
  assert.deepEqual(dressed[3], cold[3]);
  for (const [mode, id] of [['html', 'fitted-tank'], ['wrong', 'fitted-long']]) {
    fault = mode;
    await p.click(panel + '[data-id=' + id + ']');
    assert.deepEqual(await state(), dressed, 'A failed swap removed an active garment or changed its mask');
    assert.ok(await p.isVisible(retry));
  }
  fault = '';
  await p.click(retry);
  assert.equal((await state())[1].top, 'fitted-long');
  assert.ok(await p.isHidden(status));
  // A click on the already selected pair of pants cancels the preset's
  // pending shorts request. Trigger both in one tick, before any response.
  await p.evaluate(() => {
    document.querySelector('#wardrobePanel [data-look=flow-sprint]').click();
    document.querySelector('#wardrobePanel [data-id=loose-pants]').click();
  });
  assert.deepEqual((await state())[2], ['fitted-tank', 'flow-shoes', 'loose-pants']);
  await p.click(panel + '[data-look=city-boy]');
  assert.deepEqual((await state())[2], ['chunky-runners', 'denim-pants', 'jacket']);
  fault = 'stale';
  await open('inspect=0');
  assert.equal(await p.locator(panel + '[data-look=flow-03]').count(), 0);
  assert.ok(await p.isVisible(retry));
  fault = '';
  await Promise.all([p.waitForEvent('load'), p.click(retry)]);
  await ready();
  assert.equal(await p.locator(panel + '[data-look=flow-03]').count(), 1);
  fault = 'missing';
  files.length = 0;
  await open('inspect=1&art=watercolor');
  assert.deepEqual(files.filter(f => f.endsWith('.glb')), ['body-next3.glb']);
  await p.click(panel + '[data-color-id=sage]');
  await p.waitForSelector(retry + ':enabled');
  assert.deepEqual((await state())[2], []);
  fault = '';
  await p.click(retry);
  await p.waitForFunction(() => !window.__poseStudio.wardrobe.inspecting);
  assert.deepEqual((await state())[2], dressed[2]);
  assert.equal(await p.evaluate(() => window.__poseStudio.wardrobe.colors.top), 'sage');
  assert.deepEqual(errors, []);
  console.log('PASS cold load, retry, malformed/wrong assets, rapid selection, legacy preset, stale catalog and deferred restore');
} finally {
  await browser?.close();
  server.close();
}
