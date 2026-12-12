// node tools/wardrobe/next02-user-poses.mjs
// Local audit only. No browser, network, generated pose sweeps or library exports.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import LZ from 'lz-string';
import { Quaternion } from '../../site/vendor/three.module.min.js';

const root = new URL('../../', import.meta.url);
const text = file => readFileSync(new URL(file, root), 'utf8').trim();
const json = file => JSON.parse(text(file));
const decode = code => JSON.parse(LZ.decompressFromEncodedURIComponent(code.slice(code.indexOf('.') + 1)));
const encode = pose => 'PS1.' + LZ.compressToEncodedURIComponent(JSON.stringify(pose));
const identity = [0, 0, 0, 1];
const stand = json('site/anim/bboy-stand-v3r3.json').frames[0];
const offset = p => p.map((x,i) => x - stand.p[i]);
const quat = q => new Quaternion().fromArray(q || identity).normalize();
const rows = [], seen = new Map(), duplicates = [];

// Compare geometry, not annotations, camera, metadata or compressed bytes.
// Quaternion signs are interchangeable. Keep different edits on the same frame.
function canonical(q) {
  const a = quat(q).toArray();
  const sign = Math.sign(a.find(x => Math.abs(x) > 1e-10));
  return a.map(x => Math.round(sign*x*1e8));
}
function add(name, source, pose) {
  assert.ok(pose.q && Object.keys(pose.q).length, source);
  const p = pose.p ?? [0,0,0];
  assert.ok(p.length === 3 && p.every(Number.isFinite), source);
  for (const [id,v] of Object.entries(pose.q)) {
    assert.ok(id in stand.q || id === 'leftToe' || id === 'rightToe', source+' unknown joint '+id);
    assert.ok(v.length === 4 && v.every(Number.isFinite) && Math.abs(Math.hypot(...v)-1)<.002, source+' '+id);
  }
  const order = [...Object.keys(stand.q), 'leftToe', 'rightToe'];
  const key = JSON.stringify([order.map(id=>canonical(pose.q[id])),p.map(x=>Math.round(x*1e8)),pose.h,pose.fe]);
  if (seen.has(key)) {
    duplicates.push({source, equivalent: seen.get(key)});
    return;
  }
  seen.set(key, source);
  // Export a self-contained single frame. Omitting a/b/f avoids navigating
  // away from the Next 02 inspection page when loading an animated source.
  const single = {v:1, m:'v3-armfix-r2', lim:0, q:pose.q, p};
  for (const field of ['h','fe','c']) if (pose[field]) single[field] = pose[field];
  const code = encode(single);
  assert.deepEqual(decode(code), JSON.parse(JSON.stringify(single)));
  rows.push({name,source,code});
}

// User records confirmed by docs/v4/QA.md and docs/joint-r3/offload-next3.md.
const air = 'tests/fixtures/kaige-airchair-a-01.txt';
const seed = json('site/seed-assets.json').assets.find(a=>a.id==='seed-kaige-airchair-a-01');
assert.equal(seed.code, text(air));
add('Air Chair A 宽分腿',air,decode(text(air)));
add(seed.name,'site/seed-assets.json#'+seed.id,decode(seed.code));
for (const suffix of ['-next3','-next2','-next','']) {
  const path = 'tools/joint/offload/offload'+suffix+'/poses/user-poses.json';
  for (const entry of json(path)) {
    assert.equal(entry.id, 'kaige-tear-2026-12-04');
    // This file stores the decoded PS1 pelvis offset, not the world position.
    add('髋部撕裂反馈姿势',path+'#'+entry.id,{q:entry.q,p:entry.p,c:entry.cam});
  }
}

// The neck report identifies the exact original base and the single edited
// quaternion. Do not infer complete poses from partial ROM reports below.
const turn = 'docs/joint-r3/neck-yaw.md';
const head = text(turn).match(/只改了.*?头 head.*?四元数\s*(\[[^\]]+\]).*?其余关节不动/);
assert.ok(head && text(turn).includes('中立站姿'));
add('中立站姿转头',turn+'#bboy-stand[0]+head',{q:{...stand.q,head:JSON.parse(head[1])},p:offset(stand.p)});

