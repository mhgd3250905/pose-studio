// Hold the real browser-decoded stream at known byte offsets. Its wire
// Content-Length is smaller, so using that as the denominator will fail.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { NEXT3_LOOKS } from '../site/wardrobe-palettes.js';
import { studioServer } from '../online/server.mjs';
import { browser } from './harness.mjs';

const app=studioServer({region:'cn',filename:':memory:'});
const origin=await app.listen();
const owner={email:'loading@example.test',password:randomUUID()};
const bodyPath='/edit/model/wardrobe/body-next3.bin';
const output='tests/out/online';
mkdirSync(output,{recursive:true});
let b,requests=0;
app.server.on('request',req=>{if (req.url.split('?')[0]===bodyPath) requests++;});

function holdBody(path) {
  const fetch=window.fetch.bind(window);
  window.fetch=async (...args)=>{
    const response=await fetch(...args);
    if (new URL(response.url).pathname!==path || sessionStorage.progressHeld) return response;
    sessionStorage.progressHeld='yes';
    const data=new Uint8Array(await response.arrayBuffer());
    const stream=new ReadableStream({
      start(controller) {
        let offset=0;
        window.advanceBody=percent=>{
          if (percent===null) return controller.error(new Error('Interrupted model transfer'));
          const end=Math.ceil(data.length*percent/100);
          controller.enqueue(data.subarray(offset,end));
          offset=end;
          if (end===data.length) controller.close();
        };
        // Split the PSB1 header across chunks as well.
        controller.enqueue(data.subarray(0,5));
        offset=5;
        window.advanceBody(31);
      }
    });
    return new Response(stream,{headers:response.headers});
  };
}

async function exercise(mobile) {
  const width=mobile?320:1366;
  const p=await b.newPage({viewport:{width,height:mobile?568:830},isMobile:mobile,hasTouch:mobile});
  const start=requests,errors=[];
  try {
    p.setDefaultTimeout(25000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',req=>{
      const url=new URL(req.url());
      if (/^https?:$/.test(url.protocol) && url.origin!==origin) errors.push('External request');
    });
    await p.addInitScript(holdBody,bodyPath);
    const auth=await p.request.post(origin+'/api/login',{headers:{origin},data:owner});
    assert.equal(auth.status(),200);
    await p.goto(origin+'/edit/?lang='+(mobile?'en':'zh'),{waitUntil:'commit'});
    const boot=p.locator('#studioBoot'),retry=p.locator('#bootRetry');
    async function check(percent,english) {
      await boot.waitFor();
      await p.locator('#bootPercent').filter({hasText:new RegExp('^\\s*'+percent+'%\\s*$')}).waitFor();
      const label=p.locator('#bootLabel');
      await label.filter({hasText:english?/[a-z]/i:/\p{Script=Han}/u}).waitFor();
      if (english) assert.doesNotMatch(await label.innerText(),/\p{Script=Han}/u);
      const state=await p.locator('progress#bootProgress').evaluate(el=>[el.max,el.value]);
      assert.deepEqual(state,[100,percent]);
      assert.equal(await retry.isVisible(),false);
      assert.equal(await p.locator('#cloudSave:enabled').count(),0);
      for (const id of ['bootLabel','bootLanguage','bootPercent','bootProgress']) {
        const rect=await p.locator('#'+id).boundingBox();
        assert.ok(rect && rect.x>=-1 && rect.x+rect.width<=width+1,id+' overflows '+width);
      }
      assert.equal(requests-start,1,'unexpected model re-fetch');
    }
    await check(31,mobile);
    await p.screenshot({path:output+'/loading-'+width+'.png'});
    await p.locator('#bootLanguage').click();
    await check(31,!mobile);
    await p.evaluate(()=>window.advanceBody(76));
    await check(76,!mobile);
    await p.screenshot({path:output+'/loading-switched-'+width+'.png'});
    if (mobile) {
      await p.evaluate(()=>window.advanceBody(null));
      await retry.waitFor();
      await p.screenshot({path:output+'/loading-interrupted.png'});
      assert.ok(await boot.isVisible());
      assert.doesNotMatch(await boot.innerText(),/100%/);
      assert.equal(await p.locator('#cloudSave:enabled').count(),0);
      assert.equal(requests-start,1,'retry must be initiated by the user');
      await retry.click();
    } else {
      await p.evaluate(()=>window.advanceBody(100));
    }
    await p.locator('#cloudSave:enabled').waitFor({timeout:90000});
    await boot.waitFor({state:'hidden'});
    assert.equal(await p.locator('html').getAttribute('lang'),mobile?'zh-CN':'en');
    assert.equal(requests-start,mobile?2:1);
    assert.deepEqual(errors,[]);
    console.log('Model progress 31% → 76%, live language switch and',mobile?'manual retry':'completion','passed at',width);
  } finally { await p.context().close(); }
}

async function viewer() {
  const p=await b.newPage({viewport:{width:390,height:844}});
  try {
    const errors=[];
    p.on('pageerror',error=>errors.push(error.message));
    const auth=await p.request.post(origin+'/api/login',{headers:{origin},data:owner});
    const headers={origin,'x-studio-user':(await auth.json()).user.id};
    const {top,bottom,footwear,colors}=NEXT3_LOOKS[0];
    const look={art:'cel-anime',scene:'rooftop',wardrobe:{top,bottom,footwear,colors},
      face:{eye:'wink',mouth:'grin',brow:'up'},hair:{style:'buzz',color:'brown',cap:'red'}};
    const row=Array(147).fill(0);
    for (let i=6;i<91;i+=4) row[i]=100000;
    row[141]=40000;
    row[145]=350000;
    const saved=await p.request.post(origin+'/api/projects',{headers,data:{
      id:null,baseVersion:0,name:'Studio',cover:'data:image/jpeg;base64,/9j/AA==',
      payload:{base:'bboy-stand',pose:{},look,camera:{}},
      preview:{format:'next3-v1',aspect:1.6,frames:[row],fps:24}}});
    assert.equal(saved.status(),200);
    const {id,version}=await saved.json();
    const published=await p.request.post(origin+'/api/projects/'+id+'/publish',{headers,data:{version}});
    assert.equal(published.status(),200);
    const path=bodyPath.replace('/edit/','/viewer/');
    let loads=0;
    p.on('request',req=>{if (req.url()===origin+path) loads++;});
    await p.addInitScript(holdBody,path);
    await p.goto(origin+'/watch/'+(await published.json()).id+'?lang=en');
    await p.locator('#bootPercent').filter({hasText:'31%'}).waitFor();
    assert.match(await p.locator('#bootLabel').innerText(),/model/);
    await p.locator('#language').click();
    assert.match(await p.locator('#bootLabel').innerText(),/人体/);
    await p.evaluate(()=>window.advanceBody(76));
    await p.locator('#bootPercent').filter({hasText:'76%'}).waitFor();
    await p.evaluate(()=>window.advanceBody(100));
    await p.locator('#view').waitFor({timeout:60000});
    assert.equal(loads,1);
    assert.equal(await p.locator('#studioBoot').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Viewer stream, language switch and rendered scene passed');
  } finally { await p.context().close(); }
}

try {
  await app.auth.seedAdmin(owner.email,owner.password);
  b=await browser();
  await exercise(false);
  await exercise(true);
  await viewer();
} finally {
  await b?.close();
  app.server.close();
}
