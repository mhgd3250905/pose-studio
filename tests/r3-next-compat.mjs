// node tests/r3-next-compat.mjs [site]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browser, serve } from './harness.mjs';

const legacy = readFileSync(new URL('./fixtures/kaige-airchair-a-01.txt', import.meta.url), 'utf8').trim();
const server = await serve(process.argv[2] || 'site', Number(process.env.PORT || 0));
const chromium = await browser();
const pads = ['leftHand', 'rightHand', 'leftToe', 'rightToe'];
const casual = { top: 'tank', bottom: 'shorts', footwear: 'none' };
const street = { top: 'box-tee', bottom: 'barrel-pants', footwear: 'low-sneakers' };

async function check(body, filename) {
  const page = await chromium.newPage({ viewport: { width: 1060, height: 720 } });
  const errors = [], bodies = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (/\/model\/(wardrobe\/body[^/]*|coach-[^/]+)\.glb$/.test(path)) bodies.push([path, response.status()]);
  });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/?clean=1&body=${body}&anim=base-tpose`);
    await page.waitForFunction(() => window.__poseStudio?.ready || document.querySelector('#loading')?.textContent.startsWith('模型加载失败'),
      null, { timeout: 120000 });
    assert.deepEqual(bodies, [[`/model/wardrobe/${filename}`, 200]], `${body}: wrong model or fallback`);
    const result = await page.evaluate(async ({ legacy, street, casual, filename }) => {
      const s = window.__poseStudio;
      if (!s?.ready || s.wardrobeError || !s.wardrobe) throw new Error(s?.wardrobeError || 'Wardrobe unavailable');
      if (s.wardrobe.catalog.body !== filename) throw new Error('Wardrobe body mismatch');
      const ids = s.mob.JOINTS.map(j => j.id);
      const root = s.bones.pelvis.parent;
      const pose = () => {
        window.__jointFix.update();
        root.updateMatrixWorld(true);
        return { q: s.getState().q, world: ids.map(id => s.wp(id)), hands: s.handShapes.pose, face: s.face.matchPreset() };
      };
      const look = () => {
        const garments = new Set(), hair = new Set(), skeletons = new Set();
        let hand;
        root.traverse(m => {
          if (m.visible && m.userData.hairStyle) hair.add(m.userData.hairStyle);
          if (!m.isSkinnedMesh || !m.visible || m.userData.__outline) return;
          skeletons.add(m.skeleton);
          if (m.userData.wardrobe) {
            const { id, fit, slot } = m.userData.wardrobe;
            garments.add(id);
            if (filename === 'body-next2.glb') {
              if (fit !== 'next2') throw new Error('Missing Next 02 cut: ' + id);
              if (slot !== 'footwear' && m.material.side !== s.mob.THREE.DoubleSide) throw new Error('Missing lining: ' + id);
            } else if (slot !== 'footwear' && filename === 'body-next.glb') {
              if (fit !== 'next') throw new Error('Missing Next cut: ' + id);
              if (m.material.side !== s.mob.THREE.DoubleSide) throw new Error('Missing inner fabric: ' + id);
            } else if (fit) throw new Error('Next garment leaked to ' + filename);
          }
          if (m.morphTargetDictionary?.leftHandFist != null) hand = m;
        });
        if (skeletons.size !== 1 || !hand) throw new Error('Expected one shared skeleton and hand morphs');
        const face = s.bones.head.children.find(g => g.name === 'comic-face');
        return { clothes: [...garments].sort(), hair: [...hair], bones: hand.skeleton.bones.map(b => b.name),
          face: face.children.filter(g => g.visible).map(g => g.name).sort(),
          morphs: ['leftHandFist', 'rightHandSupport'].map(k => hand.morphTargetInfluences[hand.morphTargetDictionary[k]]) };
      };
      const rest = pose(), initial = look();
      await s.agent.applySpec({ base: 'base-tpose', pose: { leftThigh: [-55, 0, 0], leftShin: [110, 0, 0],
        leftToe: [-45, 0, 0], rightToe: [-30, 0, 0] }, hands: { left: 'fist', right: 'support' },
        look: { face: 'wink', hair: { style: 'mid' } } });
      s.support.setEnabled(true);
      const bent = pose(), pins = s.support.saved().anchors, code = s.exportCode();
      await s.agent.patchSpec({ look: { wardrobe: street } });
      const dressed = look(), after = pose(), residuals = s.support.residuals();
      s.support.setEnabled(false);
      await s.agent.patchSpec({ look: { wardrobe: casual, hair: { style: 'spiky' } } });
      await s.loadCode(legacy);
      const old = pose(), original = look(), oldCode = s.exportCode();
      await s.loadCode(code);
      const restored = pose();
      await s.loadCode(oldCode);
      return { ids, rest, initial, bent, pins, dressed, after, residuals, old, original, restored,
        oldRestored: pose(), v5: s.v5Pose().rig.joints };
    }, { legacy, street, casual, filename });
    const { ids, initial, bent, pins, dressed, after, residuals, old, original, restored, oldRestored, v5 } = result;
    assert.equal(ids.length, 22);
    assert.deepEqual(ids.slice(-2), pads.slice(-2));
    assert.deepEqual(v5, ids.slice(0, 20));
    assert.equal(initial.bones.length, 56);
    assert.deepEqual(dressed.bones, initial.bones);
    assert.deepEqual(dressed.clothes, Object.values(street).sort());
    assert.deepEqual(original.clothes, ['shorts', 'tank']);
    assert.deepEqual(dressed.hair, ['mid']);
    assert.deepEqual(original.hair, ['spiky']);
    assert.ok(dressed.face.includes('eye-wink') && original.face.includes('eye-dot'));
    assert.deepEqual(dressed.morphs, [1, 1]);
    assert.deepEqual(original.morphs, [0, 0]);
    assert.deepEqual(bent.hands, { left: 'fist', right: 'support' });
    assert.deepEqual(after, bent, 'Changing clothes moved the body');
    assert.deepEqual(pins.map(a => a.id), pads);
    assert.deepEqual(residuals.map(a => a.id), pads);
    assert.ok(residuals.every(e => e.metres < 0.0002), 'Changing clothes moved a support');
    assert.deepEqual(restored.hands, bent.hands);
    assert.equal(restored.face, 'wink');
    assert.ok(Math.abs(old.q.pelvis[0] + 0.2732) < 0.0002, 'Legacy PS1 did not load');
    for (const id of pads.slice(-2)) {
      assert.deepEqual(old.q[id], [0, 0, 0, 1]);
      assert.ok(Math.abs(bent.q[id][0]) > 0.2);
    }
    for (const [a, b] of [[old, oldRestored], [bent, restored]]) {
      for (const id of ids) assert.ok(a.q[id].every((x, i) => Math.abs(x - b.q[id][i]) < 0.0002), `PS1: ${id}`);
    }
    assert.deepEqual(errors, []);
    console.log('PASS', body, filename, 'wardrobe, hair, comic face, hand shapes, toe hinges, support pads and PS1');
    return result;
  } finally {
    await page.close();
  }
}

try {
  const baseline = await check('v6j', 'body.glb');
  const candidate = await check('next', 'body-next.glb');
  assert.deepEqual(candidate, baseline, 'Candidate changed r3 pose, world positions, supports or appearance controls');
  const next2 = await check('next2', 'body-next2.glb');
  assert.deepEqual(next2, baseline, 'Next 02 changed pose, supports or appearance controls');
  console.log('PASS matching 56 bones, 22 joint transforms, 4 support pads and V5 joint order');
} finally {
  await chromium.close();
  server.close();
}
