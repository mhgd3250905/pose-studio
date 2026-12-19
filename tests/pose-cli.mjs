// Exercise the CLI exactly as two Agents would. Never use a user's live daemon
// or the user's editing origin. Encoding is optional and tested separately.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { browser, open, serve } from './harness.mjs';

mkdirSync('tests/out', {recursive:true});
const dir = mkdtempSync(join('tests/out', 'pose-cli-'));
const file = name => join(dir, name);
const env = { ...process.env, POSE_CLI_SESSION: dir };
function run(args, input, failure) {
  const r = spawnSync(process.execPath, ['tools/pose-cli.mjs', ...args], {
    env, windowsHide: true, timeout: 200000, encoding: 'utf8',
    input: input === undefined ? undefined : JSON.stringify(input),
  });
  if (r.error) throw r.error;
  if (failure) {
    assert.notEqual(r.status, 0);
    assert.match(JSON.parse(r.stderr).error, failure);
    return;
  }
  assert.equal(r.status, 0, r.stderr);
  const result = JSON.parse(r.stdout);
  assert.equal(result.ok, true);
  return result;
}
const version=JSON.parse(readFileSync('package.json','utf8')).version;
const cliVersion=spawnSync(process.execPath,['tools/pose-cli.mjs','--version'],{env,windowsHide:true,encoding:'utf8'});
assert.equal(cliVersion.status,0,cliVersion.stderr);
assert.equal(cliVersion.stdout.trim(),version);
assert.equal(readFileSync('skills/pose-studio/SKILL.md','utf8').match(/^  version: "([^"]+)"/m)?.[1],version);
const server = await serve('site', 0);
let b;
try {
  const { schema } = run(['schema']);
  assert.deepEqual([schema.version,schema.studio,schema.body], ['pose-agent@4','next','next3']);
  assert.deepEqual(schema.artStyles.map(s=>s.split('(')[0]),
    ['cel','shinkai','indie','pen','watercolor','oil','oil-classic','gouache','arcane','ghibli','cel-anime','court-ink','pop-noir','risograph','concept-paint','fashion-ink']);
  const sceneIds = ['dancehall','rooftop','court','stage','battle-stage','graffiti-cypher','neon-block'];
  assert.deepEqual(schema.scenes.map(s=>s.split('(')[0]),sceneIds);
  assert.deepEqual(schema.photoThemes.map(s=>s.split('(')[0]),[...sceneIds,'transparent']);
  assert.equal(schema.defaults.look.scene,'dancehall');
  assert.deepEqual(schema.outfits.map(x=>x.id), ['flow-03','flow-sprint','flow-warmup']);
  assert.deepEqual(schema.hair.styles, ['spiky','buzz','mid','wolf','slick','dreads','afro','bun','none']);
  assert.deepEqual(schema.lenses.map(s=>s.split('(')[0]), ['standard','wide','fisheye','panoramic','dof','impact']);
  const camSchema = run(['schema','--section','camera']).schema;
  assert.equal(camSchema.camera.lenses.length, 6);
  assert.ok(camSchema.camera.operations.includes('lens') && camSchema.camera.operations.includes('roll') && camSchema.camera.operations.includes('floor'));
  assert.ok(camSchema.cameraTrack.wave && camSchema.cameraTrack.roll);
  const looks = run(['schema','--section','look']).schema.wardrobe;
  assert.equal(looks.body, 'body-next3.glb');
  assert.equal(looks.inspecting, false);
  for (const slot of Object.values(looks.slots)) assert.ok(slot.every(x=>x.fit==='next3' || x.id==='none'));
  const { recipes } = run(['recipes']);
  for (const item of recipes) {
    const outfit = looks.palettes.looks.find(l=>l.id===item.look.wardrobe.look);
    assert.ok(outfit && schema.hair.styles.includes(item.look.hair.style) && sceneIds.includes(item.look.scene), item.id);
    const r = run(['apply','--recipe',item.id,'--out',file(item.id+'.png')]);
    assert.equal(r.look.wardrobe.top, item.look.wardrobe.top ?? outfit.top, item.id);
    assert.equal(r.look.wardrobe.bottom, item.look.wardrobe.bottom ?? outfit.bottom, item.id);
    assert.equal(r.look.hair.style, item.look.hair.style);
    assert.equal(r.look.art, item.look.art);
    assert.equal(r.look.scene, item.look.scene);
    if (['dancehall-sit','stage-airchair','stage-handstand','battle-puffer-freeze','neon-risograph-airchair'].includes(item.id)) {
      assert.equal(r.analysis.insideSupport, true, item.id);
      assert.ok(Math.abs(r.analysis.minY_cm)<0.1, item.id);
    }
    assert.equal(r.rom.overCount, 0, item.id);
  }
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const shot = run(['apply','--recipe','rooftop-wave','-','--web-url',url,
    '--spec-out',file('pose.json'),'--code-out',file('code.txt'),'--out',file('poster.png'),
    '--inspect',file('inspect.png')], {
    look:{art:'ghibli', scene:'none', hair:{color:'brown'}, wardrobe:{colors:{top:'#719892'}}},
    camera:{ortho:true,orbit:[-8,2]}, ik:{scapula03:0.25}, rom:{profile:'trainer'},
  });
  assert.equal(shot.scapula03,0.25);
  assert.equal(shot.look.scene,'dancehall','retired scene in a saved spec');
  assert.equal(shot.look.hair.style,'spiky');
  assert.equal(shot.look.wardrobe.top,'fitted-long');
  assert.equal(shot.look.wardrobe.colors.top,'#719892');
  const link = new URL(shot.webUrl);
  assert.equal(link.origin,new URL(url).origin);
  assert.equal(link.searchParams.get('studio'),'next');
  assert.equal(link.searchParams.get('inspect'),'0');
  assert.equal(link.hash,'#p='+shot.shareCode);
  const { value:spec } = run(['export','--format','spec']);
  assert.deepEqual(spec,JSON.parse(readFileSync(file('pose.json'),'utf8')));
  assert.equal(spec.rom.profile,'trainer');
  assert.equal(spec.scapula03,0.25);
  assert.equal(spec.camera.state.o,1);
  run(['export','--format','asset','--out',file('asset.txt')]);
  assert.equal(run(['export','--format','kp2d']).value.image.width,1600);
  run(['patch','-'], {look:{wardrobe:{top:'tee'}}}, /wardrobe.top/);
  run(['patch','-'], {pose:{misspelled:[0,0,0]}}, /misspelled/);
  const patched = run(['patch','-'],{look:{hair:{style:'bun',cap:'navy'}}});
  assert.equal(patched.backend.pid,shot.backend.pid);
  assert.equal(patched.look.hair.color,'brown');
  assert.equal(patched.look.hair.style,'bun');
  assert.equal(patched.look.hair.cap,'navy');
  assert.equal(patched.look.wardrobe.top,'fitted-long');
  assert.equal(run(['patch','-'],{look:{art:'sketch'}}).look.art,'pen','retired charcoal in a saved spec');
  assert.equal(run(['status','--session',dir+'-other']).running,false);
  const fresh = run(['apply']);
  assert.equal(fresh.look.hair.style,'spiky');
  assert.equal(fresh.look.art,'court-ink');
  assert.equal(fresh.look.scene,'dancehall');
  assert.equal(fresh.look.wardrobe.top,'fitted-tee');
  assert.equal(fresh.scapula03,0);
  assert.equal(fresh.rom.profile,'guard');
  assert.equal(fresh.camera.o,undefined);
  assert.equal(fresh.camera.l,undefined);
  assert.equal(fresh.camera.r,undefined);
  assert.equal(fresh.camera.fl,undefined);

  // Optical lens, Dutch roll, and floor low-angle camera CLI flags + spec/code round-trip + validation.
  run(['apply','--lens','bad-lens'], undefined, /--lens/);
  run(['apply','--roll','45'], undefined, /--roll/);
  run(['apply','-'], {camera:{ortho:true,lens:'fisheye'}}, /正交/);
  const rigShot = run(['apply','--recipe','battle-puffer-freeze','-','--lens','fisheye','--roll','-15',
    '--web-url',url,'--spec-out',file('rig-pose.json'),'--code-out',file('rig-code.txt'),
    '--out',file('rig-poster.png'),'--inspect',file('rig-inspect.png')], {
    camera: { floor: { heightCm: 12, aim: 'high', spot: [0.3, 1.7] } },
  });
  assert.equal(rigShot.camera.l,'fisheye');
  assert.equal(rigShot.camera.r,-15);
  assert.equal(rigShot.camera.fl,1);
  assert.equal(rigShot.camera.f,104);
  assert.ok(Math.abs(rigShot.camera.p[1]-0.12)<0.015,`expected 12cm floor cam, got ${rigShot.camera.p[1]}`);
  const rigRestored = run(['apply','--code-file',file('rig-code.txt')]);
  assert.deepEqual(rigRestored.camera, rigShot.camera);
  const rigPatched = run(['patch','-'], { camera: { floor: false, lens: 'dof', roll: 0 } });
  assert.equal(rigPatched.camera.fl, undefined);
  assert.equal(rigPatched.camera.l, 'dof');
  assert.equal(rigPatched.camera.r, undefined);
  const bullet = run(['animate','-','--strip',file('bullet-strip.png'),'--ratio','16:9'], {
    base: 'bboy-airchair-a', duration: 0.25, fps: 8,
    look: { art: 'pop-noir', scene: 'neon-block' },
    camera: { floor: { heightCm: 15, aim: 'mid' }, lens: 'fisheye', roll: -12 },
    keyframes: [{ t: 0, ground: true }],
    cameraTrack: { orbit: 360, wave: 0.3, keys: [{ t: 0, roll: -12 }, { t: 0.25, roll: 12 }] },
  });
  assert.equal(bullet.totalFrames, 3);
  assert.equal(bullet.camera.l, 'fisheye');
  assert.equal(bullet.camera.fl, 1);

  for (const args of [[file('pose.json')],['--code-file',file('asset.txt')],['--code-file',file('code.txt')]]) {
    const restored = run(['apply',...args]);
    assert.deepEqual(restored.look,shot.look);
    assert.deepEqual(restored.camera,shot.camera);
    assert.equal(restored.scapula03,shot.scapula03);
    assert.deepEqual(restored.hands,shot.hands);
  }
  run(['render','--photo','--theme','transparent','--hires','--ratio','1:1','--out',file('cutout.png')]);
  const motion = run(['animate','-','--strip',file('strip.png'),'--ratio','3:4','--theme','transparent',
    '--frames-dir',file('frames')], {duration:0.25,fps:8,keyframes:[{t:0},{t:0.25,poseDelta:{head:[0,20,0]}}]});
  assert.equal(motion.totalFrames,3);
  assert.equal(readdirSync(file('frames')).length,3);
  assert.equal(motion.outputs[1].height,800);
  assert.equal(run(['stop']).stopped,true);

  // A generated link must also work in a clean, independent editor.
  b = await browser();
  const { p, errs } = await open(b,shot.webUrl);
  await p.waitForFunction(()=>window.__poseStudio.wardrobe.selection.top==='fitted-long');
  const handoff = await p.evaluate(()=>window.__poseStudio.agent.inspect());
  assert.deepEqual(handoff.look,shot.look);
  assert.deepEqual(handoff.camera,shot.camera);
  assert.equal(handoff.scapula03,shot.scapula03);
  assert.deepEqual(errs,[]);
  for (const [name,w,h,alpha] of [['poster.png',600,800,255],['cutout.png',1600,1600,0],['frames/frame_0001.png',600,800,0]]) {
    const px = await p.evaluate(async encoded=>{
      const im = new Image();
      im.src='data:image/png;base64,'+encoded;
      await im.decode();
      const c = document.createElement('canvas');
      c.width=c.height=40;
      const g = c.getContext('2d');
      g.drawImage(im,0,0,40,40);
      const data=g.getImageData(0,0,40,40).data;
      return [im.width,im.height,data[3],data.some((x,i)=>i%4===3 && x===255)];
    },readFileSync(file(name),'base64'));
    assert.deepEqual(px,[w,h,alpha,true],name);
  }
  console.log('Pose Studio V4 CLI passed', recipes.length,'recipes, session, edits, handoff and exports');
} finally {
  await b?.close();
  server.close();
  run(['stop']);
}
