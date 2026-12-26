import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, cleanWorld } from '../online/view-style.mjs';
import { NEXT3_LOOKS } from '../site/wardrobe-palettes.js';
import { HAIR_STYLE_IDS } from '../site/hair-catalog.js';
import flight from '../examples/city-swing/flight.json' with { type: 'json' };
import run from '../examples/portal-run/pen.json' with { type: 'json' };

// The editor expands presets before exporting the playback snapshot.
function resolved(look) {
  const { top, bottom, footwear } = NEXT3_LOOKS.find(x => x.id === look.wardrobe.look);
  return {
    art: look.art, scene: look.scene ?? 'dancehall',
    hair: { ...look.hair, cap: 'red' },
    wardrobe: { top, bottom, footwear, colors: look.wardrobe.colors },
    face: look.face === 'cool' ? { eye:'focus', mouth:'smirk', brow:'angry' } : look.face,
  };
}

test('resolved example looks retain only visual fields', () => {
  for (const source of [flight, run]) {
    const expected = resolved(source.look);
    const input = structuredClone(expected);
    for (const obj of [input, input.face, input.hair, input.wardrobe, input.wardrobe.colors]) {
      obj.note = 'private';
      obj.url = 'https://example.invalid/';
    }
    assert.deepEqual(cleanLook(input), expected);
  }
  const input = resolved(flight.look);
  for (const style of HAIR_STYLE_IDS) {
    input.hair = { style, color:'black', cap:'#123abc' };
    assert.deepEqual(cleanLook(input), input);
  }
  for (const scene of ['battle-stage','graffiti-cypher','neon-block','felt-stage','suede-dohyo']) {
    input.scene = scene;
    assert.deepEqual(cleanLook(input), input);
  }
  for (const obj of [input, input.face, input.hair, input.wardrobe, input.wardrobe.colors]) {
    for (const [key, value] of Object.entries(obj)) {
      obj[key] = 'https://example.invalid/private';
      assert.throws(() => cleanLook(input));
      obj[key] = value;
    }
  }
});

test('forward references, bone attachments, grips and local lights survive anonymization', () => {
  assert.equal(cleanWorld(), null);
  assert.equal(cleanWorld(null), null);
  assert.deepEqual(cleanWorld({}), {});
  const world = {
    origin:[.25,0,0], background:'#112233', note:'private',
    objects:[
      { id:'private-step', type:'box', size:[.6,.2,.4], position:[0,.1,0], parent:'private-deck', material:'wood' },
      { id:'private-deck', type:'group', position:[.25,0,0] },
      { id:'private-ball', type:'sphere', size:[.12,.12,.12], attach:'rightHand' },
      { id:'private-grip', type:'cylinder', grip:'left', note:'private' },
      { id:'private-floor', type:'plane', size:[12,0,12], color:'#feedAB' },
    ],
    lights:['ambient','point','directional','spot'].map(type => ({
      id:'private-' + type, type, color:'#ff3377', intensity:.8, angle:90, comment:'private',
    })),
  };
  const display = cleanWorld(world);
  assert.doesNotMatch(JSON.stringify(display), /private/);
  assert.equal(display.objects[0].parent, display.objects[1].id);
  assert.equal(display.objects[2].attach, 'rightHand');
  assert.equal(display.objects[3].grip, 'left');
  assert.deepEqual(display.objects[4].size, [12,0,12]);
  assert.equal(display.lights[3].angle, 90);
  assert.deepEqual(cleanWorld(display), display);
  world.objects[0].size[0] = 0;
  assert.equal(display.objects[0].size[0], .6);
});

test('invalid world data cannot reach playback', () => {
  const box = { id:'box', type:'box' };
  for (const fields of [
    { type:'glb', src:'props/sample.glb' }, { src:'https://example.invalid/' },
    { parent:'missing' }, { parent:'box' }, { attach:'private' }, { grip:'left' },
    { type:'group', size:[1,2,3] }, { type:'cylinder', grip:'right', position:[0,0,0] },
    { rotation:[0,1] }, { size:[1,0,1] }, { scale:[1,Infinity,1] }, { material:'private' },
  ]) assert.throws(() => cleanWorld({ objects:[{ ...box, ...fields }] }));
  const lamp = { id:'a', type:'spot' };
  for (const fields of [{ angle:0 }, { angle:91 }, { intensity:-1 }, { distance:NaN }, { target:[2,3,2] }]) {
    assert.throws(() => cleanWorld({ lights:[{ ...lamp, ...fields }] }));
  }
  for (const world of [
    { objects:[box, box] }, { lights:[lamp, lamp] }, { origin:[1,2,3,4] }, { background:'private' },
    { objects:[{ ...box, parent:'b' }, { ...box, id:'b', parent:'box' }] },
    { lights:Array.from({ length:9 }, (_,i) => ({ ...lamp, id:String(i) })) },
    { objects:Array.from({ length:257 }, (_,i) => ({ ...box, id:String(i) })) },
  ]) assert.throws(() => cleanWorld(world));
});
