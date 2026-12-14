// Same editor, poses and renderer. Only the body and clothing transfers change.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';
import { packBody } from '../online/body.mjs';

const source=name=>readFileSync(new URL('../site/model/wardrobe/'+name+'.glb',import.meta.url));
const original=source('body-next3');
const initial=['fitted-tee','loose-pants','flow-shoes'];
const pieces=[...initial,'fitted-tank','loose-shorts','fitted-long'];
const samples=[
  {look:'flow-03',top:'fitted-tee',bottom:'loose-pants',view:'front',pose:{}},
  {look:'flow-sprint',top:'fitted-tank',bottom:'loose-shorts',view:'q34',
    pose:{leftThigh:[-80,0,7],leftShin:[100,0,0],rightForearm:[0,85,0]}},
  {look:'flow-warmup',top:'fitted-long',bottom:'loose-pants',view:'back',
    pose:{leftForearm:[0,-95,0],rightForearm:[0,110,0],torso:[15,0,0]}},
];

async function frame(page,sample) {
  const result=await page.evaluate(async({look,pose,view})=>{
    const s=window.__poseStudio;
    const state=await s.agent.applySpec({base:'bboy-stand',rom:{on:false},pose,
      look:{art:'cel-anime',wardrobe:{look}}});
    const garments={};
    s.bones.pelvis.parent.traverseVisible(mesh=>{
      const garment=mesh.userData.wardrobe;
      if (mesh.isSkinnedMesh && garment) garments[garment.slot]=garment.id;
    });
    // Export a fixed camera without toolbar, annotations, floor or animated background.
    const {canvas}=s.renderView({view,w:512,h:640,transparent:true,anno:false});
    const rgba=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let solid=0;
    for (let i=3;i<rgba.length;i+=4) if (rgba[i]===255) solid++;
    const hash=await crypto.subtle.digest('SHA-256',rgba);
    return {png:canvas.toDataURL(),garments,solid,joints:state.joints,coverage:s.wardrobe.coverageStats.body,
      pixels:Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')};
  },sample);
  const {look,top,bottom,pose}=sample;
  assert.deepEqual(result.garments,{top,bottom,footwear:'flow-shoes'},look+' visible meshes');
  assert.ok(result.coverage.some(part=>part.culled>0),look+' body masking');
  for (const [id,angles] of Object.entries(pose)) assert.deepEqual(result.joints[id],angles,look+' '+id);
  assert.ok(result.solid>5000 && result.solid<512*640,look+' empty or opaque frame');
  return result;
}

const credentials={email:'body@example.test',password:randomUUID()};
const app=studioServer({region:'cn',filename:':memory:'});
const base=await app.listen();
const wardrobe=base+'/edit/model/wardrobe/';
const garment=id=>wardrobe+'next3/'+id+'.bin';
let b;
async function capture(raw) {
  const page=await b.newPage({viewport:{width:1366,height:830}});
  const errors=[],requests=[],sizes=new Map();
  const url=wardrobe+'body-next3.bin';
  const sources=new Map([[url,original],...pieces.map(id=>[garment(id),source('next3/'+id)])]);
  try {
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if (r.url().startsWith(wardrobe) && /\.(bin|glb)$/.test(new URL(r.url()).pathname)) requests.push(r.url());
    });
    page.on('response',r=>{
      if (sources.has(r.url()) && r.status()===200) sizes.set(r.url(),Number(r.headers()['content-length']));
    });
    for (const [path,body] of sources) {
      await page.route(path,route=>raw
        ? route.fulfill({contentType:'application/octet-stream',body})
        : route.continue());
    }
    const login=await page.request.post(base+'/api/login',{headers:{Origin:base},data:credentials});
    assert.equal(login.status(),200);
    await page.goto(base+'/edit/',{timeout:90000});
    await page.locator('#cloudSave:enabled').waitFor({timeout:90000});
    assert.deepEqual([...requests].sort(),[url,...initial.map(garment)].sort(),'first load should fetch only the selected outfit');
    const results=[];
    for (const sample of samples) results.push(await frame(page,sample));
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests.sort(),[...sources.keys()].sort(),'each of the six pieces and body should load exactly once');
    for (const [path,body] of sources) {
      assert.ok(sizes.get(path)>0,'missing or empty response for '+path);
      if (raw) assert.equal(sizes.get(path),body.length,path);
    }
    if (!raw) {
      const total=ids=>ids.reduce((sum,id)=>sum+sizes.get(garment(id)),0);
      console.log('Transfer bytes',{body:sizes.get(url),defaultOutfit:total(initial),sixPieces:total(pieces)});
      assert.ok(sizes.get(url)<2_300_000,'body exceeded transfer budget');
      assert.ok(total(initial)<560_000,'default outfit exceeded transfer budget');
      assert.ok(total(pieces)<1_300_000,'six pieces exceeded transfer budget');
    }
    return results;
  } finally { await page.context().close(); }
}

