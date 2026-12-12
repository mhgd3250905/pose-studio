// node tools/wardrobe/next04-review.mjs [out/next04/review] [--baseline]
// Capture the real Studio render twice, locking the camera and verifying the complete pose.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../../tests/harness.mjs';

const args=process.argv.slice(2);
const out=resolve(args.find(a=>!a.startsWith('--'))||'out/next04/review');
const baseline=args.includes('--baseline');
const versions=baseline?[3]:[3,4];
const save=(name,data)=>writeFileSync(join(out,name),data);
const hash=data=>createHash('sha256').update(data).digest('hex');
const body=v=>'model/wardrobe/body-next'+v+'.glb';
const query=v=>'?body=next'+v+'&inspect=1&clean=1&anim=base-tpose';
const sources=()=>Object.fromEntries([...versions.map(body),'app.js','wardrobe.js','jointfix.js','toon-r6.js',
  ...readdirSync('site').filter(f=>/^tissue.*\.js$/.test(f))].map(k=>[k,hash(readFileSync(join('site',k)))]));
const hashes=sources(), size={w:960,h:660};
const groups={turn:'水平转腿',raise:'向前抬腿',open:'侧抬与分腿',fold:'屈膝收腿',rest:'站姿',saved:'已存动作'};
const right=[-1,0,0], front=[0,0,1], quarter=[-.83,.1,1];
const turn=[90,45,0,-45,-90].map(n=>({
  group:'turn',name:(n>0?'外旋 '+n:n<0?'内旋 '+(-n):'不旋转 0')+'°',
  id:'roll'+n,dir:right,pose:{rightThigh:[-90,0,0]},roll:n,
}));
const poses=[
  ...turn,
  ...[0,45,75,90,110].map(n=>({id:'up'+n,name:n+'°',group:'raise',dir:right,pose:{rightThigh:[-n,0,0]}})),
  ...[45,75,90].map(n=>({id:'side'+n,name:'侧抬 '+n+'°',group:'open',dir:front,pose:{rightThigh:[0,0,-n]}})),
  {id:'split',name:'横叉',group:'open',dir:front,pose:{rightThigh:[0,0,-90],leftThigh:[0,0,90]}},
  {id:'backSplit',name:'横叉背面',group:'open',dir:[0,0,-1],pose:{rightThigh:[0,0,-90],leftThigh:[0,0,90]}},
  {id:'bend',name:'直角屈膝',group:'fold',dir:right,pose:{rightThigh:[-90,0,0],rightShin:[90,0,0]}},
  {id:'rotateBend',name:'外旋后屈膝',group:'fold',dir:[-1,.05,.18],roll:90,pose:{rightThigh:[-90,0,0],rightShin:[90,0,0]}},
  {id:'tuck',name:'侧面深收',group:'fold',dir:right,pose:{rightThigh:[-124,0,-12],leftThigh:[-124,0,12],rightShin:[142,0,0],leftShin:[142,0,0],spineLower:[8,0,0],spineUpper:[12,0,0],torso:[12,0,0]}},
  {id:'straight',name:'正面',group:'rest',dir:front},
  {id:'standingTurn',name:'站立外旋 90°',group:'rest',roll:90,dir:front},
  {id:'back',name:'背面',group:'rest',dir:[0,0,-1]},
  {id:'threeQuarter',name:'侧后方',group:'rest',dir:[-.82,0,-1]},
  {id:'airChair',name:'Air Chair A',group:'saved',dir:quarter,code:readFileSync('tests/fixtures/kaige-airchair-a-01.txt','utf8')},
  {id:'stress',name:'历史髋部样本',group:'saved',dir:[.7,.24,1],
    data:JSON.parse(readFileSync('tools/joint/offload/offload-next3/poses/user-poses.json','utf8'))[0]},
];
const shots=poses.flatMap(p=>[false,true].map(close=>({...p,close,key:p.id+(close?'-hip':'')})));

