// node tools/wardrobe/next03-face-review.mjs old-body.glb [output-directory]
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {serve} from '../../tests/harness.mjs';

const [old,out='out/next03/face-review']=process.argv.slice(2);
assert.ok(old,'Supply the original Next 03 GLB');
mkdirSync(out,{recursive:true});
const path='/model/wardrobe/body-next3.glb';
const label=['正面','斜侧面','侧面','仰视'];
const dirs=[[0,0,1],[.82,.06,1],[1,0,0],[-.55,-.54,1]];
const server=await serve('site',0),origin='http://127.0.0.1:'+server.address().port;
let browser;
const manifest={};
const save=(file,url)=>writeFileSync(join(out,file+'.png'),Buffer.from(url.split(',')[1],'base64'));

async function capture(tag){
  const page=await browser.newPage({viewport:{width:900,height:800}}),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const file=tag==='before'?old:'site'+path;
  const buffer=readFileSync(file);
  if(tag==='before')await page.route(origin+path,r=>r.fulfill({body:buffer,contentType:'model/gltf-binary'}));
  const [response]=await Promise.all([page.waitForResponse(origin+path),page.goto(origin+'/?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0')]);
  assert.ok((await response.body()).equals(buffer));
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  const {frames,fix,camera}=await page.evaluate(async({tag,dirs})=>{
    const s=window.__poseStudio,T=s.mob.THREE,frames={},camera={};
    s.mob.renderer.setAnimationLoop(null);
    const fix=window.__toonInfo.faceFix;
    if(s.wardrobe.catalog.body!=='body-next3.glb'||!s.wardrobe.inspecting)throw Error('Wrong model');
    const render=(name,dir,distance,offset,w,h)=>{
      const t=s.bones.head.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,offset,.035));
      const p=t.clone().addScaledVector(new T.Vector3(...dir).normalize(),distance);
      s.applyCamState({p:p.toArray(),t:t.toArray(),f:22,o:1});
      camera[name]=s.camState();
      frames[name]=s.agent.render({keepCam:true,w,h}).dataUrl;
    };
    for(const [i,dir] of dirs.entries())render('view'+i,dir,.73,.048,710,506);
    await s.inspectBody(false);
    if(s.wardrobe.inspecting)throw Error('Cannot show the coloured face');
    render('toon',[.74,.02,1],1.02,.086,610,578);
    if(tag==='after'){
      for(const {id} of s.face.presets){
        s.face.setPreset(id,{undoable:false,silent:true});
        render('expr-'+id,[.25,.03,1],1.02,.086,370,370);
      }
    }
    return {frames,fix,camera};
  },{tag,dirs});
  if(tag==='before')assert.ok(fix.active>0);
  else assert.equal(fix.surface,'loft-v1');
  for(const [id,url] of Object.entries(frames))save(tag+'-'+id,url);
  manifest[tag]={fix,camera,sha256:createHash('sha256').update(buffer).digest('hex')};
  assert.deepEqual(errors,[]);
  await page.close();
}

try{
  browser=await chromium.launch({args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  await capture('before');
  await capture('after');
  for(const [name,cam] of Object.entries(manifest.before.camera))assert.deepEqual(cam,manifest.after.camera[name]);
  writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2));
  const page=await browser.newPage({viewport:{width:1120,height:900}});
  const img=name=>'<img src="data:image/png;base64,'+readFileSync(join(out,name+'.png'),'base64')+'">';
  async function board(id,title,columns,body){
    await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><style>
    *{box-sizing:border-box} body{margin:0;background:#fcfaf7;color:#20354a;font:18px system-ui,"Microsoft YaHei",sans-serif}
    main{padding:22px;width:1120px}h1{font-size:26px;margin:0 0 16px}section{display:grid;gap:10px;grid-template-columns:repeat(${columns},1fr);position:relative}
    img{width:100%;border-radius:8px;display:block}strong{color:#04776c}b{position:absolute;left:50%;transform:translateX(-50%);top:10px;border-radius:6px;background:white;padding:4px 12px;font-size:15px}section+section{margin-top:10px}
    </style><main><h1>Next 03　${title}</h1>${body}</main></html>`);
    await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await page.locator('main').screenshot({path:join(out,id+'.png')});
  }
  const titles='<section><div>原版</div><strong>修整后</strong></section>';
  await board('compare','面部形体 · 相同姿势与光照',2,titles+label.map((l,i)=>
    '<section>'+img('before-view'+i)+img('after-view'+i)+'<b>'+l+'</b></section>').join(''));
  await board('toon','漫画配色',2,titles+'<section>'+img('before-toon')+img('after-toon')+'</section>');
  const photos=Object.keys(manifest.after.camera).filter(k=>k.startsWith('expr-'));
  assert.equal(photos.length,12);
  await board('expressions','12 种表情',4,'<section>'+photos.map(k=>img('after-'+k)).join('')+'</section>');
  console.log('Verified 5 pairs and 12 expressions',out);
}finally{
  await browser?.close();
  server.close();
}
