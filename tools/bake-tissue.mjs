// node tools/bake-tissue.mjs — regenerate the optional Next 03 motion cache.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { BLOCK, CLIP, FORMAT, SCALE, poseHash, skinHash, readClip } from '../site/tissue-playback.js';

const site = rel => new URL('../site/' + rel, import.meta.url);
const three = site('vendor/three.module.min.js').href;
registerHooks({ resolve(name, context, next) {
  return name === 'three' ? {url:three,shortCircuit:true} : next(name,context);
} });

export async function makeRig({ playback, staticPose, interactive, bake, outfit = false } = {}) {
  const [{GLTFLoader}, {MeshoptDecoder}, {installJointFix}, {createTissue}] = await Promise.all([
    import(site('vendor/addons/GLTFLoader.js')), import(site('vendor/addons/meshopt_decoder.module.js')),
    import(site('jointfix.js')), import(site('tissue.js')),
  ]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let outfitRig;
  if (outfit) {
    const {prepareWardrobe} = await import(site('wardrobe.js'));
    const oldLocation = globalThis.location, oldFetch = globalThis.fetch;
    try {
      globalThis.location = new URL('http://localhost/?clean=1&top=fitted-tee&bottom=loose-pants&footwear=flow-shoes');
      globalThis.fetch = async url => new Response(fs.readFileSync(new URL(url)));
      outfitRig = await prepareWardrobe({loader,nextBody:'next3',inspectOnLoad:false,
        onGarmentLoaded({meshes,correctives}) {
          skinned.push(...meshes);
          fix.registerMeshes(meshes,correctives);
        },
        onGarmentUnloaded({meshes}) {
          for (const m of meshes) skinned.splice(skinned.indexOf(m),1);
          fix.unregisterMeshes(meshes);
        },
      });
    } finally { globalThis.fetch = oldFetch; globalThis.location = oldLocation; }
  }
  const body = outfitRig?.body ?? await loader.parseAsync(new Uint8Array(fs.readFileSync(site('model/wardrobe/body-next3.glb'))).buffer,'');
  const root = body.scene, bones = {}, skinned = [];
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) skinned.push(o);
  });
  // Match the hierarchy used by initModel, including the corrective helpers.
  const hierarchy = fs.readFileSync(site('app.js'),'utf8').match(/const PARENT = (\{[\s\S]*?\});/)[1];
  const parents = Object.fromEntries([...hierarchy.matchAll(/(\w+):\s*'(\w+)'/g)].map(([,id,parent])=>[id,parent]));
  for (const side of ['left','right']) {
    parents[side+'Toe'] = side+'Foot';
    for (let k=1;k<=8;k++) {
      parents[side+'ForearmTwist'+k] = parents[side+'WristBend'+k] = side+'Forearm';
      parents[side+'ShoulderBlend'+k] = side+'Scapula';
      parents[side+'HipBlend'+k] = parents['crotchBlend'+k] = 'pelvis';
    }
  }
  for (const [child,parent] of Object.entries(parents)) if (bones[child] && bones[parent]) bones[parent].attach(bones[child]);
  for (const bone of Object.values(bones)) bone.quaternion.identity();
  root.updateMatrixWorld(true);
  let tissue;
  const fix = installJointFix({bones,renderer:{render(){}},skinned,json:body.parser.json,
    meshCorrectives:outfitRig?.meshCorrectives,afterPose:()=>tissue?.update()});
  root.updateMatrixWorld(true);
  const geometry = skinned[1].geometry;
  const hash = skinHash(geometry);
  tissue = createTissue({bones,skinned,version:3,playback,staticPose,interactive,bake:bake?.(geometry,bones)});
  outfitRig?.applyCoverage();
  const {frames} = JSON.parse(fs.readFileSync(site('anim/flare-arm8legs-v3r3.json'),'utf8'));
  function pose(i) {
    const fr = typeof i === 'number' ? frames[i] : i;
    for (const [id,q] of Object.entries(fr.q)) bones[id].quaternion.fromArray(q).normalize();
    bones.pelvis.position.fromArray(fr.p);
    bones.torso.userData.scapula03 = fr.scapula03 || 0;
    root.updateMatrixWorld(true);
    fix.update();
  }
  return {hash,frames,pose,geometry,skinned,bones,fix,tissue,wardrobe:outfitRig?.controller};
}

function encode(hash, rows, ids) {
  const table = 16 + 2*ids.length;
  const header = Buffer.alloc(table + 20*rows.length);
  [FORMAT,hash,rows.length,ids.length].forEach((n,i)=>header.writeUInt32LE(n,4*i));
  ids.forEach((id,i)=>header.writeUInt16LE(id,16+2*i));
  const chunks = [header];
  const previous = new Int16Array(ids.length*3);
  for (const [f,row] of rows.entries()) {
    const bytes = Buffer.alloc(ids.length*9);
    if (f % BLOCK === 0) previous.fill(0);
    let cursor = 0;
    for (let axis=0; axis<3; axis++) {
      let prior = 0;
      for (let i=0; i<ids.length; i++) {
        const k = 3*i + axis, q = row.offset[3*ids[i]+axis];
        const step = q-previous[k], symbol = step-prior;
        previous[k] = q;
        prior = step;
        if (Math.abs(symbol)<128) bytes.writeInt8(symbol,cursor++);
        else { bytes[cursor++] = 128; cursor = bytes.writeInt16LE(symbol,cursor); }
      }
    }
    const p = table+20*f;
    header.writeUInt32LE(row.hash,p);
    header.writeUInt32LE(cursor,p+4);
    [...row.turns,row.bend].forEach((v,i)=>header.writeFloatLE(v,p+8+4*i));
    chunks.push(bytes.subarray(0,cursor));
  }
  return Buffer.concat(chunks);
}

async function bakeClip() {
  const rows = [], active = new Set();
  const rig = await makeRig({bake(geometry,bones) {
    const p = geometry.attributes.position.array;
    const before = p.slice();
    return {
      begin() { before.set(p); },
      end(turns,bend) {
        const offset = new Int16Array(p.length);
        for (let i=0;i<p.length;i++) {
          const q = Math.round((p[i]-before[i])*SCALE);
          assert.ok(Math.abs(q)<32768);
          if (q) { active.add(Math.floor(i/3)); offset[i]=q; }
        }
        rows.push({offset,turns,bend,hash:poseHash(bones)});
      },
    };
  }});
  for (let i=0;i<rig.frames.length;i++) rig.pose(i);
  assert.equal(rows.length,rig.frames.length);
  const ids = [...active].sort((a,b)=>a-b);
  const packed = encode(rig.hash,rows,ids);
  const clip = readClip(new Uint8Array(packed).buffer,rig.hash,rig.geometry.attributes.position.count);
  for (let f=rows.length-1;f>=0;f--) {
    const decoded = clip.decode(f), expected = rows[f].offset;
    for (let i=0;i<ids.length;i++) for (let k=0;k<3;k++) assert.equal(decoded[3*i+k],expected[3*ids[i]+k]);
  }
  const compressed = gzipSync(packed,{level:9});
  fs.writeFileSync(CLIP,compressed);
  console.log({frames:rows.length,vertices:ids.length,packed:packed.length,compressed:compressed.length});
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await bakeClip();
