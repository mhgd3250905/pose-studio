// Comprehensive acceptance test for Next 04 (R89) independent character integration
// in Pose Studio V4 (workbench UI, kinematics, grounding, picking, scenes, sequences, and CLI).
// Run with: node tests/felt04-studio.mjs

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import * as THREE from '../site/vendor/three.module.min.js';
import { createFelt04Kinematics, STUDIO_SEGMENT_SPECS } from '../site/felt04-character.js';
import { sampleSurface, oppositeGeometry } from '../site/felt04/mannequin.js';
import { segmentSlices } from '../site/felt04/mannequin-field.js';
import { serve } from './harness.mjs';
import { chromium } from 'playwright';

const OUT_DIR = path.resolve('out/felt04-studio');
mkdirSync(OUT_DIR, { recursive: true });

function saveDataUrl(fp, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/png;base64,(.+)$/);
  assert.ok(m, `Invalid PNG dataUrl for ${fp}`);
  writeFileSync(fp, Buffer.from(m[1], 'base64'));
}

// ============================================================================
// 1. Pure Node checks: watertightness, exact kinematics, and symmetric fingers
// ============================================================================
console.log('[1/4] Checking adaptive mesh watertightness & exact T-pose kinematics...');
{
  const forms = [];
  for (const s of STUDIO_SEGMENT_SPECS) {
    const g = sampleSurface(segmentSlices(s.field), s.part, s.bounds, s.step, s.mirror);
    forms.push(g);
    if (!s.mirror) forms.push(oppositeGeometry(g));
  }
  assert.equal(forms.length, 9);
  for (const g of forms) {
    const p = g.attributes.position, idx = g.index.array, edges = new Map();
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i], b = idx[i + (i % 3 === 2 ? -2 : 1)];
      const k = p.count * Math.min(a, b) + Math.max(a, b);
      edges.set(k, (edges.get(k) || 0) + (a < b ? 1 : -1));
    }
    for (const v of edges.values()) assert.equal(v, 0, 'Unpaired or flipped edge');
    assert.equal(p.count - edges.size + idx.length / 3, 2, 'Euler characteristic must be 2');
  }

  const kin = createFelt04Kinematics();
  const { proxyBones, rig, sync, applyHands } = kin;
  const MAP = {
    pelvis: 'pelvis', spineLower: 'waist', torso: 'chest', neck: 'neck', head: 'head',
    leftScapula: 'leftCollar', leftUpperArm: 'leftUpperArm', leftForearm: 'leftForearm', leftHand: 'leftHand',
    rightScapula: 'rightCollar', rightUpperArm: 'rightUpperArm', rightForearm: 'rightForearm', rightHand: 'rightHand',
    leftThigh: 'leftThigh', leftShin: 'leftShin', leftFoot: 'leftFoot', leftToe: 'leftToe',
    rightThigh: 'rightThigh', rightShin: 'rightShin', rightFoot: 'rightFoot', rightToe: 'rightToe',
  };
  const checkAlign = label => {
    sync();
    const v = new THREE.Vector3();
    for (const [sid, fid] of Object.entries(MAP)) {
      proxyBones[sid].getWorldPosition(v);
      const errMm = v.distanceTo(rig.byName[fid].world) * 1000;
      assert.ok(errMm < 0.05, `${label}: joint ${sid} drifted ${errMm.toFixed(4)} mm`);
    }
  };
  checkAlign('T-Pose');
  // Deep squat + asymmetric arms + inverted pelvis twist
  proxyBones.pelvis.position.set(0.18, 0.52, -0.11);
  proxyBones.pelvis.quaternion.setFromEuler(new THREE.Euler(0.35, -0.7, 2.5, 'XYZ'));
  proxyBones.spineLower.quaternion.setFromEuler(new THREE.Euler(0.25, 0.2, -0.15, 'XYZ'));
  proxyBones.spineUpper.quaternion.setFromEuler(new THREE.Euler(0.18, 0.15, 0.1, 'XYZ'));
  proxyBones.torso.quaternion.setFromEuler(new THREE.Euler(0.12, -0.25, 0.18, 'XYZ'));
  proxyBones.leftUpperArm.quaternion.setFromEuler(new THREE.Euler(0.3, -0.6, -1.1, 'XYZ'));
  proxyBones.leftForearm.quaternion.setFromEuler(new THREE.Euler(0.2, -1.6, 0, 'XYZ'));
  proxyBones.rightUpperArm.quaternion.setFromEuler(new THREE.Euler(0.2, 0.5, 1.3, 'XYZ'));
  proxyBones.rightForearm.quaternion.setFromEuler(new THREE.Euler(-0.1, 1.4, 0, 'XYZ'));
  proxyBones.leftThigh.quaternion.setFromEuler(new THREE.Euler(-1.7, 0.15, 0.25, 'XYZ'));
  proxyBones.leftShin.quaternion.setFromEuler(new THREE.Euler(2.3, 0, 0, 'XYZ'));
  checkAlign('ExtremeInvertedPose');

  // Symmetric fist vs open finger curling
  for (const b of Object.values(proxyBones)) b.quaternion.identity();
  proxyBones.pelvis.position.copy(kin.pelvisRest);
  sync();
  applyHands({ left: 'fist', right: 'fist' });
  const lFist = rig.byName.leftDigit12.world.distanceTo(rig.byName.leftHand.world) * 1000;
  const rFist = rig.byName.rightDigit12.world.distanceTo(rig.byName.rightHand.world) * 1000;
  assert.ok(Math.abs(lFist - rFist) < 1.0, `Fist asymmetry: L=${lFist} R=${rFist}`);
  applyHands({ left: 'open', right: 'open' });
  const lOpen = rig.byName.leftDigit12.world.distanceTo(rig.byName.leftHand.world) * 1000;
  const rOpen = rig.byName.rightDigit12.world.distanceTo(rig.byName.rightHand.world) * 1000;
  assert.ok(lOpen - lFist > 40, `Expected strong curl delta, got open=${lOpen} fist=${lFist}`);
  assert.ok(Math.abs(lOpen - rOpen) < 1.0, `Open asymmetry: L=${lOpen} R=${rOpen}`);
  console.log(`  OK: 9 watertight parts, <0.05mm alignment, fingers open=${lOpen.toFixed(1)}mm / fist=${lFist.toFixed(1)}mm`);
}