async function damagedGarment() {
  const page=await b.newPage({locale:'zh-CN',viewport:{width:1366,height:830}});
  try {
    const target=garment('fitted-tank'),requests=[],errors=[];
    const broken=packBody(source('next3/fitted-tank'));
    broken[broken.length-1]^=1;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (r.url().includes('/fitted-tank.')) requests.push(r.url());});
    await page.route(target,route=>route.fulfill({contentType:'application/octet-stream',body:broken}),{times:1});
    const login=await page.request.post(base+'/api/login',{headers:{Origin:base},data:credentials});
    assert.equal(login.status(),200);
    await page.goto(base+'/edit/?lang=zh',{timeout:90000});
    await page.locator('#cloudSave:enabled').waitFor({timeout:90000});
    const outfit=()=>page.evaluate(()=>{
      const s=window.__poseStudio, visible=new Set();
      s.bones.pelvis.parent.traverseVisible(m=>{
        if (m.isSkinnedMesh && m.userData.wardrobe) visible.add(m.userData.wardrobe.id);
      });
      return {visible:[...visible].sort(),selection:s.wardrobe.selection,mask:s.wardrobe.coverageStats.body};
    });
    const before=await outfit();
    assert.deepEqual(before.visible,[...initial].sort());
    const top=page.locator('#studioLooks select[data-garment=top]');
    await top.selectOption('fitted-tank');
    await page.locator('#nxWearNotice').filter({hasText:'部分衣物加载失败'}).waitFor({timeout:20000});
    assert.deepEqual(await outfit(),before,'damaged garment must not change selection, visible meshes or body mask');
    assert.deepEqual(requests,[target]);
    const retry=page.waitForResponse(target);
    await top.selectOption('fitted-tank');
    assert.equal((await retry).status(),200);
    await page.locator('#nxWearNotice').waitFor({state:'hidden',timeout:20000});
    const after=await outfit();
    assert.equal(after.selection.top,'fitted-tank');
    assert.deepEqual(after.visible,['fitted-tank','flow-shoes','loose-pants']);
    assert.deepEqual(requests,[target,target]);
    assert.deepEqual(errors,[]);
    console.log('Corrupt garment preserved outfit and body mask, manual retry succeeded');
  } finally { await page.context().close(); }
}

async function damagedBody() {
  const page=await b.newPage({locale:'zh-CN'});
  try {
    const broken=packBody(original);
    broken[broken.length-1]^=1;
    const fallback=[];
    page.on('request',req=>{
      if (/\/model\/(coach[^/]*|wardrobe\/body[^/]*)\.glb$/.test(req.url())) fallback.push(req.url());
    });
    await page.route(base+'/edit/model/wardrobe/body-next3.bin',route=>
      route.fulfill({contentType:'application/octet-stream',body:broken}));
    const auth=await page.request.post(base+'/api/login',{headers:{Origin:base},data:credentials});
    assert.equal(auth.status(),200);
    await page.goto(base+'/edit/?lang=zh',{timeout:90000});
    await page.locator('#loading').filter({hasText:'人体模型校验失败'}).waitFor({timeout:20000});
    assert.deepEqual(fallback,[]);
    assert.equal(await page.locator('#cloudSave:enabled').count(),0);
    console.log('Damaged body blocked without a second download or substitute rig');
  } finally { await page.context().close(); }
}

try {
  await app.auth.seedAdmin(credentials.email,credentials.password);
  b=await browser();
  const reference=await capture(true),optimized=await capture(false);
  assert.equal(new Set(reference.map(r=>r.pixels)).size,samples.length);
  for (const [i,{look,view}] of samples.entries()) {
    assert.deepEqual(optimized[i],reference[i],look+' '+view+' original vs packed body and outfit');
    console.log(look,view,'identical 512x640 RGBA',optimized[i].pixels);
  }
  await damagedBody();
  await damagedGarment();
  const output=new URL('./out/online/',import.meta.url);
  mkdirSync(output,{recursive:true});
  const titles=['短袖长裤 · 正面','背心短裤 · 抬腿侧转','长袖长裤 · 屈肘背面'];
  const pairs=reference.map((item,i)=>{
    const image=(src,label)=>'<figure><img width="512" height="640" alt="'+label+'" src="'+src+'"><figcaption>'+label+'</figcaption></figure>';
    return '<section><h2>'+titles[i]+'</h2><div>'+image(item.png,'原始人体与服装')+image(optimized[i].png,'无损还原后的人体与服装')+'</div></section>';
  });
  writeFileSync(new URL('body-comparison.html',output),`<!doctype html><html lang="zh-CN">
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Pose Studio · 人体与服装画面对照</title>
    <style>
      body{margin:4vw auto;max-width:1060px;padding:0 16px;color:#162c3e;font:16px/1.5 system-ui,sans-serif}
      h1{font-size:clamp(20px,4vw,32px)}p{color:#386454}h2{font-size:18px;margin:32px 0 10px}
      div{display:flex;gap:10px}figure{margin:0;flex:1;min-width:0;background:#eef2f6;border-radius:14px}
      img{width:100%;height:auto;display:block}figcaption{text-align:center;padding:12px}
    </style><h1>Pose Studio · 人体与服装画面对照</h1>
    <p>使用同一浏览器渲染原始人体和六件服装，并与传输还原后逐帧对照。三组 512 × 640 画面的 RGBA 数据逐像素一致。</p>
    ${pairs.join('')}</html>`);
} finally {
  await b?.close();
  app.server.close();
}
