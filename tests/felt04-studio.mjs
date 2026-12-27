// Comprehensive acceptance test for Next 04 independent character integration
// in Pose Studio V4 (39 watertight shells, <300k triangle budget, 30 overlapping phalanges,
// 4 seam-fusing materials, workbench UI, kinematics, grounding, picking, scenes, sequences & CLI).
// Run with: node tests/felt04-studio.mjs

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import * as THREE from '../site/vendor/three.module.min.js';
import { createFelt04Kinematics, STUDIO_SEGMENT_SPECS, FELT04_MAT_IDS } from '../site/felt04-character.js';
import { palmOnlyForearmSlices, studioTrunkSlices, smoothKneeThighSlices, smoothKneeShinSlices, buildOverlappingPhalanges } from '../site/felt04-hands.js';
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
      : (s.field === 'trunk' ? studioTrunkSlices()
        : (s.field === 'thigh' ? smoothKneeThighSlices()
          : (s.field === 'knee' ? smoothKneeShinSlices() : segmentSlices(s.field))));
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
  // Verify periodic support-pinned 2-bone arm IK retargeting on Flare R2 keeps supporting
  // hands glued to y=0 (0.00 mm slide, zero double-support yank) and sweeping feet clear.
  const flareAnim = JSON.parse(readFileSync(path.resolve('site/anim/flare-arm8legs-v3r3.json'), 'utf8'));
  const nativeRest = new THREE.Vector3(0, 0.963329, 0.0082);
  const adapted = kin.adaptSupportAnimClip(flareAnim.frames, (v, out = new THREE.Vector3()) =>
    out.copy(v).sub(nativeRest).multiplyScalar(kin.rootScale).add(kin.pelvisRest), flareAnim.id);
  assert.equal(adapted?.length, flareAnim.count, 'Expected adapted clip for Flare R2');
  let minWristY = Infinity, maxWristY = -Infinity, minAnkleY = Infinity, maxSlide = 0;
  const lhTrack = [], rhTrack = [];
  const elbows = [[], []], ankles = [[], []];
  const hipTrack = [], shoulderTrack = [];
  const hipRoll = [], hipAxes = [], openings = [];
  let maxBend = 0, maxElbowStep = 0;
  for (let f = 0; f < flareAnim.count; f++) {
    const fr = flareAnim.frames[f];
    for (const [id, q] of Object.entries(fr.q)) if (proxyBones[id]) proxyBones[id].quaternion.fromArray(q).normalize();
    for (const [id, dq] of Object.entries(adapted[f].qDelta)) proxyBones[id].quaternion.multiply(dq).normalize();
    proxyBones.pelvis.position.copy(adapted[f].p);
    sync();
    const lh = rig.byName.leftHand.world.clone(), rh = rig.byName.rightHand.world.clone();
    const at = name => rig.byName[name].world.clone();
    hipTrack.push(at('leftThigh').lerp(at('rightThigh'), 0.5));
    shoulderTrack.push(at('leftUpperArm').lerp(at('rightUpperArm'), 0.5));
    for (const [i, side] of ['left', 'right'].entries()) {
      const elbow = at(side + 'Forearm');
      elbows[i].push(elbow);
      ankles[i].push(at(side + 'Foot'));
      if (!fr.lock[i]) continue;
      const upper = elbow.clone().sub(at(side + 'UpperArm'));
      const lower = at(side + 'Hand').sub(elbow);
      maxBend = Math.max(maxBend, THREE.MathUtils.radToDeg(upper.angleTo(lower)));
    }
    const hips = at('leftThigh').sub(at('rightThigh'));
    hipAxes.push(hips);
    openings.push(THREE.MathUtils.radToDeg(at('leftFoot').sub(at('leftThigh')).angleTo(at('rightFoot').sub(at('rightThigh')))));
    hipRoll.push(THREE.MathUtils.radToDeg(Math.atan2(hips.y, hips.x)));
    if (f === 0 || f === 65 || f === 73) {
      const shoulders = at('leftUpperArm').sub(at('rightUpperArm'));
      if (f !== 73) assert.ok(hips.angleTo(shoulders) < 2 * Math.PI / 180, 'Hip axis skew at frame ' + f);
      if (f === 65) {
        const spread = side => at(side + 'Foot').sub(at(side + 'Thigh')).angleTo(hips);
        assert.ok(Math.abs(spread('left') + spread('right') - Math.PI) < 4 * Math.PI / 180, 'Uneven opening at 65');
      } else {
        const centre = f === 0 ? (lh.x + rh.x) / 2 : hipTrack[f].x;
        for (const joint of ['Thigh', 'Shin', 'Foot']) {
          const l = at('left' + joint), r = at('right' + joint);
          r.x = 2 * centre - r.x;
          assert.ok(l.distanceTo(r) < 0.002, 'Asymmetric ' + joint + ' at ' + f);
        }
      }
    }
    lhTrack.push(lh); rhTrack.push(rh);
    if (fr.lock?.[0]) { minWristY = Math.min(minWristY, lh.y); maxWristY = Math.max(maxWristY, lh.y); }
    if (fr.lock?.[1]) { minWristY = Math.min(minWristY, rh.y); maxWristY = Math.max(maxWristY, rh.y); }
    minAnkleY = Math.min(minAnkleY, rig.byName.leftFoot.world.y, rig.byName.rightFoot.world.y);
  }
  for (let f = 0; f < flareAnim.count; f++) {
    const n = (f + 1) % flareAnim.count;
    for (const [i, track] of elbows.entries()) {
      if (flareAnim.frames[f].lock[i] && flareAnim.frames[n].lock[i]) {
        maxElbowStep = Math.max(maxElbowStep, track[f].distanceTo(track[n]) * 1000);
      }
    }
    if (flareAnim.frames[f].lock?.[0] && flareAnim.frames[n].lock?.[0]) maxSlide = Math.max(maxSlide, lhTrack[f].distanceTo(lhTrack[n]) * 1000);
    if (flareAnim.frames[f].lock?.[1] && flareAnim.frames[n].lock?.[1]) maxSlide = Math.max(maxSlide, rhTrack[f].distanceTo(rhTrack[n]) * 1000);
  }
  assert.ok(minWristY > 0.032 && maxWristY < 0.050, `Flare R2 locked wrist height drift: [${minWristY.toFixed(4)}, ${maxWristY.toFixed(4)}]`);
  assert.ok(maxSlide < 0.05, `Flare R2 locked hand slid ${maxSlide.toFixed(4)} mm/frame`);
  assert.ok(maxBend < 0.1, 'Locked elbow flexed ' + maxBend + ' degrees');
  assert.ok(maxElbowStep < 12, 'Support elbow jumped ' + maxElbowStep + ' mm/frame');
  // Check the whole loop including 161→0. High leg hangs while the low leg
  // sweeps through, and they have exchanged heights by mid front support.
  const [left, right] = ankles;
  const step = (track, f) => track[f].distanceTo(track[(f + 1) % track.length]);
  const arcs = ankles.map(track => track.reduce((sum, p, f) => {
    const prev = track[(f + track.length - 1) % track.length], next = track[(f + 1) % track.length];
    const acceleration = prev.clone().add(next).addScaledVector(p, -2).length();
    assert.ok(acceleration < 0.018, 'Sweep discontinuity at ' + f);
    return sum + step(track, f);
  }, 0));
  // R2 has distinct recovery and attack arcs. Check each against the original
  // Next 04 path (8.22 / 8.03 m), without imposing equal travel on the feet.
  assert.ok(arcs.every((m, i) => Math.abs(m / [8.22, 8.03][i] - 1) < 0.05), 'Changed sweep length: ' + arcs);
  for (const [f, high, low] of [[41, left, right], [121, right, left]]) {
    assert.ok(high[f].y > 1.35 && low[f].y < 0.25, 'Lost side kick at ' + f);
    assert.ok(step(low, f) > 0.04 && step(high, f) < step(low, f) / 3, 'Lost low-leg lead at ' + f);
  }
  // The low right ankle reaches out before dropping into the front sweep.
  // Check the visible arc separately from the continuous motion in depth.
  const reachOut = right[32].clone().sub(right[28]);
  assert.ok(reachOut.x > 0.08 && reachOut.y > 0.025 && reachOut.y < 0.05, 'Lost low right leg reach');
  assert.ok(right[32].y - right[38].y > 0.035, 'Right ankle floats across the turn');
  for (let f = 27; f < 41; f++) {
    assert.ok(right[f + 1].z > right[f].z + 0.05, 'Interrupted forward sweep at ' + f);
  }
  assert.ok(step(right, 47) > step(right, 41) * 1.07, 'Lost acceleration after frame 41');
  // The hips roll through level at 73, continuing into double support at 74.
  // Holding the hips square to the shoulders here would flatten the sweep.
  assert.ok(Math.abs(hipRoll[73]) < 0.1, 'Missed level front split');
  for (let f = 68; f < 80; f++) {
    const turn = hipRoll[f] - hipRoll[f + 1];
    assert.ok(turn > 1 && turn < 4, 'Hip roll paused or jumped at ' + f);
  }
  // Original front transfer: shoulder +129 mm, hip -39 mm laterally and
  // -62 mm in depth. The descending ankle travels 1.445 m across these frames.
  const hipTravel = hipTrack[89].clone().sub(hipTrack[74]);
  assert.ok(Math.abs(hipTravel.x + 0.039) < 0.01 && Math.abs(hipTravel.z + 0.062) < 0.008, 'Lost hip orbit');
  assert.ok(Math.abs(shoulderTrack[89].x - shoulderTrack[74].x - 0.129) < 0.01, 'Lost shoulder transfer');
  let sweepDistance = 0;
  for (let f = 74; f < 89; f++) {
    sweepDistance += step(left, f);
    assert.ok(left[f + 1].y < left[f].y && right[f + 1].y > right[f].y, 'Leg reversal at ' + f);
  }
  assert.ok(Math.abs(sweepDistance - 1.445) < 0.06, 'Front sweep length: ' + sweepDistance);
  assert.ok(right[81].y - left[81].y > 0.65, 'Legs must keep sweeping through front support');
  assert.ok(left[90].x > 0 && left[91].x < 0, 'Low leg missed the R2 centre crossing');
  // When rising out of left support, speed in depth alone can hide a stalled
  // silhouette. The low leg should pass behind the hips before peak hip rise
  // and visibly sweep inward and up while the other leg hangs.
  const rise = hipTrack.map((p, f) => p.y - hipTrack[(f + 161) % 162].y);
  const peak = rise.indexOf(Math.max(...rise.slice(110, 131)), 110);
  assert.ok(peak >= 119 && peak <= 124, 'Changed timing of hip rise');
  assert.ok(left[peak - 2].z < hipTrack[peak - 2].z, 'Low leg trails the rising pelvis');
  const through = left[124].clone().sub(left[118]);
  assert.ok(through.x > 0.085 && through.y > 0.045, 'Low leg stalls in front view');
  for (let f = 115; f < 128; f++) {
    assert.ok(left[f + 1].z < left[f].z && left[f + 1].y > left[f].y, 'Interrupted return sweep at ' + f);
  }
  // The straddle should still be opening as the low leg rises past frame 132.
  assert.ok(openings[136] - openings[128] > 10, 'Return straddle opens too early');
  assert.ok(left[138].y - left[130].y > 0.03, 'Return sweep flattens around 132');
  for (let f = 128; f < 145; f++) {
    assert.ok(left[f + 1].y > left[f].y, 'Low leg drops during return at ' + f);
  }
  // The pelvis passes through level at zero, even with both palms planted.
  for (let f = -6; f < 6; f++) {
    const i = (hipAxes.length + f) % hipAxes.length, n = (i + 1) % hipAxes.length;
    const turn = THREE.MathUtils.radToDeg(hipAxes[i].angleTo(hipAxes[n]));
    assert.ok(turn > 1.6 && turn < 2.4 && hipRoll[n] > hipRoll[i], 'Interrupted rear hip roll at ' + i);
  }
  for (const track of ankles) {
    const entry = track[0].clone().sub(track[161]), exit = track[1].clone().sub(track[0]);
    assert.ok(entry.length() > 0.05 && exit.length() > 0.05 && entry.angleTo(exit) < 0.15, 'Pause or reversal across frame zero');
  }
  console.log('  R2 max support elbow step (mm):', maxElbowStep.toFixed(2), '46→47:', (elbows[1][46].distanceTo(elbows[1][47]) * 1000).toFixed(2));
  assert.ok(minAnkleY > 0.070, `Flare R2 sweeping ankle too close to floor: ${minAnkleY.toFixed(4)}m`);
  console.log(`  OK: 39 watertight parts (${totalTris} tris), <0.05mm alignment, fingers open=${lOpen.toFixed(1)}mm / fist=${lFist.toFixed(1)}mm, Flare R2 slide=${maxSlide.toFixed(3)}mm wrist=[${(minWristY*1000).toFixed(1)},${(maxWristY*1000).toFixed(1)}]mm ankle>=${(minAnkleY*1000).toFixed(1)}mm`);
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
  assert.equal(feltUi.caps.hair, false);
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
    document.querySelector('#nxVrmInfo [data-felt-shoe-style="aj1-low"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    document.querySelector('#nxVrmInfo [data-felt-shoe-color="unc"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    const aj1State = {
      shoes: s.character.feltShoes,
      style: s.character.feltShoeStyle,
      color: s.character.feltShoeColor,
    };
    document.querySelector('#nxVrmInfo [data-felt-shoe-style="puma-suede"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    document.querySelector('#nxVrmInfo [data-felt-shoe-color="crimson-white"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    const pumaState = {
      shoes: s.character.feltShoes,
      style: s.character.feltShoeStyle,
      color: s.character.feltShoeColor,
    };
    document.querySelector('#nxVrmInfo [data-felt-shoes="off"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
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
    document.querySelector('#nxVrmInfo [data-felt-hair="buzz"]')?.click();
    document.querySelector('#nxVrmInfo [data-felt-hair-color="#593b2c"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    const hairState = { style: s.character.feltHair, color: s.character.feltHairColor };
    document.querySelector('#nxVrmInfo [data-felt-hair="none"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    document.querySelector('#nxVrmInfo [data-felt-suit="bare"]')?.click();
    await new Promise(r => requestAnimationFrame(r));
    return { onState, toggled, aj1State, pumaState, mixState, exprState, hairState, bareSuit: s.character.feltSuit, bareTop: s.character.feltTop, bareBottom: s.character.feltBottom };
  });
  assert.equal(appCheck.onState.suit, 'bruce-lee');
  assert.equal(appCheck.onState.shoes, true);
  assert.equal(appCheck.onState.face, 'bead');
  assert.ok(appCheck.onState.hud.includes('李小龙'), `Unexpected HUD suit badge: ${appCheck.onState.hud}`);
  assert.equal(appCheck.toggled.shoes, false);
  assert.equal(appCheck.toggled.face, 'none');
  assert.equal(appCheck.aj1State.shoes, true);
  assert.equal(appCheck.aj1State.style, 'aj1-low');
  assert.equal(appCheck.aj1State.color, 'unc');
  assert.equal(appCheck.pumaState.shoes, true);
  assert.equal(appCheck.pumaState.style, 'puma-suede');
  assert.equal(appCheck.pumaState.color, 'crimson-white');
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
  assert.equal(appCheck.hairState.style, 'buzz');
  assert.equal(appCheck.hairState.color, '#593b2c');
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

  // 2C. Flare R2 Next 04 keyframe lifecycle: purge stale pre-v2 keys & pre-canon draft,
  //     canonical round-trip across reload, canonical saveKey (no baked arm/pelvis offset),
  //     and delete/clear + replay never regenerating the blue diamond.
  await page.evaluate(() => {
    localStorage.setItem('next:ps-keys-flare-arm8legs-front-r2-v3r3', JSON.stringify({
      k: { 58: { q: { pelvis: [0, 0, 0.25, 0.9682] }, p: [0, 0.65, 0] } },
      R: 8, G: 24, t: Date.now() - 10000,
    }));
    localStorage.setItem('next:next03:ps4-active-char', JSON.stringify({ kind: 'felt04', id: 'felt04', name: 'Next 04 · 零接缝毛毡' }));
  });
  await page.goto(baseUrl + '?studio=next&anim=flare-arm8legs&mobile=0', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.character?.current?.kind === 'felt04', null, { timeout: 45000 });
  // Inject a pre-canon felt04 draft from the live exported code (missing canon:1) & reload to verify purge
  const staleCheck = await page.evaluate(() => {
    const s = window.__poseStudio;
    const marksAfterPurge = document.querySelectorAll('#kfMarks i').length;
    const rawKey = localStorage.getItem('next:ps-keys-flare-arm8legs-front-r2-v3r3');
    // Seed a legacy pre-canon felt04 draft (without canon:1)
    localStorage.setItem('next:next03:ps4-draft', JSON.stringify({
      code: s.exportCode(), base: 'flare-arm8legs', charRef: { kind: 'felt04', id: 'felt04', name: 'Next 04' }, dirty: false, t: Date.now(),
    }));
    return { marksAfterPurge, rawKey };
  });
  assert.equal(staleCheck.marksAfterPurge, 0, 'Pre-v2 corrupted Flare R2 keys must be purged on load');
  assert.equal(staleCheck.rawKey, null, 'Pre-v2 Flare R2 key store entry should be removed');

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.character?.current?.kind === 'felt04', null, { timeout: 45000 });
  const kfLifecycle = await page.evaluate(async () => {
    const s = window.__poseStudio;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const marksAfterDraftPurge = document.querySelectorAll('#kfMarks i').length;
    // Play & pause cleanly: must NOT auto-create any keyframe
    document.getElementById('tlPlay').click();
    await wait(260);
    document.getElementById('tlPlay').click();
    await wait(60);
    const marksAfterPlayClean = document.querySelectorAll('#kfMarks i').length;

    // Scrub to frame 58 with NO edits, wait for canonical draft auto-save
    const sl = document.getElementById('tlSlider');
    sl.value = '58';
    sl.dispatchEvent(new Event('input', { bubbles: true }));
    sl.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(850);
    const savedDraft = JSON.parse(localStorage.getItem('next:next03:ps4-draft') || 'null');
    return { marksAfterDraftPurge, marksAfterPlayClean, draftCanon: savedDraft?.canon, draftAnimId: savedDraft?.animId };
  });
  assert.equal(kfLifecycle.marksAfterDraftPurge, 0, 'Pre-canon felt04 draft must not spawn keyframes');
  assert.equal(kfLifecycle.marksAfterPlayClean, 0, 'Clean playback must not spawn phantom keyframes');
  assert.equal(kfLifecycle.draftCanon, 1, 'New drafts must be tagged canon: 1');
  assert.equal(kfLifecycle.draftAnimId, 'flare-arm8legs-front-r2');

  // Reload with canonical unedited frame-58 draft -> play -> STILL 0 keyframes!
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio?.character?.current?.kind === 'felt04', null, { timeout: 45000 });
  const roundTripKf = await page.evaluate(async () => {
    const s = window.__poseStudio;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const frameAfterReload = Number(document.getElementById('tlSlider').value);
    const editInfoAfterReload = document.getElementById('editInfo')?.textContent;
    const movedAfterReload = s.agent.inspect().moved;
    document.getElementById('tlPlay').click();
    await wait(240);
    document.getElementById('tlPlay').click();
    await wait(60);
    const marksAfterReloadPlay = document.querySelectorAll('#kfMarks i').length;

    // Intentionally edit ONLY head on frame 58, save keyframe, verify ONLY head stored (no arm/pelvis offset!)
    const sl = document.getElementById('tlSlider');
    sl.value = '58';
    sl.dispatchEvent(new Event('input', { bubbles: true }));
    sl.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(40);
    s.bones.head.rotation.y += 0.45;
    document.getElementById('kfSave').click();
    await wait(60);
    const marksAfterSave = document.querySelectorAll('#kfMarks i').length;
    const storedAfterSave = JSON.parse(localStorage.getItem('next:ps-keys-flare-arm8legs-front-r2-v3r3') || 'null');

    // Delete via #kfDel + confirm dialog -> click Play -> MUST STAY 0!
    document.getElementById('kfDel').click();
    await wait(40);
    [...document.querySelectorAll('#modalBtns button')].find(b => b.textContent.includes('删除'))?.click();
    await wait(60);
    const marksAfterDel = document.querySelectorAll('#kfMarks i').length;
    const editInfoAfterDel = document.getElementById('editInfo')?.textContent;
    const movedAfterDel = s.agent.inspect().moved;
    document.getElementById('tlPlay').click();
    await wait(240);
    document.getElementById('tlPlay').click();
    await wait(60);
    const marksAfterDelPlay = document.querySelectorAll('#kfMarks i').length;

    // Re-create on frame 58, clear via #kfClear -> click Play -> MUST STAY 0!
    sl.value = '58';
    sl.dispatchEvent(new Event('input', { bubbles: true }));
    sl.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(40);
    s.bones.head.rotation.y += 0.45;
    document.getElementById('kfSave').click();
    await wait(60);
    document.getElementById('kfClear').click();
    await wait(40);
    [...document.querySelectorAll('#modalBtns button')].find(b => b.textContent.includes('清空'))?.click();
    await wait(60);
    document.getElementById('tlPlay').click();
    await wait(240);
    document.getElementById('tlPlay').click();
    await wait(60);
    const marksAfterClearPlay = document.querySelectorAll('#kfMarks i').length;

    return {
      frameAfterReload, editInfoAfterReload, movedAfterReload, marksAfterReloadPlay,
      marksAfterSave, storedV: storedAfterSave?.v,
      savedQKeys: Object.keys(storedAfterSave?.k?.['58']?.q || {}),
      savedHasP: !!storedAfterSave?.k?.['58']?.p,
      marksAfterDel, editInfoAfterDel, movedAfterDel, marksAfterDelPlay, marksAfterClearPlay,
    };
  });
  assert.equal(roundTripKf.frameAfterReload, 58, `Canonical draft should restore frame 58, got ${roundTripKf.frameAfterReload}`);
  assert.equal(roundTripKf.editInfoAfterReload, '和底版一样', `Unedited canonical Next 04 draft must not drift: ${roundTripKf.editInfoAfterReload}`);
  assert.deepEqual(roundTripKf.movedAfterReload, [], `Unedited canonical Next 04 draft must have 0 moved joints, got ${roundTripKf.movedAfterReload}`);
  assert.equal(roundTripKf.marksAfterReloadPlay, 0, 'Playing after canonical draft reload must NOT spawn a keyframe');
  assert.equal(roundTripKf.marksAfterSave, 1, 'Manual saveKey must create 1 keyframe');
  assert.equal(roundTripKf.storedV, 2, 'Stored Flare R2 keys must carry v: 2');
  assert.deepEqual(roundTripKf.savedQKeys, ['head'], `Next 04 saveKey must store ONLY edited joints (head), got ${roundTripKf.savedQKeys}`);
  assert.equal(roundTripKf.savedHasP, false, 'Next 04 saveKey must NOT bake adaptSupportAnimClip pelvis lift into keyframe');
  assert.equal(roundTripKf.marksAfterDel, 0, 'delKey must clear the keyframe marker');
  assert.equal(roundTripKf.editInfoAfterDel, '和底版一样', `delKey must revert live bones: ${roundTripKf.editInfoAfterDel}`);
  assert.deepEqual(roundTripKf.movedAfterDel, [], `delKey must leave 0 moved joints, got ${roundTripKf.movedAfterDel}`);
  assert.equal(roundTripKf.marksAfterDelPlay, 0, 'Playing after delKey must NEVER regenerate the deleted keyframe');
  assert.equal(roundTripKf.marksAfterClearPlay, 0, 'Playing after kfClear must NEVER regenerate cleared keyframes');

  assert.equal(pageErrors.length, 0, `Page errors detected:\n${pageErrors.join('\n')}`);
  console.log(`  OK: UI switch, gpuPick (${picked.join(',')}), grounding, felt-stage, transparent, cached switch (${Math.round(roundTrip.cachedMs)}ms), direct ?char=felt04, Flare R2 keyframe lifecycle`);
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
assert.ok(schemaRes.schema.feltBottoms.some(s => s.startsWith('compression(')), 'schema should advertise compression shorts');
assert.ok(Array.isArray(schemaRes.schema.feltShoeStyles) && schemaRes.schema.feltShoeStyles.length === 4, 'schema should advertise 4 feltShoeStyles');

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
  '--felt-shoe-style', 'puma-suede', '--felt-shoe-color', 'crimson-white',
  '--felt-hair', 'buzz', '--felt-hair-color', '#593b2c',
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
assert.equal(animRes.look.feltShoes, true);
assert.equal(animRes.look.feltShoeStyle, 'puma-suede');
assert.equal(animRes.look.feltShoeColor, 'crimson-white');
assert.equal(animRes.look.feltHair, 'buzz');
assert.equal(animRes.look.feltHairColor, '#593b2c');
assert.equal(animRes.look.feltFace, 'bead');
assert.equal(animRes.look.face.preset, 'laugh');
assert.equal(animRes.look.face.eye, 'happy');
assert.equal(animRes.look.face.mouth, 'grin');
assert.ok(existsSync(flipStrip));

console.log('ALL NEXT 04 STUDIO + CLI ACCEPTANCE TESTS PASSED! Outputs saved to:', OUT_DIR);
