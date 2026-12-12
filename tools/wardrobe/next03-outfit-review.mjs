// Recreate the fitting sheets in a clean browser. Every image comes
// from the editor render path, including the live tissue and outline passes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {serve} from '../../tests/harness.mjs';
import {pushUp} from '../../tests/support-fixture.mjs';

const out = process.argv[2] || 'out/flow03/review';
mkdirSync(out,{recursive:true});
const frame = id => JSON.parse(readFileSync('site/anim/'+id+'-v3r3.json')).frames[0].q;
const stand = frame('bboy-stand');
const squat = {pelvis:[26,0,0], rightThigh:[-127,0,-24], leftThigh:[-127,0,24],
  leftShin:[132,0,0], rightShin:[132,0,0], rightUpperArm:[0,86,0], leftUpperArm:[0,-86,0]};
const highKick = {rightThigh:[-120,0,-57], leftUpperArm:[0,0,10], rightUpperArm:[0,0,5]};
const shots = [
  // ID, camera direction, target, height in metres, width and height in px, pose, Euler overrides.
  ['front',[.54,.10,1],[0,.88,0],1.90,780,1500,stand],
  ['back',[-.57,.09,-1],[0,.88,0],1.90,780,1500,stand],
  ['yoke',[.48,.23,1],[.046,1.30,0],.388,996,512,stand],
  ['pocket',[.66,.04,1],[.052,.85,0],.408,996,512,stand],
  ['shoes',[.72,.37,1],[0,.108,.05],.327,996,512,stand],
  ['raise',[.44,.06,1],[0,1.43,0],1.22,920,850,stand,{leftUpperArm:[0,0,85],rightUpperArm:[0,0,-85]}],
  ['sit',[.9,.48,1],[0,1.11,.18],1.67,920,850,frame('base-sit')],
  ['squat',[.75,.22,1],[0,1.10,.16],1.49,920,850,stand,squat],
  ['kick',[-.36,.12,1],[0,.89,.08],2.03,920,850,stand,highKick],
  ['push',[1,.42,.19],null,1.89,920,850,pushUp.q],
  ['chair',[.61,.21,1],null,1.37,920,850,frame('bboy-airchair-a')],
  ['chair-b',[-.71,.34,1],null,1.68,920,850,frame('bboy-airchair-b')],
  ['onehand',[-.8,.21,1],null,2.22,920,850,frame('bboy-onehand')],
  ['handstand',[.37,.16,1],null,2.23,920,850,frame('bboy-handstand')],
];
const sprint = [
  ['tank',[.54,.10,1],[0,.88,0],1.90,780,1500,stand],
  ['tank-neck',[.61,.33,1],[.041,1.330,.015],.348,1160,920,stand],
  ['tank-back',[-.55,.18,-1],[0,1.31,0],.49,940,750,stand],
  ['tank-side',[.81,.31,1],[0,1.30,0],.52,940,750,stand,{leftUpperArm:[0,0,8],rightUpperArm:[0,0,-8]}],
  ['tank-raise',[.44,.06,1],[0,1.43,0],1.24,940,750,stand,{leftUpperArm:[0,0,85],rightUpperArm:[0,0,-85]}],
  ['shorts',[.68,.18,1],[0,1.10,.16],1.52,940,750,stand,squat],
];
const warmup = [
  ['long',[.54,.10,1],[0,.88,0],1.90,780,1500,stand],
  ['elbow',[.66,.1,1],[0,1.16,.06],.8,940,750,stand,{leftForearm:[-36,-123,0],rightForearm:[0,105,0]}],
  ['support',[1,.42,.19],null,1.80,940,750,pushUp.q],
];

function render([name,dir,target,height,w,h,q,overrides]) {
  const s=window.__poseStudio, T=s.mob.THREE, v=(...a)=>new T.Vector3(...a);
  s.mob.pause();
  s.mob.renderer.setAnimationLoop(null);
  for (const [id,angles] of Object.entries(overrides||{})) {
    q[id]=new T.Quaternion().setFromEuler(new T.Euler(...angles.map(t=>t*Math.PI/180),'XYZ')).toArray();
  }
  s.PS.importObj({v:1,q,p:[0,0,0]},false);
  s.bones.pelvis.parent.updateMatrixWorld(true);
  const center=target?v(...target):new T.Box3().setFromPoints(s.mob.JOINTS.map(({id})=>v(...s.wp(id)))).getCenter(v());
  const pos=center.clone().addScaledVector(v(...dir).normalize(),height/(2*Math.tan(11*Math.PI/180)));
  s.applyCamState({p:pos.toArray(),t:center.toArray(),o:1,f:22});
  return s.agent.render({keepCam:true,transparent:name!=='tank-neck',w,h}).dataUrl;
}

