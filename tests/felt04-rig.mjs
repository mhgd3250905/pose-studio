// node tests/felt04-rig.mjs
import {chromium} from 'playwright';
import {existsSync,mkdirSync} from 'node:fs';
import {serve} from './harness.mjs';
import assert from 'node:assert/strict';

const dest='out/felt04-rig';
mkdirSync(dest,{recursive:true});
const server=await serve('site',0);
const root='http://127.0.0.1:'+server.address().port+'/felt04/';
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(chrome)?chrome:undefined),
    args:process.platform==='win32'?['--use-angle=d3d11','--ignore-gpu-blocklist']:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1340,height:940},deviceScaleFactor:1.25});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(root+'standing.html?rig=1');
  await page.waitForFunction(()=>window.standing04);
  page.setDefaultTimeout(5000);
  const button=name=>page.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  const stage=page.locator('#stage');
  const angles=()=>page.locator('#sliders input').evaluateAll(all=>all.map(el=>Number(el.value)));
  const selected=()=>page.locator('#joint').inputValue();
  const screenshot=file=>stage.screenshot({path:dest+'/'+file+'.png'});
  assert.equal(await page.locator('#joint option').count(),51);
  await click('右膝');assert.equal(await selected(),'rightShin');
  await click('换到对侧');assert.equal(await selected(),'leftShin');
  const slider=await page.getByLabel('X 轴角度').boundingBox();
  const x=slider.x+slider.width/2,y=slider.y+slider.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+slider.width*.246,y,{steps:5});await page.mouse.up();
  const knee=await angles();assert.ok(knee[0]>80&&knee[0]<110);
  await click('撤销');assert.deepEqual(await angles(),[0,0,0]);
  await click('重做');assert.deepEqual(await angles(),knee);
  await click('关节归零');assert.deepEqual(await angles(),[0,0,0]);
  await click('左肘');
  const box=await button('左肘').boundingBox(),bounds=await stage.boundingBox();
  const r=bounds.height*.0855;
  const ring=a=>[box.x+box.width/2+r*Math.cos(a),box.y+box.height/2+r*Math.sin(a)];
  await page.mouse.move(...ring(-.64));await page.mouse.down();
  await page.mouse.move(...ring(.25),{steps:7});await page.mouse.up();
  const elbow=await angles();
  console.log({knee,elbow});
  assert.ok(elbow.some(d=>Math.abs(d)>10),'Rotation ring did not turn');
  await click('关节特写');await click('返回全身');
  await click('恢复站姿');assert.deepEqual(await angles(),[0,0,0]);
  await click('抬腿屈膝');
  await page.screenshot({path:dest+'/control.png'});
  await page.keyboard.press('x');await button('左膝').waitFor({state:'hidden'});
  for(const [id,name] of Object.entries({lift:'抬腿屈膝',raise:'肩部上举',bend:'屈肘转腕',ankle:'膝踝试弯',turn:'躯干扭转',hand:'掌指弯曲'})){
    await click(name);await screenshot(id);
  }
  await click('显示骨骼');
  await click('左食指 · 2');
  assert.equal(await selected(),'leftDigit01');
  await click('恢复站姿');
  await click('收起编辑');await click('骨骼编辑');
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:dest+'/mobile.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1140,height:810});
  page.setDefaultTimeout(30000);
  await page.goto(root+'standing.html?rig=1&shoulder=split');
  await page.waitForFunction(()=>window.standing04);
  assert.equal(await selected(),'leftUpperArm');
  assert.deepEqual(await angles(),[0,0,81]);
  await click('分色检查');await screenshot('shoulder-parts');
  await click('恢复毛毡');
  for(const [name,z] of [['下垂',0],['斜下',36],['平举',81],['斜上',126],['举过头顶',171]]){
    await click(name);
    assert.deepEqual(await angles(),[0,0,z]);
    await screenshot('shoulder-'+z);
  }
  await click('背面');await click('平举');
  assert.equal(await button('背面').getAttribute('aria-pressed'),'true');
  await screenshot('shoulder-back');
  await click('撤销');assert.deepEqual(await angles(),[0,0,171]);
  await click('正面');await click('显示骨骼');
  await button('左肩').waitFor({state:'visible'});
  await click('换到对侧');assert.equal(await selected(),'rightUpperArm');
  await page.getByLabel('Z 轴角度').press('End');
  assert.deepEqual(await angles(),[0,0,180]);
  await click('全身');await screenshot('shoulder-both');
  await page.goto(root+'standing.html?rig=1&hip=split&pose=side');
  await page.waitForFunction(()=>window.standing04);
  assert.equal(await selected(),'leftThigh');
  assert.equal(await page.locator('#joint option').count(),51);
  assert.deepEqual(await angles(),[-53,0,85]);
  await screenshot('hip-side');
  // Trace the actual opaque edge, averaging out individual felt fibres.
  // At 85 mm and 150 mm from centre the old joint had a 15 mm step.
  const lowerEdge=(offsets,zoom=1)=>stage.locator('canvas').evaluate((canvas,{offsets,zoom})=>{
    const {width:w,height:h}=canvas;
    const ctx=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d');
    ctx.drawImage(canvas,0,0);
    const pixels=ctx.getImageData(0,0,w,h).data;
    const scale=Math.min(w/690,h/570)*zoom;
    return offsets.map(mm=>{
      let sum=0;
      for(let i=-4;i<=4;i++){
        const x=Math.round(w/2+(mm+i)*scale);
        let y=Math.floor(h/2+130*scale);
        while(y>h/2&&pixels[4*(y*w+x)+3]<235)y--;
        sum+=(y-h/2)/scale;
      }
      return sum/9;
    });
  },{offsets,zoom});
  const edge=await lowerEdge([85,105,125,150]);
  assert.ok(edge.every(v=>v>78&&v<106)&&Math.abs(edge[0]-edge[3])<8,JSON.stringify(edge));
  await click('深蹲');await click('后侧特写');
  await click('臀部随动');await screenshot('hip-fixed');
  await click('臀部固定');await screenshot('hip-moving');
  await click('横叉');await click('分色检查');await screenshot('hip-parts');
  await click('恢复毛毡');await click('显示骨骼');
  await page.getByLabel('X 轴角度').press('ArrowRight');
  assert.equal((await angles())[0],-87);
  await click('撤销');assert.equal((await angles())[0],-88);
  await click('换到对侧');assert.equal(await selected(),'rightThigh');
  await click('恢复站姿');assert.deepEqual(await angles(),[0,0,0]);
  await page.goto(root+'standing.html?joints=split&pose=squat');
  await page.waitForFunction(()=>window.standing04);
  assert.deepEqual(await angles(),[-104,0,17]);
  await screenshot('segmented-squat');
  // The lower torso used to project below the thigh at the centre.
  const arc=await lowerEdge([-35,-5,25],1.23);
  assert.ok(arc.every(v=>v>65&&v<105)&&arc[1]-(arc[0]+arc[2])/2<8,JSON.stringify(arc));
  await page.goto(root+'standing.html?joints=split&pose=extend');
  await page.waitForFunction(()=>window.standing04);
  assert.equal(await selected(),'leftThigh');
  assert.deepEqual(await angles(),[65,-10,0]);
  assert.equal(await page.locator('#joint option').count(),51);
  await click('分色检查');await screenshot('segmented-hip');
  await click('恢复毛毡');
  for(const [title,id] of [['低头','head'],['转头侧倾','neck'],['屈肘','leftForearm'],
    ['转腕','leftHand'],['屈膝','leftShin'],['踝与前掌','leftFoot'],['脊柱前弯','waist'],
    ['脊柱扭转','chest'],['后伸腿','leftThigh'],['手指','leftHand']]){
    await click(title);assert.equal(await selected(),id);
    await screenshot('segmented-'+id);
  }
  await click('显示骨骼');
  await page.locator('#joint').selectOption('leftDigit12');
  const before=await angles();
  await page.getByLabel('Z 轴角度').press('ArrowLeft');
  assert.equal((await angles())[2],before[2]-1);
  await click('撤销');assert.deepEqual(await angles(),before);
  await click('换到对侧');assert.equal(await selected(),'rightDigit12');
  await click('站姿');await click('隐藏骨骼');
  await click('分色检查');await screenshot('segmented-body');
  await page.setViewportSize({width:390,height:844});
  await click('恢复毛毡');await click('后伸腿');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('Rig controls, focus, history, six poses and mobile layout passed.');
}finally{
  await browser?.close();
  server.close();
}
