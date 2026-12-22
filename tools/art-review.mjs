// Run node tools/art-review.mjs [output] [body] [baseline] from the project root.
// The stills exercise the live editor's subject, print, alpha and scene paths.
import {chromium} from 'playwright';
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {serve} from '../tests/harness.mjs';
import {ART_CATALOG} from '../site/art-catalog.js';
const out = process.argv[2] || 'out/art/current', body = process.argv[3] || 'next3';
const before = process.argv[4];
const media = Object.fromEntries(ART_CATALOG.map(({id,name})=>[id,name]));
const sets = {indie:'dancehall',pen:'court','oil-classic':'rooftop',arcane:'zaun',ghibli:'court','cel-anime':'rooftop','court-ink':'court','pop-noir':'rooftop',risograph:'dancehall','concept-paint':'dancehall','fashion-ink':'dancehall','wool-felt':'dancehall','vinyl-toy':'dancehall'};
const modes = process.env.ART?.split(',') || Object.keys(sets);
const scale = process.env.HIRES==='1' ? 2 : 1;
const shots = (process.env.SHOTS || 'study,pose,scene,alpha').split(',');
const state = JSON.parse(readFileSync('site/anim/bboy-stand-v3r3.json')).frames[0];
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
let browser;
function setup(state) {
  const s=window.__poseStudio,T=s.mob.THREE;
  s.mob.pause(); s.mob.renderer.setAnimationLoop(null);
  const setPose = (parts) => {
    const q = {...state.q};
    for (const [id,a] of Object.entries(parts)) q[id]=new T.Quaternion().setFromEuler(new T.Euler(...a.map(t=>t*Math.PI/180),'XYZ')).toArray();
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    s.bones.pelvis.parent.updateMatrixWorld(true);
  };
  const camera=([x,y,z],h,dir) => {
    const t=new T.Vector3(x,y,z), p=t.clone().addScaledVector(new T.Vector3(...dir).normalize(),h/(2*Math.tan(11*Math.PI/180)));
    s.applyCamState({p:p.toArray(),t:t.toArray(),o:1,f:22});
  };
  window.artShot=({id,key,theme,scale})=>{
    s.art.set(id,{silent:true});
    setPose({torso:[0,-9,-3],head:[-5,18,5],rightForearm:[0,42,0],leftUpperArm:[0,-5,-68],leftForearm:[0,-125,0]});
    s.face.set({eye:'dot',mouth:'smile',brow:'up'},{silent:true});
    camera([0,1.295,.015],1.035,[.55,.11,1]);
    let cv;
    if(key==='scene'){
      camera([0,.951,.016],2.10,[.54,.16,1]);
      cv=s.photo.render({theme,ratio:'3:4',keepCam:true,frame:false,art:id,shadow:true,hiRes:scale>1});
    } else if(key==='alpha') {
      cv=s.photo.render({theme:'transparent',ratio:'1:1',keepCam:false,frame:false,art:id});
    } else {
      const pose=key==='pose';
      if(pose) camera([0,.885,.016],1.93,[.54,.11,1]);
      const w=(pose?520:640)*scale,h=(pose?840:780)*scale;
      const uri=s.agent.render({keepCam:true,transparent:false,w,h}).dataUrl;
      return {uri};
    }
    const g=cv.getContext('2d'), w=cv.width,h=cv.height;
    return {uri:cv.toDataURL(),corner:g.getImageData(0,0,1,1).data[3],inside:g.getImageData(w>>1,h>>1,1,1).data[3]};
  };
  return {style:s.art.style,wear:s.wardrobe?.selection,outline:s.outlineMode};
}
try {
  const errors=[];
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const p=await browser.newPage({viewport:{width:1280,height:843}});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/shader error|webgl.*(error|invalid)|ssoutline fallback|toon skin failed/i.test(m.text())) {console.log(m.text().slice(0,550));errors.push(m.text().slice(0,550));}});
  await p.goto('http://127.0.0.1:'+server.address().port+'/?body='+body+'&anim=bboy-stand&inspect=0&clean=1&gldebug=1'+(process.env.QUERY||''));
  await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:90000});
  console.log(await p.evaluate(setup,state));
  for(const id of modes) {
    for(const key of shots){
      const shot=await p.evaluate(opts=>window.artShot(opts),{id,key,scale,theme:sets[id]});
      if(key==='alpha'){assert.equal(shot.corner,0);assert.ok(shot.inside>200);}
      writeFileSync(join(out,key+'-'+id+'.png'),Buffer.from(shot.uri.split(',')[1],'base64'));
    }
    const check=await p.evaluate(()=>({
      art: window.__poseStudio.art.style, outline: window.__ssOutline?.enabled,
      error: window.__ssOutline?.lastErr, frames: window.__ssOutline?.frames
    }));
    console.log(id,check.frames,'frames');
    assert.equal(check.art,id);
    assert.ok(check.outline&&check.frames>0&&!check.error,JSON.stringify(check));
    assert.deepEqual(errors,[]);
  }
  await p.close();
  const b=await browser.newPage({viewport:{width:modes.length===2?1320:1520,height:1200}});
  const imageTag=(folder,key,id)=>'<img src="data:image/png;base64,'+readFileSync(join(folder,key+'-'+id+'.png')).toString('base64')+'">';
  const sheet=async (filename,content)=>{
    await b.setContent('<meta charset="utf-8"><style>body{background:#f6f3ec;margin:0;font:600 18px Microsoft YaHei,sans-serif;color:#313748;text-align:center}main{display:grid;grid-template-columns:repeat('+modes.length+',1fr);gap:12px;padding:18px}figure{margin:0;min-width:0}img{width:100%;display:block;background:white}figcaption{padding:14px 0 4px}.compare{grid-template-columns:56px repeat('+modes.length+',1fr);align-items:center;gap:10px}.compare b{writing-mode:vertical-rl;letter-spacing:6px;justify-self:center}.compare b:last-of-type{color:#287058}.compare header{padding:2px 0 6px}</style>'+content);
    await b.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await b.locator('main').screenshot({path:join(out,filename+'.png')});
  };
  for (const key of shots) {
    const panels=modes.map(id=>'<figure>'+imageTag(out,key,id)+'<figcaption>'+(media[id]||id)+'</figcaption></figure>');
    await sheet(key,'<main>'+panels.join('')+'</main>');
  }
  if(before&&shots.includes('study')) {
    const matching=modes.filter(id=>existsSync(join(before,'study-'+id+'.png')));
    assert.ok(matching.length,'No matching studies in '+before);
    const names=matching.map(id=>'<header>'+(media[id]||id)+'</header>').join('');
    const row=(folder,title)=>'<b>'+title+'</b>'+matching.map(id=>imageTag(folder,'study',id)).join('');
    await sheet('compare','<main class="compare" style="grid-template-columns:56px repeat('+matching.length+',1fr)"><span></span>'+names+row(before,'原版')+row(out,'新版')+'</main>');
  }
} finally {await browser?.close();server.close();}
