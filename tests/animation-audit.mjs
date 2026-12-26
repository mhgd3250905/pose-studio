// Exercise the public CLI and its actual Studio evaluator, without encoding video.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateFrames } from '../tools/animation-audit.mjs';

// Keep numerical edge cases independent of the installed character assets.
{
  const pose = (q, frame = 0) => ({ frame,positions:{wrist:[0,0,0]},rotations:{wrist:q},
    worldRotations:{wrist:q},minY:-0.002044,romOverCount:0 });
  const identity = [0,0,0,1], turn = [0,0,Math.SQRT1_2,Math.SQRT1_2];
  const q = evaluateFrames([pose(turn)], [pose(turn.map(v => -v))], {toleranceDeg:1e-6}, 1);
  assert.equal(q.summary.status, 'pass');
  const angle = evaluateFrames([pose(turn)], [pose(identity)], {}, 1);
  assert.ok(Math.abs(angle.summary.maxRotationDeg - 90) < 1e-8);
  const floor = evaluateFrames([pose(identity)], null,
    {checks:[{type:'floor',from:0,to:0,toleranceMm:2}]}, 1);
  assert.equal(floor.summary.status, 'fail');
  const pin = evaluateFrames([pose(identity),pose(turn,1)], null,
    {checks:[{type:'pin',joint:'wrist',from:0,to:1,offset:[.1,0,0],toleranceMm:2}]},2);
  assert.ok(Math.abs(pin.summary.worst.value - Math.SQRT2 * 100) < 1e-8);
}

mkdirSync('tests/out', { recursive: true });
const dir = mkdtempSync(join('tests/out', 'animation-audit-'));
const env = { ...process.env, POSE_CLI_SESSION: dir };
const file = name => join(dir, name + '.json');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const originals = new Map();
function fixture(name, data) {
  const path = file(name), text = JSON.stringify(data);
  writeFileSync(path, text);
  originals.set(path, text);
  return path;
}
function run(args, exit = 0) {
  const r = spawnSync(process.execPath, ['tools/pose-cli.mjs', ...args], {
    env, windowsHide: true, timeout: 200000, encoding: 'utf8',
  });
  if (r.error) throw r.error;
  assert.equal(r.status, exit, args.join(' ') + '\n' + (r.stderr || r.stdout));
  const result = JSON.parse(exit === 1 ? r.stderr : r.stdout);
  assert.equal(result.ok, exit === 0);
  if (exit === 1) assert.ok(result.error);
  return result;
}
function audit(input, name, status, ...options) {
  const output = file(name);
  const result = run(['animate', input, '--audit-out', output, ...options], status === 'fail' ? 2 : 0);
  const report = read(output);
  assert.equal(result.audit.status, status);
  assert.equal(report.status, status);
  assert.deepEqual(report.frames.map(row => row.frame), [0, 1, 2]);
  assert.deepEqual(report.frames.map(row => row.t), [0, .125, .25]);
  for (const row of report.frames) {
    for (const joint of ['leftHand', 'leftToe']) {
      assert.equal(row.positions[joint].length, 3);
      assert.ok(row.positions[joint].every(Number.isFinite));
    }
    assert.ok(row.rotations.leftUpperArm && row.camera);
    assert.ok(Number.isFinite(row.minY) && Array.isArray(row.contacts));
    assert.ok(Number.isInteger(row.romOverCount) && row.romOverCount >= 0);
  }
  return report;
}

