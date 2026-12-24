// Desktop lab. Exercise the real editor, with a disposable origin and pose library.
import {serve} from './harness.mjs';
import {chromium} from 'playwright';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const out=process.argv[2]||'out/felt04';
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
const origin='http://127.0.0.1:'+server.address().port+'/';
const url=origin+'?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0&gldebug=1';
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(chrome)?chrome:undefined),
    args:process.platform==='win32'?['--use-angle=d3d11','--ignore-gpu-blocklist']:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1500,height:930}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const ready=()=>page.waitForFunction(()=>window.felt04?.puppet,null,{timeout:60000});
  await page.goto(url);
  await ready();
  await page.screenshot({path:out+'/ui.png'});
  const data=await page.evaluate(async()=>{
    const s=window.__poseStudio, lab=window.felt04;
    const panel=document.createElement('canvas'),w=1116,h=1880;
    panel.width=w*3;panel.height=h;
    const g=panel.getContext('2d'), pictures=[], reports=[];
    for (let i=0;i<3;i++){
      await lab.load(i);
      const {minY,contacts,inside,margin}=s.analyze();
      reports.push({minY,contacts,inside,margin,over:s.rom.over().length,limits:s.rom.on});
      // Hold the mural at the same framing, dollying to fit the three heights.
      const cam=new s.mob.THREE.PerspectiveCamera(34.5,w/h,.02,50);
      const scale=[1,1.07,.825][i], x=[0,.08,0][i];
      cam.position.set(x,1.1*scale,4.6*scale);
      cam.lookAt(x,.875*scale,0);
      cam.updateMatrixWorld(true);
      const wall=lab.room.children[1];
      wall.position.x=x;
      wall.scale.set(.856*scale,scale,scale);
      const {canvas}=s.renderView({w,h,cam,transparent:false,anno:false});
      g.drawImage(canvas,w*i,0);
      pictures.push(canvas.toDataURL());
      wall.position.x=0;
      wall.scale.set(.88,1,1);
    }
    const small=document.createElement('canvas');
    small.width=panel.width/2;small.height=h/2;
    small.getContext('2d').drawImage(panel,0,0,small.width,small.height);
    return {pictures:[...pictures,panel.toDataURL(),small.toDataURL()],reports};
  });
  console.table(data.reports);
  data.pictures.forEach((img,i)=>writeFileSync(out+'/'+['a','b','c','poses','small'][i]+'.png',Buffer.from(img.split(',')[1],'base64')));
  for(const row of data.reports) {
    assert.ok(row.inside && Math.abs(row.minY)<.001);
    assert.equal(row.over,0);
    assert.ok(row.limits);
  }
  await page.click('#felt04 button:last-child');
  await page.waitForFunction(()=>!__poseStudio.viewOverlay.clean && __poseStudio.viewOverlay.gizmo);
  await page.screenshot({path:out+'/edit.png'});
  await page.click('#felt04 [data-pose="0"]');
  await page.waitForSelector('#felt04 [data-pose="0"][aria-pressed=true]');
  const hit=await page.evaluate(()=>{
    const s=__poseStudio, v=new s.mob.THREE.Vector3(...s.wp('rightForearm'));
    v.lerp(new s.mob.THREE.Vector3(...s.wp('rightHand')),.55).project(s.camera);
    const r=s.mob.cvs.getBoundingClientRect(),x=r.x+r.width*(1+v.x)/2,y=r.y+r.height*(1-v.y)/2;
    return {x,y,joint:s.gpuPick(x,y)};
  });
  assert.equal(hit.joint,'rightForearm');
  await page.mouse.click(hit.x,hit.y);
  await page.waitForFunction(()=>__poseStudio.gizmoTarget==='rightForearm');
  const wrist=()=>page.evaluate(()=>__poseStudio.wp('rightHand'));
  const before=await wrist();
  const box=await page.locator('#sliders input[type=range]').nth(1).boundingBox();
  await page.mouse.move(box.x+10,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.46,box.y+box.height/2,{steps:5});
  await page.mouse.up();
  const after=await wrist();
  const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  assert.ok(dist(before,after)>.02);
  await page.locator('#undo').click();
  assert.ok(dist(await wrist(),before)<.001);
  const code=await page.evaluate(()=>__poseStudio.exportCode());
  await page.goto(url+'&restore=1#p='+code);
  await ready();
  assert.ok(dist(await wrist(),before)<.001);
  assert.ok(await page.evaluate(()=>!Object.keys(localStorage).some(k=>k.includes('ps4-draft'))));
  await page.goto(origin+'?studio=next&anim=base-tpose&mobile=0');
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:60000});
  assert.ok(await page.evaluate(()=>!window.felt04 && __poseStudio.scene.ids.length===8 && __poseStudio.wardrobe.catalog.body==='body-next3.glb'));
  assert.deepEqual(errors,[]);
  console.log('PASS felt04 / picking, drag, undo, share, isolation');
} finally {
  await browser?.close();
  server.close();
}
