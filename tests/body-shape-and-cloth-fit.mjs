// Regression & Visual QA suite for P0-1 (Next 03 Parametric Body Proportions & Pin-Height)
// and P0-3 (Refittable BVH Fold-Preserving Garment Push-Out, Sparse 22mm Lattice Transfer & Voxel Layer AO).
// Usage: node tests/body-shape-and-cloth-fit.mjs [--shots <dir>]

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const threeUrl = pathToFileURL(path.resolve('site/vendor/three.module.min.js')).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const {
  BODY_PARAMS,
  BODY_PRESETS,
  DEFAULT_BODY_SHAPE,
  NEXT3_LANDMARKS,
  createProportionField,
  isDefaultBodyShape,
  normalizeBodyShape,
} = await import('../site/body-shape.js');
const THREE = await import('three');
const { createTriangleBVH, skinMeshToWorld } = await import('../site/cloth-contact.js');
const { createLatticeBind } = await import('../site/garment-fit.js');

const args = process.argv.slice(2);
const shotsIdx = args.indexOf('--shots');
const shotsDir = shotsIdx >= 0 ? args[shotsIdx + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

// ---------- Part 1: Pure-Node Math & Solver Unit Assertions ----------
console.log('[1/4] Testing body-shape proportion field & Pin-Height solver...');
{
  const f0 = createProportionField(DEFAULT_BODY_SHAPE, NEXT3_LANDMARKS);
  assert.equal(f0.identity, true);
  assert.equal(isDefaultBodyShape(DEFAULT_BODY_SHAPE), true);
  const p = f0.warp(0.18, 1.37, -0.01, [0, 0, 0]);
  assert.deepEqual(p, [0.18, 1.37, -0.01]);

  // Pin-Height constraint accuracy across extreme legLength / torsoLength / headSize edits
  const baseH = NEXT3_LANDMARKS.crownY - NEXT3_LANDMARKS.soleY;
  for (const hPct of [-10, 0, 8]) {
    const targetH = baseH * (1 + hPct / 100);
    for (const combo of [
      { legLength: 20, torsoLength: -10, headSize: 18 },
      { legLength: -15, torsoLength: 16, headSize: -15 },
      { legLength: 18, torsoLength: 15, headSize: 22 },
    ]) {
      const field = createProportionField({ pinHeight: true, height: hPct, ...combo }, NEXT3_LANDMARKS);
      const sole = field.warp(NEXT3_LANDMARKS.footX, NEXT3_LANDMARKS.soleY, NEXT3_LANDMARKS.footZ, [0, 0, 0]);
      const crown = field.warp(0, NEXT3_LANDMARKS.crownY, NEXT3_LANDMARKS.headZ, [0, 0, 0]);
      assert.ok(Math.abs(sole[1]) < 1e-4, `Sole must stay on Y=0, got ${sole[1]}`);
      const errMm = Math.abs((crown[1] - sole[1]) - targetH) * 1000;
      assert.ok(errMm < 0.1, `Pin-Height error too high: ${errMm.toFixed(4)} mm`);
    }
  }

  // The jaw, expression strokes, temples and crown must move with the same
  // matrix as the rigid hair/face groups, including when height is unlocked.
  const { headY, headZ, crownY } = NEXT3_LANDMARKS;
  const jawY = headY - 0.26 * (crownY - headY);
  for (const pinHeight of [false, true]) for (const headSize of [-25, -15, -8, 0, 5, 28]) {
    const shape = { pinHeight, height: -8, shoulderWidth: -9, headSize };
    const field = createProportionField(shape);
    const center = field.warp(0, headY, headZ);
    const headFree = createProportionField({ ...shape, headSize: 0 });
    for (const [x,y,z] of [[0,jawY,.111], [.034,headY + .041,.1], [-.084,headY,.02], [0,crownY,.01]]) {
      const relative = [x, y - headY, z - headZ];
      const p = field.warp(x,y,z);
      for (let i=0; i<3; i++) {
        const predicted = center[i] + field.headScale[i] * relative[i];
        assert.ok(Math.abs(predicted-p[i]) < 1e-7, 'skin and rigid head attachments must stay aligned');
        assert.ok(Math.abs(field.headScale[i]/headFree.headScale[i] - (1+headSize/100)) < 1e-6);
      }
    }
    const height = field.warp(0,crownY,headZ)[1];
    const headLength = height - field.warp(0,jawY,headZ)[1];
    assert.equal(field.measure().headRatio, +(height/headLength).toFixed(2));
    if (pinHeight) assert.equal(field.measure().statureCm, headFree.measure().statureCm);
    else assert.equal(field.warp(0,jawY,headZ)[1], headFree.warp(0,jawY,headZ)[1]);
  }

  // Shrinking headSize couples the neck base smoothly without altering shoulder width or chest depth.
  {
    const { shoulderX, shoulderY, shoulderZ, chestY, neckY } = NEXT3_LANDMARKS;
    const small = createProportionField({ pinHeight: true, headSize: -15 }, NEXT3_LANDMARKS);
    const large = createProportionField({ pinHeight: true, headSize: 15 }, NEXT3_LANDMARKS);
    assert.ok(Math.abs(small.warp(shoulderX, shoulderY, shoulderZ)[0] - shoulderX) < 1e-6, 'headSize must not shift shoulder width');
    assert.ok(Math.abs(small.warp(0.06, chestY, 0.11)[2] - 0.11) < 1e-6, 'headSize must not alter chest depth');
    const neckBaseX = small.warp(0.06, neckY, 0)[0];
    const neckTopX = small.warp(0.06, jawY, 0)[0];
    assert.ok(neckBaseX < 0.058 && neckBaseX > neckTopX, 'neck base should narrow gently with smaller head');
    assert.ok(neckTopX / neckBaseX > 0.90, `neck taper too steep: ${(neckTopX / neckBaseX).toFixed(3)}`);
    assert.ok(large.warp(0.06, neckY, 0)[0] > 0.06, 'neck base should widen gently with larger head');
  }

  // Unpinned mode allows vertical proportion edits to change stature freely
  const unpinned = createProportionField({ pinHeight: false, height: 0, legLength: 20 }, NEXT3_LANDMARKS);
  assert.ok(unpinned.measure().statureCm > f0.measure().statureCm + 5, 'Unpinned +20% legs should raise stature');
  assert.equal(normalizeBodyShape({ height: 999 }).height, 15, 'Should clamp height to max');
}

console.log('[2/4] Testing refittable triangle BVH & sparse 22 mm lattice transfer...');
{
  // Unit cube mesh centered at origin ([-0.1, 0.1]^3) with outward-facing triangles
  const r = 0.1;
  const verts = new Float32Array([
    -r,-r, r,  r,-r, r,  r, r, r, -r, r, r,
    -r,-r,-r, -r, r,-r,  r, r,-r,  r,-r,-r,
  ]);
  const tris = new Uint32Array([
    0,1,2, 0,2,3, // +Z
    4,5,6, 4,6,7, // -Z
    3,2,6, 3,6,5, // +Y
    0,4,7, 0,7,1, // -Y
    1,7,6, 1,6,2, // +X
    0,3,5, 0,5,4, // -X
  ]);
  const surf = { positions: verts, indices: tris, skin: true };
  const bvh = createTriangleBVH(surf);
  assert.equal(bvh.encloses(0, 0, 0), true, 'Origin must be enclosed');
  assert.equal(bvh.encloses(0.2, 0, 0), false, 'Outside point must not be enclosed');
  assert.equal(bvh.closest(0.15, 0, 0, 0.2), true);
  assert.ok(Math.abs(Math.sqrt(bvh.distSq) - 0.05) < 1e-5, 'Closest distance to +X face should be 0.05');

  // Refit after shifting mesh +0.04 along +X
  for (let i = 0; i < verts.length; i += 3) verts[i] += 0.04;
  bvh.refit();
  assert.equal(bvh.closest(0.15, 0, 0, 0.2), true);
  assert.ok(Math.abs(Math.sqrt(bvh.distSq) - 0.01) < 1e-5, 'After +0.04 refit distance should be 0.01');

  // Lattice bind uniform translation check
  const garmentPts = new Float32Array([0.16, 0.02, 0.01, -0.08, 0.05, 0.12]);
  const lattice = createLatticeBind(verts, tris, garmentPts);
  const bodyDelta = new Float32Array(verts.length);
  for (let i = 0; i < bodyDelta.length; i += 3) { bodyDelta[i] = 0.02; bodyDelta[i + 1] = -0.01; bodyDelta[i + 2] = 0.03; }
  const out = lattice.transferDelta(bodyDelta);
  assert.ok(Math.abs(out[0] - 0.02) < 1e-5 && Math.abs(out[1] + 0.01) < 1e-5 && Math.abs(out[2] - 0.03) < 1e-5,
    'Uniform body delta must transfer exactly via 22mm lattice');

  // Regression guard: quantized KHR_mesh_quantization InterleavedBufferAttribute (Int16Array, stride=4, normalized=true)
  // such as Next 03 CoachV3r3_3 hand primitive must match Three.js getVertexPosition bit-closely without exploding.
  const qRaw = new Int16Array([29641, 17988, -1144, 0, 16384, -8192, 4096, 0]);
  const qGeo = new THREE.BufferGeometry();
  qGeo.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(qRaw, 4), 3, 0, true));
  qGeo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]), 4));
  qGeo.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0]), 4, true));
  const qBone = new THREE.Bone();
  qBone.position.set(0.2, 0.5, -0.1);
  qBone.updateMatrixWorld(true);
  const qMesh = new THREE.SkinnedMesh(qGeo, new THREE.MeshBasicMaterial());
  qMesh.add(qBone);
  qMesh.bind(new THREE.Skeleton([qBone]));
  qBone.position.set(0.35, 0.42, 0.05);
  qBone.rotation.set(0.3, -0.4, 0.2);
  qMesh.updateMatrixWorld(true);
  const qOut = new Float32Array(6);
  skinMeshToWorld(qMesh, qOut, { includeDelta: false });
  const qRef = new THREE.Vector3();
  for (let i = 0; i < 2; i++) {
    qMesh.getVertexPosition(i, qRef).applyMatrix4(qMesh.matrixWorld);
    const err = Math.hypot(qOut[i * 3] - qRef.x, qOut[i * 3 + 1] - qRef.y, qOut[i * 3 + 2] - qRef.z);
    assert.ok(err < 1e-5, `Quantized interleaved skinMeshToWorld drifted by ${err} m on vert ${i}`);
  }
}

