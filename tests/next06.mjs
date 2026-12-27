// Local models stay in site/props. Run node tools/prepare-next06.mjs first.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve, browser, open } from './harness.mjs';

async function run(){
const server=await serve('site',0);
const b=await browser();
try {
  const base='http://127.0.0.1:'+server.address().port+'/?studio=next';
  const {p,errs}=await open(b,base+'&clean=1',{width:1330,height:855});
  const current=()=>p.evaluate(()=>{const s=window.__poseStudio,c=s.character.current;
    return {kind:c.kind,id:c.id,look:c.next06Look,clip:c.calibratedClip,joints:s.agent.describe().joints.length,frame:s.mocap?.player.frame};
  });
  const switch06=async id=>{
    await p.locator('[data-next06-id="'+id+'"]').click();
    await p.waitForFunction(id=>window.__poseStudio.character.current.id===id,id);
  };
  const play=async(name,i)=>{
    await p.locator('[data-next06-play="'+name+'"]').click();
    await p.waitForFunction(name=>window.__poseStudio.mocap?.player.active &&
      window.__poseStudio.character.current.calibratedClip===name,name);
    await p.evaluate(i=>{const pl=window.__poseStudio.mocap.player;pl.setPlaying(false);pl.applyFrame(i);},i);
    assert.equal((await current()).frame,i);
  };
  assert.equal((await current()).kind,'native');
  await p.route('**/props/next06.json',route=>route.fulfill({status:404}));
  await assert.rejects(p.evaluate(()=>window.__poseStudio.character.activateNext06('yellow')),/prepare-next06/);
  assert.equal((await current()).kind,'native');
  await p.unroute('**/props/next06.json');
  if(!existsSync('site/props/next06.json')){
    console.log('PASS missing index keeps the current model. SKIP local GLB tests (no site/props/next06.json).');
    return;
  }
  await p.locator('[data-char-id="next06"]').click();
  await p.waitForFunction(()=>window.__poseStudio.character.isNext06);
  const initial=await current();
  assert.equal(initial.id,'yellow');
  assert.equal(initial.joints,22);
  assert.ok(await p.locator('#nxTabs').isHidden());
  assert.ok(await p.locator('#nx06Look').isVisible());
  assert.equal(initial.look.style,'original');
  const snap=()=>p.evaluate(()=>window.__poseStudio.snap(320,480));
  const original=await snap();
  await p.locator('[data-next06-style="court-ink"]').click();
  const ink=await snap();
  assert.notEqual(ink,original);
  assert.equal((await current()).look.style,'court-ink');
  assert.equal(await p.evaluate(()=>window.__ssOutline.enabled),true);
  await p.locator('[data-next06-style="original"]').click();
  assert.equal(await snap(),original);
  await p.locator('[data-next06-style="court-ink"]').click();
  assert.equal(await snap(),ink);
  for(const [key,value] of Object.entries({body:'#37bdaf',shorts:'#444466',shoes:'#bd0000',accent:'#eded00',tilt:9,openness:1.13})){
    await p.locator('[data-next06-look="'+key+'"]').evaluate((n,v)=>{
      n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));
    },value);
    assert.equal((await current()).look[key],value);
  }
  await p.locator('[data-next06-eyes="calm"]').click();
  const custom=(await current()).look;
  assert.equal(custom.eyes,'calm');
  await play('SixStep',16);
  await switch06('black');
  const black=await current();
  assert.equal(black.clip,'SixStep');
  assert.equal(black.frame,16);
  assert.equal(black.look,null);
  assert.equal(await p.evaluate(()=>window.__ssOutline.enabled),false);
  assert.ok(await p.locator('#nx06Look').isHidden());
  assert.equal(await p.evaluate(()=>window.__poseStudio.character.setNext06Look({eyes:'none'})),false);

  await play('Flare',60);
  await p.locator('[data-mc-freeze]').click();
  const snapshot=await p.evaluate(()=>{const s=window.__poseStudio;
    return {code:s.PS.exportCode(),hand:s.wp('leftHand'),frame:s.PS.poseObj().next06Frame};
  });
  assert.deepEqual(snapshot.frame,{name:'Flare',time:.5});
  await switch06('yellow');
  assert.equal((await current()).clip,'Flare');
  assert.deepEqual((await current()).look,custom);
  await p.locator('#nx06Reset').click();
  assert.deepEqual((await current()).look,initial.look);
  await p.evaluate(async code=>{await window.__poseStudio.PS.loadCode(code);},snapshot.code);
  assert.equal((await current()).id,'black');
  assert.equal((await current()).clip,'Flare');
  const hand=await p.evaluate(()=>window.__poseStudio.wp('leftHand'));
  assert.ok(hand.every((x,i)=>Math.abs(x-snapshot.hand[i])<1e-5));

  const manual=await p.evaluate(async()=>{
    const s=window.__poseStudio;
    s.mocap.player.close({silent:true,discard:true});
    const old=s.wp('leftHand');
    await s.agent.patchSpec({poseDelta:{leftForearm:[0,0,20]}});
    return {old,now:s.wp('leftHand'),clip:s.character.current.calibratedClip};
  });
  assert.equal(manual.clip,null);
  assert.notDeepEqual(manual.now,manual.old);
  await p.evaluate(async()=>{
    const s=window.__poseStudio;
    await s.agent.applySpec({base:'base-apose',look:{character:'next06',next06Id:'yellow',next06Look:{eyes:'sharp'}}});
    s.fitView('front');
  });
  assert.equal((await current()).look.eyes,'sharp');
  assert.ok(await p.evaluate(()=>window.__poseStudio.snap(320,480).startsWith('data:image/png;base64,')));
  // Verify a real GLB bone, independently of the 22 editable controllers.
  const edit=await p.evaluate(async()=>{
    const s=window.__poseStudio, {clips}=await (await fetch('./props/next06.json')).json();
    const pl=s.mocap.player;
    const load=data=>pl.loadSequenceData(data,'round-trip',{autoPlay:false,applyLook:false});
    const seq={...clips.SixStep,next06Clip:'SixStep',fps:24,rom:{on:false},camera:{state:clips.SixStep.camera},
      look:{character:'next06',next06Id:'yellow'}};
    const at=i=>{
      pl.applyFrame(i);
      let stage=s.bones.pelvis,head;
      while(stage.parent)stage=stage.parent;
      stage.traverseVisible(node=>{
        if(node.isSkinnedMesh && node.skeleton.bones.length===114)head=node.skeleton.getBoneByName('head');
      });
      return head.quaternion.clone();
    };
    const decoded=await load(seq);
    const original=at(36),next=at(37);
    seq.keyframes[36].pose.head[0]+=8;
    await load(seq);
    const changed=at(36);
    const result={fps:decoded.fps,camera:decoded.rawSeq.camera.p,expected:seq.camera.state.p,
      degrees:original.angleTo(changed)*180/Math.PI,drift:changed.angleTo(at(36)),neighbor:next.angleTo(at(37))};
    pl.close({silent:true,discard:true});
    return result;
  });
  assert.equal(edit.fps,30);
  assert.deepEqual(edit.camera,edit.expected);
  assert.ok(Math.abs(edit.degrees-8)<.01,JSON.stringify(edit));
  assert.ok(edit.drift<1e-3 && edit.neighbor<1e-3,JSON.stringify(edit));
  await p.evaluate(async()=>{await window.__poseStudio.character.activateFelt04();});
  assert.equal((await current()).kind,'felt04');
  await p.evaluate(async()=>{await window.__poseStudio.character.switchToNative();});
  assert.equal((await current()).kind,'native');
  assert.ok(await p.locator('#nx06').isHidden());

  await p.goto(base+'&char=next06&variant=yellow');
  await p.waitForFunction(()=>window.__poseStudio?.ready);
  await p.evaluate(async code=>{await window.__poseStudio.PS.loadCode(code);},snapshot.code);
  assert.equal(new URL(p.url()).searchParams.get('variant'),'black');
  await p.reload();
  await p.waitForFunction(()=>window.__poseStudio?.ready);
  assert.equal((await current()).id,'black');
  assert.deepEqual(errs.filter(s=>/pageerror:|shader error|webgl_invalid|ssoutline fallback/i.test(s)),[]);
  console.log('PASS Next 06 — native switching, appearance limits, demonstrations, freeze, pose, still export and reload');
} finally { await b.close(); server.close(); }
}
await run();
