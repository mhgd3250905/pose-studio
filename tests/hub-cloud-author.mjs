// Opt-in. Creates demonstration versions on the isolated, public preview only.
// Uses an empty browser context and the test data produced by hub-cloud-windows.ps1.
import fs from 'node:fs';
import path from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {open} from './harness.mjs';
import {authorLibrary,authorServer} from '../tools/hub-service/author.mjs';
import {publisher,encode} from '../tools/hub-service/publish.mjs';
import {runHub} from '../tools/pose-hub.mjs';
const [flag,output]=process.argv.slice(2);
assert(flag==='--publish-preview-examples'&&output);
const svc=publisher(),previous=await svc.channel();
const dir=path.resolve(output);
fs.mkdirSync(dir);
const props=path.join(dir,'props');
process.env.POSE_HUB_CACHE=path.join(dir,'empty-client');
process.env.POSE_STUDIO_PROPS_DIR=props;
delete process.env.POSE_HUB;
const project=JSON.parse(fs.readFileSync('out/hub-cloud/win-a/edit.json'));
const chair=project.world.objects.find(o=>o.type==='glb');
const urlChair=path.basename(chair.src);
const receipts=[];
const first=authorServer({svc,props:path.resolve('out/hub-cloud/win-a/props')});
const second=authorServer({svc,props:path.join(dir,'empty-author')});
const library=authorLibrary(svc,props);
let browser;
async function workspace(server){
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(url+'/__hub/assets')).status,403);
  const {p}=await open(browser,url+'/?studio=next&anim=bboy-stand&clean=1');
  p.on('dialog',async d=>d.type()==='confirm'?d.accept():d.dismiss());
  p.setDefaultTimeout(60000);
  await p.click('#nxRail [data-area=library]');
  return p;
}
async function save(p,type,name){
  await p.click('#hubSave');
  await p.waitForSelector('#hubDialog .hub-columns:not([inert])');
  await p.selectOption('#hubType',type);
  await p.selectOption('#hubTarget','');
  await p.fill('#hubName',name);
  await p.fill('#hubTags','工作台示例');
  const done=p.waitForResponse(r=>r.url().endsWith('/__hub/publish'));
  await p.click('#hubPublish');
  const r=await (await done).json();
  if(!r.ok)throw Error(r.error);
  console.log('first',r.id,r.version);
  await p.locator('#hubStatus').filter({hasText:'已同步'}).waitFor();
  await p.screenshot({path:path.join(dir,type+'.png')});
  await p.click('#hubClose');
  const q=await runHub(['search',name]);
  assert(q.items.some(i=>i.id===r.id));
  const out=path.join(dir,type+'.json');
  const got=await runHub(['pull',r.id+'@'+r.version,'--out',out]);
  assert.equal(got.sha256,r.sha256);
  const base=JSON.parse(fs.readFileSync(out));
  const next=structuredClone(base);
  if(type==='pose') {
    next.pose.head=[0,-12,2];
    assert(!next.look&&!next.world);
  }else {
    assert(fs.existsSync(path.join(props,urlChair)));
    assert(next.sequence?.cameraTrack&&next.world.objects.some(o=>o.src===chair.src));
    next.look.art='cel-anime';
    next.look.wardrobe.colors={...next.look.wardrobe.colors,top:'cobalt'};
    next.sequence.cameraTrack.orbit=28;
  }
  const row={id:r.id,tags:['工作台示例'],name,type,format:got.format,baseVersion:r.version,payload:next};
  const updated=await library.publish(row);
  assert.notEqual(r.version,updated.version);
  assert.deepEqual(await library.publish(row),updated);
  await assert.rejects(library.publish({...row,name:name+'冲突'}),{status:409});
  const old=await runHub(['pull',r.id+'@'+r.version,'--offline','--out',path.join(dir,'old-'+type+'.json')]);
  assert.equal(old.sha256,r.sha256);
  const again=await runHub(['pull',r.id,'--out',path.join(dir,'next-'+type+'.json')]);
  assert.equal(again.version,updated.version);
  const receipt={type,id:r.id,first:r.version,next:updated.version,hash:updated.catalogSha256};
  receipts.push(receipt);
  fs.writeFileSync(path.join(dir,'receipt.json'),encode({previous,receipts}));
  console.log('new version',updated.version);
}
try {
  browser=await chromium.launch({args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']});
  const p=await workspace(first);
  await p.evaluate(()=>__poseStudio.agent.applySpec({pose:{leftForearm:[35,0,0]},hands:{left:'fist'}}));
  await save(p,'pose','站姿单臂屈肘');
  await p.evaluate(async seq=>{await __poseStudio.agent.loadSequence({...seq,cameraTrack:{orbit:16}});},project);
  await save(p,'project','木椅旁的哑铃弯举');
  const b=await workspace(second);
  for(const r of receipts){
    for(const version of [r.first,r.next]){
      await b.click('#hubSave');
      await b.click('#hubFetch');
      await b.locator('#hubStatus').filter({hasText:'已读取云端'}).waitFor();
      await b.locator('#hubList article').filter({hasText:version}).locator('button').first().click();
      await b.waitForSelector('#hubDialog',{state:'hidden'});
      if(r.type==='pose'){
        const spec=await b.evaluate(()=>__poseStudio.agent.inspect().spec);
        assert.equal(spec.hands.left,'fist');
        if(version===r.next) assert(Math.abs(spec.pose.head[1]+12)<0.2);
      }else{
        await b.waitForSelector('#hubTimeline');
        assert(fs.existsSync(path.join(dir,'empty-author',urlChair)));
        const loaded=await b.evaluate(()=>__poseStudio.agent.inspect().spec.world);
        assert(loaded.objects.some(o=>o.src===chair.src));
      }
    }
  }
  console.log('Two versions each reopened, older copy, conflicts and GLB dependency checked');
}finally{
  await browser?.close();
  first.close();second.close();
}
