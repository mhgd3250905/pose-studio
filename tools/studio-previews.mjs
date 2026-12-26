// Pre-render the picker once. No second WebGL context in the workbench.
import {chromium} from 'playwright';
import {serve} from '../tests/harness.mjs';
import {mkdirSync, writeFileSync} from 'node:fs';
const root = process.argv[2] || 'site';
const out = 'site/studio-previews';
mkdirSync(out,{recursive:true});
const server=await serve(root,0);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
  const page=await browser.newPage({viewport:{width:1050,height:760}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?studio=next&body=next3&inspect=0&anim=bboy-stand&scene=dancehall&clean=1&art=court-ink&hair=spiky');
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  await page.exposeFunction('saveImage',(key,url)=>{
    if(!/^[\w-]+$/.test(key))throw Error(key);
    writeFileSync(out+'/'+key+'.webp',Buffer.from(url.split(',')[1],'base64'));
  });
  await page.evaluate(async()=>{
    const s=window.__poseStudio,T=s.mob.THREE;
    s.mob.pause(); s.mob.renderer.setAnimationLoop(null);
    const shot=async(key,w,h,y,height,angle=.56,transparent=true)=>{
      const cam=new T.PerspectiveCamera(22,w/h,.04,50);
      const t=new T.Vector3(0,y,.02);
      cam.position.copy(t).addScaledVector(new T.Vector3(angle,.09,1).normalize(),height/(2*Math.tan(11*Math.PI/180)));
      cam.lookAt(t);cam.updateMatrixWorld();
      const cv=s.renderView({w,h,transparent,anno:false,cam}).canvas;
      await saveImage(key,cv.toDataURL('image/webp',.92));
    };
    s.face.set({eye:'dot',mouth:'smile',brow:'up'},{silent:true,undoable:false});
    for(const id of ['flow-03','flow-warmup','flow-sprint','flow-dragon']){
      await s.wardrobe.applyLook(id);
      await shot('wear-'+id,198,298,.87,1.95,.45);
    }
    for(const {id} of s.hair.styles){
      s.hair.set({style:id},{silent:true});
      await shot('hair-'+id,200,200,1.578,id==='afro'||id==='bun'?.51:.445);
    }
    s.hair.set({style:'spiky'},{silent:true});
    for(const {id} of s.face.presets){
      s.face.setPreset(id,{silent:true,undoable:false});
      await shot('face-'+id,156,156,1.55,.382,.24);
    }
    s.face.set({eye:'dot',mouth:'smile',brow:'up'},{silent:true,undoable:false});
    s.wardrobe.setColor('top','crimson');
    for(const id of s.art.modes){
      s.art.set(id,{silent:true});
      await shot('art-'+id,328,220,1.435,.746,.54,false);
    }
    s.art.set('court-ink',{silent:true});
    for(const theme of s.scene.ids){
      await s.photo.ensureReady?.(theme);
      const art = theme === 'felt-stage' ? 'wool-felt' : theme === 'suede-dohyo' ? 'vinyl-toy' : 'court-ink';
      const cv=s.photo.render({theme,ratio:'16:9',art,keepCam:false,frame:false,shadow:true});
      const thumb=document.createElement('canvas');thumb.width=360;thumb.height=203;
      thumb.getContext('2d').drawImage(cv,0,0,360,203);
      await saveImage('scene-'+theme,thumb.toDataURL('image/webp',.9));
    }
    for(const id of s.PS.STATIC_IDS){
      await s.changeBase(id,{silent:true});
      const cv=s.renderView({w:180,h:126,view:'q34',transparent:true,anno:false}).canvas;
      await saveImage('pose-'+id,cv.toDataURL('image/webp',.9));
    }
  });
}finally{await browser?.close();server.close();}