function shotFrame({shot,cam,size}) {
  const s=window.__poseStudio,T=s.mob.THREE;
  const vec=(...a)=>new T.Vector3(...a),rot=()=>new T.Quaternion(),rad=Math.PI/180;
  const input=shot.code?s.PS.parseCode(shot.code).pose:shot.data||{};
  const data={v:1,q:input.q||{},p:input.p||[0,0,0],h:input.h,fe:input.fe};
  for(const [id,degrees] of Object.entries(shot.pose||{})){
    data.q[id]=rot().setFromEuler(new T.Euler(...degrees.map(v=>v*rad),'XYZ')).toArray();
  }
  // Spin around the actual hip-to-knee line. Rightward extension with a
  // positive roll brings the toes towards the camera, keeping both pivots fixed.
  if(shot.roll) {
    const axis=s.bones.rightShin.position.clone().normalize();
    data.q.rightThigh=rot().fromArray(data.q.rightThigh||[0,0,0,1])
      .multiply(rot().setFromAxisAngle(axis,shot.roll*rad)).toArray();
  }
  s.PS.importObj(data,false);
  const root=s.bones.pelvis.parent;
  root.updateMatrixWorld(true);
  const pelvis=vec(...s.wp('pelvis'));
  if(!cam) {
    const target=pelvis.clone(), dir=vec(...shot.dir).normalize();
    let height;
    if(shot.close) {
      height=.48;
      target.y-=.062;
      if(shot.dir[0]===-1)target.z+=.123;
      if(shot.group==='open'&&shot.id.startsWith('side'))target.x-=.163;
    } else if(shot.group==='saved') {
      const across=vec(0,1,0).cross(dir).normalize(), up=dir.clone().cross(across);
      const bounds=new T.Box2();
      for(const j of s.mob.JOINTS){
        const v=vec(...s.wp(j.id)).sub(pelvis);
        bounds.expandByPoint(new T.Vector2(v.dot(across),v.dot(up)));
      }
      const center=bounds.getCenter(new T.Vector2()),span=bounds.getSize(new T.Vector2());
      target.addScaledVector(across,center.x).addScaledVector(up,center.y);
      height=Math.max(span.y+.52,(span.x+.52)*size.h/size.w);
    } else if(shot.group==='turn'||shot.group==='raise'&&shot.id!=='up0') {
      target.z+=.37;
      height=.83;
      target.y-=.104;
      if(shot.id==='up45') { height=1.07;target.y-=.16; }
      if(shot.id==='up110'){ height=1.2;target.y+=.397; }
    } else if(shot.group==='open'&&!shot.id.startsWith('side')) {
      target.y+=.19;height=1.54;
    } else if(shot.group==='open') {
      target.x-=.4;target.y-=.366;height=1.32;
    } else if(shot.group==='fold') {
      target.y-=.15;target.z+=.205;height=.91;
    } else {
      target.y-=.36;height=1.32;
    }
    const pos=target.clone().addScaledVector(dir,height/(2*Math.tan(11*rad)));
    cam={p:pos.toArray(),t:target.toArray(),o:1,f:22};
  }
  s.applyCamState(cam);
  const {dataUrl}=s.agent.render({keepCam:true,...size});
  const joints=s.mob.JOINTS.map(({id})=>{
    const q=s.bones[id].quaternion, expected=rot().fromArray(data.q[id]||[0,0,0,1]).normalize();
    if(q.angleTo(expected)>1e-6)throw Error('Changed joint '+id+' for '+shot.key);
    return [id,q.toArray(),s.wp(id)];
  });
  return {dataUrl,frame:{cam,actual:s.camState(),joints,code:s.exportCode()}};
}

