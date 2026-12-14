// Touch input, not direct mutations of the studio state. Use an isolated server
// and the same Chromium harness as the other online checks.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';
import { decodeFrame } from '../site/view-codec.js';

const studio=studioServer({region:'cn',filename:':memory:'});
const base=await studio.listen();
const dir='tests/out/online';
mkdirSync(dir,{recursive:true});
const writes=[],errors=[];
const portrait={width:390,height:844};
const phone={viewport:portrait,isMobile:true,hasTouch:true,deviceScaleFactor:1};
let b,p,touch;
const shot=key=>p.screenshot({path:dir+'/phone-'+key+'.png'});
const inspect=()=>p.evaluate(()=>{
  const {camera,look,spec}=window.__poseStudio.agent.inspect();
  return {camera,look,pose:spec.pose};
});
async function ready() {
  await p.locator('#cloudSave:enabled').waitFor({timeout:90000});
  await p.locator('#mTop #cloudStatus').waitFor();
  assert.ok(await p.evaluate(()=>window.__psMobile.on && !window.__poseStudio.agent.loadSequence));
  assert.equal(await p.locator('#mSave').innerText(),'存本机');
}
async function saved(version) {
  await p.locator('#cloudStatus').filter({hasText:'已云保存 v'+version}).waitFor();
  assert.equal(writes.length,version);
  assert.equal(writes.at(-1).preview.frames.length,1);
}
async function gesture(selector,pinch=false) {
  const {x,y,width,height}=await p.locator(selector).boundingBox();
  const event=(type,points)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  for (let i=0;i<=8;i++) {
    const points=(pinch?[1,-1]:[1]).map((sign,id)=>({
      id,x:x+width*.5+sign*(pinch?28+i*6:i*9-48),y:y+height*.45
    }));
    await event(i?'touchMove':'touchStart',points);
  }
  await event('touchEnd',[]);
  await p.waitForTimeout(300);
}
async function layout(width,height) {
  await p.setViewportSize({width,height});
  await p.waitForTimeout(550);
  const rects=await p.evaluate(()=>{
    const ids=['cloudBar','cloudName','cloudSave','cloudStatus','mSave','stage','mViews','mMode','mDrawer'];
    return Object.fromEntries(ids.map(id=>[id,document.getElementById(id).getBoundingClientRect().toJSON()]));
  });
  for (const [key,rect] of Object.entries(rects)) {
    assert.ok(rect.width && rect.height && rect.left>=0 && rect.right<=width+1 &&
      rect.top>=0 && rect.bottom<=height+1,key+' out of bounds '+JSON.stringify(rect));
  }
  assert.ok(rects.stage.height>=height*.4);
  assert.ok(rects.mViews.bottom<=rects.mMode.top);
  assert.ok(rects.mMode.right < rects.stage.width/2);
  console.log('Touch layout',width,height,'stage',Math.round(rects.stage.height));
}
try {
  const password=randomUUID();
  const owner=await studio.auth.seedAdmin('owner@example.test',password);
  const {code}=studio.auth.invite(owner,1);
  b=await browser();
  p=await b.newPage(phone);
  touch=await p.context().newCDPSession(p);
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    if (r.method()==='POST' && r.url()===base+'/api/projects') writes.push(r.postDataJSON());
    if (r.url().includes('/anim/flare')) errors.push('dynamic asset requested');
  });
  await p.goto(base);
  await p.getByText('创作者登录',{exact:true}).tap();
  await p.getByText('有邀请码？注册账号').tap();
  await p.fill('[name=code]',code);
  await p.fill('[name=email]','phone@example.test');
  await p.fill('[name=password]',password);
  await p.tap('form button');
  await p.tap('a[href="/edit/"]');
  await ready();
  await p.waitForTimeout(2500);
  assert.equal(writes.length,0,'opening an empty editor should not create a draft');
  const initial=await inspect();
  await shot('start');
  await p.tap('#mPosePick');
  assert.equal(await p.locator('#mNewBaseList button,#mNewBboyList button').count(),10);
  assert.doesNotMatch(await p.locator('#mMenu').innerText(),/托马斯|空翻|动画/);
  await p.locator('#mMenu .m-sheet-h button').first().tap();
  await p.tap('[data-mtab=skel]');
  await layout(320,568);
  await shot('small');
  await layout(844,390);
  await shot('landscape');
  await layout(390,844);
  await p.tap('#mCollapse');
  await p.waitForTimeout(450);
  await p.tap('#mCollapse');
  await p.waitForTimeout(2500);
  assert.deepEqual((await inspect()).camera,initial.camera);
  assert.equal(writes.length,0);
  await p.fill('#cloudName','手机定格');
  await p.tap('#cloudSave');
  await saved(1);
  // The map itself picks the nearest joint by screen coordinates.
  const elbow=await p.locator('#mMap .jp[data-id=leftForearm]').boundingBox();
  await p.touchscreen.tap(elbow.x+elbow.width/2,elbow.y+elbow.height/2);
  assert.equal(await p.evaluate(()=>window.__psMobile.state().sel),'leftForearm');
  await gesture('#stage');
  const posed=await inspect();
  assert.notDeepEqual(posed.pose.leftForearm,initial.pose.leftForearm);
  await saved(2);
  await shot('pose');
  await p.tap('#mWardrobeTab');
  await p.tap('#mStudioMount [data-kind=wear][data-id=flow-warmup]');
  await p.locator('[data-kind=wear][data-id=flow-warmup][aria-pressed=true]').waitFor();
  await saved(3);
  assert.notDeepEqual((await inspect()).look.wardrobe,initial.look.wardrobe);
  await p.tap('[data-studio-section=hair]');
  await p.waitForTimeout(2500);
  const closeup=(await inspect()).camera;
  assert.notDeepEqual(closeup,initial.camera);
  assert.equal(writes.length,3,'opening a close-up should not create a version');
  await p.tap('[data-kind=hair][data-id=buzz]');
  await saved(4);
  assert.deepEqual((await inspect()).camera,closeup);
  assert.deepEqual(writes[3].payload.camera.state,initial.camera);
  const preview=decodeFrame(writes[3].preview.frames[0]).camera;
  assert.deepEqual(preview.p,initial.camera.p);
  assert.deepEqual(preview.t,initial.camera.t);
  assert.equal(preview.f,initial.camera.f);
  await p.tap('#mViews [data-mv=front]');
  await saved(5);
  const authored=await inspect();
  assert.notDeepEqual(authored.camera,initial.camera);
  assert.equal(authored.camera.f,initial.camera.f);
  await p.tap('[data-studio-section=wear]');
  assert.deepEqual((await inspect()).camera,authored.camera);
  assert.equal(authored.look.hair.style,'buzz');
  await p.tap('#cloudBar a');
  await p.getByText('继续编辑',{exact:true}).tap();
  await ready();
  await p.waitForTimeout(2600);
  const reopened=await inspect();
  assert.equal(writes.length,5,'reopening must not create a version');
  assert.equal(await p.inputValue('#cloudName'),'手机定格');
  assert.deepEqual(reopened.look,authored.look);
  assert.deepEqual(reopened.camera,authored.camera);
  assert.deepEqual(reopened.pose.leftForearm,posed.pose.leftForearm);
  await shot('reopened');
  await p.tap('#cloudBar a');
  await p.getByText('发布',{exact:true}).tap();
  await p.getByText('确认发布',{exact:true}).tap();
  await p.getByText('查看作品',{exact:true}).tap();
  await p.locator('#stage[data-renderer=next3]').waitFor({timeout:90000});
  await p.locator('#view').waitFor();
  const canvas=p.locator('#stage');
  // Compare only the rendered image, excluding the overlaid touch controls.
  const frame=()=>canvas.evaluate(el=>el.toDataURL());
  const original=await frame();
  await gesture('#stage');
  const rotated=await frame();
  assert.ok(original!==rotated);
  await gesture('#stage',true);
  assert.ok(rotated!==await frame());
  await p.tap('#reset');
  assert.ok(original===await frame());
  await shot('watch');
  assert.equal(await p.locator('#transport,#play,#timeline').count(),0);
  const guest=await b.newPage(phone);
  await guest.goto(p.url());
  await guest.locator('.still img').evaluate(el=>el.decode());
  assert.equal(await guest.locator('canvas,video,script').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Mobile static studio, save, reopen, touch viewer and guest passed');
} catch(error) {
  if (p && !p.isClosed()) {
    console.log('Mobile status',await p.locator('#cloudStatus,#message').allTextContents(),errors);
    if (!await p.locator('[name=password]').count()) await shot('failure');
  }
  throw error;
} finally {
  await b?.close();
  studio.server.close();
}
