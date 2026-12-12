// node tools/wardrobe/next04-seat-review.mjs <output-dir> <old.glb> <new.glb> [--quick]
// Both captures run through the same Studio code. Only the Next 04 GLB response changes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {serve} from '../../tests/harness.mjs';

const args=process.argv.slice(2);
const [out,oldBody,newBody]=args.filter(a=>!a.startsWith('--'));
if(!newBody)throw Error('Expected <output-dir> <old.glb> <new.glb> [--quick]');
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const save=(name,buf)=>writeFileSync(join(out,name),buf);
const size={w:960,h:660};
const side=[1,0,0],rear=[0,0,-1];
const poses=[
  // Fitted to the projected Studio pivots. The raised leg is foreshortened in this view.
  {id:'user',label:'按截图近似复现',dir:[.975,.209,.079],pose:{leftThigh:[67.84,-141.58,-123.63],rightThigh:[-10.54,-94.13,11.93]}},
  {id:'stand',label:'站姿侧面',dir:side},
  {id:'raise',label:'向前抬腿 90°',dir:side,pose:{leftThigh:[-90,0,0]}},
  {id:'tuck',label:'双腿深收',dir:side,pose:{leftThigh:[-124,0,12],rightThigh:[-124,0,-12],
    leftShin:[142,0,0],rightShin:[142,0,0],spineLower:[8,0,0],spineUpper:[12,0,0],torso:[12,0,0]}},
  {id:'quarter',label:'后侧斜视',dir:[.85,.07,-1]},
  {id:'rear',label:'站姿背面',dir:rear},
  {id:'split',label:'横叉背面',dir:rear,pose:{rightThigh:[0,0,-90],leftThigh:[0,0,90]}},
].slice(0,args.includes('--quick')?2:undefined);

function render({shot,wide,cam,size}){
  const s=window.__poseStudio,T=s.mob.THREE,rad=Math.PI/180;
  const vec=(...a)=>new T.Vector3(...a),rot=()=>new T.Quaternion();
  const q={};
  for(const [id,angles] of Object.entries(shot.pose||{})){
    q[id]=rot().setFromEuler(new T.Euler(...angles.map(n=>n*rad),'XYZ')).toArray();
  }
  s.PS.importObj({v:1,q,p:[0,0,0]},false);
  s.bones.pelvis.parent.updateMatrixWorld(true);
  if(!cam){
    const target=vec(...s.wp('pelvis')),dir=vec(...shot.dir).normalize();
    let height=.49;
    if(wide){
      const across=vec(0,1,0).cross(dir).normalize(),up=dir.clone().cross(across),bounds=new T.Box2();
      for(const {id} of s.mob.JOINTS){
        const v=vec(...s.wp(id)).sub(target);
        bounds.expandByPoint(new T.Vector2(v.dot(across),v.dot(up)));
      }
      const center=bounds.getCenter(new T.Vector2()),span=bounds.getSize(new T.Vector2());
      target.addScaledVector(across,center.x).addScaledVector(up,center.y+.075);
      height=Math.max(span.y+.42,(span.x+.48)*size.h/size.w);
    }else{
      target.y-=.07;
      if(shot.dir[0]>.9)target.z+=.034;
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

async function capture(browser,origin,tag,file,reference){
  const page=await browser.newPage({viewport:{width:1000,height:750}});
  const frames={},errors=[],body=readFileSync(file),model=origin+'/model/wardrobe/body-next4.glb';
  page.on('pageerror',err=>errors.push(err.message));
  try{
    await page.route(model,r=>r.fulfill({body,contentType:'model/gltf-binary'}));
    const [response]=await Promise.all([page.waitForResponse(model),page.goto(origin+'/?body=next4&inspect=1&clean=1&anim=base-tpose')]);
    const sha256=hash(body);
    assert.equal(hash(await response.body()),sha256);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(()=>{
      const s=window.__poseStudio,w=s.wardrobe;
      if(!w?.inspecting||w.catalog.body!=='body-next4.glb'||w.coverageStats.body.some(g=>g.culled)||
        s.tissue?.version!==4||!s.tissue.enabled)throw Error('Expected Next 04 with full body and soft tissue');
      s.mob.pause();
      s.mob.renderer.setAnimationLoop(null);
    });
    for(const shot of poses)for(const wide of [false,true]){
      const key=shot.id+(wide?'-wide':'');
      const {dataUrl,frame}=await page.evaluate(render,{shot,wide,cam:reference?.[key].cam,size});
      if(reference)assert.deepEqual(frame,reference[key],'Pose or camera differs for '+key);
      frames[key]=frame;
      save(tag+'-'+key+'.png',Buffer.from(dataUrl.split(',')[1],'base64'));
    }
    assert.deepEqual(errors,[]);
    return {sha256,frames};
  }finally{await page.close();}
}

async function publish(browser){
  const page=await browser.newPage({viewport:{width:1100,height:860}});
  try{
    for(const [file,rows] of [['comparison',poses.slice(0,2)],['angles',poses.slice(2)],['full',poses]]){
      if(!rows.length)continue;
      const sections=rows.map(({id,label})=>{
        const pair=['before','after'].map(tag=>{
          const name=tag+'-'+id+(file==='full'?'-wide':'')+'.png';
          return '<img src="data:image/png;base64,'+readFileSync(join(out,name),'base64')+'">';
        });
        return '<section>'+pair.join('')+'<b>'+label+'</b></section>';
      });
      await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><style>
        *{box-sizing:border-box}body{margin:0;font:18px system-ui,"Microsoft YaHei",sans-serif;background:#fcfaf7;color:#233844}
        main{width:1100px;padding:20px}header{display:flex;align-items:center;justify-content:space-between}
        h1{margin:0;font-size:26px}small{color:#586d79}section,.labels{display:grid;grid-template-columns:1fr 1fr;gap:12px;position:relative}
        .labels{font-size:20px;margin:10px 0}.labels strong:last-child{color:#08705e}
        section+section{margin-top:12px}img{display:block;width:100%;border-radius:10px}
        b{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#fffdf9;border-radius:8px;
          padding:5px 11px;font-size:16px;box-shadow:0 2px 8px #0001}
      </style><main><header><h1>Next 04　臀部轮廓</h1><small>相同姿势与机位</small></header>
      <div class="labels"><strong>调整前</strong><strong>调整后</strong></div>${sections.join('')}</main></html>`);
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
  const before=await capture(browser,origin,'before',oldBody);
  const after=await capture(browser,origin,'after',newBody,before.frames);
  save('manifest.json',JSON.stringify({before:before.sha256,after:after.sha256,size,poses,frames:before.frames},null,2));
  await publish(browser);
  console.log('Verified',Object.keys(before.frames).length,'camera and pose pairs in',out);
}finally{
  await browser?.close();
  server.close();
}
