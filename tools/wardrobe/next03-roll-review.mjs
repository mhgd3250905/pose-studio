// node tools/wardrobe/next03-roll-review.mjs [out/roll03/review] [--baseline]
// Compare the two Next 03 hip solvers in Studio, with identical GLB, joints and camera.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {serve} from '../../tests/harness.mjs';

const args=process.argv.slice(2);
const out=args.find(a=>!a.startsWith('--'))||'out/roll03/review';
const baseline=args.includes('--baseline');
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const save=(name,buf)=>writeFileSync(join(out,name),buf);
const size={w:1200,h:660};
const queries={before:'?body=next3&hipSolver=original',after:'?body=next3'};
const model='/model/wardrobe/body-next3.glb';
const sha256=hash(readFileSync('site'+model));
const right=[-1,0,0],front=[0,0,1];
const poses=[
  {id:'roll90',label:'外旋 90° · 脚尖朝镜头',dir:right,pose:{rightThigh:[-90,0,0]},roll:90},
  {id:'roll0',label:'不旋转 · 脚尖朝上',dir:right,pose:{rightThigh:[-90,0,0]}},
  {id:'standingTurn',label:'站立外旋 90°',dir:front,roll:90},
  {id:'quarter',label:'站姿后斜视角',dir:[.85,.07,-1]},
  {id:'user',label:'按截图近似复现',dir:[.975,.209,.079],pose:{leftThigh:[67.84,-141.58,-123.63],rightThigh:[-10.54,-94.13,11.93]}},
  {id:'side90',label:'侧抬腿 90°',dir:front,pose:{rightThigh:[0,0,-90]}},
  {id:'tuck',label:'双腿深收',dir:right,pose:{leftThigh:[-124,0,12],rightThigh:[-124,0,-12],
    leftShin:[142,0,0],rightShin:[142,0,0],spineLower:[8,0,0],spineUpper:[12,0,0],torso:[12,0,0]}},
  {id:'airChair',label:'Air Chair A',dir:[-.83,.1,1],code:readFileSync('tests/fixtures/kaige-airchair-a-01.txt','utf8')},
];
const folds=[
  {id:'oblique',label:'斜前方 · 平抬',dir:[-.80,.34,.61],pose:{rightThigh:[-90,0,0]},close:true},
  {id:'high',label:'斜前方 · 高抬 105°',dir:[-.81,.22,.58],pose:{rightThigh:[-105,0,0]},close:true},
];
const deep=[
  {id:'raise120',label:'直腿上抬 120°',dir:right,pose:{rightThigh:[-120,0,0]}},
  {id:'raise140',label:'直腿上抬 140°',dir:right,pose:{rightThigh:[-140,0,0]}},
  {id:'raise140front',label:'140° 斜前方',dir:[-.86,.13,.50],pose:{rightThigh:[-140,0,0]}},
  {id:'raise160',label:'直腿上抬 160°',dir:right,pose:{rightThigh:[-160,0,0]}},
];
const shots=[...poses,...folds,...deep,...poses.slice(0,2).map(p=>({...p,id:p.id+'-hip',close:true}))];

function render({shot,cam,size}){
  const s=window.__poseStudio,T=s.mob.THREE,rad=Math.PI/180;
  const vec=(...a)=>new T.Vector3(...a),rot=()=>new T.Quaternion();
  const data=shot.code?s.PS.parseCode(shot.code).pose:{};
  const q=data.q||{};
  for(const [id,angles] of Object.entries(shot.pose||{})){
    q[id]=rot().setFromEuler(new T.Euler(...angles.map(n=>n*rad),'XYZ')).toArray();
  }
  // Rotate around the actual femur rather than a global axis.
  if(shot.roll){
    const axis=s.bones.rightShin.position.clone().normalize();
    q.rightThigh=rot().fromArray(q.rightThigh||[0,0,0,1])
      .multiply(rot().setFromAxisAngle(axis,shot.roll*rad)).toArray();
  }
  s.PS.importObj({v:1,q,p:data.p||[0,0,0],h:data.h,fe:data.fe},false);
  s.bones.pelvis.parent.updateMatrixWorld(true);
  if(!cam){
    const target=vec(...s.wp('pelvis')),dir=vec(...shot.dir).normalize();
    let height=.49;
    if(shot.code){
      const across=vec(0,1,0).cross(dir).normalize(),up=dir.clone().cross(across),bounds=new T.Box2();
      for(const {id} of s.mob.JOINTS){
        const v=vec(...s.wp(id)).sub(target);
        bounds.expandByPoint(new T.Vector2(v.dot(across),v.dot(up)));
      }
      const center=bounds.getCenter(new T.Vector2()),span=bounds.getSize(new T.Vector2());
      target.addScaledVector(across,center.x).addScaledVector(up,center.y);
      height=Math.max(span.y+.45,(span.x+.45)*size.h/size.w);
    }else if(shot.close||shot.id.startsWith('roll')){
      height=shot.close ? .39 : .68;
      if(shot.close)target.y+=.052;
      target.y-=.068;
      target.z+=shot.close ? .146 : .385;
    }else if(shot.id.startsWith('raise')){
      height=3.4*Math.tan(11*rad);
      target.set(0,1.046,.154);
    }else if(shot.id==='side90'){
      height=.77;
      target.y-=.085;
      target.x-=.44;
    }else if(shot.id==='tuck'){
      height=.83;
      target.y-=.107;
      target.z+=.154;
    }else{
      target.y-=.072;
      if(shot.id==='user')target.z+=.034;
    }
    const pos=target.clone().addScaledVector(dir,height/(2*Math.tan(11*rad)));
    cam={p:pos.toArray(),t:target.toArray(),o:1,f:22};
  }
  s.applyCamState(cam);
  const {dataUrl}=s.agent.render({keepCam:true,...size});
  const joints=s.mob.JOINTS.map(({id})=>{
    const actual=s.bones[id].quaternion,expected=rot().fromArray(q[id]||[0,0,0,1]).normalize();
    if(actual.angleTo(expected)>1e-6)throw Error('Unexpected pose for '+id);
    return [id,actual.toArray(),s.wp(id)];
  });
  return {dataUrl,frame:{cam,actual:s.camState(),joints,code:s.exportCode()}};
}