async function sheet(page,images,file,title,groups) {
  const panels = groups.map(group=>'<section>'+group.map(([id,label])=>
    '<figure><img alt="'+id+'" src="'+images[id]+'"><figcaption>'+label+'</figcaption></figure>').join('')+'</section>').join('');
  await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8">
    <style>
    *{box-sizing:border-box}body{margin:0;background:#f8f6f1;color:#263141;font:18px Arial,"Microsoft YaHei",sans-serif}
    main{padding:28px 40px 36px;width:1440px}
    header,header div,article,section{display:flex;align-items:center}
    header{justify-content:space-between;margin:0 0 22px;border-bottom:1px solid #c7c8c4;padding-bottom:19px}
    header div{gap:16px}i{display:inline-block;transform:skewX(-26deg);background:currentColor;width:30px;height:13px;margin:0 15px 0 5px}
    i:after{content:"";display:block;margin-left:36px;width:12px;height:100%;background:#ed8348}
    h1{font-size:30px;margin:0;letter-spacing:1px}b{font-size:14px;letter-spacing:3px;color:#516174}
    article,section{gap:14px;align-items:stretch}
    section{flex:1}
    figure{flex:1;margin:0;min-width:0;position:relative;background:#efece5;display:flex;align-items:center;justify-content:center;overflow:hidden}
    figcaption{position:absolute;font-size:17px;top:16px;left:20px;font-weight:600;color:#536074}
    img{display:block;width:100%}
    .look section:first-child{flex:1.68}
    .look section:first-child figure{padding:34px 0 10px}
    .look section:first-child figure:before,.collection figure:before{content:"";position:absolute;bottom:21px;width:61%;height:15px;border-radius:50%;background:#26314115;filter:blur(5px)}
    .look section:last-child{flex-direction:column}
    .look section:last-child img{object-fit:cover;height:100%;position:absolute}
    .look section:last-child figcaption{font-size:15px;top:12px;left:14px;color:#263141;background:#f8f6f1ed;padding:5px 10px}
    .motion{flex-direction:column}.motion figure{padding:36px 0 5px}
    .collection figure{padding:50px 0 10px}
    .collection figcaption{color:#263141;font-size:21px;top:22px;left:25px}
    .collection small{font-size:15px;font-weight:500;display:block;color:#586172;margin-top:4px}
    .collection figure:nth-child(2){background:#e6ece6}
    .collection figure:nth-child(3){background:#e7ebf0}
    .cuts{flex-direction:column}.cuts figcaption{top:12px;left:12px;background:#f8f6f1e6;padding:5px 10px;font-size:15px}
    </style>
    <main><header><div><i></i><h1>${title}</h1></div><b>POSE STUDIO　 /　 NEXT 03　 ·　 FLOW</b></header>
    <article class="${file}">${panels}</article></main></html>`);
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await page.locator('main').screenshot({path:join(out,file+'.png')});
}

const server=await serve('site',0);
let browser;
try {
  const errors=[],images={};
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:970}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?body=next3&clean=1&inspect=0&anim=bboy-stand');
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  assert.deepEqual(await page.evaluate(()=>window.__poseStudio.wardrobe.selection),
    {top:'fitted-tee',bottom:'loose-pants',footwear:'flow-shoes'});
  for(const [look,views] of [['flow-03',shots],['flow-sprint',sprint],['flow-warmup',warmup]]){
    const top=await page.evaluate(async id=>{
      const w=window.__poseStudio.wardrobe;
      await w.applyLook(id);
      return w.selection.top;
    },look);
    assert.equal(top,{ 'flow-03':'fitted-tee','flow-sprint':'fitted-tank','flow-warmup':'fitted-long' }[look]);
    for(const shot of views){
      const key=shot[0], data=await page.evaluate(render,shot);
      images[key]=data;
      writeFileSync(join(out,key+'.png'),Buffer.from(data.split(',')[1],'base64'));
    }
  }
  await page.close();
  assert.deepEqual(errors,[]);
  const board=await browser.newPage({viewport:{width:1440,height:1550}});
  await sheet(board,images,'look','律动训练　/　穿搭细节',[
    [['front','正面'],['back','背面']],
    [['yoke','插肩短袖'],['pocket','斜插袋 · 侧滚条'],['shoes','低帮生胶底']]
  ]);
  await sheet(board,images,'motion','律动训练　/　动作检查',[
    [['raise','抬臂'],['sit','坐姿'],['squat','深蹲']],
    [['kick','高踢'],['push','俯卧撑'],['handstand','双手倒立']],
    [['chair','Air Chair A'],['chair-b','Air Chair B'],['onehand','单手倒立']]
  ]);
  await sheet(board,images,'collection','律动系列　/　训练服',[
    [['front','01　律动训练<small>修身短袖　/　宽松长裤</small>'],
     ['tank','02　轻跑训练<small>贴身背心　/　宽松短裤</small>'],
     ['long','03　热身训练<small>贴身长袖　/　宽松长裤</small>']]
  ]);
  await sheet(board,images,'cuts','律动系列　/　裁剪检查',[
    [['tank-back','背心 · 后领'],['tank-side','背心 · 袖窿'],['tank-raise','背心 · 抬臂']],
    [['shorts','短裤 · 深蹲'],['elbow','长袖 · 屈肘'],['support','长袖 · 支撑']]
  ]);
  console.log('Rendered',Object.keys(images).length,'views to',out);
}finally{await browser?.close();server.close();}