// ============================================================================
// 2 & 3. Browser V4 Workbench UI, Picking, Grounding, Scenes, Sequences & URL
// ============================================================================
console.log('[2/4] Launching V4 Workbench in headless Chromium...');
const server = await serve('site', 0);
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
const chromePath = process.env.CHROMIUM_PATH || (process.platform === 'win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
const browser = await chromium.launch({
  headless: true,
  ...(chromePath ? { executablePath: chromePath } : {}),
  args: process.platform === 'win32'
    ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e?.stack || e)));
  page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });

  // 2A. Boot normal V4 -> verify Next 03 default & Next 04 button in Character Picker
  await page.goto(baseUrl + '?studio=next&mobile=0', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready && document.querySelector('#nxCharList [data-char-id="felt04"]'), null, { timeout: 45000 });

  const initialState = await page.evaluate(() => ({
    kind: window.__poseStudio.character.current.kind,
    hasFeltCard: !!document.querySelector('#nxCharList [data-char-id="felt04"]'),
  }));
  assert.equal(initialState.kind, 'native');
  assert.equal(initialState.hasFeltCard, true);

  // Click Next 04 character card in UI
  await page.click('#nxCharList [data-char-id="felt04"]');
  await page.waitForFunction(() => window.__poseStudio.character.isFelt04, null, { timeout: 30000 });

  const feltUi = await page.evaluate(() => {
    const s = window.__poseStudio;
    const info = s.character.current;
    return {
      kind: info.kind,
      id: info.id,
      hasThumb: typeof info.thumb === 'string' && info.thumb.startsWith('data:image/'),
      caps: info.caps,
      tabsHidden: document.getElementById('nxTabs')?.hidden,
      vrmInfoVisible: !document.getElementById('nxVrmInfo')?.hidden,
      versionText: document.getElementById('nxVersion')?.textContent,
      handAvailable: s.handShapes.available,
    };
  });
  assert.equal(feltUi.kind, 'felt04');
  assert.equal(feltUi.hasThumb, true);
  assert.equal(feltUi.caps.wardrobe, false);
  assert.equal(feltUi.caps.artStyles, false);
  assert.equal(feltUi.caps.fingers, true);
  assert.equal(feltUi.caps.forefoot.leftToe, true);
  assert.equal(feltUi.tabsHidden, true);
  assert.equal(feltUi.vrmInfoVisible, true);
  assert.equal(feltUi.handAvailable, true);

  // GPU picking check on Next 04 (center of viewport should hit torso/pelvis/chest)
  const picked = await page.evaluate(() => {
    const s = window.__poseStudio;
    s.fitView('front');
    s.mocapHost.renderFrameNow();
    const r = document.querySelector('canvas').getBoundingClientRect();
    const hits = new Set();
    for (const fy of [0.22, 0.35, 0.45, 0.55, 0.72]) {
      const id = s.gpuPick(r.left + r.width * 0.5, r.top + r.height * fy);
      if (id) hits.add(id);
    }
    return [...hits];
  });
  assert.ok(picked.length >= 2, `Expected gpuPick to hit multiple Next 04 joints, got: ${picked}`);

  // Standing + felt-stage render
  const standRes = await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.agent.applySpec({
      base: 'bboy-stand',
      ground: true,
      look: { character: 'felt04', scene: 'felt-stage' },
      camera: { view: 'q34' },
    });
    const ana = s.analyze();
    const img = s.agent.render({ mode: 'photo', theme: 'felt-stage', ratio: '3:4', frame: false, keepCam: false });
    return { ana, img };
  });
  assert.ok(Math.abs(standRes.ana.minY) < 0.015, `Standing minY drift: ${standRes.ana.minY}`);
  saveDataUrl(path.join(OUT_DIR, 'stand-felt-stage.png'), standRes.img.dataUrl);

  // Deep squat side profile on felt-stage (checking R89 hip tuck & thigh fill!)
  const squatRes = await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.agent.applySpec({
      base: 'base-tpose',
      pose: {
        spineLower: [21, 0, 0], torso: [9, 0, 0], neck: [-21, 0, 0],
        leftThigh: [-104, 0, 17], rightThigh: [-104, 0, -17],
        leftShin: [144, 0, 0], rightShin: [144, 0, 0],
        leftFoot: [-40, -5, 4], rightFoot: [-40, 5, -4],
        leftUpperArm: [0, -90, -20], rightUpperArm: [0, 90, 20],
        leftForearm: [0, -14, 0], rightForearm: [0, 14, 0],
      },
      ground: true,
      look: { character: 'felt04', scene: 'felt-stage' },
      camera: { view: 'right' },
    });
    const ana = s.analyze();
    const img = s.agent.render({ mode: 'photo', theme: 'felt-stage', ratio: '3:4', frame: false, keepCam: false });
    return { ana, img };
  });
  assert.ok(Math.abs(squatRes.ana.minY) < 0.015, `Squat minY drift: ${squatRes.ana.minY}`);
  saveDataUrl(path.join(OUT_DIR, 'squat-side.png'), squatRes.img.dataUrl);

  // Inverted handstand + transparent cutout (testing upper-body grounding & alpha export!)
  const hsRes = await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.agent.applySpec({
      base: 'bboy-handstand',
      hands: { left: 'support', right: 'support' },
      ground: true,
      look: { character: 'felt04', scene: 'felt-stage' },
      camera: { view: 'q34' },
    });
    const ana = s.analyze();
    const img = s.agent.render({ mode: 'photo', theme: 'transparent', ratio: '3:4', frame: false, keepCam: false });
    return { ana, img };
  });
  assert.ok(Math.abs(hsRes.ana.minY) < 0.02, `Handstand minY drift: ${hsRes.ana.minY}`);
  saveDataUrl(path.join(OUT_DIR, 'handstand-transparent.png'), hsRes.img.dataUrl);

  // Switch back to Next 03 -> verify wardrobe & outline restored -> switch back to Next 04 (cached instant!)
  const roundTrip = await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.character.switchToNative({ silent: true });
    const nativeKind = s.character.current.kind;
    const nativeCaps = s.character.caps;
    const t0 = performance.now();
    await s.character.activateFelt04({ silent: true });
    const cachedMs = performance.now() - t0;
    return { nativeKind, nativeCaps, cachedMs, backKind: s.character.current.kind };
  });
  assert.equal(roundTrip.nativeKind, 'native');
  assert.equal(roundTrip.nativeCaps.wardrobe, true);
  assert.equal(roundTrip.nativeCaps.artStyles, true);
  assert.equal(roundTrip.backKind, 'felt04');
  assert.ok(roundTrip.cachedMs < 400, `Cached Next 04 switch too slow: ${roundTrip.cachedMs.toFixed(0)}ms`);

  // 2B. Direct URL boot ?studio=next&char=felt04
  await page.goto(baseUrl + '?studio=next&char=felt04&clean=1&mobile=0', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 45000 });
  const directKind = await page.evaluate(() => window.__poseStudio.character.current.kind);
  assert.equal(directKind, 'felt04', 'Direct ?char=felt04 URL should boot into Next 04');

  assert.equal(pageErrors.length, 0, `Page errors detected:\n${pageErrors.join('\n')}`);
  console.log(`  OK: UI switch, gpuPick (${picked.join(',')}), grounding, felt-stage, transparent, cached switch (${Math.round(roundTrip.cachedMs)}ms), direct ?char=felt04`);
} finally {
  await browser.close();
  server.close();
}

