// Check small expression strokes against the same painted face with the rig hidden.
// node tests/painted-faces.mjs [site]
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './harness.mjs';

const server=await serve(process.argv[2] || 'site',0);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:process.platform==='win32'
      ? ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
      : ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1152,height:864}});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(m.type()==='error') errors.push(m.text().slice(-500));});
  await page.goto('http://127.0.0.1:'+server.address().port+
    '/?studio=next&clean=1&anim=bboy-airchair-b&scene=stage&top=fitted-long&bottom=loose-shorts&hair=afro&hairc=pink&expr=effort&art=oil');
  await page.waitForFunction(()=>window.__poseStudio?.ready && window.__ssOutline?.frames>0,null,{timeout:90000});
  const checks=await page.evaluate(async()=>{
    const s=window.__poseStudio, head=s.bones.head, T=s.mob.THREE;
    await s.PS.whenLookReady();
    await s.art.whenReady();
    s.mob.pause();
    s.mob.renderer.setAnimationLoop(null);
    s.face.setPreset('effort',{silent:true,undoable:false});
    const rig=head.getObjectByName('comic-face');
    const rot=head.getWorldQuaternion(new T.Quaternion());
    const at=head.localToWorld(new T.Vector3(0,.061,.06));
    // At 2.5 mm per pixel, some mouth strokes are just over a pixel wide.
    const cam=new T.OrthographicCamera(-.15,.15,.15,-.15,.05,10);
    cam.up.set(0,1,0).applyQuaternion(rot);
    function shot(side,visible) {
      cam.position.set(0,0,side).applyQuaternion(rot).add(at);
      cam.lookAt(at);
      cam.updateMatrixWorld();
      rig.visible=visible;
      try {
        const {canvas}=s.renderView({w:120,h:120,cam,anno:false,transparent:true});
        return canvas.getContext('2d').getImageData(0,0,120,120).data;
      } finally {rig.visible=true;}
    }
    const results=[];
    for (const id of ['oil','gouache']) {
      s.art.set(id,{silent:true});
      await s.art.whenReady();
      const front=shot(1,true), skin=shot(1,false);
      const back=shot(-1,true), hidden=shot(-1,false);
      function ink(l,t,r,b) {
        let count=0;
        for(let y=t;y<b;y++)for(let x=l;x<r;x++){
          const i=(y*120+x)*4;
          if(skin[i]-front[i]>80 && front[i]<135 && front[i+3]===255) count++;
        }
        return count;
      }
      const leaks=back.reduce((n,v,i)=>n+(Math.abs(v-hidden[i])>2),0);
      const alpha=front.reduce((n,v,i)=>n+(i%4===3&&v!==skin[i]),0);
      results.push({id,shader:__ssOutline.art,left:ink(39,50,55,64),right:ink(65,50,81,64),
        mouth:ink(46,78,74,94),leaks,alpha});
    }
    if (!__ssOutline.enabled || __ssOutline.lastErr) throw Error(__ssOutline.lastErr || 'missing postprocessing');
    return results;
  });
  assert.deepEqual(errors,[]);
  for (const row of checks) {
    assert.equal(row.shader,row.id==='oil'?6:8);
    assert.ok(row.left>=12 && row.right>=12 && row.mouth>=28,JSON.stringify(row));
    assert.equal(row.leaks,0,'Hidden expression visible from the rear');
    assert.equal(row.alpha,0,'Expression changed transparent silhouette');
  }
  console.log('PASS painted expression detail and occlusion',checks);
} finally {await browser?.close();server.close();}
