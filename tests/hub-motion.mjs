// node tests/hub-motion.mjs <Hub checkout or extracted snapshot> [--render]
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildMotions } from '../tools/hub-pilot/motion.mjs';

const root = process.argv[2];
assert(root && !root.startsWith('-'), 'Pass the pinned Hub snapshot directory');
await mkdir('out', {recursive:true});
const dir = await mkdtemp(resolve('out','hub-motion-'));
await buildMotions(resolve(root),dir);
const load = async path => JSON.parse(await readFile(path,'utf8'));
for (const id of ['h-squat','h-db-hammer-curl']) {
  const input = join(dir,id+'.json');
  const {timeline,driver,pose,adaptation} = await load(join(dir,id+'.ref.json'));
  const {duration,keyframes,world} = await load(input);
  assert.equal(adaptation.exactReplay,false);
  assert.equal(timeline.tracks[driver].length,240);
  assert.equal(duration,timeline.duration);
  assert.equal(keyframes.at(-1).t,duration);
  assert.deepEqual(keyframes[0].pose,keyframes.at(-1).pose);
  const holds = keyframes.filter(frame => timeline.tracks[driver].some(([t,p]) => frame.t===t && p===1));
  if (id==='h-squat') {
    assert.equal(pose.base.feet.left.heading,20);
    assert.deepEqual(holds.map(k=>k.t),[1.9,2.3,5.9,6.3]);
    assert(holds.every(k=>k.pose.leftShin[0]>90 && k.pelvisOffset[1]<-0.3));
  } else {
    assert.deepEqual(holds.map(k=>k.t),[2,3]);
    assert.deepEqual(world.objects.filter(o=>o.grip).map(o=>o.grip),['left','right']);
    assert(holds.every(k=>k.pose.leftForearm[1]===-k.pose.rightForearm[1]));
  }
  if (process.argv.includes('--render')) {
    const report = JSON.parse(execFileSync(process.execPath, [
      'tools/pose-cli.mjs','animate',input,'--no-daemon','--session',`hub-motion-${process.pid}`,
      '--strip',join(dir,id+'.png'),'--ratio','3:4',
    ],{encoding:'utf8',timeout:180000}));
    assert.equal(report.keyframes.length,keyframes.length);
    for (const k of report.keyframes) {
      assert.equal(k.romOverCount,0);
      assert(!k.floating && k.insideSupport);
      assert(k.contacts.includes('左脚') && k.contacts.includes('右脚'));
    }
  }
}
console.log('Hub motion checks passed',dir);
