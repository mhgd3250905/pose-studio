// Exercise the CLI exactly as two Agents would. Never use a user's live daemon
// or the user's editing origin. Encoding is optional and tested separately.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, open, serve } from './harness.mjs';
import { HAIR_STYLES, CAP_COLOR_STYLES } from '../site/hair-catalog.js';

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
    ['cel','shinkai','indie','pen','watercolor','oil','oil-classic','gouache','arcane','ghibli','cel-anime','court-ink','pop-noir','risograph','concept-paint','fashion-ink','wool-felt','vinyl-toy']);
  const sceneIds = ['dancehall','rooftop','court','stage','battle-stage','graffiti-cypher','neon-block','felt-stage','suede-dohyo'];
  assert.deepEqual(schema.scenes.map(s=>s.split('(')[0]),sceneIds);
  assert.deepEqual(schema.photoThemes.map(s=>s.split('(')[0]),[...sceneIds,'transparent']);
  assert.equal(schema.defaults.look.scene,'dancehall');
  assert.deepEqual(schema.outfits.map(x=>x.id), ['flow-03','flow-sprint','flow-warmup','flow-dragon']);
  assert.deepEqual(schema.hair.styles, HAIR_STYLES.map(x=>x.id));
  const body = run(['schema','--section','body']).schema.bodyShape;
  assert.equal(body.available,true);
  assert.equal(body.params.length,12);
  assert.equal(body.presets.length,6);
  assert.equal(body.params.find(x=>x.id==='headSize').min,-25);
  assert.deepEqual(schema.lenses.map(s=>s.split('(')[0]), ['standard','wide','fisheye','panoramic','dof','impact']);
  const camSchema = run(['schema','--section','camera']).schema;
  const auditSchema = run(['schema','--section','audit']).schema;
  assert.ok(auditSchema.jointIds.includes('leftUpperArm') && auditSchema.surfaceParts.includes('rightShoulder'));
  for (const kind of ['position','pin','floor','rom','angle','height','trend','turn','contactOrder']) {
    assert.ok(Array.isArray(auditSchema.checkFields[kind]),kind);
  }
  assert.equal(camSchema.camera.lenses.length, 6);
  assert.ok(camSchema.camera.operations.includes('lens') && camSchema.camera.operations.includes('roll') && camSchema.camera.operations.includes('floor'));
  assert.ok(camSchema.cameraTrack.wave && camSchema.cameraTrack.roll);
  const catalog = run(['schema','--section','look']).schema;
  assert.deepEqual(catalog.hair.capStyles, [...CAP_COLOR_STYLES]);
  assert.deepEqual(catalog.bodyShape, body);
  assert.deepEqual(catalog.photo.sizes['16:9'].preview, [800,450]);
  const looks = catalog.wardrobe;
  assert.equal(looks.body, 'body-next3.glb');
  assert.equal(looks.inspecting, false);
  for (const slot of Object.values(looks.slots)) assert.ok(slot.every(x=>x.fit==='next3' || x.id==='none'));
  // A downloaded workbench item, a raw spec and share codes all follow the
  // same path for body shape, including formerly non-featured hairstyles.
  const download = {type:'pose',format:'apply',name:'body handoff',payload:{
    base:'bboy-airchair-a',pose:{neck:[-3,-50,1]},rom:{on:false},pelvisOffset:[.05,-.6,-.12]}};
  const original = run(['apply','-','--body-preset','petite','--head-size','-12','--ground',
    '--code-out',file('body.txt'),'--spec-out',file('body.json')],download);
  assert.equal(original.bodyShape.state.height,-8);
  assert.equal(original.look.bodyShape.headSize,-12);
  assert.ok(Math.abs(original.analysis.minY_cm)<0.10);
  const patch = run(['patch','-','--head-size','-15'],{look:{hair:{style:'cap',cap:'#526986'}}});
  assert.deepEqual(patch.look.bodyShape,{...original.look.bodyShape,headSize:-15});
  assert.equal(patch.look.hair.style,'cap');
  assert.equal(patch.bodyShape.measurements.statureCm,original.bodyShape.measurements.statureCm);
  run(['export','--format','asset','--out',file('shaped-asset.txt')]);
  for (const value of [-26,29,0.3,'-15',null]) run(['patch','-'],{look:{bodyShape:{headSize:value}}},/headSize/);
  run(['patch','-'],{look:{bodyShape:{preset:'typo'}}},/preset/);
  run(['patch','-'],{look:{bodyShape:{pinHeight:0}}},/pinHeight/);
  run(['patch','-'],{look:{bodyShape:{head:1}}},/bodyShape/);
  run(['patch','-'],{look:{hair:{cap:'unknown'}}},/hair.cap/);
  run(['apply','-'],{...download,format:'hand'},/type/);
  run(['apply','-'],{format:'pose-studio-v5pose@1'},/code/);
  run(['apply','--head-size','0.25'],undefined,/head-size/);
  run(['render','--fx','unknown'],undefined,/--fx/);
  assert.deepEqual(run(['inspect']).look,patch.look,'invalid input changed the live character');
  const v5 = {format:'pose-studio-v5pose@1',pose:{local:{}},code:original.shareCode};
  for(const [args,input] of [[[file('body.json')]], [['--code-file',file('body.txt')]], [['-'], v5]]) {
    assert.equal(run(['apply']).bodyShape.preset,'standard');
    const result=run(['apply',...args],input);
    assert.deepEqual(result.look,original.look);
    assert.deepEqual(result.pelvisOffset,original.pelvisOffset);
    assert.deepEqual(result.camera,original.camera);
    assert.equal(result.rom.on,false);
  }
  const justHead=run(['apply','-','--head-size','-8','--keep-cam','--quality','2k','--ratio','16:9',
    '--out',file('small-head.png'),'--spec-out',file('small-head.json')],v5);
  assert.deepEqual(justHead.look,{...original.look,bodyShape:{...original.look.bodyShape,headSize:-8}});
  assert.deepEqual(justHead.pelvisOffset,original.pelvisOffset);
  assert.deepEqual(justHead.camera,original.camera);
  assert.deepEqual(justHead.rom,original.rom);
  assert.deepEqual([justHead.outputs[0].width,justHead.outputs[0].height],[1920,1080]);
  const before = readFileSync(file('small-head.json'),'utf8');
  run(['apply',file('small-head.json'),'--spec-out',file('small-head.json')],undefined,/同一文件/);
  run(['apply','--out',file('dupe.png'),'--inspect',file('dupe.png')],undefined,/同一文件/);
  assert.equal(readFileSync(file('small-head.json'),'utf8'),before);
  const asset=run(['apply','--code-file',file('shaped-asset.txt')]);
  assert.deepEqual(asset.look,patch.look);
  const selected=run(['apply','-','--head-size','-9'],{look:{bodyShape:{preset:'athletic',armLength:1}}});
  assert.equal(selected.bodyShape.state.armLength,1);
  assert.equal(selected.bodyShape.state.headSize,-9);
  assert.equal(selected.bodyShape.state.shoulderWidth,10);
  const poster=run(['render','--out',file('body-fx.png'),'--ratio','1:1','--blur','soft','--fx','poster','--no-shadow']);
  assert.deepEqual([poster.output.width,poster.output.height],catalog.photo.sizes['1:1'].preview);
  const { recipes } = run(['recipes']);
  assert.ok(recipes.length >= 16, `expected >= 16 recipes including tactile & dragon recipes, got ${recipes.length}`);
  for (const id of ['vinyl-toy-puffer','wool-felt-miniature','dragon-kungfu-stance']) {
    assert.ok(recipes.some(r => r.id === id), `missing recipe ${id}`);
  }
  for (const item of recipes) {
    const outfit = looks.palettes.looks.find(l=>l.id===item.look.wardrobe.look);
    assert.ok(outfit && schema.hair.styles.includes(item.look.hair.style) && sceneIds.includes(item.look.scene), item.id);
    const r = run(['apply','--recipe',item.id,'--out',file(item.id+'.png')]);
    assert.equal(r.look.wardrobe.top, item.look.wardrobe.top ?? outfit.top, item.id);
    assert.equal(r.look.wardrobe.bottom, item.look.wardrobe.bottom ?? outfit.bottom, item.id);
    assert.equal(r.look.wardrobe.footwear, item.look.wardrobe.footwear ?? outfit.footwear, item.id);
    assert.equal(r.look.hair.style, item.look.hair.style);
    assert.equal(r.look.art, item.look.art);
    assert.equal(r.look.scene, item.look.scene);
    if (['dancehall-sit','stage-airchair','stage-handstand','battle-puffer-freeze','neon-risograph-airchair'].includes(item.id)) {
      assert.equal(r.analysis.insideSupport, true, item.id);
      assert.ok(Math.abs(r.analysis.minY_cm)<0.1, item.id);
    }
    assert.equal(r.rom.overCount, 0, item.id);
  }
  // Verify new CLI outfit/slot flags (--outfit/--top/--bottom/--footwear) & tactile transparent cutouts
  const dragonCli = run(['apply','--outfit','flow-dragon','--art','vinyl-toy','--theme','transparent','--ratio','1:1','--out',file('vinyl-cutout.png')]);
  assert.equal(dragonCli.look.wardrobe.top, 'jumpsuit');
  assert.equal(dragonCli.look.wardrobe.bottom, 'none');
  assert.equal(dragonCli.look.wardrobe.footwear, 'retro-runner');
  assert.equal(dragonCli.look.art, 'vinyl-toy');
  const swapCli = run(['patch','--top','puffer-jacket','--bottom','loose-pants','--footwear','court-af','--art','wool-felt','--theme','transparent','--ratio','1:1','--out',file('felt-cutout.png')]);
  assert.equal(swapCli.look.wardrobe.top, 'puffer-jacket');
  assert.equal(swapCli.look.wardrobe.bottom, 'loose-pants');
  assert.equal(swapCli.look.wardrobe.footwear, 'court-af');
  assert.equal(swapCli.look.art, 'wool-felt');
  run(['apply','--top','unknown-top'], undefined, /wardrobe\.top/);
  run(['inspect','--outfit','flow-dragon'], undefined, /--outfit/);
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
  const keys = [{t:0},{t:0.25,poseDelta:{head:[0,20,0]},ease:'inout'}];
  const project = {type:'project',format:'project',name:'动画',payload:{
    look:{bodyShape:{preset:'lean'},art:'pen'},sequence:{duration:0.25,fps:24,keyframes:keys}}};
  run(['apply','-'],project,/animate/);
  run(['animate','-','--code-out',file('invalid.txt')],project,/--code-out/);
  const motion = run(['animate','-','--strip',file('strip.png'),'--ratio','3:4','--theme','transparent',
    '--fps','8','--head-size','-10','--frames-dir',file('frames'),'--spec-out',file('motion.json')], project);
  const storedMotion=JSON.parse(readFileSync(file('motion.json'),'utf8'));
  assert.deepEqual(storedMotion.keyframes,keys);
  assert.equal(storedMotion.fps,8);
  assert.equal(motion.look.bodyShape.headSize,-10);
  const replay = run(['animate',file('motion.json')]);
  for(const k of ['look','camera','keyframes','fps','totalFrames']) assert.deepEqual(replay[k],motion[k]);
  assert.equal(motion.look.art,'pen');
  assert.equal(motion.totalFrames,3);
  assert.equal(readdirSync(file('frames')).length,3);
  assert.equal(motion.outputs[1].height,800);
  assert.equal(run(['stop']).stopped,true);

  // Verify standalone mocap subcommand (help, inspect recognition, and argument guardrails).
  const mocapHelp = spawnSync(process.execPath, ['tools/pose-cli.mjs', 'mocap', 'help'], { env, windowsHide: true, encoding: 'utf8' });
  assert.equal(mocapHelp.status, 0, mocapHelp.stderr);
  assert.match(mocapHelp.stdout, /mocap inspect/);
  assert.match(mocapHelp.stdout, /--sequence-only/);
  const emptyMocapDir = file('mocap-empty');
  mkdirSync(emptyMocapDir, { recursive: true });
  assert.equal(run(['mocap', 'inspect', emptyMocapDir]).recognized, false);
  const miniMocapDir = file('mocap-mini');
  mkdirSync(miniMocapDir, { recursive: true });
  writeFileSync(join(miniMocapDir, 'motion.json'), JSON.stringify({ format: 'smplx-motion@1', fps: 24, frames: [{ f: 0 }] }));
  writeFileSync(join(miniMocapDir, 'camera.json'), JSON.stringify({ format: 'motionlab-camera@1', frames: [{ f: 0 }] }));
  const inspectedMocap = run(['mocap', 'inspect', miniMocapDir]);
  assert.equal(inspectedMocap.recognized, true);
  assert.equal(inspectedMocap.kind, 'motionlab');
  assert.equal(inspectedMocap.sourceInfo.fps, 24);
  assert.equal(inspectedMocap.sourceInfo.hasCamera, true);
  run(['mocap', 'run', emptyMocapDir, '--out-dir', file('mocap-out-bad')], undefined, /未在该目录中检测到/);
  const sourceBefore = readdirSync(miniMocapDir).map(name => [name,readFileSync(join(miniMocapDir,name))]);
  run(['mocap', 'run', miniMocapDir, '--out-dir', miniMocapDir], undefined, /输出目录不能用动捕源目录/);
  assert.deepEqual(readdirSync(miniMocapDir).map(name => [name,readFileSync(join(miniMocapDir,name))]), sourceBefore);
  run(['mocap', 'run', miniMocapDir, '--ray-align', '2.5'], undefined, /--ray-align/);
  run(['mocap', 'run', miniMocapDir, '--versions', 'x'], undefined, /--versions/);

  // A generated link must also work in a clean, independent editor.
  b = await browser();
  const { p, errs } = await open(b,shot.webUrl);
  await p.waitForFunction(()=>window.__poseStudio.wardrobe.selection.top==='fitted-long');
  const handoff = await p.evaluate(()=>window.__poseStudio.agent.inspect());
  assert.deepEqual(handoff.look,shot.look);
  assert.deepEqual(handoff.camera,shot.camera);
  assert.equal(handoff.scapula03,shot.scapula03);
  assert.deepEqual(errs,[]);
  for (const [name,w,h,alpha] of [['small-head.png',1920,1080,255],['poster.png',600,800,255],['cutout.png',1600,1600,0],['vinyl-cutout.png',640,640,0],['felt-cutout.png',640,640,0],['frames/frame_0001.png',600,800,0]]) {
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
