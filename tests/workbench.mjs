// Browser acceptance of the real controls, separate from the render benchmark.
import {serve} from './harness.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
const server=await serve('site',0);
const home='http://127.0.0.1:'+server.address().port+'/';
const out=process.argv[2] || 'out/workbench';
const artIds=['cel','shinkai','indie','pen','watercolor','oil','oil-classic','gouache','arcane','ghibli','cel-anime','court-ink','pop-noir','risograph','concept-paint','fashion-ink','wool-felt','vinyl-toy'];
const sceneIds=['dancehall','rooftop','court','stage','battle-stage','graffiti-cypher','neon-block','felt-stage','suede-dohyo'];
const studioSceneIds=['suede-dohyo','felt-stage','battle-stage','graffiti-cypher','neon-block','dancehall','rooftop','court','stage'];
mkdirSync(out,{recursive:true});
const errors=[];
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:process.platform==='win32'
    ?['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
    :['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  for(const phone of [false,true]){
    const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
    const p=await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>{console.log('error',e.message);errors.push(e.message)});
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url().split('?')[0])});
    const wait=async()=>p.waitForFunction(()=>window.__poseStudio?.ready&&__ssOutline.frames>0,null,{timeout:90000});
    const load=async link=>{await p.goto(link,{timeout:90000});await wait();};
    const act=sel=>p.locator(sel).click();
    const current=()=>p.evaluate(async()=>{
      const s=__poseStudio;await s.PS.whenLookReady();
      return {body:s.wardrobe.catalog.body,base:s.PS.base,art:s.art.style,scene:s.scene.id,face:s.face.expr,hair:s.hair.state,
        outfit:s.wardrobe.selection,colors:s.wardrobe.colors,inspect:s.wardrobe.inspecting};
    });
    const check=async()=>{assert.deepEqual(errors,[]);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)};
    const capture=async tag=>{
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await p.screenshot({path:out+'/'+(phone?'phone-':'desktop-')+tag+'.png'});
    };
    const item=(kind,id)=>act('#studioLooks [data-kind="'+kind+'"][data-id="'+id+'"]');
    const tab=k=>act(phone?'[data-studio-section="'+k+'"]':['art','scene'].includes(k)?'[data-area="'+k+'"]':'[data-part="'+k+'"]');
    try{
      await load(home);
      await p.waitForSelector(phone?'#mStudioMount #studioLooks':'#nxScroll #studioLooks');
      assert.equal(await p.locator('#top .brand .ver').textContent(),'V4');
      if(!phone){
        await act('#helpBtn');
        assert.match(await p.locator('#modal').innerText(),/V4 工作台/);
        assert.equal(await p.locator('#modalBtns').getByText('新版说明').count(),0);
        await act('#modalBtns .primary');
      }
      const start=await current();
      assert.deepEqual([start.base,start.body,start.inspect,start.hair.style,start.art],['bboy-stand','body-next3.glb',false,'spiky','court-ink']);
      assert.equal(await p.locator('#baseRow button.on').getAttribute('data-base'),start.base);
      assert.deepEqual(await p.evaluate(()=>__poseStudio.art.modes),artIds);
      assert.equal(await p.locator('#studioLooks [data-kind=art]').count(),artIds.length);
      assert.equal(await p.locator('[data-kind=art][data-id=sketch], [data-art=sketch]').count(),0);
      assert.equal(start.scene,'dancehall');
      assert.deepEqual(await p.locator('#studioLooks [data-kind=scene]').evaluateAll(list=>list.map(x=>x.dataset.id)),studioSceneIds);
      assert.equal(await p.locator('#studioLooks [data-shelf=scene]').getByText(/画风底图|祖安/).count(),0);
      assert.equal(await p.locator('#studioLooks [data-kind=face]').count(),12);
      await p.waitForFunction(()=>[...document.querySelectorAll('.nx-outfits img')].every(x=>x.naturalWidth>0));
      await capture('studio');await check();
      await p.evaluate(()=>{localStorage.setItem('ps4-theme','light');localStorage.setItem('ps4-hair','{"style":"afro"}')});
      await item('wear','flow-sprint');
      assert.equal((await current()).outfit.bottom,'loose-shorts');
      if(!phone){
        await act('#undo');assert.deepEqual(await current(),start);
        await act('#redo');assert.equal((await current()).outfit.top,'fitted-tank');
      }
      await act('#nxInspect');assert.ok((await current()).inspect);
      await item('wear','flow-warmup');
      assert.equal((await current()).inspect,false);
      await p.selectOption('[data-garment=top]','fitted-tank');
      await p.selectOption('[data-garment=bottom]','loose-shorts');
      await item('top','crimson');await item('bottom','jet');await item('footwear','chicago');
      await tab('hair');await item('hair','afro');await item('color','brown');
      await capture('hair');await tab('face');await item('face','wink');
      await tab('art');await item('art','ghibli');await p.evaluate(()=>__poseStudio.art.whenReady());await capture('art');
      assert.equal(await p.locator('#nxVersion').textContent(),'18 种画风');
      assert.equal(await p.evaluate(()=>__ssOutline.art),10,'Retiring charcoal must not renumber the shaders');
      await tab('scene');
      assert.equal(await p.locator('#nxVersion').textContent(),'9 个场景');
      for (const id of ['suede-dohyo','felt-stage','battle-stage','graffiti-cypher','neon-block','court','stage','dancehall','rooftop']) {
        await item('scene',id);
        assert.equal((await current()).scene,id);
      }
      await p.waitForFunction(()=>[...document.querySelectorAll('[data-kind=scene] img')].every(x=>x.naturalWidth>0));
      await capture('scene');
      const custom=await current();
      assert.deepEqual([custom.outfit.top,custom.colors.top,custom.colors.bottom,custom.colors.footwear,custom.hair.style,custom.hair.color,custom.art,custom.scene],
        ['fitted-tank','crimson','jet','chicago','afro','brown','ghibli','rooftop']);
      assert.equal(await p.evaluate(()=>__poseStudio.face.matchPreset()),'wink');
      await check();
      if(phone){
        await act('[data-mtab=skel]');assert.equal(await p.evaluate(()=>__poseStudio.viewOverlay.clean),false);
        await act('[data-mtab=wardrobe]');assert.equal(await p.evaluate(()=>__poseStudio.viewOverlay.clean),true);
        await act('#mMenuBtn');assert.ok(await p.locator('#mClassic').isVisible());
        await p.evaluate(()=>__psMobile.closeSheets());
        await p.setViewportSize({width:844,height:390});await p.waitForTimeout(350);
        await capture('landscape');await check();
        await p.setViewportSize({width:390,height:844});
        await p.evaluate(()=>__psMobile.set(false));await p.waitForSelector('#nxScroll #studioLooks');
        await p.evaluate(()=>__psMobile.set(true));await p.waitForSelector('#mStudioMount #studioLooks');
        assert.deepEqual(await current(),custom);
      }else{
        await act('[data-area=pose]');assert.ok(await p.locator('#tab-joint').isVisible());
        await act('[data-base=base-sit]');assert.equal((await current()).base,'base-sit');
        await act('[data-area=anno]');assert.ok(await p.locator('#tab-anno').isVisible());
        await act('[data-area=style]');await capture('seated');
        await act('#docTitle');assert.ok(await p.locator('#tab-asset').isVisible());
        await act('[data-area=style]');await act('#focusBtn');
        assert.equal(await p.locator('#nxRail').isVisible(),false);await act('#focusBtn');
        await act('#themeBtn');await check();
        await act('#photoBtn');await p.waitForFunction(()=>document.getElementById('psPhotoImg')?.naturalWidth>100);
        assert.deepEqual(await p.locator('#modal [data-pa]').evaluateAll(list=>list.map(x=>x.dataset.pa)),artIds);
        assert.deepEqual(await p.locator('#modal [data-pt]').evaluateAll(list=>list.map(x=>x.dataset.pt)),[...sceneIds,'transparent']);
        const png=async (trigger,width,height)=>{
          const [dl]=await Promise.all([p.waitForEvent('download'),trigger()]);
          const file=readFileSync(await dl.path());
          assert.equal(file.toString('ascii',1,4),'PNG');
          assert.deepEqual([file.readUInt32BE(16),file.readUInt32BE(20)],[width,height]);
        };
        await act('#modal [data-pr="3:4"]');
        await png(()=>act('#modalBtns .primary'),1440,1920);
        await p.keyboard.press('Escape');await p.waitForSelector('#modal',{state:'hidden'});
        await act('#exportBtn');await png(()=>act('[data-ex=png]'),1600,1600);
        await act('#exportBtn');
        const downloads=[];
        const count=file=>downloads.push(file);
        p.on('download',count);
        await act('[data-ex=png6]');
        for(let i=0;i<150&&downloads.length<6;i++)await p.waitForTimeout(100);
        p.off('download',count);assert.equal(downloads.length,6);
        for(const dl of downloads)assert.equal(await dl.failure(),null);
        assert.equal(await p.evaluate(()=>__poseStudio.mob.renderer.domElement.width),await p.locator('#stage').evaluate(e=>e.clientWidth));
        await act('#saveBtn');await p.fill('#modal [name=name]','工作台回归');
        await act('#modalBtns .primary');await p.waitForFunction(()=>__poseStudio.PS.lib.doc.name==='工作台回归'&&!__poseStudio.PS.lib.isDirty());
        const saved=await current();
        const link=await p.evaluate(()=>__poseStudio.PS.shareLink());
        assert.match(link,/studio=next.*#p=PS1\./);
        await act('[data-area=library]');await p.waitForSelector('#libGrid .card:has-text("工作台回归")');
        await capture('library');
        await p.reload({timeout:90000});await wait();assert.deepEqual(await current(),saved);
        assert.equal(await p.evaluate(()=>__poseStudio.PS.lib.doc.name),'工作台回归');
        await item('wear','flow-03');await current();
        await p.waitForFunction(()=>__poseStudio.PS.lib.isDirty());
        await load(link);assert.deepEqual(await current(),saved);
        assert.equal(await p.evaluate(()=>localStorage.getItem('ps4-hair')),'{"style":"afro"}');
        await act('#nxRail a');await wait();
        assert.equal(await p.locator('html').getAttribute('data-studio'),'classic');
        assert.equal(await p.evaluate(()=>__poseStudio.art.modes[4]),'sketch');
        assert.deepEqual(await p.evaluate(()=>__poseStudio.scene.ids),['none',...sceneIds,'zaun']);
        assert.equal(await p.locator('#studioLooks').count(),0);
        assert.equal((await current()).body,'body.glb');
        assert.equal(await p.locator('#libGrid .card:has-text("工作台回归")').count(),0);
        await check();
        await load(home+'?studio=next&clean=1');
        assert.equal(await p.evaluate(()=>__poseStudio.art.set('sketch',{silent:true})),'pen');
        const actions=await p.evaluate(async()=>{
          const s=__poseStudio;
          const pick=(kind,id)=>document.querySelector('#studioLooks [data-kind="'+kind+'"][data-id="'+id+'"]').click();
          for(let i=0;i<41;i++)pick('wear',i%2?'flow-warmup':'flow-sprint');
          await s.PS.whenLookReady();
          document.querySelector('[data-area=art]').click();
          for(const id of ['indie','pen','ghibli','cel-anime','arcane','pop-noir','risograph','concept-paint','fashion-ink','wool-felt','vinyl-toy','court-ink'])pick('art',id);
          await s.art.whenReady();
          return [s.wardrobe.selection.top,s.art.style,s.wardrobe.failedGarments.length];
        });
        assert.deepEqual(actions,['fitted-tank','court-ink',0]);
        await p.setViewportSize({width:3000,height:1800});await p.waitForTimeout(250);
        assert.ok(await p.evaluate(()=>{const c=__poseStudio.mob.renderer.domElement;
          return c.width*c.height<=3200000&&c.width>1600&&!__poseStudio.mob.renderer.getContext().isContextLost()}));
        const previous = await current();
        assert.equal(await p.evaluate(()=>{
          const loss=__poseStudio.mob.renderer.getContext().getExtension('WEBGL_lose_context');
          loss?.loseContext();
          return !!loss;
        }),true);
        await p.waitForSelector('#webglEcoBtn');
        await Promise.all([p.waitForURL(u=>u.searchParams.get('quality')==='eco'),act('#webglEcoBtn')]);
        await wait();assert.deepEqual(await current(),previous);
        assert.equal(await p.evaluate(()=>{const r=__poseStudio.mob.renderer;
          return r.domElement.width*r.domElement.height<=1200000 && !r.getContext().getContextAttributes().antialias;}),true);
        await p.setViewportSize({width:1440,height:900});await p.waitForTimeout(250);
        await check();
        await load(home+'?studio=next&anim=flare-arm8legs&clean=1');
        assert.equal(await p.evaluate(()=>__poseStudio.tissue.playbackReady),true);
        await act('#tlPlay');
        await p.waitForFunction(()=>__poseStudio.tissue.cachedFrame!=null);
        await act('#tlPlay');
        await p.waitForFunction(()=>__poseStudio.tissue.cachedFrame==null);
        await capture('animation');
      }
      await check();
      console.log('PASS',phone?'phone':'desktop');
    }catch(e){await capture('error');throw e}finally{await ctx.close()}
  }
}finally{await browser?.close();server.close()}
