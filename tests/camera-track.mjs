// node tests/camera-track.mjs
import assert from 'node:assert/strict';
import { cameraTrackSchema, createCameraTrack } from '../site/camera-track.js';

const camera = { p: [1, 2, 4], t: [1, 1, 0], f: 40 };
const range = { start: 0, end: 2, joints: ['pelvis', 'head'] };
const make = (track, cam = camera, times = range) => createCameraTrack(track, cam, times);
function close(actual, expected) {
  assert.equal(actual.length, expected.length);
  actual.forEach((x, i) => assert.ok(Math.abs(x - expected[i]) < 1e-10, `${actual} vs ${expected}`));
}

// Nonzero timeline, whole rotations, negative azimuth and stable random seeks.
const circle = make({ orbit: 360 }, camera, { ...range, start: 1, end: 5 });
assert.deepEqual(circle(0), camera);
const quarter = circle(2);
close(quarter.p, [5, 2, 0]);
close(circle(4).p, [-3, 2, 0]);
assert.deepEqual(circle(7), camera);
assert.deepEqual(circle(2), quarter);
close(make({ orbit: -720 })(0.25).p, [-3, 2, 0]);

// Sparse keys inherit chronological predecessors. Neither input nor results alias the track.
const input = { keys: [{ t: 1.5, target: [1, 2, 0] }, { t: 1, p: [1, 2, 2], f: 30 }] };
const dolly = make(input, { ...camera, o: 1 });
input.keys[1].p[2] = 100;
dolly(1).p[2] = 200;
assert.deepEqual(dolly(0.5), { p: [1, 2, 3], t: [1, 1, 0], f: 35, o: 1 });
assert.deepEqual(dolly(2), { p: [1, 2, 2], t: [1, 2, 0], f: 30, o: 1 });
for (const [ease, f] of Object.entries({ linear: 36, in: 39, out: 33, inout: 38 })) {
  assert.equal(make({ keys: [{ t: 2, f: 24, ease }] })(0.5).f, f);
}

const follow = make({ follow: 'head' });
assert.deepEqual(follow(1, name => {
  assert.equal(name, 'head');
  return [-2, 2, 3];
}), { p: [-2, 3, 7], t: [-2, 2, 3], f: 40 });
const combined = make({ ...cameraTrackSchema.example, orbit: 360 });
const at = combined(0.5, () => [2, 1, -3]);
close(at.p, [5.25, 1.35, -3]);
close(at.t, [2, 1.2, -3]);
assert.equal(at.f, 36);
const alt = combined(0.5, () => [0, 0, 0]);
close(alt.p, [3.25, 0.35, 0]);
assert.deepEqual(combined(0.5, () => [2, 1, -3]), at);

// Preserve optical lens, floor flag, interpolate Dutch roll, and support seamless 360° wave orbit.
const rigCam = { p: [0, 0.14, 2], t: [0, 0.85, 0], f: 104, l: 'fisheye', r: -12, fl: 1 };
const bullet = make({ orbit: 360, wave: 0.4, keys: [{ t: 0, roll: -12 }, { t: 2, roll: 12 }] }, rigCam);
const b0 = bullet(0), bMid = bullet(1), bEnd = bullet(2);
assert.equal(b0.l, 'fisheye');
assert.equal(b0.fl, 1);
assert.equal(b0.r, -12);
assert.ok(Math.abs(b0.p[1] - 0.14) < 1e-10);
assert.ok(Math.abs(bMid.p[1] - 0.54) < 1e-10);
assert.equal(bMid.r, undefined);
assert.ok(Math.abs(bEnd.p[1] - 0.14) < 1e-10);
assert.equal(bEnd.r, 12);
assert.throws(() => make({ orbit: 360, wave: -0.1 }), /cameraTrack\.wave/);
assert.throws(() => make({ orbit: 360, wave: 2 }), /cameraTrack\.wave/);
assert.throws(() => make({ keys: [{ t: 1, roll: 35 }] }), /cameraTrack\.keys\[0\]\.roll/);

for (const bad of [null, [], {}, { keys: [] }, { keys: {} }, { orbit: '90' }, { orbit: Infinity },
  { follow: 'speling' }, { orbit: 90, wrong: 1 }, { keys: [{ t: 1, f: 20 }, { t: 1, f: 30 }] }]) {
  assert.throws(() => make(bad), /cameraTrack/);
}
for (const bad of [null, {}, { t: 0 }, { p: [1, 1, 2] }, { t: NaN, f: 5 }, { t: 3, f: 20 },
  { t: 0, f: 0 }, { t: 0, f: 180 }, { t: 0, f: '30' }, { t: 0, f: 32, ease: 'slow' },
  { t: 0, p: camera.t }, { t: 1, target: camera.p }, { t: 0, p: [0, 0] },
  { t: 0, target: [0, NaN, 1] }, { t: 1, p: [1, 1, 2], typo: true }]) {
  assert.throws(() => make({ keys: [bad] }), /cameraTrack\.keys\[0\]/);
}
// Opposite sight lines cross at a non-midpoint even when the endpoints are valid.
assert.throws(() => make({ keys: [{ t: 1, p: [1, -1, -8], ease: 'out' }] }), /重合/);
assert.throws(() => make({ orbit: 180 }, { ...camera, p: camera.t }), /重合/);
assert.throws(() => make({ orbit: 180 }, camera, { ...range, end: 0 }), /时间/);
assert.throws(() => circle(NaN), /时间/);
assert.throws(() => follow(1), /follow/);
assert.throws(() => follow(1, () => [1, 0, Infinity]), /follow/);
console.log('PASS camera track: dolly, aim, fov, easing, orbit, follow, random seeks and validation');