async function capture(browser,origin,v,ref){
  const page=await browser.newPage({viewport:{width:1000,height:750}});
  const errors=[],frames={};
  page.on('pageerror',e=>errors.push(e.message));
  try {
    const url=origin+'/'+query(v);
    const [response]=await Promise.all([page.waitForResponse(origin+'/'+body(v)),page.goto(url)]);
    assert.equal(hash(await response.body()),hashes[body(v)]);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(v=>{
      const s=window.__poseStudio,w=s.wardrobe;
      if(w?.catalog.body!=='body-next'+v+'.glb'||!w.inspecting||w.coverageStats.body.some(g=>g.culled)||
        s.tissue?.version!==v||!s.tissue.enabled)throw Error('Unexpected model or missing inspection mode');
      s.bones.pelvis.parent.traverse(m=>{
        if(!m.isSkinnedMesh||m.userData.__outline||m.parent.isSkinnedMesh)return;
        if(m.userData.wardrobe?m.visible:!m.material.uniforms?.uInspectBody?.value)throw Error('Clothed model');
      });
      s.mob.pause();
      s.mob.renderer.setAnimationLoop(null);
    },v);
    for(const shot of shots){
      const {dataUrl,frame}=await page.evaluate(shotFrame,{shot,cam:ref?.[shot.key].cam,size});
      if(ref)assert.deepEqual(frame,ref[shot.key],'Changed pose or camera for '+shot.key);
      if(shot.group==='turn'&&frames.roll90){
        for(const joint of ['rightThigh','rightShin']){
          const pivot=f=>f.joints.find(([id])=>joint===id)[2];
          assert.ok(pivot(frame).every((x,i)=>Math.abs(x-pivot(frames.roll90)[i])<1e-7),'Shifted pivot');
        }
      }
      frames[shot.key]=frame;
      save(v+'-'+shot.key+'.png',Buffer.from(dataUrl.split(',')[1],'base64'));
    }
    // Replay one code to check the same bookmark that the review page exposes.
    const sample=frames.roll90;
    await page.goto(url+'#p='+encodeURIComponent(sample.code));
    await page.reload();
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const restored=await page.evaluate(()=>{
      const s=window.__poseStudio;
      return [s.wardrobe.inspecting,s.camState(),s.bones.rightThigh.quaternion.toArray()];
    });
    assert.ok(restored[0]);
    assert.deepEqual(restored[1],sample.actual);
    const q=sample.joints.find(([id])=>id==='rightThigh')[1];
    assert.ok(q.every((x,i)=>Math.abs(restored[2][i]-x)<.0001));
    assert.deepEqual(errors,[]);
    console.log('Next 0'+v,shots.length,'shots');
    return frames;
  } finally {await page.close();}
}