async function capture(browser,origin,tag,reference){
  const page=await browser.newPage({viewport:{width:1000,height:750}});
  const frames={},errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try{
    const url=origin+'/'+queries[tag]+'&inspect=1&clean=1&anim=base-tpose';
    const [response]=await Promise.all([page.waitForResponse(origin+model),page.goto(url)]);
    assert.equal(hash(await response.body()),sha256);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(()=>{
      const s=window.__poseStudio,w=s.wardrobe;
      if(!w?.inspecting||w.catalog.body!=='body-next3.glb'||w.coverageStats.body.some(g=>g.culled)||
        s.tissue?.version!==3||!s.tissue.enabled)throw Error('Expected Next 03 with full body and soft tissue');
      s.mob.pause();
      s.mob.renderer.setAnimationLoop(null);
    });
    for(const shot of shots){
      const key=shot.id;
      const {dataUrl,frame}=await page.evaluate(render,{shot,cam:reference?.[key].cam,size});
      if(reference)assert.deepEqual(frame,reference[key],'Pose or camera differs for '+key);
      if(key==='roll0'){
        for(const joint of ['rightThigh','rightShin']){
          const pivot=f=>f.joints.find(([id])=>joint===id)[2];
          assert.ok(pivot(frame).every((x,i)=>Math.abs(x-pivot(frames.roll90)[i])<1e-7),'Shifted pivot');
        }
      }
      frames[key]=frame;
      save(tag+'-'+key+'.png',Buffer.from(dataUrl.split(',')[1],'base64'));
    }
    assert.deepEqual(errors,[]);
    return frames;
  }finally{await page.close();}
}

async function publish(browser){
  const page=await browser.newPage({viewport:{width:1320,height:900}});
  try{
    for(const [file,title,rows] of [
      ['compare','右腿向前抬平',poses.slice(0,2)],
      ['standing','站姿与高抬腿',poses.slice(2,5)],
      ['more','侧抬、屈髋与手撑',poses.slice(5)],
      ['contact','直腿高抬',[deep[0],deep[1],deep[2]]],
      ['profile','大腿根部侧面',[{id:'roll0-hip',label:'平抬 90°'},deep[1]]],
      ['limit','大角度检查',[deep[1],deep[3]]],
      ['crease','髋前接触',[{id:'roll0-hip',label:'侧面 · 平抬'},...folds]],
    ]){
      const sections=rows.map(({id,label})=>{
        const tags=baseline?['before']:['before','after'];
        const pair=tags.map(tag=>{
          const name=tag+'-'+id+'.png';
          return '<img src="data:image/png;base64,'+readFileSync(join(out,name),'base64')+'">';
        });
        return '<section>'+pair.join('')+'<b>'+label+'</b></section>';
      });
      await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><style>
        *{box-sizing:border-box}body{margin:0;font:18px system-ui,"Microsoft YaHei",sans-serif;background:#fcfaf7;color:#233844}
        main{width:${baseline?680:1320}px;padding:20px}header{display:flex;align-items:center;justify-content:space-between}
        h1{margin:0;font-size:26px}small{color:#586d79}section,.labels{display:grid;grid-template-columns:${baseline?'1fr':'1fr 1fr'};gap:12px;position:relative}
        .labels{font-size:20px;margin:10px 0}.labels strong:last-child{color:#08705e}
        section+section{margin-top:12px}img{display:block;width:100%;border-radius:10px}
        b{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#fffdf9;border-radius:8px;
          padding:5px 11px;font-size:16px;box-shadow:0 2px 8px #0001}
      </style><main><header><h1>Next 03　${title}</h1><small>${baseline?'原版':'相同姿势与机位'}</small></header>
      <div class="labels">${baseline?'':'<strong>原版</strong><strong>修复后</strong>'}</div>${sections.join('')}</main></html>`);
      await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
      await page.locator('main').screenshot({path:join(out,file+'.png')});
    }
  }finally{await page.close();}
}

mkdirSync(out,{recursive:true});
const server=await serve('site',0);
let browser;
try{
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const frames=await capture(browser,origin,'before');
  if(!baseline)await capture(browser,origin,'after',frames);
  save('manifest.json',JSON.stringify({baseline,sha256,size,queries,frames},null,2));
  await publish(browser);
  console.log(baseline?'Captured original':'Checked pose and camera pairs for',shots.length,'views in',out);
}finally{
  await browser?.close();
  server.close();
}
