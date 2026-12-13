// node tests/hub-poses.mjs <Pose-Hub checkout or archive>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPoses } from '../tools/hub-pilot/poses.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const hub = process.argv[2] || process.env.POSE_HUB_ROOT;
assert(hub, '请传入 Pose Hub 主线工作区或解压目录');
const read = (base, file) => JSON.parse(readFileSync(path.join(base, file), 'utf8'));
const chrome = path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
if (!process.env.CHROMIUM_PATH && existsSync(chrome)) process.env.CHROMIUM_PATH = chrome;
mkdirSync(path.join(root, 'out'), { recursive: true });
const dir = mkdtempSync(path.join(root, 'out', 'poses-'));
await buildPoses(hub, dir);

const flare = read(dir, 'flare.ref.json');
const loop = read(hub, flare.origin.path);
assert.equal(flare.usage, 'reference-only');
assert.equal(flare.steps.length, 9);
assert.deepEqual(flare.steps.map(s => s.pose), loop.steps.map(s => s.pose));
assert.deepEqual(flare.steps[0].pose, flare.steps.at(-1).pose);
assert.deepEqual(flare.steps.map(s => s.supportHands.join('+')), [
  'left+right', 'right', 'right', 'right', 'left+right', 'left', 'left', 'left', 'left+right',
]);
const air = read(dir, 'air-flare.ref.json');
const master = read(hub, air.origin.path);
assert.equal(air.usage, 'reference-only');
assert.equal(air.id, master.id);
assert.deepEqual([air.fps, air.count], [120, 661]);
assert.deepEqual(air.phases, master.phases);
// JSON serialization normalizes negative zero in the source quaternions.
assert.equal(air.frames.length, master.frames.length);
air.frames.forEach((frame, i) => assert.equal(JSON.stringify(frame), JSON.stringify(master.frames[i]), 'frame ' + i));

function apply(spec, ...args) {
  const result = JSON.parse(execFileSync(process.execPath, [
    path.join(root, 'tools/pose-cli.mjs'), 'apply', '-', '--no-daemon', ...args,
  ], { input: JSON.stringify(spec), encoding: 'utf8', timeout: 150000 }));
  assert.equal(result.body, 'next3');
  return result;
}
const original = read(root, 'site/seed-assets.json').assets.find(a => a.id === 'seed-kaige-airchair-a-01');
const spec = read(dir, 'air-chair-a.json');
assert.equal(spec.code, undefined);
const before = apply({ code: original.code });
const after = apply(spec, '--spec-out', path.join(dir, 'reopened.json'), '--out', path.join(dir, 'air-chair-a.png'));
assert.deepEqual(read(dir, 'reopened.json'), spec);
let maxDistance = 0;
for (const [id, point] of Object.entries(before.jointPositions)) {
  const distance = Math.hypot(...point.map((x, i) => x - after.jointPositions[id][i]));
  maxDistance = Math.max(maxDistance, distance);
}
// The editable spec rounds local joint angles to 0.1 degrees.
assert(maxDistance < 0.003, '重开后关节位置偏差过大 ' + maxDistance);
console.log(JSON.stringify({ ok: true, dir, steps: flare.steps.length, frames: air.count, maxDistance }));
