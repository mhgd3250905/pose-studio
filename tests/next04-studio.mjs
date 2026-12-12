// node tests/next04-studio.mjs [site] [desktop|phone]
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browser,serve} from './harness.mjs';

const sizes={desktop:{width:1440,height:900},phone:{width:390,height:844}};

async function check(browser,origin,device){
  const mobile=device==='phone', errors=[], requests=[];
  const page=await browser.newPage({viewport:sizes[device],isMobile:mobile,hasTouch:mobile});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    const path=new URL(r.url()).pathname.split('/model/wardrobe/')[1];
    if(path?.endsWith('.glb'))requests.push(path);
  });
  const press=selector=>mobile?page.tap(selector):page.click(selector);
  const menu=mobile?'#mBodyList':'#bodyMenu';
  async function ready(v){
    await page.waitForFunction(phone=>window.__poseStudio?.ready &&
      (!phone||window.__psMobile?.on&&document.querySelector('#mBodyList [data-body=next4]')),
      mobile,{timeout:120000});
    const state=await page.evaluate(()=>{
      const s=window.__poseStudio, w=s.wardrobe, skins=[], clothes=[];
      s.bones.pelvis.parent.traverse(m=>{
        if(!m.isSkinnedMesh||m.userData.__outline||m.parent.isSkinnedMesh)return;
        if(m.userData.wardrobe)clothes.push(m.name);
        else skins.push(m.visible&&m.material.uniforms?.uInspectBody?.value);
      });
      return [w?.catalog.body,s.tissue?.version,s.wardrobeError||null,w?.inspecting,
        w?.coverageStats.body.some(g=>g.culled),skins,clothes];
    });
    assert.deepEqual(state,['body-next'+v+'.glb',v,null,true,false,[true,true,true],[]]);
    assert.match(await page.textContent('#bodyName'),new RegExp('Next 0'+v));
    assert.equal(await page.locator(menu+' button').filter({hasText:'恢复穿搭'}).count(),v===3?1:0);
  }
  // Check the actual right leg buffer in a rotated pose, not just checkbox state.
  async function snapshot(){
    return page.evaluate(async()=>{
      const s=window.__poseStudio, skin=[];
      window.__jointFix.update();
      s.bones.pelvis.parent.traverse(m=>{
        if(m.isSkinnedMesh&&!m.userData.wardrobe&&!m.userData.__outline&&!m.parent.isSkinnedMesh)skin.push(m);
      });
      const [a,b]=s.tissue.segments.right;
      const leg=skin[1].geometry.attributes.position.array.subarray(3*a,3*b);
      const digest=await crypto.subtle.digest('SHA-256',leg);
      const {p,q}=s.getState();
      return {p,q,enabled:s.tissue.enabled,hash:Array.from(new Uint8Array(digest))};
    });
  }
  try{
    await page.goto(origin+'?clean=1&body=next3&anim=base-tpose&inspect=1&ssol=0');
    await ready(3);
    await press(mobile?'#mMenuBtn':'[aria-label="选择人体模型"]');
    await press(menu+' [data-body=next4]');
    await page.waitForURL(u=>u.searchParams.get('body')==='next4');
    await ready(4);
    await page.evaluate(()=>window.__poseStudio.agent.applySpec({
      base:'base-tpose',rom:{on:false},pose:{rightThigh:[-90,-60,0]},
    }));
    const on=await snapshot();
    assert.ok(on.enabled);
    await press(mobile?'#mWardrobeTab':'#wardrobePickBtn');
    const panel=mobile?'#mWardrobePanel':'#wardrobePanel';
    const toggle=panel+' .arm-contact-option input';
    assert.ok(!await page.isVisible(panel+' .wardrobe-fields'));
    await press(toggle);
    const off=await snapshot();
    assert.deepEqual([off.enabled,off.p,off.q],[false,on.p,on.q]);
    assert.notDeepEqual(off.hash,on.hash);
    await press(toggle);
    assert.deepEqual(await snapshot(),on,'Drift on re-enabling tissue');
    await page.goto(origin+'?body=next4&wardrobe=0&inspect=0&clean=1&anim=base-tpose&ssol=0');
    await ready(4);
    assert.deepEqual(requests,['body-next3.glb','body-next4.glb','body-next4.glb']);
    assert.deepEqual(errors,[]);
    console.log('PASS',device,'Next 04 menu, direct URL, bare skin, no apparel requests, tissue reset');
  } finally {await page.close();}
}

const server=await serve(process.argv[2]||'site',0);
let b;
try{
  b=process.platform==='win32'&&!process.env.CHROMIUM_PATH
    ? await chromium.launch({args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']})
    : await browser();
  for(const device of process.argv[3]?[process.argv[3]]:Object.keys(sizes)){
    assert.ok(sizes[device]);
    await check(b,'http://127.0.0.1:'+server.address().port+'/',device);
  }
} finally {await b?.close();server.close();}
