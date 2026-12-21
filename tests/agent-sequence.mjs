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
  assert.equal(await p.evaluate(() => window.__poseStudio.wardrobe.catalog.body), 'body-next3.glb');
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
  assert.deepEqual(errs, []);
  console.log('PASS Next 03 Agent sequence, grounding, camera, expression, seeking, holds and portrait strip');
} finally {
  await b?.close();
  server.close();
}
