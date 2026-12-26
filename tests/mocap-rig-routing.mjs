// Local API + real pipeline dispatch. Stub the expensive rig solver and renderer at their CLI boundaries.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { captureCurrentLook } from '../site/mocap-panel.js';
import { checkMocapOutput, createMocapApi, inspectDirectory } from '../tools/mocap/server-api.mjs';

test('output checks use the complete sequence look and preserve untagged Next 03 solves', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mocap-output-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const file = path.join(out, 'version-c-optimized.json');
  const check = rig => checkMocapOutput(out + '-source', out, rig);
  const keyframes = [{ t: 0, note: 'x'.repeat(150000) }];
  for (const [sequence, expected] of [
    [{ keyframes, look: { character: 'next04' } }, 'felt04'],
    [{ keyframes, look: { character: 'felt04' } }, 'felt04'],
    [{ metadata: { character: 'felt04' }, keyframes, look: { bodyShape: {} } }, 'next03'],
    [{ keyframes }, 'next03'],
  ]) {
    fs.writeFileSync(file, JSON.stringify(sequence));
    assert.throws(() => check(expected === 'felt04' ? 'next03' : 'felt04'), { status: 409 });
    assert.doesNotThrow(() => check(expected));
    assert.equal(inspectDirectory(out).sequences[0].character, expected);
  }
});

test('damaged or unidentified outputs cannot be overwritten by either rig', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mocap-damaged-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const file = path.join(out, 'version-c-optimized.json');
  for (const data of ['{"keyframes":[{}],', '{}', '{"keyframes":[]}', '{"keyframes":[{}],"look":"bad"}',
    '{"keyframes":[{}],"look":{"character":"unknown"}}', '{"keyframes":[{}],"look":{"character":null}}']) {
    fs.writeFileSync(file, data);
    for (const rig of ['next03', 'felt04']) {
      assert.throws(() => checkMocapOutput(out + '-source', out, rig), { status: 409 }, data);
    }
    assert.equal(fs.readFileSync(file, 'utf8'), data);
  }
});

