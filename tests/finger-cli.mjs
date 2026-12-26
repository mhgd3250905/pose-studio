// Exercise a new private daemon. Leave its exported files for inspection.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

mkdirSync('tests/out', { recursive: true });
const dir = mkdtempSync(join('tests/out', 'finger-cli-'));
const file = name => join(dir, name);
function run(args, input, failure) {
  const r = spawnSync(process.execPath, ['tools/pose-cli.mjs', ...args], {
    env: { ...process.env, POSE_CLI_SESSION: dir },
    windowsHide: true, timeout: 200000, encoding: 'utf8',
    input: input === undefined ? undefined : JSON.stringify(input),
  });
  if (r.error) throw r.error;
  if (failure) {
    assert.notEqual(r.status, 0);
    assert.match(JSON.parse(r.stderr).error, failure);
    return;
  }
  assert.equal(r.status, 0, r.stderr);
  const result = JSON.parse(r.stdout);
  assert.equal(result.ok, true);
  return result;
}

try {
  const { schema } = run(['schema', '--section', 'fingers']);
  assert.ok(schema.fingers.limits);
  for (const key of ['open','relaxed','support','fist','grip','point','victory','like','pinch','footwork']) {
    assert.ok(schema.hands.presets[key], key);
  }
  assert.deepEqual(run(['schema']).schema.fingers, schema.fingers);
  assert.deepEqual(run(['schema','--section','joints']).schema.fingers, schema.fingers);

  const hands = { left: 'victory', right: 'point' };
  const base = run(['apply','--recipe','rooftop-wave','-'], { hands });
  assert.deepEqual(base.hands, hands);
  for (const side of ['left','right']) {
    for (const digit of ['thumb','index','middle','ring','pinky']) {
      assert.equal(base.fingers[side][digit].length, digit === 'thumb' ? 5 : 4);
    }
  }
  assert.equal(run(['export','--format','spec']).value.fingers, undefined);
  const index = [10,15,5,3], thumb = [5,10,5,0,15], ring = [20,25,10,-2];
  const initial = run(['apply','--recipe','rooftop-wave','-'], { hands, fingers: { right: { index } } });
  const right = { ...base.fingers.right, index };
  assert.deepEqual(initial.fingers, { ...base.fingers, right });
  assert.deepEqual(run(['export','--format','spec']).value.fingers, { right });

  const patched = run(['patch','-','--spec-out',file('pose.json'),'--code-out',file('pose.txt')],
    { fingers: { left: { ring }, right: { thumb } } });
  const expected = { left: { ...base.fingers.left, ring }, right: { ...right, thumb } };
  assert.deepEqual(patched.fingers, expected);
  assert.deepEqual(run(['inspect']).fingers, expected);
  const spec = run(['export','--format','spec']).value;
  assert.deepEqual(spec.fingers, expected);
  assert.deepEqual(spec, JSON.parse(readFileSync(file('pose.json'),'utf8')));
  run(['export','--format','asset','--out',file('asset.txt')]);
  for (const args of [[file('pose.json')],['--code-file',file('pose.txt')],['--code-file',file('asset.txt')]]) {
    run(['apply']);
    const restored = run(['apply',...args]);
    assert.deepEqual(restored.fingers, expected);
    assert.deepEqual(restored.hands, patched.hands);
  }
  for (const fingers of [
    { center: { index } }, { left: { extra: index } }, { right: { thumb: index } },
    { left: { index: thumb } }, { left: { index: [5,null,0,0] } }, { right: { index: [999,0,0,0] } },
  ]) run(['patch','-'], { fingers }, /fingers/);
  assert.deepEqual(run(['inspect']).fingers, expected);
  const reset = run(['patch','-'], { hands: { right: 'point' } });
  assert.deepEqual(reset.fingers, { left: expected.left, right: base.fingers.right });
  assert.deepEqual(run(['export','--format','spec']).value.fingers, { left: expected.left });
  console.log('Pose Studio V4 finger CLI passed', dir);
} finally {
  run(['stop']);
}
