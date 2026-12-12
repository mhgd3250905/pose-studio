// node tests/next02-axilla.mjs
// Exercise both sides of the armpit and elbow using repository fixtures.
// Reuse the full posed-triangle audit, including its pose and reset checks.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import LZ from 'lz-string';

const output = 'out/next02-axilla';
const fixture = 'tests/fixtures/kaige-airchair-a-01.txt';
const twist = 'tools/joint/offload/offload-next3/poses/user-poses.json';
const sweep = 'site/anim/flare-arm1.json';
const text = path => readFileSync(path, 'utf8').trim();
const rows = [];
function sample(name, source, q) {
  const pose = {v:1, p:[0,0,0], q};
  rows.push({name, source, code:'PS1.'+LZ.compressToEncodedURIComponent(JSON.stringify(pose))});
}
function chair(name, source, pose) {
  sample(name, source, pose.q);
  const mirrored = {};
  for (const [id,[x,y,z,w]] of Object.entries(pose.q)) {
    const key = id.replace(/^left|^right/, s => s === 'left' ? 'right' : 'left');
    mirrored[key] = [x,-y,-z,w];
  }
  sample(name+' mirrored', source, mirrored);
}
chair('Air Chair', fixture, JSON.parse(LZ.decompressFromEncodedURIComponent(text(fixture).slice(4))));
chair('Air Chair twist', twist, JSON.parse(text(twist))[0]);
const frames = JSON.parse(text(sweep)).frames;
for (let i=104; i<=114; i++) sample('Elbow '+i, sweep, frames[i].q);

mkdirSync(output, {recursive:true});
const input = output+'/fixtures.json';
writeFileSync(input, JSON.stringify(rows));
execFileSync(process.execPath, ['tests/next02-library.mjs',output,input], {stdio:'inherit'});
const {results} = JSON.parse(text(output+'/audit.json'));
assert.equal(results.length, rows.length);
for (const {name,full} of results) {
  const contacts = Object.keys(full.groups).filter(k=>k.includes('上臂'));
  assert.deepEqual(contacts, [], name+' upper arm contact');
}
