// Measure the actual V4 edit handlers and rendered frames, including the live stage.
import {serve} from './harness.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const root = process.argv[2] || 'site', out = process.argv[3] || 'out/edit-check/current';
const server = await serve(root, 0);
mkdirSync(out, {recursive:true});
const url = 'http://127.0.0.1:' + server.address().port + '/?studio=next&anim=base-tpose&art=cel&scene=stage&top=fitted-long&topc=obsidian&bottom=loose-pants&botc=jet&footwear=flow-shoes&shoec=stealth&hair=buzz&hairc=pink&expr=blank&mobile=0';
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'
    ?['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
    :['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const p = await browser.newPage({viewport:{width:1536,height:960}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.goto(url);
  await p.waitForFunction(()=>window.__poseStudio?.ready && window.__ssOutline?.frames > 0, null, {timeout:90000});
  await p.locator('[data-area=pose]').click();
  const info=await p.evaluate(async()=>{
    const s=__poseStudio;
    await s.PS.whenLookReady();
    s.viewOverlay.setGizmo(false);
    s.setTool('rotate');
    s.select('leftThigh');
    s.setOrtho(true);
    s.fitView('left');
    const r=s.mob.renderer,gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {body:s.wardrobe.catalog.body,base:s.PS.base,art:s.art.style,scene:s.scene.id,look:s.wardrobe.selection,colors:s.wardrobe.colors,
      gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),size:[r.domElement.width,r.domElement.height]};
  });
  console.log(info);
  assert.deepEqual([info.body, info.base, info.scene, info.look.bottom],['body-next3.glb','base-tpose','stage','loose-pants']);
  const rows=[];
  for(const scene of ['stage','dancehall']) {
    await p.evaluate(id=>__poseStudio.scene.set(id,{silent:true}),scene);
    for (const joint of ['leftThigh','pelvis']) {
      await p.evaluate(j=>{
        const s=__poseStudio;
        s.setTool(j==='pelvis'?'move':'rotate');
        s.select(j);
        s.fitView(j==='pelvis'?'front':'left');
      },joint);
      await p.waitForTimeout(450);
      const row=await p.evaluate(async({joint,n})=>{
        const s=__poseStudio, r=s.mob.renderer, t=s.tissue;
        const slider=document.querySelector((joint==='pelvis'?'#moveSliders':'#sliders')+' input[type=range]');
        const render=r.render, update=t.update;
        const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve)), time=()=>performance.now();
        const from=Number(slider.value),to=joint==='pelvis'?(from>10?0:25):(from<-45?0:-90);
        let solve=0,handler=0,shadows=0,quick=0,frames=0,origin,travel=0,shadowTime=0;
        const times=[];
        t.update=function(...args){const at=time();const v=update.apply(this,args);solve+=time()-at;return v};
        r.render=function(sc,cam){
          const at=time(), v=render.apply(this,arguments);
          if(sc.isScene && !sc.userData.__ssPost) {
            if(cam===s.camera) {
              frames++;
              if(t.preview)quick++;
              const pos=sc.getObjectByName('__photoStage')?.position;
              if(pos) {origin ||=pos.clone();travel=Math.max(travel,pos.distanceTo(origin))}
            } else {shadows++;shadowTime+=time()-at}
          }
          return v;
        };
        await raf();
        const start=time();
        for(let i=1;i<=n;i++) {
          const at=time();
          slider.value=from+(to-from)*i/n;
          slider.dispatchEvent(new Event('input',{bubbles:true}));
          handler+=time()-at;
          await raf();
          times.push(time()-at);
        }
        const release=time(), elapsed=release-start, rnd=x=>+x.toFixed(1);
        times.sort((a,b)=>a-b);
        const data={scene:s.scene.id,joint,from,to:+slider.value,frames,quick,shadows,travelMm:rnd(travel*1000),
          fps:rnd(1000*frames/elapsed),median:rnd(times[Math.floor(n/2)]),p95:rnd(times[Math.ceil(.95*n)-1]),
          tissueMs:rnd(solve/n),handlerMs:rnd(handler/n),shadowInclTissueMs:rnd(shadowTime/n)};
        slider.dispatchEvent(new Event('change',{bubbles:true}));
        await raf();
        data.releaseMs=rnd(time()-release);
        await raf();
        data.settled=!t.preview;
        data.totalTravelMm=rnd(travel*1000);
        data.releasedShadow=shadows-data.shadows;
        r.render=render;t.update=update;
        return data;
      },{joint,n:24});
      console.log(row);rows.push(row);
      await p.waitForTimeout(250);
      await p.screenshot({path:out+'/'+scene+'-'+joint+'.png'});
      writeFileSync(out+'/drag.json',JSON.stringify({info,rows,errors},null,2));
    }
  }
  // Hit the actual world-space translation handle and the thigh rotation ring.
  // Mouse events include browser/driver latency, unlike the RAF samples above.
  const drags=[];
  for (const move of [true,false]) {
    const joint=move?'pelvis':'leftThigh', axis=move?'X':'Z';
    await p.evaluate(({joint,move})=>{
      const s=__poseStudio;
      s.scene.set('stage',{silent:true});
      s.viewOverlay.setGizmo(true,{silent:true});
      s.setTool(move?'move':'rotate');
      s.select(joint);
      s.fitView('front');
    },{joint,move});
    await p.waitForTimeout(350);
    const [cx,cy]=await p.evaluate(j=>{
      const s=__poseStudio,rect=s.mob.cvs.getBoundingClientRect();
      const v=new s.mob.THREE.Vector3(...s.wp(j)).project(s.camera);
      return [rect.x+rect.width*(1+v.x)/2,rect.y+rect.height*(1-v.y)/2];
    },joint);
    let hit;
    for(let r=move?60:80;r<130;r+=4){
      const x=cx+r*(move?1:.8),y=cy-r*(move?0:.6);
      await p.mouse.move(x,y);
      if(await p.evaluate(()=>__poseStudio.gizmoAxis)===axis){hit={x,y};break}
    }
    assert.ok(hit,'Missing '+joint+' '+axis+' handle');
    const state=()=>p.evaluate(move=>{
      const s=__poseStudio;
      return {value:move?s.wp('pelvis')[0]:s.jointEuler('leftThigh')[2],quick:!!s.tissue.preview,
        drag:s.mob.gizmo.dragging,at:performance.now(),frames:__ssOutline.frames};
    },move);
    await p.mouse.down();
    const start=await state();
    assert.ok(start.drag);
    for(let i=1;i<=18;i++){
      if(move) await p.mouse.move(hit.x+5*i,hit.y);
      else {
        const a=i*Math.PI/36;
        await p.mouse.move(cx+(hit.x-cx)*Math.cos(a)+(hit.y-cy)*Math.sin(a),cy-(hit.x-cx)*Math.sin(a)+(hit.y-cy)*Math.cos(a));
      }
    }
    await p.evaluate(()=>new Promise(requestAnimationFrame));
    const end=await state();
    await p.mouse.up();
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const settled=await state();
    assert.ok(!settled.drag && !settled.quick && Math.abs(settled.value-start.value)>(move ? .1 : 30),JSON.stringify({joint,start,end,settled}));
    if(root==='site'&&!move) assert.ok(end.quick);
    const data={joint,from:start.value,to:settled.value,steps:18,frames:end.frames-start.frames,
      elapsedMs:Math.round(end.at-start.at),settleMs:Math.round(settled.at-end.at)};
    console.log('mouse',data);drags.push(data);
    await p.locator('#undo').click();
    await p.waitForTimeout(200);
    assert.ok(Math.abs((await state()).value-start.value)<.001,'Undo '+joint);
  }
  if (root==='site') {
    // A pointer cancellation may replace 'change'. An explicit still taken
    // mid-drag must already match the fully settled render at that angle.
    const check=await p.evaluate(async()=>{
      const s=__poseStudio, tick=()=>new Promise(requestAnimationFrame);
      s.select('leftThigh');
      // The ROM slider recomputes its fractional min after each edit. Snap
      // both samples to exactly the same angle before comparing pixels.
      s.snapDeg(5);
      const range=document.querySelector('#sliders input[type=range]');
      const input=v=>{range.value=v;range.dispatchEvent(new Event('input',{bubbles:true}))};
      const still=()=>s.agent.render({w:512,h:512,keepCam:true}).dataUrl;
      input(-65); await tick(); await tick();
      const preview=s.tissue.preview, mid=still(), exact=!s.tissue.preview;
      const rotation=s.bones.leftThigh.quaternion.clone();
      input(-70); await tick(); await tick();
      const resumed=s.tissue.preview;
      input(-65); await tick();
      range.dispatchEvent(new Event('pointercancel',{bubbles:true}));
      await tick();await tick();
      const match=rotation.equals(s.bones.leftThigh.quaternion) && mid===still();
      return {preview,exact,resumed,settled:!s.tissue.preview,match};
    });
    assert.deepEqual(check,{preview:true,exact:true,resumed:true,settled:true,match:true});
  }
  writeFileSync(out+'/drag.json',JSON.stringify({info,rows,drags,errors},null,2));
  assert.deepEqual(errors,[]);
  for(const row of rows) {
    assert.ok(row.frames>=23 && row.from!==row.to && row.settled,JSON.stringify(row));
    if(root==='site') {
      assert.equal(row.travelMm,0);
      assert.equal(row.totalTravelMm,0);
      if(row.joint==='leftThigh') assert.ok(row.quick>=22);
      if(row.scene==='stage') assert.ok(row.releasedShadow>0);
    }
  }
} finally {await browser?.close();server.close();}
