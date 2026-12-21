import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { open } from './harness.mjs';
import { authorServer } from '../tools/hub-service/author.mjs';
import {captureHubItem} from '../site/hub-save.js';
import {readStudioFile, studioKinds} from '../site/studio-files.js';

const neutral = {pinHeight:true, headSize:0, shoulderWidth:0};
const poseSnapshot = {spec:{look:{art:'cel',scene:'court',hair:{style:'buzz'},wardrobe:{look:'flow-03'},face:'smile'}},bodyShape:{state:neutral}};
const captured = captureHubItem('look',poseSnapshot);
assert.deepEqual(captured.look.bodyShape,neutral);
assert.equal(captured.look.scene,undefined);
assert.equal(captureHubItem('pose',poseSnapshot).look,undefined);
const file = (type,payload) => JSON.stringify({type,format:studioKinds[type][1],payload});
assert.deepEqual(readStudioFile(file('look',captured)),captured);
const track = {cameraTrack:{keys:[{t:2}]},duration:2,start:2,camera:{orbit:[8,0]}};
assert.deepEqual(readStudioFile(file('camera-track',track),'animate'),{
  cameraTrack:track.cameraTrack,duration:2,keyframes:[{t:2}],camera:track.camera});
assert.throws(()=>readStudioFile(file('animation',{keyframes:[{}]})),/animate/);
assert.throws(()=>readStudioFile(file('hand',{}),'animate'),/animate/);
assert.throws(()=>readStudioFile(JSON.stringify({type:'pose',format:'animate',payload:{}})),/format/);
assert.throws(()=>readStudioFile(file('pose',{}),'world'),/world/);

