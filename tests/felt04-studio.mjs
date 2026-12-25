// Comprehensive acceptance test for Next 04 (R91) independent character integration
// in Pose Studio V4 (39 watertight shells, lightweight ~230k mesh, 30 overlapping phalanges,
// 4 seam-fusing materials, workbench UI, kinematics, grounding, picking, scenes, sequences & CLI).
// Run with: node tests/felt04-studio.mjs

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import * as THREE from '../site/vendor/three.module.min.js';
import { createFelt04Kinematics, STUDIO_SEGMENT_SPECS, FELT04_MAT_IDS } from '../site/felt04-character.js';
import { palmOnlyForearmSlices, smoothKneeThighSlices, smoothKneeShinSlices, buildOverlappingPhalanges } from '../site/felt04-hands.js';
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
// 1. Pure Node checks: 39 watertight shells, lightweight budget, kinematics & fingers
// ============================================================================
console.log('[1/4] Checking 39-part watertight mesh, poly budget & exact T-pose kinematics...');
{
  const forms = [];
  for (const s of STUDIO_SEGMENT_SPECS) {
    const slices = s.palmOnly
      ? palmOnlyForearmSlices()
      : (s.field === 'thigh' ? smoothKneeThighSlices() : (s.field === 'knee' ? smoothKneeShinSlices() : segmentSlices(s.field)));
    const g = sampleSurface(slices, s.part, s.bounds, s.step, s.mirror);
    forms.push(g);
    if (!s.mirror) forms.push(oppositeGeometry(g));
  }
  const phalanges = buildOverlappingPhalanges();
  assert.equal(phalanges.length, 30, 'Expected 30 overlapping phalanges (15 left + 15 right)');
  for (const pg of phalanges) forms.push(pg);
  assert.equal(forms.length, 39, 'Expected 39 watertight parts (9 body + 30 phalanges)');

  let totalTris = 0;
  for (const g of forms) {
    const p = g.attributes.position, idx = g.index.array, edges = new Map();
    let vol6 = 0;
    totalTris += idx.length / 3;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const bx = p.getX(b), by = p.getY(b), bz = p.getZ(b);
      const cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c);
      vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = p.count * Math.min(u, v) + Math.max(u, v);
        edges.set(k, (edges.get(k) || 0) + (u < v ? 1 : -1));
      }
    }
    for (const v of edges.values()) assert.equal(v, 0, 'Unpaired or flipped edge');
    assert.equal(p.count - edges.size + idx.length / 3, 2, 'Euler characteristic must be 2');
    assert.ok(vol6 > 0, 'Mesh must have positive outward signed volume');
  }
  assert.ok(totalTris < 300000, `Lightweight mesh budget exceeded: ${totalTris} tris`);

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
  // Ensure open fingers stay flat (no distal upward hyper-extension on ring/pinky!)
  for (let k = 0; k < 4; k++) {
    const chain = rig.sides[1].digits[k];
    const seg1 = chain[2].world.clone().sub(chain[1].world).normalize();
    assert.ok(seg1.y < 0.05 && seg1.y > -0.25, `Open digit ${k} distal segment bent abnormally: y=${seg1.y}`);
  }
  console.log(`  OK: 39 watertight parts (${totalTris} tris), <0.05mm alignment, fingers open=${lOpen.toFixed(1)}mm / fist=${lFist.toFixed(1)}mm`);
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
      visibleTabs: [...document.querySelectorAll('#nxTabs button')].filter(b => !b.hidden).map(b => b.dataset.part),
      vrmInfoVisible: !document.getElementById('nxVrmInfo')?.hidden,
      versionText: document.getElementById('nxVersion')?.textContent,
      handAvailable: s.handShapes.available,
      partCount: info.boneSummary?.partCount,
      triangleCount: info.boneSummary?.triangleCount,
      feltMatBtns: document.querySelectorAll('#nxVrmInfo [data-felt-mat]').length,
      hudArtText: document.querySelector('#nxMedia [data-jump="art"] span')?.textContent,
    };
  });
  assert.equal(feltUi.kind, 'felt04');
  assert.equal(feltUi.hasThumb, true);
  assert.equal(feltUi.caps.wardrobe, false);
  assert.equal(feltUi.caps.artStyles, false);
  assert.equal(feltUi.caps.feltMaterials, true);
  assert.equal(feltUi.caps.face, true);
  assert.equal(feltUi.caps.fingers, true);
  assert.equal(feltUi.caps.forefoot.leftToe, true);
  assert.equal(feltUi.tabsHidden, false);
  assert.deepEqual(feltUi.visibleTabs, ['wear', 'face']);
  assert.equal(feltUi.vrmInfoVisible, true);
  assert.equal(feltUi.handAvailable, true);
  assert.equal(feltUi.partCount, 39);
  assert.ok(feltUi.triangleCount > 150000 && feltUi.triangleCount < 300000, `Unexpected tri count: ${feltUi.triangleCount}`);
  assert.equal(feltUi.feltMatBtns, FELT04_MAT_IDS.length);
  assert.ok(feltUi.hudArtText?.includes('手工毛毡'), `Unexpected HUD art badge: ${feltUi.hudArtText}`);

  // Switch across all 4 seam-fusing materials via UI & verify 0-strand toggle + HUD update
  const matCheck = await page.evaluate(async () => {
    const s = window.__poseStudio;
    let rootScene = s.bones.pelvis;
    while (rootScene?.parent) rootScene = rootScene.parent;
    const res = {};
    for (const id of ['flocked-suede', 'sculpt-clay', 'soft-wax', 'wool-felt']) {
      document.querySelector(`#nxVrmInfo [data-felt-mat="${id}"]`)?.click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      let vis = 0, total = 0;
      rootScene?.traverse?.(o => { if (o.userData?.feltPile) { total++; if (o.visible) vis++; } });
      res[id] = {
        active: s.character.feltMaterial,
        hud: document.querySelector('#nxMedia [data-jump="art"] span')?.textContent,
        vis, total,
      };
    }
    return res;
  });
  assert.equal(matCheck['flocked-suede'].vis, 0);
  assert.equal(matCheck['sculpt-clay'].vis, 0);
  assert.equal(matCheck['soft-wax'].vis, 0);
  assert.equal(matCheck['wool-felt'].vis, 39);
  assert.ok(matCheck['flocked-suede'].hud.includes('麂皮植绒'));
  assert.ok(matCheck['sculpt-clay'].hud.includes('素烧陶泥'));
  assert.ok(matCheck['soft-wax'].hud.includes('柔雾软蜡'));

  // Next 04 Appearance controls: Bruce Lee tight suit + external 3D sneakers + minimalist bead face
  const appCheck = await page.evaluate(async () => {
    const s = window.__poseStudio;
    document.querySelector('#nxVrmInfo [data-felt-suit="bruce-lee"]')?.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const onState = {
      suit: s.character.feltSuit,
      shoes: s.character.feltShoes,
      face: s.character.feltFace,
      hud: document.querySelector('#nxMedia [data-jump="art"] span')?.textContent,
    };
    document.querySelector('#nxVrmInfo [data-felt-shoes]')?.click();
    document.querySelector('#nxVrmInfo [data-felt-face]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    const toggled = {
      suit: s.character.feltSuit,
      shoes: s.character.feltShoes,
      face: s.character.feltFace,
    };
    document.querySelector('#nxVrmInfo [data-felt-preset="short-set"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    document.querySelector('#nxVrmInfo [data-felt-top="long-sleeve"]')?.click();
    document.querySelector('#nxVrmInfo [data-felt-top-color="#c2483c"]')?.click();
    document.querySelector('#nxVrmInfo [data-felt-bottom-color="#2f598a"]')?.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const mixState = {
      suit: s.character.feltSuit,
      top: s.character.feltTop,
      bottom: s.character.feltBottom,
      topColor: s.character.feltTopColor,
      bottomColor: s.character.feltBottomColor,
      hud: document.querySelector('#nxMedia [data-jump="art"] span')?.textContent,
    };
    document.querySelector('#nxVrmInfo [data-char-action="face"]')?.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    document.querySelector('[data-shelf="face"] [data-kind="face"][data-id="laugh"]')?.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const exprState = {
      tabs: [...document.querySelectorAll('#nxTabs button')].filter(b => !b.hidden).map(b => b.dataset.part),
      feltFace: s.character.feltFace,
      faceExpr: s.face.expr,
    };
    document.querySelector('#nxTabs [data-part="wear"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    document.querySelector('#nxVrmInfo [data-felt-suit="bare"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    return { onState, toggled, mixState, exprState, bareSuit: s.character.feltSuit, bareTop: s.character.feltTop, bareBottom: s.character.feltBottom };
  });
  assert.equal(appCheck.onState.suit, 'bruce-lee');
  assert.equal(appCheck.onState.shoes, true);
  assert.equal(appCheck.onState.face, 'bead');
  assert.ok(appCheck.onState.hud.includes('李小龙'), `Unexpected HUD suit badge: ${appCheck.onState.hud}`);
  assert.equal(appCheck.toggled.shoes, false);
  assert.equal(appCheck.toggled.face, 'none');
  assert.equal(appCheck.mixState.suit, 'bare');
  assert.equal(appCheck.mixState.top, 'long-sleeve');
  assert.equal(appCheck.mixState.bottom, 'shorts');
  assert.equal(appCheck.mixState.topColor, '#c2483c');
  assert.equal(appCheck.mixState.bottomColor, '#2f598a');
  assert.ok(appCheck.mixState.hud.includes('长袖+短裤'), `Unexpected mix HUD badge: ${appCheck.mixState.hud}`);
  assert.deepEqual(appCheck.exprState.tabs, ['wear', 'face']);
  assert.equal(appCheck.exprState.feltFace, 'bead');
  assert.equal(appCheck.exprState.faceExpr.eye, 'happy');
  assert.equal(appCheck.exprState.faceExpr.mouth, 'grin');
  assert.equal(appCheck.bareSuit, 'bare');
  assert.equal(appCheck.bareTop, 'none');
  assert.equal(appCheck.bareBottom, 'none');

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

  // Interactive finger focus editor check on Next 04 (15 clickable knuckle dots + drag curl + exit)
  const fingerFocusRes = await page.evaluate(async () => {
    const s = window.__poseStudio;
    await s.agent.applySpec({ base: 'bboy-stand', look: { character: 'felt04', scene: 'none' }, hands: { left: 'open', right: 'open' }, ground: true });
    document.querySelector('#nxRail [data-area="pose"]')?.click();
    s.select('leftHand');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const entry = document.getElementById('editFingers');
    if (!entry || entry.hidden) return { ok: false, reason: 'editFingers hidden' };
    entry.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const visDots = [...document.querySelectorAll('.finger-focus button[data-finger]')].filter(d => !d.hidden).length;
    const active = document.getElementById('stage')?.classList.contains('finger-editing');
    const panelOpen = !document.getElementById('fingerPanel')?.hidden;
    document.getElementById('fingerBack')?.click();
    await new Promise(r => requestAnimationFrame(r));
    const exited = !document.getElementById('stage')?.classList.contains('finger-editing') && document.getElementById('fingerPanel')?.hidden;
    return { ok: true, visDots, active, panelOpen, exited };
  });
  assert.equal(fingerFocusRes.ok, true, fingerFocusRes.reason);
  assert.equal(fingerFocusRes.active, true, 'Next 04 should enter stage.finger-editing');
  assert.equal(fingerFocusRes.panelOpen, true, 'Next 04 should open fingerPanel');
  assert.equal(fingerFocusRes.visDots, 15, `Expected 15 visible knuckle dots on Next 04, got ${fingerFocusRes.visDots}`);
  assert.equal(fingerFocusRes.exited, true, 'fingerBack should exit finger focus cleanly');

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

  // 2B. Direct URL boot ?studio=next&char=felt04&feltMat=sculpt-clay
  await page.goto(baseUrl + '?studio=next&char=felt04&feltMat=sculpt-clay&clean=1&mobile=0', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 45000 });
  const directBoot = await page.evaluate(() => ({
    kind: window.__poseStudio.character.current.kind,
    feltMaterial: window.__poseStudio.character.feltMaterial,
  }));
  assert.equal(directBoot.kind, 'felt04', 'Direct ?char=felt04 URL should boot into Next 04');
  assert.equal(directBoot.feltMaterial, 'sculpt-clay', 'Direct ?feltMat=sculpt-clay URL should restore material');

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
assert.ok(Array.isArray(schemaRes.schema.feltMaterials) && schemaRes.schema.feltMaterials.length === 4, 'schema should advertise 4 feltMaterials');
assert.ok(Array.isArray(schemaRes.schema.feltSuits) && schemaRes.schema.feltSuits.some(s => s.startsWith('bruce-lee')), 'schema should advertise bruce-lee feltSuit');
assert.ok(Array.isArray(schemaRes.schema.feltTops) && schemaRes.schema.feltTops.some(s => s.startsWith('short-sleeve')) && schemaRes.schema.feltTops.some(s => s.startsWith('long-sleeve')), 'schema should advertise feltTops');
assert.ok(Array.isArray(schemaRes.schema.feltBottoms) && schemaRes.schema.feltBottoms.some(s => s.startsWith('shorts')) && schemaRes.schema.feltBottoms.some(s => s.startsWith('long-pants')), 'schema should advertise feltBottoms');

const airOut = path.join(OUT_DIR, 'cli-airchair.png');
const airInspect = path.join(OUT_DIR, 'cli-airchair-inspect.png');
const airSpec = path.join(OUT_DIR, 'cli-airchair.json');
const airCode = path.join(OUT_DIR, 'cli-airchair.txt');
const applyRes = runCli([
  'apply', '--recipe', 'stage-airchair', '--char', 'felt04', '--felt-mat', 'flocked-suede', '--felt-suit', 'bruce-lee', '--theme', 'felt-stage', '--ground', '--no-daemon',
  '--out', airOut, '--inspect', airInspect, '--spec-out', airSpec, '--code-out', airCode,
]);
assert.equal(applyRes.ok, true);
assert.equal(applyRes.look.character, 'felt04');
assert.equal(applyRes.look.feltMaterial, 'flocked-suede');
assert.equal(applyRes.look.feltSuit, 'bruce-lee');
assert.equal(applyRes.look.feltShoes, true);
assert.equal(applyRes.look.feltFace, 'bead');
assert.ok(applyRes.webUrl.includes('char=felt04') && applyRes.webUrl.includes('feltMat=flocked-suede') && applyRes.webUrl.includes('feltSuit=bruce-lee'), `Expected felt04 params in webUrl: ${applyRes.webUrl}`);
assert.ok(existsSync(airOut) && existsSync(airInspect) && existsSync(airSpec) && existsSync(airCode));
const savedSpec = JSON.parse(readFileSync(airSpec, 'utf8'));
assert.equal(savedSpec.look.character, 'felt04');
assert.equal(savedSpec.look.feltMaterial, 'flocked-suede');
assert.equal(savedSpec.look.feltSuit, 'bruce-lee');

// Round-trip code-file restore onto felt04 + flocked-suede + bruce-lee automatically!
const rtOut = path.join(OUT_DIR, 'cli-roundtrip.png');
const rtRes = runCli(['apply', '--code-file', airCode, '--no-daemon', '--out', rtOut]);
assert.equal(rtRes.ok, true);
assert.equal(rtRes.look.character, 'felt04');
assert.equal(rtRes.look.feltMaterial, 'flocked-suede');
assert.equal(rtRes.look.feltSuit, 'bruce-lee');
assert.equal(rtRes.look.feltShoes, true);
assert.equal(rtRes.look.feltFace, 'bead');
assert.ok(existsSync(rtOut));

console.log('[4/4] Running CLI animate (--char felt04 solid mix-and-match apparel + --face on webster-flip sequence)...');
const flipStrip = path.join(OUT_DIR, 'cli-flip-strip.png');
const animRes = runCli([
  'animate', 'skills/pose-studio/references/webster-flip.json',
  '--char', 'felt04', '--felt-top', 'short-sleeve', '--felt-bottom', 'shorts',
  '--felt-top-color', '#c2483c', '--felt-bottom-color', '#282e38',
  '--face', 'laugh',
  '--theme', 'felt-stage', '--no-daemon',
  '--strip', flipStrip,
]);
assert.equal(animRes.ok, true);
assert.equal(animRes.look.character, 'felt04');
assert.equal(animRes.look.feltTop, 'short-sleeve');
assert.equal(animRes.look.feltBottom, 'shorts');
assert.equal(animRes.look.feltTopColor, '#c2483c');
assert.equal(animRes.look.feltBottomColor, '#282e38');
assert.equal(animRes.look.feltFace, 'bead');
assert.equal(animRes.look.face.preset, 'laugh');
assert.equal(animRes.look.face.eye, 'happy');
assert.equal(animRes.look.face.mouth, 'grin');
assert.ok(existsSync(flipStrip));

console.log('ALL NEXT 04 STUDIO + CLI ACCEPTANCE TESTS PASSED! Outputs saved to:', OUT_DIR);
