// Compare identical assets and actions. No user profile or library is opened.
// node tools/studio-bench.mjs [site] [results.json] [classic|next] [desktop|phone] [rounds]
import {chromium} from 'playwright';
import {serve} from '../tests/harness.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const [, , root='site', file='out/workbench/perf.json', studio='next', device='desktop', count='3']=process.argv;
const phone=device==='phone', viewport=phone?{width:390,height:844}:{width:1440,height:900};
const naturalGC=process.env.STUDIO_NATURAL_GC==='1';
const report={naturalGC,studio,device,viewport,rounds:[],memory:[],errors:[]};
const rnd=v=>Math.round(v*10)/10;
const summary=xs=>{
  const a=xs.slice().sort((a,b)=>a-b);
  return {count:a.length,mean:rnd(a.reduce((x,y)=>x+y,0)/a.length),median:rnd(a[Math.floor(a.length*.5)]),
    p95:rnd(a[Math.ceil(a.length*.95)-1]),max:rnd(a.at(-1))};
};
mkdirSync(dirname(file),{recursive:true});
const save=()=>writeFileSync(file, JSON.stringify(report,null,2));
const server=await serve(root,0);
const url='http://127.0.0.1:'+server.address().port+'/?studio='+studio+'&body=next3&inspect=0&art=court-ink&scene=dancehall&hair=spiky&top=fitted-tee&bottom=loose-pants&footwear=flow-shoes&clean=1&anim=';
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  report.browser=browser.version();
  const p=await browser.newPage({viewport,hasTouch:phone,isMobile:phone,deviceScaleFactor:phone?2:1});
  const cdp=await p.context().newCDPSession(p);
  const bc=await browser.newBrowserCDPSession();
  // OS sampling is deliberately outside the timed interactions. Private bytes
  // cover Chrome's entire isolated browser tree, not GPU VRAM.
  async function privateBytes() {
    if(process.platform!=='win32'||process.env.STUDIO_OS_MEMORY!=='1')return {};
    const {processInfo}=await bc.send('SystemInfo.getProcessInfo');
    const ids=processInfo.map(p=>p.id).filter(Number.isSafeInteger);
    const raw=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      'Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64,WorkingSet64 | ConvertTo-Json -Compress; exit 0'
    ],{windowsHide:true,encoding:'utf8'});
    const ps=[JSON.parse(raw)].flat(), renderer=processInfo.filter(p=>p.type==='renderer').map(p=>p.id);
    const sum=(key,onlyRenderer)=>rnd(ps.reduce((acc,p)=>acc+(!onlyRenderer||renderer.includes(p.Id)?p[key]:0),0)/1048576);
    return {privateMB:sum('PrivateMemorySize64'),workingSetMB:sum('WorkingSet64'),rendererMB:sum('PrivateMemorySize64',true)};
  }
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('console',m=>{if(/webgl.*(invalid|lost|error)|shader error|ssoutline fallback|toon skin failed/i.test(m.text()))report.errors.push(m.text().slice(0,240));});
  p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))report.errors.push(new URL(r.url()).pathname+' '+r.status());});
  p.on('crash',()=>{report.errors.push('renderer crash');save()});
  await p.addInitScript(()=>{
    window.longTasks=[];
    new PerformanceObserver(e=>window.longTasks.push(...e.getEntries().map(t=>Math.round(t.duration)))).observe({type:'longtask'});
    window.nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now()))));
    window.stats=()=>{
      const r=window.__poseStudio.mob.renderer;
      return {frames:window.__ssOutline?.frames,geometries:r.info.memory.geometries,textures:r.info.memory.textures,programs:r.info.programs.length,
        nodes:document.getElementsByTagName('*').length,lost:r.getContext().isContextLost(),w:r.domElement.width,h:r.domElement.height};
    };
  });
  async function open(anim) {
    await p.goto(url+anim,{waitUntil:'domcontentloaded',timeout:120000});
    // The phone drawer mounts just after the rig. The WebGL bootstrap
    // canvas (300×150 CSS pixels) is not an interactive phone viewport.
    await p.waitForFunction(({phone,studio})=>{
      const s=window.__poseStudio,stage=document.getElementById('stage');
      if(!s?.ready||!window.__ssOutline?.frames||!stage?.clientHeight)return false;
      if(phone && !window.__psMobile?.on)return false;
      if(studio==='next' && !document.querySelector(phone?'#mStudioMount #studioLooks':'#nxScroll #studioLooks'))return false;
      const r=s.mob.renderer,pr=r.getPixelRatio();
      return r.domElement.width===Math.floor(stage.clientWidth*pr)&&r.domElement.height===Math.floor(stage.clientHeight*pr);
    },{phone,studio},{timeout:120000});
    return p.evaluate(async()=>{
      const ready=await nextPaint(),s=window.__poseStudio;
      if(s.wardrobe.catalog.body!=='body-next3.glb'||s.wardrobe.inspecting||s.wardrobe.failedGarments.length)throw Error('Invalid model or wardrobe');
      const rr=performance.getEntriesByType('resource');
      const gl=s.mob.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {ms:Math.round(ready),...stats(),mb:Math.round(rr.reduce((n,x)=>n+x.transferSize,0)/10485.76)/100,resources:rr.length,
        gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'masked',long:longTasks.splice(0)};
    });
  }
  async function memory(label, collect=!naturalGC) {
    if(collect)await cdp.send('HeapProfiler.collectGarbage');
    const h=await cdp.send('Runtime.getHeapUsage'), s=await p.evaluate(()=>stats());
    assert.equal(s.lost,false);
    const dom=await cdp.send('Memory.getDOMCounters');
    report.memory.push({label,heapMB:rnd(h.usedSize/1048576),buffersMB:rnd(h.backingStorageSize/1048576),...s,totalNodes:dom.nodes,listeners:dom.jsEventListeners,...await privateBytes()});
    save();
  }
  async function activity(mode,ms) {
    return p.evaluate(async({mode,ms})=>{
      const s=window.__poseStudio;
      const last=stats().frames, start=performance.now(),samples=[];let t=start;
      if(mode==='play')document.getElementById('tlPlay').click();
      while(t-start<ms){
        if(mode==='orbit'){
          const c=s.camState(),x=c.p[0]-c.t[0],z=c.p[2]-c.t[2],a=.025;
          c.p[0]=c.t[0]+x*Math.cos(a)+z*Math.sin(a);
          c.p[2]=c.t[2]-x*Math.sin(a)+z*Math.cos(a);
          s.applyCamState(c);
        }
        await new Promise(r=>requestAnimationFrame(r));
        const end=performance.now();samples.push(end-t); t=end;
      }
      if(mode==='play')s.mob.pause();
      return {fps:Math.round(10000*(stats().frames-last)/(t-start))/10,p95:Math.round(samples.sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]),frame:s.frame};
    },{mode,ms});
  }
  report.cold=await open('bboy-stand');save();console.log('cold',report.cold.ms);
  await p.waitForTimeout(800);
  report.idle=await activity('idle',1500);
  report.orbit=await activity('orbit',2000);
  await memory('start');
  const cycles=Math.max(1,Number(count));
  for(let round=0;round<cycles;round++) {
    const fast=await p.evaluate(async round=>{
      const s=__poseStudio,w=s.wardrobe,r={};
      async function run(key,items,fn) {
        r[key]=[];
        for(const item of items){
          const start=performance.now();
          await fn(item);
          const end=await nextPaint();
          r[key].push([item,Math.round(end-start)]);
          if(stats().lost||window.__ssOutline.lastErr||w.failedGarments.length)throw Error('Failed '+key+' '+item);
        }
      }
      await run('art',s.art.modes,id=>{s.art.set(id,{silent:true,interactive:true});return s.art.whenReady?.()});
      const scenes = [...s.scene.ids.filter(id=>id!==s.scene.id),s.scene.id];
      await run('scenes',scenes,id=>s.scene.set(id,{silent:true}));
      await run('hair',['afro','buzz','spiky','buzz','afro','spiky'],id=>s.hair.set({style:id},{silent:true}));
      await run('faces',['wink','cool','effort','classic'],id=>s.face.setPreset(id,{silent:true}));
      await run('outfit',['flow-sprint','flow-warmup','flow-03','flow-sprint','flow-03'],id=>w.applyLook(id));
      await run('pose',['base-apose','base-sit','bboy-handstand','bboy-airchair-b','bboy-stand'],id=>s.changeBase(id,{silent:true}));
      await run('export',['transparent','dancehall','court'],theme=>{
        const cv=s.photo.render({theme,ratio:'3:4',frame:false,shadow:true,hiRes:theme==='dancehall'});
        const g=cv.getContext('2d');
        if(!cv.width||g.getImageData(0,0,1,1).data[3] !== (theme==='transparent'?0:255))throw Error('bad export '+theme);
        cv.width=cv.height=1;
      });
      return {r,long:longTasks.splice(0)};
    },round);
    const metrics=Object.fromEntries(Object.entries(fast.r).map(([k,v])=>[k,summary(v.map(x=>x[1]))]));
    report.rounds.push({metrics,...fast});
    await memory('cycle '+(round+1));console.log('cycle',round+1,Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,v.mean])),report.memory.at(-1));
  }
  // Sample normal browser behaviour first. Only collect after the last
  // workload in natural mode, to distinguish temporary objects from retained ones.
  if(naturalGC)await memory('after collection',true);
  report.repeat=await open('bboy-stand');
  report.anim=await open('flare-arm8legs');
  report.play=await activity('play',3200);
  assert.ok(report.play.fps>0);
  if(studio==='next'){
    assert.equal(await p.evaluate(()=>window.__poseStudio.tissue.playbackReady),true);
    await p.waitForFunction(()=>window.__poseStudio.tissue.cachedFrame==null);
  }
  await memory('animation');
  // Follow the two page navigations with uninterrupted playback. Leave
  // reclamation to Chrome until after the final pause.
  if(process.env.STUDIO_SOAK==='1'){
    await p.evaluate(()=>{
      window.firstChip=document.getElementById('kfChips').firstElementChild;
      document.getElementById('tlPlay').click();
    });
    const started=Date.now();
    for(let i=1;i<=12;i++){
      const last=report.memory.at(-1);
      await p.waitForTimeout(Math.max(0,started+i*5000-Date.now()));
      await memory('playing '+i*5+'s',false);
      const m=report.memory.at(-1);
      console.log(m.label,m.frames,m.heapMB,m.buffersMB,m.rendererMB,m.privateMB);
      assert.ok(m.frames>last.frames,'Playback stopped');
      assert.ok(await p.evaluate(()=>{
        const frame=window.__poseStudio.frame;
        return document.getElementById('tlInfo').textContent.startsWith('第 '+frame+' 帧') &&
          document.getElementById('tlFrame').textContent.startsWith(frame+' / ') &&
          (window.firstChip===document.getElementById('kfChips').firstElementChild);
      }),'Timeline lost sync or rebuilt the keyframe list');
    }
    await p.evaluate(()=>window.__poseStudio.mob.pause());
    await p.evaluate(()=>nextPaint());
    await memory('paused',false);
    await memory('paused after collection',true);
  }
  if(studio==='next' && cycles>=5){
    const stable=report.memory.slice(3,cycles+1), before=stable[0], after=stable.at(-1);
    if(!naturalGC)assert.ok(after.heapMB-before.heapMB<10 && after.buffersMB-before.buffersMB<5,'Memory grew during steady-state cycles');
    for(const field of ['geometries','textures','programs','nodes',...(naturalGC?[]:['listeners'])])
      assert.ok(after[field]-before[field]<=5,'Growing resource count: '+field);
    assert.ok(report.idle.fps<2,'Idle redraw regression');
  }
  assert.deepEqual(report.errors,[]);
  console.log('done',report.idle,report.orbit,report.play);
} finally {save();await browser?.close();server.close()}