// ---------- Part 2: Live Browser Integration & Visual QA ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
};

const siteRoot = path.resolve('site');
const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const full = path.join(siteRoot, rel);
  if (!full.startsWith(siteRoot) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end('Not Found'); return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/?studio=next&clean=1`;

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const errors = [];
  page.on('pageerror', err => errors.push('pageerror: ' + err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console.error: ' + msg.text()); });

  console.log('[3/4] Loading Pose Studio Next 03 in Playwright...');
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.bodyShape && window.__poseStudio?.garmentFit && window.__poseStudio?.layerAO, null, { timeout: 45000 });
  await page.waitForTimeout(600);

  // Verify default state is identity and Body tab exists
  const initial = await page.evaluate(() => {
    const ps = window.__poseStudio;
    return {
      identity: ps.bodyShape.identity,
      measurements: ps.bodyShape.measurements(),
      hasBodyTab: !!document.querySelector('#nxTabs [data-part="body"]'),
      garmentStats: ps.garmentFit.stats,
      aoStats: ps.layerAO.stats,
    };
  });
  assert.equal(initial.identity, true, 'Initial bodyShape must be identity');
  assert.equal(initial.hasBodyTab, true, 'Body tab must be rendered in #nxTabs');
  assert.ok(initial.aoStats.shadedVerts > 0, `Expected non-zero layerAO shaded verts on default outfit, got ${initial.aoStats.shadedVerts}`);
  assert.ok(initial.garmentStats.solveMs < 800, `Expected fast clothFit solveMs (< 800 ms), got ${initial.garmentStats.solveMs} ms`);
  assert.equal(initial.garmentStats.foldLiftedVerts, 0, `Standing default outfit should not trigger deep fold lift, got ${initial.garmentStats.foldLiftedVerts}`);
  assert.ok(initial.garmentStats.maxPushMm < 10, `Standing default outfit maxPushMm should stay < 10 mm, got ${initial.garmentStats.maxPushMm} mm`);
  console.log('  Initial stats:', JSON.stringify({ stature: initial.measurements.statureCm, clothFit: initial.garmentStats, layerAO: initial.aoStats }));

  // Helper to wait for WebGL redraw after on-demand invalidation
  const waitRender = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  // Switch to Body tab and capture top + scrolled UI screenshots
  await page.click('#nxTabs [data-part="body"]');
  await waitRender();
  await page.waitForTimeout(200);
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '01-standard-ui.png') });
  await page.evaluate(() => { const sc = document.getElementById('nxScroll'); if (sc) sc.scrollTop = sc.scrollHeight; });
  await page.waitForTimeout(150);
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, '01b-body-ui-scrolled.png') });
  await page.evaluate(() => { const sc = document.getElementById('nxScroll'); if (sc) sc.scrollTop = 0; });

  // Change only the head. All controls, the actual mesh attachments, the
  // serialized look and the undo stack must agree after each edit.
  const readHead = async () => {
    await page.evaluate(() => window.__poseStudio.PS.whenLookReady());
    await waitRender();
    return page.evaluate(() => {
      const s = window.__poseStudio;
      const bs = s.bodyShape;
      const children = s.bones.head.children.filter(x => x.userData.__hair || x.name === 'comic-face');
      return {
        value: Number(document.querySelector('#nxBs_headSize').value),
        output: document.querySelector('[data-bs-out="headSize"]').textContent,
        pressed: document.querySelector('[data-head-size][aria-pressed=true]')?.dataset.headSize,
        shape: bs.state, m: bs.measurements(), groupScales: children.map(g => g.scale.toArray()),
        scale: bs.field.headScale, saved: s.PS.poseObj().look?.bodyShape,
      };
    });
  };
  await page.click('[data-body-preset="petite"]');
  const petite = await readHead();
  assert.equal(petite.value, -8);
  assert.equal(petite.pressed, '-8');
  await page.click('[data-head-size="-15"]');
  const smaller = await readHead();
  assert.equal(smaller.output, '-15%');
  assert.deepEqual(smaller.shape, { ...petite.shape, headSize:-15 });
  assert.deepEqual(smaller.saved, smaller.shape);
  assert.equal(smaller.m.statureCm, petite.m.statureCm);
  assert.ok(smaller.m.headRatio > petite.m.headRatio);
  assert.equal(smaller.groupScales.length, 2);
  for (const scale of smaller.groupScales) assert.deepEqual(scale, smaller.scale);
  await page.click('#undo');
  assert.equal((await readHead()).value, -8);
  await page.click('#redo');
  assert.equal((await readHead()).value, -15);
  await page.locator('#nxBs_headSize').press('ArrowLeft');
  assert.equal((await readHead()).value, -16);
  await page.click('[data-head-size="0"]');
  assert.deepEqual((await readHead()).shape, { ...petite.shape, headSize:0 });
  await page.click('#nxBodyReset');
  await page.click('#nxPinHeight');
  assert.equal((await readHead()).saved.pinHeight, false);
  await page.click('#nxBodyReset');
  assert.equal((await readHead()).saved, undefined);
  console.log('  Head sizing, live groups, undo/redo and reset PASS');

  // Verify Pin Height holds stature when changing legLength & headSize
  const pinCheck = await page.evaluate(() => {
    const ps = window.__poseStudio;
    const h0 = ps.bodyShape.measurements().statureCm;
    ps.bodyShape.set({ pinHeight: true, legLength: 20, headSize: 18 });
    const h1 = ps.bodyShape.measurements().statureCm;
    ps.bodyShape.set({ pinHeight: false });
    const h2 = ps.bodyShape.measurements().statureCm;
    ps.bodyShape.reset();
    return { h0, h1, h2 };
  });
  assert.ok(Math.abs(pinCheck.h1 - pinCheck.h0) <= 0.15, `Pinned height drifted: ${pinCheck.h0} vs ${pinCheck.h1}`);
  assert.ok(pinCheck.h2 > pinCheck.h0 + 4, `Unpinned height should increase: ${pinCheck.h0} vs ${pinCheck.h2}`);
  console.log('  Pin-Height browser check PASS:', pinCheck);

  // Cycle presets & capture visual QA screenshots
  for (const presetId of ['athletic', 'lean', 'street-anime', 'petite', 'heavy']) {
    await page.click(`[data-body-preset="${presetId}"]`);
    await waitRender();
    await page.waitForTimeout(200);
    const info = await page.evaluate(() => {
      const ps = window.__poseStudio;
      const a = ps.analyze();
      return {
        preset: ps.bodyShape.matchPreset(),
        m: ps.bodyShape.measurements(),
        minY: a.minY,
        cloth: ps.garmentFit.stats,
        ao: ps.layerAO.stats,
      };
    });
    assert.equal(info.preset, presetId, `Preset ${presetId} did not match`);
    assert.ok(Math.abs(info.minY) < 0.03, `Preset ${presetId} should stay grounded near Y=0, got minY=${info.minY}`);
    console.log(`  Preset ${presetId}:`, JSON.stringify({ stature: info.m.statureCm, minY: info.minY, cloth: info.cloth.pushedVerts, solveMs: info.cloth.solveMs, ao: info.ao.shadedVerts }));
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `02-preset-${presetId}.png`) });
  }

  // Test garment swapping while deformed ('heavy' build + puffer-jacket + parachute-pants!)
  console.log('[4/4] Testing multi-proportion garment swap, extreme pose BVH push-out & Layer AO...');
  const swapRes = await page.evaluate(async () => {
    const ps = window.__poseStudio;
    ps.bodyShape.setPreset('heavy');
    await ps.wardrobe.setGarment('top', 'puffer-jacket');
    await ps.wardrobe.setGarment('bottom', 'parachute-pants');
    ps.garmentFit.update({ force: true });
    ps.layerAO.update({ force: true });
    return {
      sel: ps.wardrobe.selection,
      cloth: ps.garmentFit.stats,
      ao: ps.layerAO.stats,
    };
  });
  assert.equal(swapRes.sel.top, 'puffer-jacket');
  assert.equal(swapRes.sel.bottom, 'parachute-pants');
  assert.ok(swapRes.ao.shadedVerts > 0, 'Layer AO must remain active after swapping garments on heavy build');

  // Apply extreme crouched cross-arm pose on fitted long-sleeve + joggers to stress-test BVH fold-preserving push-out
  await page.evaluate(async () => {
    const ps = window.__poseStudio;
    ps.bodyShape.setPreset('heavy');
    await ps.wardrobe.setGarment('top', 'fitted-long');
    await ps.wardrobe.setGarment('bottom', 'joggers');
    // Anatomically valid deep crouch + deep elbow flexion (leftForearm -Y, rightForearm +Y!)
    ps.setJointEuler('leftThigh', [-95, 0, 14]);
    ps.setJointEuler('rightThigh', [-86, 0, -12]);
    ps.setJointEuler('leftShin', [126, 0, 0]);
    ps.setJointEuler('rightShin', [118, 0, 0]);
    ps.setJointEuler('leftUpperArm', [0, -64, -52]);
    ps.setJointEuler('leftForearm', [0, -128, 0]);
    ps.setJointEuler('rightUpperArm', [0, 62, 48]);
    ps.setJointEuler('rightForearm', [0, 124, 0]);
    ps.setJointEuler('spineLower', [24, 0, 0]);
    ps.groundNow(true);
    ps.fitView('q34');

    ps.garmentFit.setEnabled(false);
    ps.layerAO.update({ force: true });
  });
  await waitRender();
  await page.waitForTimeout(200);
  const clothOffPng = await page.screenshot(shotsDir ? { path: path.join(shotsDir, '03-extreme-clothfit-off.png') } : {});

  const onStats = await page.evaluate(() => {
    const ps = window.__poseStudio;
    ps.garmentFit.setEnabled(true);
    ps.layerAO.update({ force: true });
    return { cloth: ps.garmentFit.stats, ao: ps.layerAO.stats };
  });
  await waitRender();
  await page.waitForTimeout(200);
  const clothOnPng = await page.screenshot(shotsDir ? { path: path.join(shotsDir, '04-extreme-clothfit-on.png') } : {});
  console.log('  Extreme pose clothFit ON:', JSON.stringify(onStats));
  assert.equal(onStats.cloth.enabled, true);
  assert.ok(onStats.cloth.activeGarments >= 2, 'Expected top+bottom garments active');
  assert.ok(onStats.cloth.pushedVerts > 0, `Expected non-zero BVH push-out on extreme pose, got ${onStats.cloth.pushedVerts}`);
  assert.ok(onStats.cloth.maxPushMm <= 26.5, `Max push should be safely bounded <= 26.5mm, got ${onStats.cloth.maxPushMm}`);
  assert.ok(onStats.cloth.solveMs < 800, `Extreme pose solveMs should be < 800 ms, got ${onStats.cloth.solveMs} ms`);
  assert.ok(!clothOffPng.equals(clothOnPng), 'Toggling clothFit ON must visibly redraw the WebGL canvas!');

  // Test share-code roundtrip of bodyShape!
  const rt = await page.evaluate(async () => {
    const ps = window.__poseStudio;
    ps.bodyShape.setPreset('street-anime');
    const code = ps.exportCode();
    ps.bodyShape.reset();
    const afterReset = ps.bodyShape.identity;
    await ps.loadCode(code, { undoable: false });
    return { afterReset, restoredPreset: ps.bodyShape.matchPreset() };
  });
  assert.equal(rt.afterReset, true, 'Reset must restore identity');
  assert.equal(rt.restoredPreset, 'street-anime', 'Share code must restore bodyShape cleanly');
  console.log('  Share code roundtrip PASS:', rt);

  // Test Layer AO toggle comparison on default standing pose
  await page.evaluate(async () => {
    const ps = window.__poseStudio;
    ps.bodyShape.setPreset('athletic');
    for (const id of Object.keys(ps.bones)) {
      if (ps.bones[id]?.quaternion) ps.bones[id].quaternion.identity();
    }
    await ps.wardrobe.setGarment('top', 'puffer-jacket');
    await ps.wardrobe.setGarment('bottom', 'baggy-denim');
    ps.groundNow(true);
    ps.fitView('q34');
    ps.layerAO.setEnabled(false);
  });
  await waitRender();
  await page.waitForTimeout(200);
  const aoOffPng = await page.screenshot(shotsDir ? { path: path.join(shotsDir, '05-layer-ao-off.png') } : {});

  await page.evaluate(() => {
    const ps = window.__poseStudio;
    ps.layerAO.setEnabled(true);
  });
  await waitRender();
  await page.waitForTimeout(200);
  const aoOnPng = await page.screenshot(shotsDir ? { path: path.join(shotsDir, '06-layer-ao-on.png') } : {});
  assert.ok(!aoOffPng.equals(aoOnPng), 'Toggling layerAO ON must visibly redraw the WebGL canvas!');

  assert.equal(errors.length, 0, 'Unexpected browser errors:\n' + errors.join('\n'));
  console.log('ALL P0-1 & P0-3 TESTS PASSED!');
} finally {
  await browser.close();
  server.close();
}
