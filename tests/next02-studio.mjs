// node tests/next02-studio.mjs [site] [desktop|phone]
// 真实网页操作和导出。PS1 旧码与造型回读由 r3-next-compat.mjs 覆盖。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browser, serve } from './harness.mjs';

const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const models = { next2: 'body-next2.glb', next: 'body-next.glb', v6j: 'body.glb' };
const selected = process.argv[3] ? [process.argv[3]] : Object.keys(sizes);
for (const device of selected) assert.ok(sizes[device], 'Expected desktop or phone');

// Decode actual output pixels so empty WebGL exports, stale frames and lost alpha fail the test.
async function probe(page, png, size, transparent = false) {
  const result = await page.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    const width = canvas.width = img.width, height = canvas.height = img.height;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    const pixels = new Uint32Array(g.getImageData(0, 0, width, height).data.buffer);
    let clear = 0, solid = 0, hash = 2166136261;
    const colors = new Set();
    for (const pixel of pixels) {
      if (pixel >>> 24 === 0) clear++;
      if (pixel >>> 24 === 255) solid++;
      if (colors.size < 64) colors.add(pixel);
      hash = Math.imul(pixel ^ hash, 16777619);
    }
    return { width, height, clear: clear / pixels.length, solid: solid / pixels.length, colors: colors.size, hash };
  }, Buffer.isBuffer(png) ? 'data:image/png;base64,' + png.toString('base64') : png);
  assert.deepEqual([result.width, result.height], [size.width, size.height]);
  assert.ok(result.colors > 16 && result.solid > 0.01, 'Blank image ' + JSON.stringify(result));
  if (transparent) assert.ok(result.clear > 0.2, 'Expected transparent background ' + JSON.stringify(result));
  return result.hash;
}

async function ready(page, phone, id) {
  await page.waitForFunction(mobile => window.__poseStudio?.ready &&
    (!mobile || window.__psMobile?.on && document.getElementById('mDrawer')), phone, { timeout: 120000 });
  const actual = await page.evaluate(() => {
    const s = window.__poseStudio;
    return [s.wardrobeError || null, s.wardrobe?.catalog.body, s.tissue?.version || null,
      !!window.__psMobile?.on, new URL(location.href).searchParams.get('body')];
  });
  assert.deepEqual(actual, [null, models[id], id === 'next2' ? 2 : null, phone, id]);
}

async function inspect(page, enabled, size) {
  await page.waitForFunction(value => {
    const wardrobe = window.__poseStudio.wardrobe;
    return wardrobe.inspecting === value && !wardrobe.busy;
  }, enabled);
  const state = await page.evaluate(({ width: w, height: h }) => {
    const s = window.__poseStudio, clothing = [], body = [];
    s.bones.pelvis.parent.traverse(m => {
      if (!m.isSkinnedMesh || m.userData.__outline || m.parent?.isSkinnedMesh) return;
      if (m.userData.wardrobe) clothing.push(m.visible);
      else if (m.material.uniforms?.uInspectBody) body.push(m.material.uniforms.uInspectBody.value);
    });
    return {
      inspecting: s.wardrobe.inspecting, query: new URL(location.href).searchParams.get('inspect'),
      clothing, body, culled: s.wardrobe.coverageStats.body.reduce((n, x) => n + x.culled, 0),
      pose: s.getState().q, selection: s.wardrobe.selection,
      png: s.agent.render({ view: 'q34', w, h, transparent: true }).dataUrl,
    };
  }, size);
  assert.equal(state.inspecting, enabled);
  assert.equal(state.query, enabled ? '1' : null);
  assert.ok(state.body.length && state.body.every(v => v === enabled), 'Body shader ' + state.body);
  assert.ok((enabled || state.clothing.length) && state.clothing.every(v => v === !enabled), 'Clothing visibility ' + state.clothing);
  assert.equal(state.culled === 0, enabled);
  return { pose: state.pose, selection: state.selection, hash: await probe(page, state.png, size, true) };
}

async function controls(page, phone) {
  const press = selector => phone ? page.tap(selector) : page.click(selector);
  await press(phone ? '#mWardrobeTab' : '#wardrobePickBtn');
  const box = page.locator((phone ? '#mWardrobePanel' : '#wardrobePanel') + ' .arm-contact-option input');
  assert.equal(await box.isChecked(), true);
  for (const enabled of [false, true]) {
    if (phone) await box.tap(); else await box.click();
    assert.equal(await box.isChecked(), enabled);
    assert.equal(await page.evaluate(() => window.__poseStudio.tissue.enabled), enabled);
  }
  if (!phone) {
    await press('#wardrobePickBtn');
    await press('#hairPickBtn');
  }
  await press(phone ? '#mHairStyles .hair-more summary' : '#hairPop .hair-more summary');
  await press(phone ? '#mHairStyles [data-mhs="mid"]' : '#hairPop [data-hs="mid"]');
  await press(phone ? 'button[data-mtab="tool"]' : '#facePickBtn');
  await press(phone ? '#mFacePresetGrid [data-fp="wink"]' : '#facePop [data-fp="wink"]');
  await page.evaluate(mobile => (mobile ? window.__psMobile : window.__poseStudio).select('leftHand'), phone);
  if (phone) await press('button[data-mtab="tune"]');
  await page.selectOption(phone ? '#mHandShape' : '#handShape', 'fist');
  assert.deepEqual(await page.evaluate(() => {
    const s = window.__poseStudio;
    return [s.hair.state.style, s.face.matchPreset(), s.handShapes.pose.left];
  }), ['mid', 'wink', 'fist']);
}

