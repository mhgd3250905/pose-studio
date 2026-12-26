// Next 04 pad support: exercise the real preset button, undo, IK and saved replay.
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { serve } from './harness.mjs';
const server = await serve('site', 0);
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.platform === 'win32' ? ['--use-gl=angle','--use-angle=d3d11','--ignore-gpu-blocklist'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({viewport:{width:1400,height:900}});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?studio=next&mobile=0&anim=bboy-stand&char=felt04');
  await page.waitForFunction(()=>window.__poseStudio?.ready && !document.querySelector('#loading'), null, {timeout:75000});
  await page.click('#nxRail [data-area="pose"]');
  const start = {
    base:'bboy-stand', look:{character:'felt04'}, ground:false,
    pelvisOffset:[.02146,-.34247,-.00962],
    pose:{
      pelvis:[74.67,-4.6,-4.48],spineLower:[19.15,1.24,-4.02],spineUpper:[2.53,2,-1.24],torso:[2.07,1.62,-2],
      leftScapula:[-21.81,-27.05,-20],leftUpperArm:[-50.49,-18.75,-39.86],leftForearm:[20.82,-6.39,5.26],leftHand:[-6.08,-19,63.73],
      rightScapula:[-23.85,26.99,18.88],rightUpperArm:[-41.65,21.77,40.57],rightForearm:[12.77,4.17,-1.83],rightHand:[-1.4,21.94,-70.49],
      leftThigh:[-63.84,-10.47,38.64],leftShin:[57.66,-4.85,-1.92],leftFoot:[-17.37,9.66,-44],leftToe:[-39,0,0],
      rightThigh:[-66.51,4.03,-18.99],rightShin:[62.74,18.05,2.82],rightFoot:[-28.28,-17.78,23.87],rightToe:[-40,0,0],
    },
  };
  await page.evaluate(s=>__poseStudio.agent.applySpec(s),start);
  const state=()=>page.evaluate(()=>{
    const ps=__poseStudio;
    const hand=side=>{
      const id=side+'Hand', r=ps.groundContact.inspectLimb(id,{sync:true});
      return {shape:ps.handShapes.pose[side],y:ps.wp(id)[1],gap:r.minY,status:r.status,tilt:r.tiltDeg};
    };
    return {left:hand('left'),right:hand('right'),fixed:['pelvis','leftToe','rightToe'].map(id=>ps.wp(id))};
  });
  const planted=h=>{
    assert.equal(h.shape,'footwork');
    assert.ok(Math.abs(h.y-.0852)<.0015 && Math.abs(h.gap)<.002 && h.tilt<1,JSON.stringify(h));
    assert.equal(h.status,'planted');
  };
  const before=await state();
  await page.evaluate(()=>__poseStudio.select('leftHand'));
  await page.click('#editFingers');
  await page.click('#fingerPanel [data-preset=footwork]');
  const after=await state();
  planted(after.left);
  assert.deepEqual(after.right,before.right);
  assert.deepEqual(after.fixed,before.fixed);
  const cam = await page.evaluate(()=>__poseStudio.camState());
  await page.click('#fingerProfile');
  assert.notDeepEqual(await page.evaluate(()=>__poseStudio.camState()),cam);
  assert.deepEqual((await state()).fixed,before.fixed);
  if(process.argv[2])await page.screenshot({path:process.argv[2]});
  await page.click('[data-finger-refit]');
  await page.click('#undo');
  assert.equal((await state()).left.shape,before.left.shape);
  assert.ok(Math.abs((await state()).left.y-before.left.y)<1e-5);
  await page.click('#redo');
  planted((await state()).left);
  // Pad and palm anchors have different wrist-local offsets. A finger edit
  // must update the affected anchor without replacing any other target.
  await page.evaluate(()=>__poseStudio.support.setEnabled(true));
  const targets=()=>page.evaluate(()=>Object.fromEntries(
    __poseStudio.support.saved().anchors.map(a=>[a.id,a.target])));
  const original=await targets();
  await page.click('#fingerMirror');
  const mirrored=await targets();
  assert.notDeepEqual(mirrored.rightHand,original.rightHand);
  assert.deepEqual(mirrored.leftHand,original.leftHand);
  const angle=page.locator('#fingerPanel [data-axis="0"] input[type=number]');
  await angle.fill('-40');
  await angle.blur();
  const edited=await targets();
  assert.notDeepEqual(edited.leftHand,mirrored.leftHand);
  assert.deepEqual(edited.rightHand,mirrored.rightHand);
  assert.deepEqual(edited.leftToe,original.leftToe);
  await page.click('#undo');
  await page.click('#redo');
  assert.deepEqual(await targets(),edited);
  assert.ok(await page.evaluate(()=>__poseStudio.support.residuals().every(e=>e.metres<1e-5)));
  await page.click('#undo');
  // Both hands already use pads, but the saved targets have unsolved errors.
  // Seating one hand must preserve every other target and its warning.
  const offsetHands=()=>page.evaluate(()=>{
    const ps=__poseStudio, saved=ps.getState();
    for(const a of saved.support.anchors) if(a.id.endsWith('Hand')) a.target[0]+=.03;
    ps.setState(saved);
    return ps.support.state().warn;
  });
  assert.ok(await offsetHands());
  const unsolved=await targets();
  await page.click('#fingerPanel [data-preset=footwork]');
  const seated=await targets();
  assert.notDeepEqual(seated.leftHand,unsolved.leftHand);
  assert.deepEqual(seated,{...unsolved,leftHand:seated.leftHand});
  assert.ok(await page.evaluate(()=>__poseStudio.support.state().warn));
  await page.click('#undo');
  assert.deepEqual(await targets(),unsolved);
  await page.click('#redo');
  assert.deepEqual(await targets(),seated);
  await page.evaluate(()=>__poseStudio.support.setEnabled(false));
  await page.click('#fingerBack');
  await page.evaluate(()=>__poseStudio.groundContact.plantFlat('leftHand',{silent:true}));
  planted((await state()).left);
  await page.evaluate(()=>__poseStudio.pinSet('leftHand'));
  assert.ok(Math.abs(await page.evaluate(()=>__poseStudio.pinPoint()[1]))<.002);
  await page.evaluate(()=>__poseStudio.pinSet(''));
  const baked=await page.evaluate(async s=>(await __poseStudio.agent.applySpec({...s,ik:{footwork:'both'}})).spec,start);
  for(const hand of ['left','right'])planted((await state())[hand]);
  assert.ok(!baked.ik);
  await page.evaluate(s=>__poseStudio.agent.applySpec(s),baked);
  for(const hand of ['left','right'])planted((await state())[hand]);
  await page.evaluate(()=>__poseStudio.agent.applySpec({base:'bboy-stand',look:{character:'felt04'}}));
  const upright=await state();
  const failed=await page.evaluate(()=>__poseStudio.agent.patchSpec({ik:{footwork:'right'}}));
  assert.ok(failed.warnings?.length);
  assert.deepEqual((await state()).fixed,upright.fixed);
  assert.ok(Math.abs((await state()).right.y-upright.right.y)<1e-6);
  await page.evaluate(()=>__poseStudio.support.setEnabled(true));
  assert.ok(await offsetHands());
  const unreachable=await targets();
  assert.equal(await page.evaluate(()=>__poseStudio.groundContact.plantFlat('rightHand',{silent:true})),null);
  assert.deepEqual(await targets(),unreachable);
  assert.ok(await page.evaluate(()=>__poseStudio.support.state().warn));
  await page.evaluate(()=>__poseStudio.support.setEnabled(false));
  const animation=await page.evaluate(()=>__poseStudio.agent.loadSequence({
    base:'bboy-stand',look:{character:'felt04'},keyframes:[{t:0},{t:1,ik:{footwork:'right'}}],
  }));
  assert.ok(!animation.keyframes[0].warnings);
  assert.ok(animation.keyframes[1].warnings?.some(w=>w.includes('right 指根未能贴地')));
  assert.deepEqual(errors,[]);
  console.log('04 finger-pad support passed', after.left);
} finally {
  await browser?.close();
  server.close();
}