try {
  const first = { t: 0 }, last = { t: .25 };
  const middle = { t: .125, pose: { leftUpperArm: [0, 0, -12] } };
  const sequence = { base: 'bboy-stand', fps: 8, duration: .25, look: { character: 'felt04' } };
  const full = fixture('full', { ...sequence, keyframes: [first, middle, last] });
  const sparse = fixture('sparse', { ...sequence, keyframes: [first, last] });

  // Capture an explicit world-space target once. The repaired file must pass
  // the same checks on its own, without the reference or any repair options.
  const baseline = audit(full, 'readback', 'unchecked');
  const target = baseline.frames[1].positions.leftHand;
  assert.ok(target[1] > baseline.frames[0].positions.leftHand[1] + .1);
  assert.ok(Number.isFinite(baseline.frames[0].surfaceMm.leftFoot));
  const rise = {id:'raise-hand', type:'trend',joint:'leftHand',from:0,to:1,
    direction:'increasing',minTravelMm:90,toleranceMm:1};
  const elbow = {id:'straight',type:'angle',joints:['leftUpperArm','leftForearm','leftHand'],
    from:1,to:1,minDeg:0,maxDeg:180};
  const rules = fixture('rules',{checks:[rise,elbow]});
  const moving = audit(full,'moving','pass','--intent',rules);
  assert.ok(moving.checkResults[0].travelMm > 100);
  assert.equal(moving.checkResults[1].low.frame,1);
  const still = audit(sparse,'still','fail','--intent',rules);
  assert.equal(still.frames[1].failures[0].id,'raise-hand');
  assert.equal(still.checkResults[0].firstFailure.type,'travelMm');
  assert.equal(still.checkResults[1].status,'pass');
  const wrongPart = fixture('wrongPart',{checks:[{type:'height',part:'unknown',from:1,to:1,minMm:1}]});
  run(['animate',full,'--intent',wrongPart],1);
  const hand = { type: 'position', joint: 'leftHand', frame: 1, target, toleranceMm: 1 };
  const pin = { type: 'pin', joint: 'leftToe', from: 0, to: 1, offset: [0, 0, 0], toleranceMm: 2 };
  const intent = fixture('intent', { checks: [hand, pin] });
  const repair = ['--intent', intent, '--reference', full, '--repair-out'];
  const before = audit(sparse, 'before', 'fail', '--intent', intent);
  assert.equal(before.history[0].failedFrames, 1);
  assert.equal(before.history[0].firstFailure.frame, 1);
  const fixed = file('fixed');
  const after = audit(sparse, 'after', 'pass', ...repair, fixed);
  assert.deepEqual(after.history.map(h => h.keyframeCount), [2, 3]);
  assert.deepEqual(after.history.map(h => h.failedFrames), [1, 0]);
  assert.equal(after.history[0].firstFailure.frame, 1);
  assert.equal(after.history[1].firstFailure, null);
  assert.deepEqual(read(fixed).keyframes.map(k => k.t), [0, .125, .25]);
  audit(fixed, 'replayed', 'pass', '--intent', intent);

  // A conflicting authored key must not be silently replaced by the reference.
  const wrong = fixture('wrong', { ...sequence, keyframes: [first, { t: .125, pose: { leftUpperArm: [0, 0, -78] } }, last] });
  const refused = file('refused');
  const blocked = audit(wrong, 'blocked', 'fail', ...repair, refused);
  assert.equal(blocked.history.at(-1).failedFrames, 1);
  assert.equal(blocked.history.at(-1).firstFailure.frame, 1);
  assert.equal(existsSync(refused), false);

  // Isolate the pin test so a no-op implementation cannot hide behind the hand check.
  const sliding = fixture('sliding', {
    ...sequence, keyframes: [first, { t: .125, pelvisOffset: [.03, 0, 0] }, last],
  });
  const pinOnly = fixture('pin', { checks: [pin] });
  const slip = audit(sliding, 'slip', 'fail', '--intent', pinOnly);
  assert.equal(slip.history[0].firstFailure.frame, 1);
  assert.equal(slip.frames[2].status, 'unchecked');

  // The missing anchor frame alone can cause an authored endpoint to fail.
  const shifted = { t:0, pelvisOffset:[.012,0,0] };
  const pinStart = fixture('pinStart',{ ...sequence, keyframes:[shifted,last] });
  const pinTarget = fixture('pinTarget',{ ...sequence, keyframes:[shifted,{t:.125},last] });
  const pinIntent = fixture('pinIntent',{ checks:[{...pin,from:1,to:2}] });
  const anchored = audit(pinStart,'anchored','pass','--intent',pinIntent,'--reference',pinTarget,
    '--repair-out',file('repinned'));
  assert.equal(anchored.history[0].firstFailure.frame,2);
  assert.deepEqual(anchored.history[0].addedFrames,[1]);

  // A rejected command must not be accepted just because both poses
  // fell back to the same base. Reject mismatched output clocks as well.
  const badRef = fixture('bad-ref',{ ...sequence, keyframes:[first,{t:.125, ik:{footwork:'left'}},last] });
  const warned = audit(sparse,'warned','fail','--reference',badRef,'--repair-out',file('unsafe'));
  assert.equal(warned.stop,'solverWarnings');
  assert.ok(warned.warnings.reference.length > 0);
  assert.equal(existsSync(file('unsafe')),false);
  const retimed = fixture('retimed',{ ...sequence, holdEndFrames:1, keyframes:[first,last] });
  run(['animate',sparse,'--reference',retimed],1);
  run(['animate',sparse,'--reference',sparse,'--repair-out',file('missing')],1);
  run(['animate',sparse,'--repair-out',file('no-target')],1);
  run(['animate',sparse,'--audit-out',file('readback')],1);
  run(['animate',sparse,'--reference',full,'--repair-out',fixed],1);

  for (const [name, check] of [['range', { ...hand, frame: 3 }], ['joint', { ...hand, joint: 'notAJoint' }]]) {
    const invalid = fixture(name, { checks: [check] });
    run(['animate', sparse, '--audit-out', file(name + '-report'), '--intent', invalid], 1);
  }
  const shared = file('shared');
  run(['animate', sparse, '--audit-out', sparse], 1);
  run(['animate', sparse, '--audit-out', file('conflict'), ...repair, full], 1);
  run(['animate', sparse, '--audit-out', shared, ...repair, shared], 1);
  assert.equal(existsSync(shared), false);
  for (const [path, original] of originals) assert.equal(readFileSync(path, 'utf8'), original, path);
  console.log('Animation CLI audit passed: readback, failure, repair, replay and output protection');
} finally {
  run(['stop']);
}
