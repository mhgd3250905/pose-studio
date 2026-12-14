import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildRelease, releaseFiles, verifyRelease } from '../deploy/studio/package.mjs';
import { assetKey, prepare } from '../online/precompress.mjs';
import { garments } from '../online/view-assets.mjs';
import { staticBases } from '../site/static-project.js';

// A tiny valid GLB with an empty BIN chunk exercises the actual PSB1 encoder.
const json = Buffer.from('{"accessors":[]}');
const model = Buffer.alloc(28 + json.length);
model.write('glTF');
model.writeUInt32LE(2,4);
model.writeUInt32LE(model.length,8);
model.writeUInt32LE(json.length,12);
model.write('JSON',16);
json.copy(model,20);
model.write('BIN\0',24 + json.length);
const program = Buffer.from('/* static program */\n'.repeat(60));
const hash = bytes => createHash('sha256').update(bytes).digest();
const temp = resolve(tmpdir());
const root = mkdtempSync(join(temp,'studio-package-'));
const cache = join(root,'out/studio-assets');
const releases = join(root,'out/studio-releases');
function put(path, data) {
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,data,{flag:'wx'});
}
try {
  for (const path of releaseFiles) {
    const pose = path.match(/^site\/anim\/(.+)-v3r3\.json$/);
    const data = pose ? JSON.stringify({id:pose[1],static:true,frames:[{}]}) : path;
    put(join(root,path),path.endsWith('.glb') ? model : path.endsWith('.js') ? program : data);
  }
  for (const path of ['online/secret.mjs','online/public/debug.js','site/props/item.glb','site/anim/old.json',
    'site/seed-assets.json','site/studio-previews/private.webp','out/studio-online/cn.sqlite','tests/debug.js','.env'])
    put(join(root,path),'private');
  await prepare(program,false,cache);
  await prepare(model,true,cache);
  await prepare(Buffer.from('obsolete'),false,cache);
  const id = buildRelease(root);
  assert.match(id,/^[a-f0-9]{64}$/);
  const dir = join(releases,id);
  const manifest = join(dir,'manifest.json');
  const bytes = readFileSync(manifest);
  assert.equal(hash(bytes).toString('hex'),id);
  const {format,files} = verifyRelease(dir,id);
  assert.equal(format,1);
  const paths = files.map(file => file.path);
  assert.deepEqual(paths,[...paths].sort());
  assert.equal(paths.filter(p => p.startsWith('out/')).length,4);
  assert.deepEqual(paths.filter(p => p.startsWith('site/anim/')),staticBases.map(id => 'site/anim/'+id+'-v3r3.json').sort());
  assert.deepEqual(paths.filter(p => p.endsWith('.glb')),
    [...garments,'model/hair-v5.glb','model/wardrobe/body-next3.glb'].map(path => 'site/'+path).sort());
  assert.ok(paths.includes('online/regions.mjs'));
  assert.ok(paths.every(p => !/private|secret|seed-assets|old\.json|debug|props|sqlite|\.env/.test(p)));
  assert.equal(JSON.parse(readFileSync(join(dir,'package.json'))).type,'module');
  assert.equal(buildRelease(root),id);
  assert.throws(() => verifyRelease(dir,'../escape'),/Invalid release ID/);
  assert.throws(() => verifyRelease(dir,'0'.repeat(64)),/digest mismatch/);
  const junction = join(root,'link');
  symlinkSync(dir,junction,'junction');
  assert.throws(() => verifyRelease(junction,id),/real directory/);
  const extra = join(dir,'data.sqlite');
  put(extra,'extra');
  assert.throws(() => verifyRelease(dir,id),/mismatch/);
  rmSync(extra);
  writeFileSync(manifest,Buffer.concat([bytes,Buffer.from('\n')]));
  assert.throws(() => verifyRelease(dir,id),/digest mismatch/);
  writeFileSync(manifest,bytes);
  const altered = join(dir,'online/server.mjs');
  writeFileSync(altered,'tampered');
  assert.throws(() => buildRelease(root),/mismatch/);
  assert.equal(readFileSync(altered,'utf8'),'tampered');
  const pose = join(root,'site/anim/base-apose-v3r3.json');
  const original = readFileSync(pose);
  writeFileSync(pose,JSON.stringify({id:'base-apose',static:true,frames:[{},{}]}));
  assert.throws(() => buildRelease(root),/single static frame/);
  writeFileSync(pose,original);
  // Even a self-consistent compressed checksum cannot bind the wrong source.
  const wrong = gzipSync('another program');
  const key = assetKey(program,false);
  writeFileSync(join(cache,key+'.gzip'),Buffer.concat([hash(wrong),wrong]));
  assert.throws(() => buildRelease(root),/Precompressed asset mismatch/);
  assert.deepEqual(readdirSync(releases),[id]);
  console.log('Offline release allowlist, compression, immutability and verification passed');
} finally {
  if (dirname(root) === temp) rmSync(root,{recursive:true});
}
