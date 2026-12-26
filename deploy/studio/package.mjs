// Build an immutable, offline release. Never traverse the checkout or copy a data directory.
import { digest, directory, regular, checkId, manifest, verifyRelease } from './verify.mjs';
export { verifyRelease };
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { bodySource, packBody } from '../../online/body.mjs';
import { garments } from '../../online/view-assets.mjs';
import { assetKey, prepared } from '../../online/precompress.mjs';
import { staticBases } from '../../site/static-project.js';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const names = (prefix, list, suffix='') => list.trim().split(/\s+/).map(name => prefix + name + suffix);
const models = new Set([bodySource, ...garments].map(name => 'site/' + name));
const previews = {
  art: 'arcane cel-anime cel concept-paint court-ink fashion-ink ghibli gouache indie oil-classic oil pen pop-noir risograph shinkai sketch vinyl-toy watercolor wool-felt',
  face: 'blank classic cool cry effort furious laugh pout smile sob surprise wink',
  hair: 'afro beanie bun buzz cap curly dreads ekko mid none slick spiky wolf',
  pose: staticBases.join(' '),
  scene: 'battle-stage court dancehall felt-stage graffiti-cypher neon-block none rooftop stage suede-dohyo zaun',
  wear: 'flow-03 flow-sprint flow-warmup flow-dragon',
};

export const releaseFiles = Object.freeze([
  ...names('online/', 'audit body identity isolation language local precompress projects regions server traffic view-assets view-hair view-style', '.mjs'),
  ...names('online/public/', 'audit.js boot.html closure.js index.html portal.css portal.js still.html watch.css watch.html watch.js'),
  ...names('site/', 'index.html pose.svg finger-panel.css studio-mobile.css studio.css style.css'),
  ...names('site/', [
    'agent-world app art-catalog art-court art-media art-primitives art-summer body-shape body-transfer camera-rig camera-track cloth-contact face-expr',
    'finger-focus finger-panel finger-rig garment-fit ground-contact hair-buzz hair-catalog hair-finish hair-street hub-save',
    'jointcorr-crossbody jointcorr-elbow jointcorr-forefoot jointcorr-hipabd jointcorr-knee jointcorr-scap jointcorr-shoulder',
    'jointcorr-spine jointcorr-waist jointcorr jointfix jointtwist-limb jointtwist-neck jointtwist-spine layer-ao',
    'lib mobile online-controls-en online-errors-en online-import online-language online-preview online-project-en',
    'online-project online-style-en photo-scenes photo-stages rom scapula03 smplx-import ssoutline stage-felt stage-graffiti stage-suede-dohyo static-project store studio-state studio support-pins',
    'tissue-arm tissue-edit tissue-flexion tissue-foot tissue-glute tissue-hip tissue-leg tissue-nape tissue-neck',
    'tissue-playback tissue-roll-normals tissue-skin tissue-spine tissue-static tissue-thigh-twist tissue-thigh',
    'tissue-trunk tissue-waist tissue toon-r6 ui view-body view-codec view-stage wardrobe-drape wardrobe-finish',
    'wardrobe-hip wardrobe-palettes wardrobe-ui wardrobe world-lighting world-objects wristfix-r3',
  ].join(' '), '.js'),
  ...names('site/vendor/addons/', 'BufferGeometryUtils CSS2DRenderer GLTFLoader meshopt_decoder.module OrbitControls TransformControls', '.js'),
  'site/vendor/three.module.min.js', 'site/vendor/libs/lz-string.min.js',
  'site/model/wardrobe/index.json', 'site/model/hair-v5.glb', 'site/model/stages/kokugikan-suede.glb', ...models,
  ...staticBases.map(id => 'site/anim/' + id + '-v3r3.json'),
  ...Object.entries(previews).flatMap(([group, list]) => names('site/studio-previews/' + group + '-', list, '.webp')),
]);

function source(root, relative) {
  const segments = relative.split('/');
  if (segments.some(s => !/^[\w-][\w.-]*$/.test(s))) throw Error('Invalid release path: ' + relative);
  const file = segments.pop();
  for (const segment of segments) root = directory(join(root,segment));
  return regular(join(root,file));
}

function releases(root, create=false) {
  const out = directory(join(directory(root),'out'),create);
  return directory(join(out,'studio-releases'),create);
}

export function buildRelease(root=workspace) {
  if (models.size !== 32 || staticBases.length !== 10) throw Error('Review changed static asset catalog');
  const output = resolve(releases(root,true));
  const staging = mkdtempSync(join(output,'.stage-'));
  const files = [];
  function write(path, data) {
    const target = join(staging,path);
    mkdirSync(dirname(target), {recursive:true});
    writeFileSync(target,data,{flag:'wx'});
    files.push({path,size:data.length,sha256:digest(data)});
  }
  try {
    write('package.json',Buffer.from('{"private":true,"type":"module"}\n'));
    const cached = new Set();
    for (const path of releaseFiles) {
      const data = readFileSync(source(root,path));
      if (path.startsWith('site/anim/')) {
        const pose = JSON.parse(data);
        if (pose.static !== true || !Array.isArray(pose.frames) || pose.frames.length !== 1 ||
            path !== 'site/anim/' + pose.id + '-v3r3.json') throw Error('Expected a single static frame: ' + path);
      }
      write(path,data);
      const model = models.has(path);
      if (!model && (!/\.(js|css)$/.test(path) || data.length < 1024)) continue;
      const key = assetKey(data,model);
      if (cached.has(key)) continue;
      cached.add(key);
      const input = model ? packBody(data) : data;
      for (const [encoding,decode] of [['br',brotliDecompressSync],['gzip',gunzipSync]]) {
        const relative = 'out/studio-assets/' + key + '.' + encoding;
        const file = source(root,relative);
        const compressed = prepared(key,encoding,dirname(file));
        if (!compressed || !decode(compressed,{maxOutputLength:input.length}).equals(input))
          throw Error('Precompressed asset mismatch: ' + path);
        write(relative,Buffer.concat([Buffer.from(digest(compressed),'hex'),compressed]));
      }
    }
    const bytes = manifest(files);
    const id = digest(bytes);
    writeFileSync(join(staging,'manifest.json'),bytes,{flag:'wx'});
    const target = join(output,id);
    if (lstatSync(target,{throwIfNoEntry:false})) verifyRelease(target,id);
    else {
      verifyRelease(staging,id);
      renameSync(staging,target);
    }
    return id;
  } finally {
    if (dirname(staging) === output && lstatSync(staging,{throwIfNoEntry:false})?.isDirectory())
      rmSync(staging,{recursive:true});
  }
}

if (import.meta.main) {
  const [command,id,...extra] = process.argv.slice(2);
  if (command === 'build' && id === undefined) console.log(buildRelease());
  else if (command === 'verify' && !extra.length) {
    checkId(id);
    verifyRelease(join(releases(workspace),id),id);
    console.log(id);
  } else throw Error('Usage: node deploy/studio/package.mjs build | verify <id>');
}
