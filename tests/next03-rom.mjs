// node tests/next03-rom.mjs
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';
import {clampActive, eulerToQ, makeTable, measureJoint, qangle} from '../site/rom.js';

const legacy = makeTable({prof:'guard'});
const guard = makeTable({prof:'guard', nextBody:'next3'});
const limits = {spineLower:[50,30,30,30], spineUpper:[35,20,20,30], torso:[32,20,25,30]};

test('Only the three Next 03 guard spine joints change', () => {
  for (const nextBody of ['next','next2','next4'])
    assert.deepEqual(makeTable({prof:'guard', nextBody}), legacy);
  for (const prof of ['trainer','normal'])
    assert.deepEqual(makeTable({prof, nextBody:'next3'}), makeTable({prof}));
  for (const [key,value] of Object.entries(legacy))
    if (!Object.hasOwn(limits,key)) assert.deepEqual(guard[key], value, key);
});

test('Preserve each endpoint, clamp beyond it and enforce combined bending', () => {
  for (const [id,[flex,ext,lat,rot]] of Object.entries(limits)) {
    for (const [axis,degrees] of [[0,flex],[0,-ext],[1,rot],[1,-rot],[2,lat],[2,-lat]]) {
      const at = d => eulerToQ([0,1,2].map(i => i === axis ? d : 0));
      const edge = at(degrees), over = at(degrees + Math.sign(degrees));
      assert.equal(clampActive(id, {[id]:edge}, guard).changed, false, id);
      const result = clampActive(id, {[id]:over}, guard);
      assert.ok(result.changed && qangle(result.q, edge) < .001, id);
    }
    const combined = clampActive(id, {[id]:eulerToQ([flex,0,lat])}, guard);
    assert.ok(combined.changed && measureJoint(id, {[id]:combined.q}, guard).worst < .001, id);
  }
});

test('Stored animation frames require no spine corrections', () => {
  const dir = new URL('../site/anim/', import.meta.url);
  let count = 0;
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const {frames} = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const [frame,{q}] of (frames ?? []).entries()) {
      for (const id of Object.keys(limits)) {
        const [x,y,z,w] = q[id] ?? [0,0,0,1];
        assert.equal(clampActive(id, {[id]:{x,y,z,w}}, guard).changed, false, file+' #'+frame+' '+id);
      }
      count++;
    }
  }
  assert.ok(count > 0);
});
