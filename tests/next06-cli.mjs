// Run from the repository root. Parser and missing-asset checks run even on a
// clean checkout. The full browser exercise needs the two local fitted GLBs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

mkdirSync('tests/out', {recursive:true});
const dir = mkdtempSync(join('tests/out','next06-cli-'));
const file = name => join(dir,name);
const read = name => JSON.parse(readFileSync(file(name),'utf8'));
const env = {...process.env, POSE_CLI_SESSION:dir};

function run(args, input, failure, options = {}) {
  const r = spawnSync(process.execPath,['tools/pose-cli.mjs',...args], {
    env:{...env,...options}, windowsHide:true, encoding:'utf8', timeout:200000, maxBuffer:16*1024*1024,
    input:input === undefined ? undefined : JSON.stringify(input),
  });
  if (r.error) throw r.error;
  if (failure) {
    assert.notEqual(r.status,0,args.join(' '));
    assert.match(JSON.parse(r.stderr).error,failure);
    return;
  }
  assert.equal(r.status,0,r.stderr);
  const result = JSON.parse(r.stdout);
  assert.equal(result.ok,true);
  return result;
}

const next = ['--char','next06'];
const black = ['--variant','black'];
const ink = ['--art','court-ink'];
const look = ['--next06-look',JSON.stringify({eyes:'calm',body:'#37bdaf',tilt:9})];
run(['apply',...next,'--variant','bad'],undefined,/variant/);
run(['apply',...next,'--next06-look','[]'],undefined,/next06-look/);
run(['apply',...next,'--felt-suit','bare'],undefined,/felt-suit/);
run(['apply',...next,'--face','smile'],undefined,/face/);
run(['apply','--char','next03',...look],undefined,/Next 06/);
run(['apply',...black,...ink],undefined,/固定造型/);
run(['animate','--clip','Flare',...black,...look],undefined,/固定造型/);
run(['apply','--clip','SixStep'],undefined,/animate/);
run(['animate','--clip','bad'],undefined,/SixStep/);
run(['animate','--clip','SixStep','-'],{},/只能选一个/);
// An explicit, malformed index must not pick up a different local library.
writeFileSync(file('next06.json'),'{"models":{},"clips":{}}');
run(['animate','--clip','SixStep'],undefined,/索引/,{POSE_STUDIO_PROPS_DIR:dir});
run(['mocap','run',dir,...next],undefined,/--sequence-only/);
writeFileSync(file('look.json'),JSON.stringify({look:{character:'next06'}}));
run(['mocap','run',dir,'--look-json',file('look.json')],undefined,/--sequence-only/);

const index = env.POSE_STUDIO_PROPS_DIR && existsSync(join(env.POSE_STUDIO_PROPS_DIR,'next06.json'))
  ? join(env.POSE_STUDIO_PROPS_DIR,'next06.json') : join('site','props','next06.json');
if (!existsSync(index)) {
  run(['animate','--clip','SixStep'],undefined,/未找到本机/);
  console.log('Next 06 CLI validation passed. Local model rendering skipped (no next06.json).');
} else {
  // The installed wrapper sets its own props directory even when the 06 files
  // are installed only in the checkout. Exercise CLI reads and browser requests.
  if (index === join('site','props','next06.json')) env.POSE_STUDIO_PROPS_DIR = file('empty-props');
  const {clips} = JSON.parse(readFileSync(index,'utf8'));
  try {
    const {schema} = run(['schema','--section','look']);
    assert.deepEqual(schema.characters.find(c=>c.id === 'next06').variants,['yellow','black']);
    const first = run(['apply','--recipe','studio-stand',...next,...look,...ink,
      '--spec-out',file('pose.json'),'--code-out',file('code.txt'),'--out',file('athlete.png')]);
    assert.equal(first.look.next06Id,'yellow');
    assert.equal(first.look.next06Look.style,'court-ink');
    assert.equal(first.look.next06Look.body,'#37bdaf');
    assert.equal(first.look.next06Look.eyes,'calm');
    assert.equal(first.look.next06Look.tilt,9);
    assert.deepEqual(read('pose.json').look,first.look);
    assert.equal(new URL(first.webUrl).searchParams.get('char'),'next06');
    assert.ok(readFileSync(file('athlete.png')).length>1024);
    const patch = run(['patch','--art','original','--next06-look','{"eyes":"sharp"}']);
    assert.deepEqual(patch.look.next06Look,{...first.look.next06Look,eyes:'sharp',style:'original'});
    run(['patch','--next06-look','{"tilt":99}'],undefined,/tilt/);
    const fixed = run(['patch',...black]);
    assert.equal(fixed.look.next06Id,'black');
    assert.ok(!fixed.look.next06Look);
    run(['patch',...look],undefined,/固定造型/);
    assert.deepEqual(run(['inspect']).look,fixed.look);
    assert.deepEqual(run(['apply','--code-file',file('code.txt')]).look,first.look);
    const seq = {look:{character:'felt04',feltSuit:'bare',scene:'court'},fps:30,
      keyframes:[{t:0},{t:.2,pose:{head:[0,15,0]}}]};
    const custom = run(['animate','-',...next,...ink,'--strip',file('custom.png'),'--spec-out',file('custom.json')],seq);
    assert.equal(custom.look.next06Id,'yellow');
    assert.equal(custom.look.scene,'court');
    assert.ok(!custom.calibratedClip);
    assert.equal(read('custom.json').look.feltSuit,undefined);
    assert.deepEqual(read('custom.json').keyframes,seq.keyframes);
    for (const [name,id] of [['SixStep','yellow'],['Flare','black']]) {
      const out = file(name+'.json'), clip = clips[name];
      const audit = name==='SixStep' ? ['--audit-out',file('base-audit.json')] : [];
      const result = run(['animate','--clip',name,'--variant',id,...(id==='yellow'?ink:[]),'--spec-out',out,...audit]);
      assert.equal(result.calibratedClip,name);
      assert.equal(result.look.next06Id,id);
      assert.equal(result.fps,clip.fps);
      assert.equal(result.totalFrames,clip.keyframes.length);
      const saved = read(name+'.json');
      assert.deepEqual(saved.keyframes,clip.keyframes);
      assert.equal(saved.rom.on,false);
      assert.equal(saved.next06Clip,name);
      assert.deepEqual(saved.camera.state,clip.camera);
      assert.equal(run(['animate',out,'--fps','30']).calibratedClip,name);
      if (name==='SixStep') {
        saved.keyframes[36].pose.head[0] += 8;
        const edit = run(['animate','-','--audit-out',file('edit-audit.json')],saved);
        assert.equal(edit.calibratedClip,name);
        assert.deepEqual(edit.editedJoints06,['head']);
        const before = read('base-audit.json').frames, after = read('edit-audit.json').frames;
        assert.equal(after.length,75);
        assert.notDeepEqual(before[36].rotations.head,after[36].rotations.head);
        for (const [i,frame] of after.entries()) {
          for (const part of ['leftHand','rightHand','leftFoot','rightFoot','leftToe','rightToe']) {
            assert.deepEqual(frame.positions[part],before[i].positions[part],part+' at '+i);
          }
          assert.ok(Math.abs(frame.minY-before[i].minY)<1e-6,'floor at '+i);
        }
      }
      saved.keyframes[0].pelvisOffset[1] += .01;
      run(['animate','-'],saved,/next06Clip/);
    }
    const native = run(['apply','--char','next03']);
    assert.ok(native.look.wardrobe);
    assert.equal(native.look.next06Id,undefined);
    console.log('Next 06 CLI checks passed',dir);
  } finally { run(['stop']); }
}
