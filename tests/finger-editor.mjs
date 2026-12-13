// Run in an isolated browser, independent of the user's live editor and draft.
import { serve } from './harness.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const server=await serve('site',0);
const out=process.argv[2] || 'tests/out/finger-editor';
mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+server.address().port+'/?studio=next&anim=bboy-stand';
const errors=[];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:process.platform==='win32'?['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
      ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  for (const phone of [false,true]) {
    const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1366,height:768},hasTouch:phone,isMobile:phone});
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    page.setDefaultTimeout(7000);
    const act=selector=>phone?page.tap(selector):page.click(selector);
    const wait=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const shot=async name=>{
      await wait();
      await page.screenshot({path:out+'/'+(phone?'phone':'desktop')+'-'+name+'.png'});
    };
    const state=()=>page.evaluate(()=>__poseStudio.handShapes.fingers);
    const cam=()=>page.evaluate(()=>__poseStudio.agent.inspect().camera);
    const side=phone?'right':'left', other=phone?'left':'right';
    try {
      await page.goto(url+'&mobile='+Number(phone));
      await page.waitForFunction(()=>window.__poseStudio?.ready && !document.querySelector('#loading'),null,{timeout:70000});
      if (phone) {
        await page.waitForSelector('#mTabs');
        await page.evaluate(()=>__psMobile.select('rightHand'));
      } else {
        await act('[data-area=pose]');
        assert.equal(await page.isVisible('#editFingers'),false);
        await page.evaluate(()=>__poseStudio.select('leftHand'));
      }
      await wait();
      const before=await cam(), entry=phone?'#mEditFingers':'#editFingers';
      await act(entry);
      await shot('open');
      assert.equal(await page.locator('.finger-focus [data-finger]:visible').count(),15);
      assert.notDeepEqual(await cam(),before);
      assert.deepEqual(await page.evaluate(()=>__poseStudio.PS.poseObj().c),before);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if (!phone) {
        const p=await page.locator('[data-finger=index][data-joint="1"]').boundingBox();
        await page.mouse.move(p.x+p.width/2,p.y+p.height/2);
        await page.mouse.down();
        await page.mouse.move(p.x+p.width/2,p.y+p.height/2-60,{steps:6});
        await page.mouse.up();
        assert.equal((await state()).left.index[1],45);
        await act('#undo');
        assert.equal((await state()).left.index[1],0);
        await act('#redo');
        assert.equal((await state()).left.index[1],45);
        await act('#fingerReset');
        assert.equal((await state()).left.index[1],0);
      }
      await act('[data-finger-toggle]');
      for (const preset of phone ? ['grip','victory'] : ['point','like','pinch','fist','grip','victory']) {
        await act('#fingerPanel [data-preset='+preset+']');
        await shot(preset);
      }
      await act('[data-finger-toggle]');
      await act('#fingerPanel [data-digit=thumb]');
      const input=page.locator('#fingerPanel [data-axis="4"] input[type=number]');
      await input.fill('38');
      await input.blur();
      assert.equal((await state())[side].thumb[4],38);
      await act('#fingerMirror');
      const edited=await state();
      assert.deepEqual(edited[side],edited[other]);
      await act('#fingerBack');
      await wait();
      assert.deepEqual(await cam(),before);
      assert.equal(await page.isVisible('#fingerPanel'),false);
      await shot('back');
      if (!phone) {
        // Compare all skin vertices with the original GLB before/after the
        // in-memory rig is installed. Include the first degree off a fist.
        const quality=await page.evaluate(async()=>{
          const {GLTFLoader}=await import('three/addons/GLTFLoader.js');
          const {MeshoptDecoder}=await import('three/addons/meshopt_decoder.module.js');
          const {createFingerRig,poses,correction,digits}=await import('./finger-rig.js');
          const {Vector3}=await import('three');
          const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
            .loadAsync('./model/wardrobe/body-next3.glb');
          scene.updateMatrixWorld(true);
          const skins=[];
          scene.traverse(m=>{ if (m.isSkinnedMesh) skins.push(m); });
          const m=skins[2], count=m.geometry.attributes.position.count;
          const bones=Object.fromEntries(m.skeleton.bones.map(b=>[b.name,b]));
          const sides=['left','right'], presets=['relaxed','support','fist'];
          const shape=(side,name)=>m.morphTargetDictionary[side+'Hand'+name[0].toUpperCase()+name.slice(1)];
          const samples=()=>Array.from({length:count},(_,i)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld));
          const original={open:samples()};
          for(const preset of presets) {
            for(const side of sides)m.morphTargetInfluences[shape(side,preset)]=1;
            original[preset]=samples();
            m.morphTargetInfluences.fill(0);
          }
          const rig=createFingerRig(m,bones);
          function apply(side,pose) {
            rig.apply(side,pose);
            for(const name of presets)m.morphTargetInfluences[shape(side,name)]=correction(pose,name);
          }
          const p=new Vector3();
          function maxDistanceMm(ref) {
            let max=0;
            for(let i=0;i<count;i++)max=Math.max(max,m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld).distanceTo(ref[i]));
            return max*1000;
          }
          let maxError=0;
          for(const [key,ref] of Object.entries(original)) {
            for(const side of sides)apply(side,poses[key]);
            maxError=Math.max(maxError,maxDistanceMm(ref));
          }
          apply('left',{...poses.fist,index:[68,72,48,0]});
          const firstDegree=maxDistanceMm(original.fist);
          for(const side of sides)apply(side,poses.open);
          let minTravel=Infinity, joints=0;
          for(const side of sides)for(const digit of digits)for(let i=0;i<3;i++) {
            const angles=poses.open[digit].slice();
            angles[i]=30;
            apply(side,{...poses.open,[digit]:angles});
            minTravel=Math.min(minTravel,maxDistanceMm(original.open));
            apply(side,poses.open);
            joints++;
          }
          return {joints,maxError,firstDegree,minTravel};
        });
        console.log('Finger rig (mm)',quality);
        assert.equal(quality.joints,30);
        assert.ok(quality.maxError<.01 && quality.firstDegree<1.5 && quality.minTravel>2);
        await act('#copyLimb');
        await page.evaluate(()=>__poseStudio.select('rightHand'));
        await act('#resetOne');
        assert.deepEqual((await state()).right.thumb,[0,0,0,0,0]);
        await act('#pasteLimb');
        assert.deepEqual(await state(),edited);
        for (const base of ['bboy-handstand','bboy-airchair-a','base-tpose']) {
          await page.evaluate(async base=>{
            await __poseStudio.agent.applySpec({base,hands:{right:base==='bboy-handstand'?'support':'open'}});
            __poseStudio.select('rightHand');
          },base);
          await act(entry);
          await shot(base);
          await act('#fingerBack');
        }
        const sample=await page.evaluate(async()=>{
          const s=__poseStudio;
          const a=s.agent;
          await a.loadSequence({base:'bboy-stand',duration:.25,fps:8,keyframes:[
            {t:0, fingers:{left:{index:[0,10,0,0]}}},
            {t:.25, fingers:{left:{index:[50,80,60,6]}}},
          ]});
          const frames=[];
          for (const n of [0,1,2,1]) {
            a.renderSequenceFrame(n,{ratio:'1:1',theme:'transparent'});
            frames.push(s.handShapes.fingers.left.index);
          }
          return frames;
        });
        assert.deepEqual(sample,[[0,10,0,0],[25,45,30,3],[50,80,60,6],[25,45,30,3]]);
      }
      assert.deepEqual(errors,[]);
      console.log('PASS',phone?'mobile':'desktop');
    } catch(e) {
      await shot('failure');
      throw e;
    } finally {await page.close()}
  }
} finally { await browser?.close(); server.close(); }