test('MotionLab web jobs and CLI route the selected rig through every pass', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mocap-rig-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tools = path.join(root, 'tools', 'mocap');
  const src = path.join(root, 'take');
  const old = src + '-next03';
  const felt = src + '-felt04';
  const main = 'version-c-optimized.json';
  const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  for (const dir of [tools, src, old]) fs.mkdirSync(dir, { recursive: true });
  for (const file of ['motion.json', 'camera.json']) fs.writeFileSync(path.join(src, file), '{}');
  const historical = '{"keyframes":[{}],"look":{"bodyShape":{}}}';
  fs.writeFileSync(path.join(old, main), historical);
  const pipeline = path.join(tools, 'run_pipeline.mjs');
  for (const name of ['run_pipeline.mjs', 'server-api.mjs']) {
    fs.copyFileSync(new URL('../tools/mocap/' + name, import.meta.url), path.join(tools, name));
  }
  fs.writeFileSync(path.join(tools, 'retarget_motionlab.py'), `
import json, sys, pathlib
def arg(k): return pathlib.Path(sys.argv[sys.argv.index(k)+1])
look = json.loads(arg('--look-json').read_text(encoding='utf8'))
seq = {'keyframes':[{}], 'look':look, 'cameraMode':str(arg('--camera'))}
if seq['cameraMode'] == 'dynamic': seq['cameraTrack'] = {'keys':[{}]}
arg('--out').write_text(json.dumps(seq), encoding='utf8')
arg('--report').write_text(json.dumps({'source':sys.argv[1], 'targetRig':look['character']}), encoding='utf8')
`);
  fs.writeFileSync(path.join(tools, 'refine_in_studio.mjs'), `
    import fs from 'node:fs';
    fs.copyFileSync(process.argv[2], process.argv[process.argv.indexOf('--out')+1]);
  `);
  fs.writeFileSync(path.join(tools, 'render_mocap_deliverables.mjs'), `
    import fs from 'node:fs';
    import path from 'node:path';
    const { look } = JSON.parse(fs.readFileSync(process.argv[2]));
    if ((look.character === 'felt04') !== process.argv.includes('felt04')) process.exit(2);
    const arg = k => process.argv[process.argv.indexOf(k) + 1];
    const tracked = arg('--camera-mode') === 'track';
    if (tracked !== process.argv.includes('--camera-json')) process.exit(3);
    const name = arg('--prefix') + '-' + look.character + (tracked ? '-dynamic.mp4' : '-front.mp4');
    fs.writeFileSync(path.join(arg('--out-dir'), name), '');
  `);
  const api = createMocapApi({
    projectRoot: root, configDir: root, checkToken: () => {},
    readJsonBody: req => req.body, sendJson: (_, status, data) => ({ status, ...data }),
  });
  const req = (route, body) => api.handle({ method: body ? 'POST' : 'GET', body }, null, '/__mocap/' + route);
  async function run(body) {
    const res = await req('run', body);
    assert.equal(res.status, 200, res.error);
    let job = res.job;
    for (let i = 0; i < 300 && job.status === 'running'; i++) {
      await delay(50);
      job = (await req('job')).job;
    }
    assert.equal(job.status, 'done', job.logs.join('\n') + job.error);
    assert.equal(job.autoLoadSequence, body.mode === 'render' ? null : main);
    return job;
  }
  const outfit = { feltTop: 'tee', feltShoes: false, feltShoeStyle: 'sneaker', feltShoeColor: 'black' };
  const look04 = captureCurrentLook({ character: { current: { kind: 'felt04', ...outfit } }, scene: { id: 'stage' } });
  assert.deepEqual(look04, { character: 'felt04', ...outfit, scene: 'stage' });
  const look03 = captureCurrentLook({ character: { current: { kind: 'native' } } });
  assert.equal(look03.character, 'next03');
  const oldProject = api.upsertProject({ sourceDir: src, outDir: old, kind: 'motionlab' });
  const scan = await req('inspect', { dir: src, character: 'felt04' });
  assert.equal(scan.outDir, felt);
  assert.equal(scan.sourceInfo.cameraMode, 'moving');
  assert.equal(scan.sourceInfo.hasViews, false);
  assert.deepEqual(scan.sequences, []);
  const existing = await req('inspect', { dir: old, character: 'felt04' });
  assert.equal(existing.sequences.find(s=>s.name==='version-c-optimized.json').character, 'next03');
  assert.equal((await req('register', { dir: old, character: 'felt04' })).status, 409);
  // Selecting a parent must never pair its source with a sibling's unrelated solve.
  const other = path.join(root, 'other');
  const delivery = path.join(other, 'delivery');
  const unrelated = path.join(other, 'sibling');
  fs.mkdirSync(delivery, { recursive: true });
  fs.mkdirSync(unrelated);
  fs.writeFileSync(path.join(delivery, 'motion.json'), '{}');
  fs.writeFileSync(path.join(unrelated, main), historical);
  const parent = await req('inspect', { dir: other, character: 'next03' });
  assert.equal(parent.sourceDir, delivery);
  assert.equal(parent.outDir, path.join(other, 'other-next03'));
  assert.deepEqual(parent.sequences, []);

  // CLI and direct pipeline must refuse an explicit conflicting target before writing.
  const cli = fileURLToPath(new URL('../tools/pose-cli.mjs', import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath, args, { encoding:'utf8' });
  for (const file of ['version-a-fixed.json', 'version-b-dynamic.json', 'next03-sequence.json']) {
    const out = path.join(root, file + '-output');
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, file), historical);
    const flags = [src, '--out-dir', out, '--char', 'next04', '--camera', 'fixed', '--sequence-only'];
    for (const argv of [[cli, 'mocap', 'run'], [pipeline]]) {
      const res = invoke(...argv, ...flags);
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, /其他模型/);
      assert.deepEqual(fs.readdirSync(out), [file]);
    }
  }
  assert.match(invoke(cli, 'mocap', 'run', src, '--camera', 'wrong').stderr, /--camera 仅支持/);
  const registered = await req('register', { dir: src, character: 'felt04' });
  assert.equal(registered.project.outDir, felt);
  fs.writeFileSync(path.join(src, 'views.npz'), '');
  for (const header of [{ cameraMode: 'fixed' }, { samplingInterval: -1 }]) {
    fs.writeFileSync(path.join(src, 'camera.json'), JSON.stringify(header));
    const { sourceInfo } = await req('inspect', { dir: src, character: 'felt04' });
    assert.equal(sourceInfo.cameraMode, 'fixed');
    assert.equal(sourceInfo.hasCamera, true);
    assert.equal(sourceInfo.hasViews, true);
  }
  const stale = await req('run', { mode: 'render', projectId: oldProject.id, sequenceName: main, lookOverride: look04 });
  assert.equal(stale.status, 409);
  const job = await run({ mode: 'optimize', projectId: oldProject.id, lookOverride: look04, includeCompare: true });
  assert.equal(job.outDir, felt);
  assert.notEqual(job.projectId, oldProject.id);
  for (const name of [main, 'version-a-fixed.json', 'version-b-dynamic.json']) assert.deepEqual(read(felt, name).look, look04);
  assert.equal(fs.readFileSync(path.join(old, main), 'utf8'), historical);
  const withShoes = { ...look04, feltShoes: true };
  const full = { mode: 'full', sourceDir: src, lookOverride: withShoes, versions: 'a,b,c' };
  const untracked = await run({ ...full, cameraMode: 'fixed' });
  assert.equal(untracked.renderedVideo, 'version-c-felt04-front.mp4');
  assert.equal(read(felt, main).cameraMode, 'fixed');
  assert.equal(read(felt, 'version-a-fixed.json').cameraMode, 'fixed');
  assert.equal(read(felt, 'version-b-dynamic.json').cameraMode, 'dynamic');
  assert.ok(!fs.existsSync(path.join(felt, 'version-c-felt04-dynamic.mp4')));
  const tracked = await run({ ...full, cameraMode: 'dynamic' });
  assert.equal(tracked.renderedVideo, 'version-c-felt04-dynamic.mp4');
  assert.equal(read(felt, main).cameraMode, 'dynamic');
  const render = await run({ mode: 'render', projectId: job.projectId, sequenceName: main });
  assert.equal(render.renderedVideo, 'version-c-optimized-felt04-dynamic.mp4');
  const front = await run({ mode: 'render', projectId: job.projectId, sequenceName: main, cameraMode: 'fixed' });
  assert.equal(front.renderedVideo, 'version-c-optimized-felt04-front.mp4');
  for (const name of [main, 'version-a-fixed.json', 'version-b-dynamic.json']) assert.deepEqual(read(felt, name).look, withShoes);
  const back = await run({ mode: 'optimize', projectId: job.projectId, lookOverride: look03 });
  assert.equal(back.projectId, oldProject.id);
  assert.equal(read(old, main).look.character, 'next03');
  assert.deepEqual(read(felt, main).look, withShoes);
  const direct = path.join(root, 'standalone');
  const result = spawnSync(process.execPath, [pipeline, src, '--out-dir', direct, '--sequence-only', '--char', 'felt04'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(direct, main).look.character, 'felt04');
  const conflict = await req('run', { mode:'optimize', sourceDir:delivery, outDir:direct, lookOverride:look04 });
  assert.equal(conflict.status, 409);
  assert.equal(read(direct, main).look.character, 'felt04');
  fs.unlinkSync(path.join(src, 'camera.json'));
  assert.equal((await req('inspect', { dir: src })).sourceInfo.cameraMode, 'none');
  const fallback = await run({ ...full, cameraMode: 'dynamic', versions: 'c' });
  assert.equal(fallback.renderedVideo, 'version-c-felt04-front.mp4');
  assert.equal(read(felt, main).cameraMode, 'fixed');
});
