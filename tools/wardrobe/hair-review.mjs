// node tools/wardrobe/hair-review.mjs out/hair/current [body] [art] [glb]
// HAIR=cuts|tied|locs|curls or a comma-separated list. Set HAIRCOLOR/CAPCOLOR as desired.
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import assert from 'node:assert/strict';
import {serve} from '../../tests/harness.mjs';

import {HAIR_STYLES} from '../../site/hair-catalog.js';

const [, , out = 'out/hair/current', body = 'next3', art = 'cel', glb] = process.argv;
const groups = { street:['spiky','buzz','afro'], cuts:['spiky','mid','wolf','slick'], curls:['curly','afro'], locs:['dreads','ekko'], tied:['bun','cap','beanie'] };
const ids = groups[process.env.HAIR] || process.env.HAIR?.split(',') || HAIR_STYLES.map(h=>h.id);
const views = [0,36,90,165];
const w = process.env.HIRES === '1' ? 848 : 424, color = process.env.HAIRCOLOR || 'brown', cap = process.env.CAPCOLOR || 'red';
const state = JSON.parse(readFileSync('site/anim/bboy-stand-v3r3.json')).frames[0];
mkdirSync(out, {recursive:true});
const server = await serve('site', 0);
let browser;
function setup({state,art}) {
  const s=window.__poseStudio, T=s.mob.THREE;
  s.mob.pause();
  s.mob.renderer.setAnimationLoop(null);
  s.art.set(art,{silent:true});
  s.PS.importObj({v:1,q:state.q,p:[0,0,0]},false);
  s.bones.pelvis.parent.updateMatrixWorld(true);
  s.face.set({eye:'dot',mouth:'smile',brow:'up'},{silent:true});
  window.headShot=({style,yaw,w,color,cap})=>{
    s.hair.set({style,color,cap},{silent:true});
    const hd=s.bones.head, a=yaw*Math.PI/180;
    const target=hd.localToWorld(new T.Vector3(0,style === 'afro' ? .11 : .099,.005));
    const d=new T.Vector3(Math.sin(a),.13,Math.cos(a)).normalize().applyQuaternion(hd.getWorldQuaternion(new T.Quaternion()));
    const size = ['afro','dreads','ekko'].includes(style) ? .394 : .355;
    const p=target.clone().addScaledVector(d,size/(2*Math.tan(11*Math.PI/180)));
    s.applyCamState({p:p.toArray(),t:target.toArray(),o:1,f:22});
    const uri=s.agent.render({keepCam:true,transparent:false,w,h:w}).dataUrl;
    const visible=[];
    hd.traverse(o=>{if(o.visible&&o.userData.hairStyle) visible.push(o.userData.hairStyle);});
    return {uri,visible:[...new Set(visible)],art:s.art.style,error:window.__ssOutline?.lastErr};
  };
  return s.hair.available;
}
try {
  const errors=[];
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const p=await browser.newPage({viewport:{width:1280,height:843}});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/shader error|webgl.*(error|invalid)|ssoutline fallback|toon skin failed/i.test(m.text())) {console.log(m.text().slice(0,550));errors.push(m.text().slice(0,550));}});
  if(glb) await p.route('**/model/hair-v*.glb',route=>route.fulfill({path:resolve(glb)}));
  await p.goto('http://127.0.0.1:'+server.address().port+'/?body='+body+'&anim=bboy-stand&inspect=0&clean=1&gldebug=1&scene=none&top=fitted-tee');
  await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:90000});
  assert.equal(await p.evaluate(setup,{state,art}),true);
  for(const style of ids) {
    for (const yaw of views){
      const shot = await p.evaluate(opts=>window.headShot(opts),{style,yaw,w,color,cap});
      assert.deepEqual(shot.visible,style==='none'?[]:[style]);
      assert.equal(shot.art,art);
      assert.ok(!shot.error,shot.error);
      writeFileSync(join(out,style+'-'+yaw+'.png'),Buffer.from(shot.uri.split(',')[1],'base64'));
    }
    console.log(style);
    assert.deepEqual(errors,[]);
  }
  await p.close();
  const b=await browser.newPage({viewport:{width:1340,height:1200}});
  const sheet=async (name,tiles)=>{
    await b.setContent('<meta charset="utf-8"><style>body{background:#f4f1eb;margin:0;font:600 18px Microsoft YaHei,sans-serif;color:#343541;text-align:center}main{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:16px}figure{margin:0;min-width:0}img{width:100%;display:block}figcaption{padding:10px 0 6px}</style><main>'+tiles.map(([id,yaw,caption,dir=out])=>'<figure><img src="data:image/png;base64,'+readFileSync(join(dir,id+'-'+yaw+'.png')).toString('base64')+'">'+(caption?'<figcaption>'+(typeof caption==='string'?caption+' · ':'')+HAIR_STYLES.find(s=>s.id===id).name+'</figcaption>':'')+'</figure>').join('')+'</main>');
    await b.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await b.locator('main').screenshot({path:join(out,name+'.png')});
  };
  for (const [name,group] of Object.entries(groups)) {
    const matches=group.filter(id=>ids.includes(id));
    if(matches.length) await sheet(name,matches.flatMap(id=>views.map(yaw=>[id,yaw])));
  }
  await sheet('overview',ids.map(id=>[id,36,true]));
  // Compare the same camera and dye from a previous run of this tool.
  if (process.env.HAIR_BEFORE) {
    const rows = ['spiky','wolf','curly','mid','slick','dreads','ekko','bun'];
    for (const [k,group] of [rows.slice(0,4),rows.slice(4)].entries()) {
      await sheet('comparison-'+(k+1), [process.env.HAIR_BEFORE,out].flatMap((dir,j)=>
        group.map(id=>[id,36,j?'调整后':'调整前',dir])));
    }
  }
} finally {await browser?.close();server.close();}