// ============================================================================
// 4. End-to-End CLI Tests: schema, apply (--char felt04), animate (--char felt04)
// ============================================================================
console.log('[3/4] Running end-to-end CLI tests (--char felt04)...');
function runCli(args) {
  const r = spawnSync(process.execPath, ['tools/pose-cli.mjs', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, `CLI failed (${r.status}):\nSTDOUT: ${r.stdout}\nSTDERR: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const schemaRes = runCli(['schema', '--section', 'summary', '--no-daemon']);
assert.ok(schemaRes.ok);
assert.ok(Array.isArray(schemaRes.schema.characters) && schemaRes.schema.characters.some(c => c.startsWith('felt04')), 'schema should advertise felt04');

const airOut = path.join(OUT_DIR, 'cli-airchair.png');
const airInspect = path.join(OUT_DIR, 'cli-airchair-inspect.png');
const airSpec = path.join(OUT_DIR, 'cli-airchair.json');
const airCode = path.join(OUT_DIR, 'cli-airchair.txt');
const applyRes = runCli([
  'apply', '--recipe', 'stage-airchair', '--char', 'felt04', '--theme', 'felt-stage', '--ground', '--no-daemon',
  '--out', airOut, '--inspect', airInspect, '--spec-out', airSpec, '--code-out', airCode,
]);
assert.equal(applyRes.ok, true);
assert.equal(applyRes.look.character, 'felt04');
assert.ok(applyRes.webUrl.includes('char=felt04'), `Expected char=felt04 in webUrl: ${applyRes.webUrl}`);
assert.ok(existsSync(airOut) && existsSync(airInspect) && existsSync(airSpec) && existsSync(airCode));
const savedSpec = JSON.parse(readFileSync(airSpec, 'utf8'));
assert.equal(savedSpec.look.character, 'felt04');

// Round-trip code-file restore onto felt04 automatically (without passing --char!)
const rtOut = path.join(OUT_DIR, 'cli-roundtrip.png');
const rtRes = runCli(['apply', '--code-file', airCode, '--no-daemon', '--out', rtOut]);
assert.equal(rtRes.ok, true);
assert.equal(rtRes.look.character, 'felt04');
assert.ok(existsSync(rtOut));

console.log('[4/4] Running CLI animate (--char felt04 on webster-flip sequence)...');
const flipStrip = path.join(OUT_DIR, 'cli-flip-strip.png');
const animRes = runCli([
  'animate', 'skills/pose-studio/references/webster-flip.json',
  '--char', 'felt04', '--theme', 'felt-stage', '--no-daemon',
  '--strip', flipStrip,
]);
assert.equal(animRes.ok, true);
assert.equal(animRes.look.character, 'felt04');
assert.ok(existsSync(flipStrip));

console.log('ALL NEXT 04 STUDIO + CLI ACCEPTANCE TESTS PASSED! Outputs saved to:', OUT_DIR);
