// node tests/agent-sequence.mjs [site]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browser, open, serve } from './harness.mjs';

const webster = JSON.parse(readFileSync(new URL('../skills/pose-studio/references/webster-flip.json', import.meta.url), 'utf8'));
const server = await serve(process.argv[2] || 'site', 0);
let b;
try {
  b = await browser();
  const { p, errs } = await open(b, `http://127.0.0.1:${server.address().port}/?studio=next&anim=bboy-stand&clean=1`);
  const load = seq => p.evaluate(seq => window.__poseStudio.agent.loadSequence(seq), seq);
  const sample = (start, count) => p.evaluate(([i, n]) => window.__poseStudio.agent.sampleSequenceFrames(i, n), [start, count]);
  assert.equal(await p.evaluate(() => window.__poseStudio.wardrobe.catalog.body), 'body-next3.glb');
  await assert.rejects(sample(0, 1), /尚未加载动作序列/);
  await assert.rejects(load({ keyframes: [{ t: 0 }, { t: 0 }] }), /keyframes\[1\]\.t/);
  await assert.rejects(load({ keyframes: [{}], holdEndFrames: 1.5 }), /holdEndFrames/);
  await assert.rejects(load({ keyframes: [{}, { face: 'invalid' }] }), /keyframes\[1\].*face/);

  const flip = await load(webster);
  assert.deepEqual([flip.totalFrames, flip.keyframeCount], [57, 8]);
  assert.deepEqual(flip.camera, webster.camera.state);
  for (const k of flip.keyframes) {
    if (webster.keyframes[k.index].ground) assert.ok(Math.abs(k.minY_cm) < 0.1, k.label);
    assert.equal(k.romOverCount, 0, k.label);
  }
  const shot = await p.evaluate(() => {
    const { width, height, dataUrl } = window.__poseStudio.agent.renderSequenceFrame(0);
    return [width, height, dataUrl.startsWith('data:image/png;base64,')];
  });
  assert.deepEqual(shot, [800, 450, true]);

  const globalSpec = {
    camera: { orbit: [9, -4], pan: [0.025, 0.01], zoom: 0.94 },
    look: { art: 'cel', scene: 'stage', bodyShape:{preset:'petite',headSize:-12},
      wardrobe: { look: 'flow-warmup' }, hair: { style: 'buzz' }, face: 'effort' },
  };
  const initial = await p.evaluate(spec => window.__poseStudio.agent.applySpec(spec), globalSpec);
  const meta = await load({
    ...globalSpec, duration: 0.5, fps: 8, holdStartFrames: 1, holdEndFrames: 2,
    keyframes: [
      { ground: true, ik: { scapula03: -0.6 }, hands: { left: 'fist' }, face: 'wink' },
      { ground: true, scapula03: 0.6, pose: { leftShin: 55, rightShin: 65 }, pelvisOffsetDelta: [0.1, 0, 0], look: { face: { eye: 'focus' } } },
      { ground: true, arcY: 0.1, base: 'base-apose' },
    ],
  });
  assert.deepEqual(meta.camera, initial.camera, 'relative camera controls ran twice');
  assert.deepEqual(meta.look, initial.look);
  assert.deepEqual([meta.motionFrames, meta.totalFrames], [5, 8]);
  const rows = await p.evaluate(async () => {
    const a = window.__poseStudio.agent, opts = { ratio: '3:4', theme: 'court', art: 'cel-anime' };
    const out = [], images = [];
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 3]) {
      const { dataUrl, t, width, height } = a.renderSequenceFrame(i, opts);
      const { look, hands, camera, analysis, base, pelvisOffset } = a.inspect();
      images.push(dataUrl);
      out.push({ t, width, height, look, hands, camera, base, pelvisOffset, y: analysis.minY_cm,
        glide: window.__poseStudio.mob.scapulaValue(), sameAs: images.indexOf(dataUrl) });
    }
    const before = a.inspect().shareCode;
    const strip = a.renderSequenceStrip({ ...opts, cols: 3 });
    if (a.inspect().shareCode !== before) throw Error('Making a strip changed the sampled pose');
    // Compare the actual middle cell to a scaled export, avoiding the labels and border.
    const pixels = async (src, cell) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 330; c.height = 440;
      const g = c.getContext('2d');
      if (cell) g.drawImage(img, -362, -64);
      else g.drawImage(img, 0, 0, 330, 440);
      return new Uint32Array(g.getImageData(2, 40, 326, 398).data.buffer);
    };
    const cell = await pixels(strip.dataUrl, true), frame = await pixels(images[3], false);
    return { out, size: [strip.width, strip.height], colors: new Set(cell).size,
      matching: cell.filter((v, i) => v === frame[i]).length / cell.length };
  });
  assert.deepEqual(rows.size, [1054, 590]);
  assert.ok(rows.colors > 32 && rows.matching > 0.99, `strip pixel match ${rows.matching}, colors ${rows.colors}`);
  const frames = rows.out;
  assert.deepEqual(frames.map(f => f.t), [0, 0, 0.125, 0.25, 0.375, 0.5, 0.5, 0.5, 0.25]);
  assert.deepEqual(frames.map(f => f.sameAs), [0, 0, 2, 3, 4, 5, 5, 5, 3]);
  assert.deepEqual(frames.map(f => f.glide), [-0.6, -0.6, 0, 0.6, 0.3, 0, 0, 0, 0.6]);
  for (const [i, f] of frames.entries()) {
    assert.deepEqual([f.width, f.height], [600, 800]);
    assert.deepEqual(f.camera, initial.camera);
    assert.deepEqual(f.look.wardrobe, initial.look.wardrobe);
    assert.deepEqual(f.look.hair, initial.look.hair);
    assert.deepEqual(f.look.bodyShape, initial.look.bodyShape);
    assert.equal(f.look.bodyShape.headSize, -12);
    assert.ok(Math.abs(f.y - (i === 4 ? 10 : 0)) < 0.1, `frame ${i} lowest point ${f.y} cm`);
  }
  assert.equal(frames[0].base, 'bboy-stand');
  assert.equal(frames[5].base, 'base-apose');
  assert.equal(frames[0].hands.left, 'fist');
  assert.equal(frames[3].hands.left, 'open');
  assert.equal(frames[0].look.face.preset, 'wink');
  assert.deepEqual(frames[3].look.face, { ...initial.look.face, eye: 'focus', preset: null });
  assert.deepEqual(frames[5].look.face, initial.look.face);
  assert.ok(Math.abs(frames[3].pelvisOffset[0] - initial.pelvisOffset[0] - 0.1) < 0.001);

  // Deliberately use a nonzero start and a retimed clip. One third of a second
  // cannot be recovered exactly from the renderer's three-decimal time label.
  const tracked = await load({
    duration: 0.375, fps: 8, holdStartFrames: 1, holdEndFrames: 2, rom: { on: false },
    cameraTrack: { follow: 'pelvis', orbit: 70, keys: [{ t: 2, p: [0, 0.2, 4] }, { t: 3, p: [0, 0.5, 3] }] },
    keyframes: [
      { t: 2, ground: true, hands: { left: 'fist' } },
      { t: 3, pelvisOffset: [0.2, 0.4, 0.1], pose: { pelvis: [15, 25, 0], leftShin: -40 }, face: 'wink' },
    ],
  });
  assert.equal(tracked.totalFrames, 7);
  for (const [i, n] of [[-1, 1], [0.5, 1], [0, 0], [1, 1.5], [6, 2], [7, 1]]) {
    await assert.rejects(sample(i, n), /start|count/);
  }
  const readback = await p.evaluate(() => {
    const s = window.__poseStudio, a = s.agent;
    const ids = a.describe().joints.map(j => j.id);
    const map = fn => Object.fromEntries(ids.map(id => [id, fn(id)]));
    a.sampleTime(2.417);
    const before = a.inspect().shareCode;
    const sampled = a.sampleSequenceFrames(0, 7);
    const after = a.inspect().shareCode;
    const rendered = sampled.map(({ frame }) => {
      const { t, camera } = a.renderSequenceFrame(frame, { mode: 'view', w: 256, h: 144 });
      const { minY, contacts } = s.analyze();
      return { t, camera, minY, contacts, romOverCount: s.rom.over().length,
        positions: map(s.wp), rotations: map(id => s.bones[id].quaternion.toArray()), worldRotations: map(s.wq) };
    });
    return { before, after, sampled, rendered };
  });
  assert.equal(readback.after, readback.before, 'frame readback changed the current pose or camera');
  assert.deepEqual(readback.sampled.map(row => row.t), [2, 2, 2 + 1/3, 2 + 2/3, 3, 3, 3]);
  assert.notDeepEqual(readback.sampled[0].camera, readback.sampled[6].camera);
  assert.ok(readback.sampled[0].contacts.length && readback.sampled[6].romOverCount > 0);
  for (const [i, { frame, t, surfaceMm, ...values }] of readback.sampled.entries()) {
    assert.equal(frame, i);
    assert.equal(Math.min(...Object.values(surfaceMm)), values.minY * 1000);
    assert.deepEqual({ ...values, minY:Math.round(values.minY*1e4)/1e4, t: +t.toFixed(3) }, readback.rendered[i]);
  }
  assert.deepEqual(await sample(2, 2), readback.sampled.slice(2, 4));
  await load({ duration: 16, fps: 8, keyframes: [{}] });
  await assert.rejects(sample(0, 129), /count/);

  // Compare the shared sample pass with the workbench's independent limb inspector.
  await load({
    base: 'bboy-stand', look: { character: 'felt04', feltMaterial: 'soft-wax' },
    duration: 0.375, fps: 8, rom: { on: false },
    keyframes: [
      { t: 0, ground: true, pose: { leftFoot: 30, rightFoot: -20 } },
      { t: 0.25, base: 'bboy-handstand', ground: true },
      // The upper arm is on the floor while the shoulder is only in the 25 mm contact band.
      { t: 0.375, base: 'base-tpose', ground: true,
        pose: { pelvis: [0, 0, 105], rightUpperArm: [0, 0, 100], rightScapula: [0, 0, 15], rightForearm: [0, 0, 0] } },
    ],
  });
  const surfaces = await p.evaluate(() => {
    const s = window.__poseStudio, a = s.agent;
    const ids = ['leftHand', 'rightHand', 'leftFoot', 'rightFoot', 'leftToe', 'rightToe'];
    const rows = a.sampleSequenceFrames(0, 4);
    return rows.map(({ t, minY, surfaceMm, contacts }) => {
      a.sampleTime(t);
      const expected = Object.fromEntries(ids.map(id => [id, 1000 * s.groundContact.inspectLimb(id, { sync: true }).minY]));
      return { minY, surfaceMm, contacts, expected };
    });
  });
  for (const { minY, surfaceMm, contacts, expected } of surfaces) {
    assert.equal(Math.min(...Object.values(surfaceMm)), minY * 1000);
    for (const [id, height] of Object.entries(expected)) assert.equal(surfaceMm[id], height, id);
    for (const id of ['leftShoulder', 'rightShoulder', 'leftUpperArm', 'rightUpperArm', 'leftForearm', 'rightForearm', 'head']) {
      assert.ok(Number.isFinite(surfaceMm[id]), id);
    }
    assert.equal(contacts.includes('右肩'), surfaceMm.rightShoulder < 25);
    assert.ok(!Object.hasOwn(surfaceMm, 'spineUpper'), '04 has no independent upper spine surface');
  }
  assert.ok(surfaces[0].surfaceMm.leftFoot < 1 && surfaces[2].surfaceMm.leftHand < 1);
  assert.ok(surfaces[3].contacts.includes('右肩') && surfaces[3].surfaceMm.rightShoulder > 15);
  assert.ok(Math.abs(surfaces[3].surfaceMm.rightUpperArm) < 1);
  assert.deepEqual(errs, []);
  console.log('PASS Next 03/04 Agent sequence, surface heights, grounding, camera, expression, seeking, holds and portrait strip');
} finally {
  await b?.close();
  server.close();
}
