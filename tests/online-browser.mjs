import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

const dir='tests/out/online';
mkdirSync(dir,{recursive:true});
const studio=studioServer({region:'cn',filename:':memory:'});
const base=await studio.listen();
const secret=randomUUID();
await studio.auth.seedAdmin('owner@example.test',secret);
const b=await browser();
const issues=[];
async function page(width=1366,height=830) {
  const p=await b.newPage({viewport:{width,height}});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>{issues.push(e.message); console.log('page error',e.message);});
  p.on('response',r=>{if(r.status()>=400) console.log('HTTP',r.status(),new URL(r.url()).pathname);});
  p.on('console',m=>{if(m.type()==='error') console.log('console',m.text().slice(0,165));});
  return p;
}
async function auth(p,email,code) {
  await p.goto(base);
  await p.getByText('创作者登录',{exact:true}).click();
  if (code) {
    await p.getByText('有邀请码？注册账号').click();
    await p.locator('[name=code]').fill(code);
  }
  await p.locator('[name=email]').fill(email);
  await p.locator('[name=password]').fill(secret);
  await p.locator('form button').click();
  await p.locator('a[href="/edit/"]').waitFor();
}
async function ready(p) {
  await p.locator('#cloudSave:enabled').waitFor({timeout:90000});
  assert.equal(await p.locator('#timeline:visible,#tlPlay:visible').count(),0);
  assert.equal(await p.evaluate(()=>typeof window.__poseStudio.agent.loadSequence),'undefined');
}
async function stillViewer(p) {
  await p.locator('#view').waitFor({timeout:90000});
  assert.equal(await p.locator('#stage').getAttribute('data-renderer'),'next3');
  assert.equal(await p.locator('#transport,#play,#prev,#next,#seek,#speed').count(),0);
}
function appearance(p) {
  return p.evaluate(()=>{
    const {base,hands,look}=window.__poseStudio.agent.inspect();
    return {base,hands,look};
  });
}
const shot=(p,file)=>p.screenshot({path:dir+'/'+file+'.png'});
async function reference(p) {
  return p.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const c=document.querySelector('#stage canvas');
    return {width:c.width,height:c.height,src:c.toDataURL()};
  });
}
async function compareStage(viewer,ref) {
  return viewer.evaluate(async({width,height,src})=>{
    const image=new Image();
    image.src=src;
    await image.decode();
    const stage=document.querySelector('#stage');
    stage.style.width=width+'px';
    stage.style.height=height+'px';
    const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await tick();
    const sample=document.createElement('canvas');
    sample.width=width;
    sample.height=height;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    const pixels=source=>{
      ctx.clearRect(0,0,width,height);
      ctx.drawImage(source,0,0);
      return ctx.getImageData(0,0,width,height).data;
    };
    const a=pixels(image),b=pixels(stage);
    let error=0,changed=0;
    for(let i=0;i<a.length;i+=4) {
      const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      error+=d;
      if (d>90) changed++;
    }
    stage.style.width=stage.style.height='';
    await tick();
    return {mean:error/(width*height*3),changed:changed/(width*height)};
  },ref);
}
const waitSaved=async(p,v)=>p.locator('#cloudStatus').filter({hasText:'已云保存 v'+v}).waitFor();
async function publishSample(author,viewer,name,spec,file) {
  const id=await author.evaluate(async({name,spec})=>{
    const {agent}=window.__poseStudio;
    await agent.applySpec(spec);
    const {captureHubItem}=await import('/edit/hub-save.js');
    const {playbackSnapshot}=await import('/edit/online-preview.js');
    async function send(path,body) {
      const res=await fetch('/api/'+path,{method:'POST',body:JSON.stringify(body),
        headers:{'Content-Type':'application/json','X-Studio-User':window.__STUDIO_ONLINE__.userId}});
      const data=await res.json();
      if (!res.ok) throw Error(data.error);
      return data;
    }
    const payload=captureHubItem('project',agent.inspect(),null);
    const cover=agent.galleryCover();
    const draft=await send('projects',{id:null,name,baseVersion:0,payload,cover,preview:playbackSnapshot()});
    return (await send('projects/'+draft.id+'/publish',{version:draft.version})).id;
  },{name,spec});
  const ref=await reference(author);
  const used=async()=> (await (await author.request.get(base+'/api/admin')).json()).usage.public;
  const start=await used();
  await viewer.goto(base+'/watch/'+id);
  await stillViewer(viewer);
  console.log(file,'watch response body bytes',await used()-start);
  await shot(viewer,file);
  const delta=await compareStage(viewer,ref);
  console.log(file,'pixel comparison',delta);
  assert.ok(delta.mean<5 && delta.changed<.04);
}
let editor;
let preview = false;
try {
  const owner=await page();
  await auth(owner,'owner@example.test');
  await owner.locator('#manage').click();
  await owner.getByText('生成邀请码',{exact:true}).click();
  await owner.locator('form button').click();
  const invite=await owner.locator('[aria-label=一次性邀请码]').inputValue();
  const p=editor=await page();
  await auth(p,'artist@example.test',invite);
  await p.locator('a[href="/edit/"]').click();
  await ready(p);
  assert.equal((await p.request.get(base+'/edit/?anim=flare-arm8legs')).status(),404);
  await assert.rejects(p.evaluate(()=>window.__poseStudio.agent.applySpec({base:'flare-arm8legs'})),/静态姿势/);
  await shot(p,'editor');
  await p.locator('#cloudName').fill('起势');
  await p.locator('#cloudSave').click();
  await waitSaved(p,1);
  console.log('Portal invite, account and static project saved');
  await p.evaluate(()=>window.__poseStudio.agent.applySpec({
    base:'bboy-stand',hands:{right:'victory'},pose:{rightForearm:[0,90,0]},camera:{fit:true},
    look:{art:'cel-anime',scene:'dancehall',wardrobe:{look:'flow-03'},
      hair:{style:'buzz',color:'black'},face:{eye:'wink',mouth:'grin',brow:'up'}}
  }));
  const authored=await appearance(p);
  assert.equal(authored.hands.right,'victory');
  assert.equal(authored.look.scene,'dancehall');
  const compare=await p.evaluate(async()=>{
    const {capturePreview}=await import('/edit/online-preview.js');
    const {agent}=window.__poseStudio;
    const before=agent.inspect().shareCode;
    const {frames}=capturePreview();
    const unchanged=before===agent.inspect().shareCode;
    const names='pelvis spineLower spineUpper torso neck head leftUpperArm leftForearm leftHand rightUpperArm rightForearm rightHand leftThigh leftShin leftFoot rightThigh rightShin rightFoot'.split(' ');
    const posed=agent.inspect().jointPositions;
    const errors=names.map((id,j)=>Math.hypot(...posed[id].map((m,k)=>m*1000-frames[0][3*j+k])));
    return {unchanged,count:frames.length,maxErrorMm:Math.max(...errors)};
  });
  console.log('Preview compared with editor',compare);
  assert.equal(compare.unchanged,true);
  assert.equal(compare.count,1);
  assert.ok(compare.maxErrorMm<1);
  await p.locator('#cloudName').fill('舞厅定格');
  await p.locator('#cloudSave').click();
  await waitSaved(p,2);
  await shot(p,'authored');
  const savedFrame=await reference(p);
  const url=p.url();
  const other=await page();
  await auth(other,'artist@example.test');
  await other.getByText('继续编辑',{exact:true}).click();
  await ready(other);
  assert.equal(await other.locator('#cloudName').inputValue(),'舞厅定格');
  assert.deepEqual(await appearance(other),authored);
  console.log('Second context restored the authored still');
  await other.context().setOffline(true);
  await other.locator('#cloudName').fill('离线副本');
  await other.locator('#cloudStatus').filter({hasText:'仅存本机'}).waitFor();
  await p.locator('#cloudName').fill('舞厅定格 · 原稿');
  await waitSaved(p,3);
  await other.context().setOffline(false);
  await other.locator('#cloudStatus').filter({hasText:'已另存副本'}).waitFor();
  assert.notEqual(new URL(other.url()).searchParams.get('project'),new URL(url).searchParams.get('project'));
  await other.close();
  await p.goto(base+'/#studio');
  const original = p.locator('.item').filter({hasText:'舞厅定格 · 原稿'});
  const visitor=await page();
  await visitor.goto(base);
  await visitor.getByText('暂无已发布的静态作品',{exact:true}).waitFor();
  assert.equal(await visitor.locator('.work').count(),0);
  await original.getByText('发布',{exact:true}).click();
  await p.getByText('确认发布',{exact:true}).click();
  await p.getByText('查看作品',{exact:true}).waitFor();
  await shot(p,'studio');
  const published=await p.getByText('查看作品',{exact:true}).getAttribute('href');
  const guestSnapshot=await visitor.request.get(base+published.replace('/watch/','/api/works/'));
  assert.equal(guestSnapshot.status(),200);
  assert.deepEqual(Object.keys(await guestSnapshot.json()).sort(),['cover','name']);
  assert.equal((await visitor.request.get(url)).status(),401);
  const viewer=await page();
  await auth(viewer,'artist@example.test');
  await viewer.goto(base);
  await viewer.locator('.work').waitFor();
  await shot(viewer,'gallery');
  assert.equal(await viewer.evaluate(()=>performance.getEntriesByType('resource').some(r=>/edit\/|\.(glb|bin)|api\/works|three\.module/.test(r.name))),false);
  const used=async()=> (await (await owner.request.get(base+'/api/admin')).json()).usage.public;
  const initial=await used();
  await viewer.locator('.work').click();
  await stillViewer(viewer);
  await shot(viewer,'original');
  const delta=await compareStage(viewer,savedFrame);
  console.log('First frame pixel comparison',delta);
  assert.ok(delta.mean<5 && delta.changed<.04);
  const visits=await viewer.evaluate(()=>performance.getEntriesByType('resource').map(r=>[new URL(r.name).pathname,r.encodedBodySize]));
  assert.ok(!visits.some(([path])=>path.startsWith('/edit/')||path.includes('hair-v5.glb')));
  const models=visits.filter(([path])=>/\.(glb|bin)$/.test(path));
  console.log('Models loaded',models);
  assert.equal(models.length,5);
  assert.equal(models.filter(([path])=>path==='/viewer/model/wardrobe/body-next3.bin').length,1);
  assert.equal(models.filter(([path])=>path.endsWith('.bin')).length,4);
  assert.ok(!models.some(([path])=>path.includes('/wardrobe/') && path.endsWith('.glb')));
  const cold=await used();
  console.log('Watch response body bytes cold',cold-initial);
  const canvas=viewer.locator('#stage');
  const before=await canvas.screenshot();
  await viewer.mouse.move(605,360);
  await viewer.mouse.down();
  await viewer.mouse.move(731,310,{steps:5});
  await viewer.mouse.up();
  await viewer.locator('#in').click();
  assert.ok(!before.equals(await canvas.screenshot()));
  await shot(viewer,'watch');
  await viewer.locator('#reset').click();
  assert.equal(await used(),cold);
  await viewer.goto(base);
  await viewer.locator('.work').waitFor();
  const start=await used();
  await viewer.locator('.work').click();
  await stillViewer(viewer);
  const warm=await used()-start;
  console.log('Watch response body bytes revisit',warm);
  assert.ok(warm<300000 && cold-initial<7*1024**2);
  await viewer.setViewportSize({width:390,height:844});
  await viewer.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await shot(viewer,'mobile');
  const watch=viewer.url();
  await p.getByText('撤回',{exact:true}).click();
  await p.getByText('确认撤回',{exact:true}).click();
  await original.getByText('发布',{exact:true}).waitFor();
  assert.equal((await viewer.request.get(watch.replace('/watch/','/api/works/'))).status(),404);
  assert.equal((await visitor.request.get(watch)).status(),404);
  assert.equal((await visitor.request.get(watch.replace('/watch/','/api/works/'))).status(),404);
  await viewer.setViewportSize({width:1366,height:830});
  await owner.goto(base+'/edit/');
  await ready(owner);
  await publishSample(owner,viewer,'天台 · 热身',{
    base:'bboy-stand',hands:{right:'victory'},camera:{fit:true},
    look:{art:'cel-anime',scene:'rooftop',wardrobe:{look:'flow-warmup'},
      hair:{style:'afro',color:'brown'},face:{eye:'wink',mouth:'grin',brow:'up'}}
  },'static');
  const {world}=JSON.parse(readFileSync('skills/pose-studio/references/grip-curl.json'));
  await publishSample(owner,viewer,'哑铃弯举 · 定格',{
    base:'bboy-stand',world,pose:{rightForearm:[0,115,0]},camera:{fit:true},
    look:{art:'cel-anime',scene:'dancehall',wardrobe:{look:'flow-03'},hair:{style:'buzz',color:'black'}}
  },'prop');
  await viewer.locator('#in').click();
  await shot(viewer,'grip');
  await original.getByText('发布',{exact:true}).click();
  await p.getByText('确认发布',{exact:true}).click();
  await p.getByText('查看作品',{exact:true}).waitFor();
  await viewer.goto(base);
  await viewer.locator('.work').nth(2).waitFor();
  await shot(viewer,'gallery');
  const requests=[];
  visitor.on('request',r=>requests.push(new URL(r.url()).pathname));
  const traffic=()=>visitor.evaluate(()=>['navigation','resource'].flatMap(t=>performance.getEntriesByType(t))
    .reduce((total,entry)=>total+entry.encodedBodySize,0));
  await visitor.goto(base);
  await visitor.locator('.work').nth(2).waitFor();
  assert.equal(await visitor.locator('nav [href="#gallery"]').innerText(),'作品广场');
  assert.equal(await visitor.locator('#language').innerText(),'English');
  assert.match(await visitor.locator('#hint').innerText(),/游客可浏览静态图片/);
  assert.deepEqual((await visitor.locator('.work h3').allTextContents()).sort(),
    ['天台 · 热身','哑铃弯举 · 定格','舞厅定格 · 原稿'].sort());
  await shot(visitor,'guest-gallery');
  const galleryBytes=await traffic();
  await visitor.locator('.work').filter({hasText:'天台 · 热身'}).click();
  await visitor.locator('.still img').waitFor();
  await visitor.locator('.still img').evaluate(img=>img.decode());
  assert.equal(await visitor.locator('canvas,script').count(),0);
  await shot(visitor,'guest-still');
  const stillBytes=await traffic();
  console.log('Guest gallery and still bytes',galleryBytes,stillBytes);
  assert.ok(galleryBytes>0 && stillBytes>0 && galleryBytes+stillBytes<180000);
  assert.ok(!requests.some(path=>/viewer|edit|\.(glb|bin)|three\.module|watch\.js|closure\.js|audit\.js|api\/(works|account|admin)/.test(path)));
  assert.deepEqual(issues,[]);
  console.log('Online browser tests passed');
  preview=process.argv.includes('--preview');
} catch(e) {
  if (editor && !editor.isClosed()) console.log('Editor status',await editor.locator('#cloudStatus').allTextContents());
  throw e;
} finally {
  await b.close();
  if (preview) {
    console.log('Temporary local gallery (90 minutes)',base);
    setTimeout(()=>studio.server.close(),90*60*1000).unref();
  } else studio.server.close();
}