// A self-contained review file. Links contain only the synthetic poses and the
// two previously committed fixtures, without annotations or reference images.
function controls({rows,groups,base}){
  const $=id=>document.getElementById(id);
  const chosen=Object.fromEntries(Object.keys(groups).map(g=>[g,rows.find(r=>r.group===g)]));
  let group='turn',near=false,swipe=false;
  const link=(v,code)=>base[v]+'#p='+encodeURIComponent(code);
  function button(name,id,active,on){
    const b=document.createElement('button');
    b.textContent=name;
    b.value=id;
    b.setAttribute('aria-pressed',String(active));
    b.onclick=on;
    return b;
  }
  function draw(){
    const row=chosen[group], key=near?'near':'wide';
    $('groups').replaceChildren(...Object.entries(groups).map(([id,title])=>
      button(title,id,id===group,()=>{group=id;draw();})));
    $('choices').replaceChildren(...rows.filter(r=>r.group===group).map(r=>
      button(r.name,r.id,row===r,()=>{chosen[group]=r;draw();})));
    $('label').textContent=row.name;
    for(const v of [3,4]){
      const tag='Next 0'+v;
      const img=$('v'+v);
      img.src=row[key][v];
      img.alt=tag+' · '+row.name+' · '+(near?'髋部近景':'动作全景');
      $('open'+v).href=link(v,row[key].code);
    }
    $('wide').setAttribute('aria-pressed',String(!near));
    $('near').setAttribute('aria-pressed',String(near));
    $('swipe').textContent=swipe?'并排查看':'拖动对比';
    $('swipe').setAttribute('aria-pressed',String(swipe));
    $('pair').classList.toggle('swipe',swipe);
    $('range').hidden=!swipe;
    $('prompt').textContent=({
      turn:'右腿向前抬平，髋、膝的位置固定。切换旋转角，看脚尖转向时腿根的轮廓。',
      raise:'右腿直膝前抬，脚尖不向内外偏转。观察大腿前侧与下腹的交接。',
      open:'从右腿单侧抬高到双腿横叉，比较髋部内外两侧。可切换背面。',
      fold:'大腿前抬后再弯曲膝盖。深收样本为双侧屈髋 124°、屈膝 142°。',
      rest:'比较站姿的髋部、腿根和臀腿连接。站立外旋只转动右侧大腿。',
      saved:'用项目中已保存的关节数据摆姿。两版使用相同的机位与身体朝向。'
    })[group];
  }
  $('wide').onclick=()=>{near=false;draw();};
  $('near').onclick=()=>{near=true;draw();};
  $('swipe').onclick=()=>{swipe=!swipe;draw();};
  $('range').oninput=e=>$('pair').style.setProperty('--cut',e.target.value+'%');
  document.onkeydown=e=>{
    if(e.target===$('range')||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const a=rows.filter(r=>r.group===group);
    const step=e.key==='ArrowRight'?1:-1;
    chosen[group]=a[(a.indexOf(chosen[group])+step+a.length)%a.length];draw();
  };
  draw();
}

const css=`
*{box-sizing:border-box}body{margin:0;background:#fbfaf6;color:#203342;font:16px/1.5 system-ui,"Microsoft YaHei",sans-serif}
main{max-width:1336px;margin:auto;padding:24px}header,nav,footer,.labels{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
header,footer,.labels{justify-content:space-between}h1{margin:0;font-size:26px}
small{font-weight:650;color:#08705e;letter-spacing:2px}
nav{margin:13px 0}button{cursor:pointer;font:inherit;border:1px solid #cad3ce;border-radius:9px;padding:6px 13px;color:inherit;background:white}
button[aria-pressed="true"]{background:#1b3945;color:white;border-color:#1b3945}
#actions[aria-label]{border-top:1px solid #dce1db;padding-top:12px}
#choices{display:flex;gap:7px;flex-wrap:wrap;margin-right:auto}
#choices button[aria-pressed="true"]{background:#086754;border-color:#086754}
p{font-size:15px;margin:12px 0;color:#4f626d}
.labels{position:relative;font-size:21px;font-weight:700;margin:7px auto;padding:0 2px}
.labels span:last-child,#open4{color:#086754}
#label{position:absolute;left:50%;transform:translateX(-50%);font-weight:500;font-size:16px;color:#506778;white-space:nowrap}
#pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;border-radius:12px;overflow:hidden;isolation:isolate}
img{width:100%;min-width:0;display:block;border-radius:10px}
#pair.swipe{display:block;position:relative;max-width:960px;margin:auto;--cut:50%}
.swipe #v4{position:absolute;inset:0;clip-path:inset(0 0 0 var(--cut))}
.swipe:after,.swipe:before{content:'';position:absolute;left:var(--cut);z-index:1;pointer-events:none;background:#086754}
.swipe:before{width:2px;top:0;bottom:0}.swipe:after{content:'↔';transform:translateX(-50%);bottom:7%;color:white;
text-align:center;font-size:21px;line-height:36px;width:36px;border-radius:50%}
input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:ew-resize;margin:0;touch-action:pan-y}
.swipe:focus-within{outline:2px solid #086754}
footer{font-size:14px;color:#5d6e78;margin-top:13px}
a{color:#254355;font-weight:650;text-decoration:none}a:hover{text-decoration:underline}
@media(max-width:700px){main{padding:14px}h1{font-size:22px}small{font-size:12px}
button{font-size:14px;padding:5px 9px}#choices{width:100%;padding-bottom:5px}#pair{gap:5px}p{font-size:14px}
.labels{font-size:16px}#label{font-size:14px}footer span{order:3;width:100%}}
`;
function documentPage(bundle){
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Next 03 与 Next 04 · 髋部与大腿</title><style>${css}</style>
<main><header><h1>髋部与大腿 · 同姿势对照</h1><small>POSE STUDIO　/　NEXT 04</small></header>
<nav id="groups" aria-label="动作分组"></nav><nav id="actions" aria-label="动作和查看方式">
<div id="choices"></div><button id="wide">动作全景</button><button id="near">髋部近景</button><button id="swipe"></button></nav>
<p id="prompt"></p><div class="labels"><span>Next 03</span><span id="label" aria-live="polite"></span><span>Next 04</span></div>
<div id="pair"><img id="v3"><img id="v4"><input id="range" type="range" min="0" max="100" value="50" aria-label="两版分界线" hidden></div>
<footer><a id="open3" target="_blank" rel="noopener noreferrer">打开 Next 03 ↗</a>
<span>按 ← → 切换动作或角度</span><a id="open4" target="_blank" rel="noopener noreferrer">打开 Next 04 ↗</a></footer>
<p>素体检查 · 两版使用相同姿势、相机与输出尺寸。极限姿势用于检查模型变形。对照图可离线查看，打开姿势需启动本机 8989 端口的 Pose Studio。</p></main>
<script>(${controls.toString()})(${JSON.stringify(bundle).replace(/</g,'\\u003c')})</script></html>`;
}

async function publish(browser,frames){
  const changed=[];
  const rows=poses.map(({group,id,name})=>{
    const read=key=>{
      const pair={code:frames[key].code};
      for(const v of versions)pair[v]='data:image/png;base64,'+readFileSync(join(out,v+'-'+key+'.png')).toString('base64');
      if(pair[3]!==pair[4])changed.push(key);
      return pair;
    };
    return {group,id,name,wide:read(id),near:read(id+'-hip')};
  });
  for(const key of ['roll90','roll0','split','tuck'])assert.ok(changed.includes(key),'Identical images for '+key);
  const base=Object.fromEntries(versions.map(v=>[v,'http://127.0.0.1:8989/'+query(v)]));
  save('index.html',documentPage({rows,groups,base}));
  save('manifest.json',JSON.stringify({hashes,size,changed,frames},null,2));
  const page=await browser.newPage({viewport:{width:1280,height:960}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(pathToFileURL(join(out,'index.html')).href);
    for(const shot of ['wide','near']){
      await page.click('#'+shot);
      for(const group of Object.keys(groups)){
        await page.click('#groups button[value="'+group+'"]');
        for(const r of rows.filter(x=>x.group===group)){
          await page.click('#choices button[value="'+r.id+'"]');
          const state=await page.evaluate(async()=>{
            const img=Array.from(document.images);
            await Promise.all(img.map(e=>e.decode()));
            return img.map(e=>[e.naturalWidth,e.naturalHeight,document.querySelector('#open'+e.id.slice(1)).href]);
          });
          assert.deepEqual(state,versions.map(v=>[size.w,size.h,base[v]+'#p='+encodeURIComponent(r[shot].code)]));
        }
      }
    }
    await page.setViewportSize({width:375,height:824});
    await page.click('#swipe');
    await page.focus('#range');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#pair')).getPropertyValue('--cut').trim()),'51%');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#swipe');
    await page.click('#groups button[value="turn"]');
    await page.click('#wide');
    await page.click('#choices button[value="roll90"]');
    await page.setViewportSize({width:1280,height:920});
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    await page.screenshot({path:join(out,'review.png'),fullPage:true});
    assert.deepEqual(errors,[]);
    await page.setViewportSize({width:1312,height:1000});
    const boards=[
      ['compare','右腿抬平 · 脚尖转向',['roll90','roll0']],
      ['hip','髋部近景 · 脚尖转向',['roll90-hip','roll0-hip']],
      ['lift','抬腿时的轮廓',['up45-hip','up75-hip','up90-hip','up110-hip']],
      ['split','侧抬与横叉',['side90-hip','split-hip','backSplit-hip']],
      ['fold','屈膝与深收',['bend','rotateBend','tuck']],
      ['standing','站姿与外旋',['straight-hip','standingTurn-hip','threeQuarter-hip']],
      ['saved','已保存的动作',['airChair','stress']],
    ];
    for(const [file,title,ids] of boards){
      const panels=ids.map(id=>{
        const isNear=id.endsWith('-hip');
        const r=rows.find(x=>x.id===id.replace(/-hip$/,''));
        const pair=isNear?r.near:r.wide;
        const label=r.group==='turn'?(r.id==='roll90'?'外旋 90°　·　脚尖朝镜头':'轴转 0°　·　脚尖朝上'):r.name;
        return '<section><b>'+label+'</b><img src="'+pair[3]+'"><img src="'+pair[4]+'"></section>';
      });
      await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>${css}
        main{padding:25px 24px}header{padding-bottom:8px}section,.labels{display:grid;grid-template-columns:1fr 1fr;gap:12px;text-align:center;position:relative}
        section+section{margin-top:12px}section b{position:absolute;left:50%;top:10px;transform:translateX(-50%);
          padding:5px 12px;background:#fefdf9;border-radius:9px;box-shadow:0 2px 6px #0001;font-size:17px}
        h1{font-size:30px}</style><main><header><h1>${title}</h1><small>POSE STUDIO　/　同姿势对照</small></header>
        <div class="labels"><span>Next 03</span><span>Next 04</span></div>${panels.join('')}</main></html>`);
      await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
      await page.locator('main').screenshot({path:join(out,file+'.png')});
    }
    assert.deepEqual(errors,[]);
    console.log('Checked',shots.length,'pairs,',changed.length,'changed images and',boards.length,'comparison sheets');
  } finally { await page.close(); }
}

mkdirSync(out,{recursive:true});
const server=await serve('site',0);
let browser;
try {
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const before=await capture(browser,origin,3);
  if(!baseline){
    await capture(browser,origin,4,before);
    assert.deepEqual(sources(),hashes,'Sources changed during capture');
    await publish(browser,before);
  }
} finally {
  await browser?.close();
  server.close();
}