const obj = captureHubItem('object',{spec:{world:{objects:[
  {id:'root'},{id:'x',parent:'root'},{id:'y',parent:'root'},{id:'z',parent:'x'}
]}}},null,'x');
assert.deepEqual(obj.world.objects.map(o=>o.id),['root','x','z']);
// The HTTP service, nonce, request validation, receipts and version selection
// are real. The only remote storage is this process-local map.
const files=new Map();
let head='initial',catalog={entries:[],studio:'test'};
const server=authorServer({props:'site/props',svc:{
  channel:async()=>head,catalog:async()=>catalog,
  store:async(path,bytes)=>files.set(path,bytes), read:async path=>files.get(path),
  stage:async bytes=>bytes, activate:async(bytes,previous)=>{
    assert.equal(previous,head);
    catalog=JSON.parse(bytes);
    head=catalog.entries[0].version;
  },
}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/?studio=next&anim=bboy-stand&clean=1';
let browser;
try {
  const origin=new URL(url).origin;
  const post=async(headers)=>fetch(origin+'/__hub/publish',{method:'POST',body:'{}',
    headers:{origin,'content-type':'application/json','sec-fetch-site':'same-origin',...headers}});
  for (const headers of [{},{'x-pose-nonce':'expired'},{origin:'https://example.invalid'}]) {
    const denied=await post(headers);
    assert.equal(denied.status,403);
    await denied.body.cancel();
  }
  assert.equal(files.size,0);
  assert.equal(head,'initial');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'
    ? ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
    : ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const requests=[];
  let offline=true;
  for(const phone of [false,true]){
    const ctx=await browser.newContext({isMobile:phone,hasTouch:phone,viewport:phone?{width:390,height:844}:{width:1366,height:800}});
    const {p,errs}=await open(browser,url,undefined,ctx);
    let cancel=false;
    p.on('dialog',d=>cancel ? d.dismiss() : d.accept());
    p.setDefaultTimeout(9000);
    const click=selector=>p.locator(selector).click();
    const wait=txt=>p.locator('#hubStatus').filter({hasText:txt}).waitFor();
    const enter=async()=>{
      if(phone){await click('#mMenuBtn');await click('[data-mm2=lib]');}
      else await click('#nxRail [data-area=library]');
      await click('#hubSave');
      await p.waitForSelector('#hubDialog .hub-columns:not([inert])');
    };
    await p.route('**/__hub/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==='/__hub/status' && offline) return route.fulfill({json:{ok:false}});
      if(path==='/__hub/publish') requests.push(req.postDataJSON());
      return route.continue();
    });
    if(!phone) {
      await p.evaluate(async()=>{
        const s=__poseStudio;
        await s.agent.applySpec({pose:{leftForearm:[35,0,0]},hands:{left:'fist'},world:{objects:[{id:'box',type:'box'}]}});
        s.PS.lib.adoptImported({name:'private',note:'secret-note'});
        document.getElementById('metaNote').value='secret-note';
        document.getElementById('metaNote').dispatchEvent(new Event('input'));
      });
    }
    await enter();
    assert.ok(await p.evaluate(()=>hubDialog.scrollWidth<=hubDialog.clientWidth));
    if(phone){
      await click('#hubFetch'); await wait('已读取云端');
      await click('#hubList article:last-child button:has-text("打开")');
      await p.waitForSelector('#hubDialog',{state:'hidden'});
      assert.equal(await p.evaluate(()=>__poseStudio.agent.inspect().hands.left),'fist');
    }else{
      await p.fill('#hubName','动作一');
      await p.fill('#hubTags','手型,  手型，训练');
      cancel=true;
      await click('#hubPublish'); await wait('已取消公开发布');
      const pendingDownload=p.waitForEvent('download');
      await click('#hubList button:has-text("下载静态文件")');
      const download=await pendingDownload;
      const {readFile}=await import('node:fs/promises');
      const exported=JSON.parse(await readFile(await download.path(),'utf8'));
      assert.deepEqual(Object.keys(exported).sort(),['format','name','payload','type']);
      assert.equal(exported.payload.hands.left,'fist');
      assert.doesNotMatch(JSON.stringify(exported),/secret-note|thumb|nonce|shareCode/);
      assert.equal(requests.length,0);
      cancel=false;
      await click('#hubList button:has-text("公开发布")');await wait('未确认同步');
      assert.equal(requests.length,0);
      assert.equal(await p.evaluate(()=>__poseStudio.PS.lib.libraryJSON().includes('动作一')),false);
      offline=false;
      await click('#hubList button:has-text("公开发布")');await wait('已同步');
      assert.deepEqual(requests[0].tags,['手型','训练']);
      assert.equal(requests[0].payload.hands.left,'fist');
      assert.doesNotMatch(JSON.stringify(requests[0]),/secret-note|world|look|thumb|nonce|shareCode/);
      await p.fill('#hubName','动作二');
      await click('#hubPublish');await wait('已同步');
      assert.equal(requests[1].id,requests[0].id);
      assert.equal(requests[1].baseVersion,catalog.entries[1].version);
      await click('#hubClose');
      await p.evaluate(async()=>{
        const s=__poseStudio;
        await s.agent.loadSequence({keyframes:[{t:0},{t:1,hands:{right:'fist'}}],cameraTrack:{orbit:90},world:{objects:[{id:'box',type:'box'}]}});
      });
      await click('#hubSave');
      for(const key of ['hand','look','camera','object','world','animation','camera-track','project']){
        await p.selectOption('#hubType',key);
        await click('#hubPublish');
        await wait('已同步');
      }
      assert.equal(await p.locator('#hubList article').count(),10);
      assert.equal(catalog.entries.length,10);
      await click('#hubList article:first-child button:first-of-type');
      await p.waitForSelector('#hubDialog',{state:'hidden'});
      await p.waitForSelector('#hubTimeline');
      const frame=await p.evaluate(()=>{
        const a=__poseStudio.agent;
        const initial=a.inspect();
        const control=document.querySelector('#hubTimeline input');
        control.value=control.max;
        control.dispatchEvent(new Event('input'));
        const end=a.inspect();
        return {initial:initial.camera.p,end:end.camera.p,hand:end.hands.right,prop:end.spec.world.objects[0].id};
      });
      assert.notDeepEqual(frame.initial,frame.end);
      assert.equal(frame.hand,'fist');
      assert.equal(frame.prop,'box');
      await click('#hubSave');
      for(const key of ['运镜轨迹','动画','场景与灯光','所选物品','静态机位','人物造型','双手手型']){
        await p.locator('#hubList article').filter({hasText:key}).locator('button').first().click();
        await p.waitForFunction(()=>!document.querySelector('.hub-columns').inert);
        assert.equal(await p.locator('#hubDialog').isVisible(),false,key+' '+await p.locator('#hubStatus').textContent());
        await p.waitForSelector('#hubDialog',{state:'hidden'});
        await click('#hubSave');
      }
      await click('#hubClose');
      const original=await p.evaluate(async()=>{
        const a=__poseStudio.agent;
        await a.patchSpec({look:{wardrobe:{look:'flow-sprint'}},camera:{fov:49,position:[1,2,4]}});
        return a.inspect().spec;
      });
      await click('#hubSave');
      await click('#hubList article:last-child button:has-text("打开")');
      await p.waitForSelector('#hubDialog',{state:'hidden'});
      const restored=await p.evaluate(()=>__poseStudio.agent.inspect().spec);
      assert.equal(restored.hands.left,'fist');
      assert.deepEqual(restored.look,original.look);
      assert.deepEqual(restored.camera,original.camera);
      assert.deepEqual(restored.world,original.world);
    }
    assert.deepEqual(errs,[]);
    await ctx.close();
    console.log('Hub save OK',phone?'mobile':'desktop');
  }
} finally { await browser?.close();server.close(); }