async function exportPNG(page, phone) {
  if (phone) await page.tap('#mMenuBtn'); else await page.click('#exportBtn');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    phone ? page.tap('#mMenu [data-mm2="png"]') : page.click('#exportMenu [data-ex="png"]'),
  ]);
  assert.match(download.suggestedFilename(), /\.png$/i);
  const png = readFileSync(await download.path());
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  await probe(page, png, { width: 1600, height: 1600 }, true);
  await download.delete();
}

async function sequence(page, phone) {
  const ratio = phone ? '3:4' : '16:9';
  const size = phone ? { width: 600, height: 800 } : { width: 880, height: 495 };
  const meta = await page.evaluate(() => window.__poseStudio.agent.loadSequence({
    base: 'bboy-stand', fps: 8, duration: 0.5, look: { scene: 'none', face: 'wink' },
    keyframes: [
      { t: 0, label: '起', pose: { leftThigh: [-25, 0, 0], leftShin: [45, 0, 0] }, hands: { left: 'open' } },
      { t: 0.25, label: '中', pose: { leftThigh: [-50, 0, 0], leftShin: [90, 0, 0] }, hands: { left: 'fist' } },
      { t: 0.5, label: '落', pose: { leftThigh: [-75, 0, 0], leftShin: [145, 0, 0] }, hands: { left: 'support' } },
    ],
  }));
  assert.deepEqual([meta.totalFrames, meta.keyframeCount], [5, 3]);
  const frames = [];
  for (const i of [0, 1, 2, 3, 4, 2]) {
    const frame = await page.evaluate(({ idx, ratio }) => {
      const s = window.__poseStudio;
      const { dataUrl, frameIdx, t } = s.agent.renderSequenceFrame(idx, { theme: 'none', ratio });
      return { dataUrl, frameIdx, t, shin: s.getState().q.leftShin, hand: s.handShapes.pose.left };
    }, { idx: i, ratio });
    assert.deepEqual([frame.frameIdx, frame.t], [i, i / 8]);
    if (i % 2 === 0) assert.equal(frame.hand, ['open', 'fist', 'support'][i / 2]);
    const hash = await probe(page, frame.dataUrl, size);
    frames.push({ hash, shin: frame.shin });
  }
  assert.deepEqual(frames.pop(), frames[2], 'Seeking back to frame 2 changed the pose or image');
  assert.equal(new Set(frames.map(f => f.hash)).size, 5, 'Repeated frame');
  assert.equal(new Set(frames.map(f => String(f.shin))).size, 5, 'Frozen skeleton');
  const strip = await page.evaluate(() => window.__poseStudio.agent.renderSequenceStrip({ theme: 'none', cols: 3 }));
  await probe(page, strip.dataUrl, { width: 1384, height: 398 });
}

async function check(b, device, url) {
  const phone = device === 'phone', viewport = sizes[device], errors = [];
  const page = await b.newPage({ viewport, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1, acceptDownloads: true });
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(url + '?clean=1&body=next2&anim=bboy-stand&inspect=1', { timeout: 120000 });
    await ready(page, phone, 'next2');
    console.log(device, 'Next 02 loaded');
    const size = phone ? viewport : { width: 480, height: 600 };
    const bare = await inspect(page, true, size);
    const screen = await probe(page, await page.screenshot(), viewport);
    const menu = () => phone ? page.tap('#mMenuBtn') : page.click('[aria-label="选择人体模型"]');
    await menu();
    const inspectButton = page.locator(phone ? '#mInspectBodyBtn' : '#inspectBodyBtn');
    assert.equal((await inspectButton.textContent()).trim(), '恢复穿搭');
    if (phone) await inspectButton.tap(); else await inspectButton.click();
    const dressed = await inspect(page, false, size);
    assert.equal((await inspectButton.textContent()).trim(), '素体检查');
    assert.deepEqual(bare.pose, dressed.pose);
    assert.deepEqual(bare.selection, dressed.selection);
    assert.notEqual(bare.hash, dressed.hash);
    assert.notEqual(screen, await probe(page, await page.screenshot(), viewport));
    await page.evaluate(() => window.__poseStudio.inspectBody(true));
    assert.deepEqual(await inspect(page, true, size), bare);
    await page.evaluate(() => window.__poseStudio.inspectBody(false));
    assert.deepEqual(await inspect(page, false, size), dressed);
    console.log(device, 'inspection restored');
    await controls(page, phone);
    console.log(device, 'tissue, hair, face and hands');
    await exportPNG(page, phone);
    await sequence(page, phone);
    console.log(device, 'PNG download, five motion frames, seek and strip');
    for (const id of ['next', 'v6j', 'next', 'next2']) {
      await menu();
      if (phone) await page.tap('#mBodyList button[data-body="' + id + '"]');
      else await page.click('#bodyMenu [data-body="' + id + '"]');
      await page.waitForURL(u => u.searchParams.get('body') === id);
      await ready(page, phone, id);
    }
    assert.deepEqual(errors, []);
    console.log('PASS', device, viewport.width + 'x' + viewport.height);
  } finally { await page.close(); }
}

const server = await serve(process.argv[2] || 'site', 0);
let b;
try {
  b = process.platform === 'win32' && !process.env.CHROMIUM_PATH
    ? await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'] })
    : await browser();
  for (const device of selected) await check(b, device, 'http://127.0.0.1:' + server.address().port + '/');
} finally {
  await b?.close();
  server.close();
}