// Exact equivalents of site/app.js recompute() at explicitly keyed times only.
// A partial key edits absolute rotations. Other channels may still be blending
// from keys on either side. Never include the automatically generated frames.
function project(path, project, base, baked) {
  const frames = json('site/anim/'+base+'.json').frames;
  const keys = Object.keys(project.k).map(Number).sort((a,b)=>a-b);
  const smooth = t => t*t*(3-2*t);
  const channels = [...new Set(keys.flatMap(f=>Object.keys(project.k[f].q)))];
  const radius = project.R || 8, gap = project.G || 24;
  for (const f of keys) {
    const frame = frames[f], q = {...frame.q};
    assert.ok(!project.k[f].p && !project.forefoot, 'Review new project channels before collecting');
    for (const id of channels) {
      const edited = keys.filter(k=>project.k[k].q[id]);
      if (edited.includes(f)) {
        q[id] = project.k[f].q[id];
        continue;
      }
      const delta = k => quat(frames[k].q[id]).invert().multiply(quat(project.k[k].q[id]));
      const lo = edited.filter(k=>k<f).at(-1), hi = edited.find(k=>k>f);
      let d;
      if (hi-lo<=gap) d = delta(lo).slerp(delta(hi),smooth((f-lo)/(hi-lo)));
      else {
        const closest = hi===undefined || f-lo<=hi-f ? lo : hi;
        const w = 1-Math.abs(f-closest)/radius;
        if (w<=0) continue;
        d = new Quaternion().slerp(delta(closest),smooth(w));
      }
      q[id] = quat(frame.q[id]).multiply(d).toArray();
    }
    if (baked) for (const [id,v] of Object.entries(q)) {
      const err = quat(v).angleTo(quat(baked.frames[f].q[id]));
      assert.ok(err < .0004, path+' key differs from its published bake at '+f+' '+id+' '+err);
    }
    add('托马斯 '+(baked?'01:18 工程':'种子')+' 第 '+f+' 帧',path+'#'+base+'['+f+']',{q,p:offset(frame.p)});
  }
}

// Provenance: docs/v3r7/ASSETS.md and the note in the original arm2 bake.
const old = 'tests/fixtures/psk-0118.txt', keys = 'site/anim/flare-keys-seed.json';
const original = decode(text(old)), baked = json('site/anim/flare-arm2.json');
assert.equal(original.b,'flare-arm1');
assert.equal(Object.keys(original.k).length,22);
assert.match(baked.note,/开哥.*01:18.*22/);
assert.match(text('docs/v3r7/ASSETS.md'),/flare-keys-seed\.json.*开哥 5 帧/);
project(keys,json(keys),'flare');
project(old,original,original.b,baked);

const incomplete = [
  {name:'交叉内收背面', source:'docs/joint-r3/audit-a1.md', format:'PSA1',
    missing:'原码缺失，明确记录右肩胛旋转，缺少双侧上臂、前臂四元数。',
    recovery:'找到 kaige-crossarm-back-2026-12-05.txt 的 pose，或 pose-crossarm-raw.json 的 q 与 p。'},
  {name:'Air Chair 12-05', source:'tools/joint/rom/rom-r1/CONFLICTS.md', format:'ROM 超限摘要',
    missing:'与 12-02 宽分腿姿势的超限记录不同，未找到全身旋转。',
    recovery:'需要 kaige-airchair-2026-12-05.txt 原始分享码，不能由超限摘要反推全身。'},
];
const dir = 'out/next02-audit/';
const outputs = { 'repo.json':rows, 'repo-gaps.json':{incomplete,duplicates} };
for (const file of Object.keys(outputs)) {
  // Refuse to write private data if the local ignore rule was removed or
  // the export path became tracked. Never print the payload to stdout.
  execFileSync('git',['check-ignore','-q','--',dir+file],{cwd:fileURLToPath(root)});
}
mkdirSync(new URL(dir,root),{recursive:true});
for (const [file,content] of Object.entries(outputs)) {
  writeFileSync(new URL(dir+file,root),JSON.stringify(content,null,2)+'\n',{mode:0o600});
}
console.log('Repository poses',rows.length,'duplicate source records',duplicates.length,'incomplete',incomplete.length);
