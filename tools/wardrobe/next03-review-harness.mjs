// Shared rendering and camera/joint verification for Next 03 Studio comparisons.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {serve} from '../../tests/harness.mjs';

const hash=buf=>createHash('sha256').update(buf).digest('hex');
const model='/model/wardrobe/body-next3.glb';
const sha256=hash(readFileSync('site'+model));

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
  let p=data.p||[0,0,0];
  if(shot.pinSpine){
    // Keep the base of the spine in place while the pelvis pivots around it.
    const offset=s.bones.spineLower.position.clone();
    p=offset.clone().sub(offset.applyQuaternion(rot().fromArray(q.pelvis))).toArray();
  }
  const pose={v:1,q,p,h:data.h,fe:data.fe};
  s.PS.importObj(pose,false);
  if(shot.hair!=null){
    s.hair.set({style:shot.hair},{silent:true});
    if(!s.hair.available||s.hair.state.style!==shot.hair)throw Error('Unexpected hair for '+shot.id);
  }
  s.bones.pelvis.parent.updateMatrixWorld(true);
  if(!cam){
    const target=vec(...(shot.target||s.wp(shot.pivot||'pelvis'))),dir=vec(...shot.dir).normalize();
    let height=shot.height;
    if(shot.fit){
      const across=vec(0,1,0).cross(dir).normalize(),up=dir.clone().cross(across),bounds=new T.Box2();
      for(const {id} of s.mob.JOINTS){
        const v=vec(...s.wp(id)).sub(target);
        bounds.expandByPoint(new T.Vector2(v.dot(across),v.dot(up)));
      }
      const center=bounds.getCenter(new T.Vector2()),span=bounds.getSize(new T.Vector2());
      target.addScaledVector(across,center.x).addScaledVector(up,center.y);
      height=Math.max(span.y+.45,(span.x+.45)*size.h/size.w);
    }
    if(shot.shift)target.add(vec(...shot.shift));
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
  const frame={cam,actual:s.camState(),size,joints,pose,code:s.exportCode()};
  if(shot.hair!=null)frame.hair=s.hair.state.style;
  return {dataUrl,frame};
}

async function capture(browser,origin,tag,job,reference){
  const {queries,shots,size,checkFrame,save}=job;
  const page=await browser.newPage({viewport:{width:1000,height:750}});
  const frames={},errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try{
    // Replay a previous solver without retaining dead production branches.
    const overrides=new Set();
    if(tag==='before'&&job.beforeSources){
      for(const [path,body] of Object.entries(job.beforeSources)){
        await page.route(url=>url.origin===origin&&url.pathname===path,
          route=>{
            overrides.add(path);
            return route.fulfill({contentType:'text/javascript',body});
          });
      }
    }
    const url=origin+'/'+queries[tag]+'&inspect=1&clean=1&anim=base-tpose';
    const [response]=await Promise.all([page.waitForResponse(origin+model),page.goto(url)]);
    assert.equal(hash(await response.body()),sha256);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const rest=await page.evaluate(()=>{
      const s=window.__poseStudio,w=s.wardrobe;
      if(!w?.inspecting||w.catalog.body!=='body-next3.glb'||w.coverageStats.body.some(g=>g.culled)||
        s.tissue?.version!==3||!s.tissue.enabled)throw Error('Expected Next 03 with full body and soft tissue');
      s.mob.pause();
      s.mob.renderer.setAnimationLoop(null);
      s.PS.importObj({v:1,q:{},p:[0,0,0]},false);
      s.bones.pelvis.parent.updateMatrixWorld(true);
      return Object.fromEntries(s.mob.JOINTS.map(({id})=>[id,s.wp(id)]));
    });
    for(const shot of shots){
      const key=shot.id;
      const {dataUrl,frame}=await page.evaluate(render,{shot,cam:reference?.[key].cam,size:shot.size||size});
      if(reference)assert.deepEqual(frame,reference[key],'Pose or camera differs for '+key);
      checkFrame?.(key,frame,frames,rest);
      frames[key]=frame;
      save(tag+'-'+key+'.png',Buffer.from(dataUrl.split(',')[1],'base64'));
    }
    if(tag==='before'&&job.beforeSources)
      assert.equal(overrides.size,Object.keys(job.beforeSources).length,'Missing baseline modules');
    assert.deepEqual(errors,[]);
    return frames;
  }finally{await page.close();}
}

async function publish(browser,{baseline,boards,out}){
  const page=await browser.newPage({viewport:{width:1320,height:900}});
  try{
    for(const [file,title,rows] of boards){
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

export async function reviewNext03({out,baseline=false,size,queries,shots,boards,checkFrame,beforeSources}){
  const save=(name,buf)=>writeFileSync(join(out,name),buf);
  const job={queries,shots,size,checkFrame,save,beforeSources};
  mkdirSync(out,{recursive:true});
  const server=await serve('site',0);
  let browser;
  try{
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({args:process.platform==='win32'?
      ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
      ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
    const frames=await capture(browser,origin,'before',job);
    if(!baseline)await capture(browser,origin,'after',job,frames);
    save('manifest.json',JSON.stringify({baseline,sha256,size,queries,frames},null,2));
    await publish(browser,{baseline,boards,out});
    console.log(baseline?'Captured original':'Checked pose and camera pairs for',shots.length,'views in',out);
  }finally{
    await browser?.close();
    server.close();
  }
}
