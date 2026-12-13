// Hold the pose and roll the camera to isolate subpixel motion at the neck and sleeve.
// Run with node tests/workbench-ink.mjs [site].
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './harness.mjs';

const server = await serve(process.argv[2] || 'site', 0);
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:process.platform === 'win32'
      ? ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
      : ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1460,height:976}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(-700)); });
  await page.goto('http://127.0.0.1:'+server.address().port+
    '/?studio=next&anim=base-tpose&clean=1&art=ghibli&scene=stage&top=fitted-long&topc=sage&bottom=loose-pants&botc=slate&footwear=flow-shoes&hair=afro&hairc=pink&expr=effort&mobile=0&gldebug=1');
  await page.waitForFunction(() => window.__poseStudio?.ready && window.__ssOutline?.frames > 0, null, {timeout:90000});
  const stats = await page.evaluate(async () => {
    const s = window.__poseStudio, ink = window.__ssOutline;
    await s.PS.whenLookReady();
    await s.art.whenReady();
    s.mob.pause();
    s.fitView('front');
    for (let i=0; i<5; i++) await new Promise(requestAnimationFrame);
    const {THREE:T, renderer} = s.mob;
    renderer.setAnimationLoop(null);
    let scene = s.bones.pelvis;
    while (!scene.isScene) scene = scene.parent;
    const W=1122, H=827, span=.535, halfW=span*W/(2*H);
    const cam = new T.OrthographicCamera(-halfW,halfW,span/2,-span/2,.03,40);
    const dir = new T.Vector3(-.14,-.24,1).normalize();
    cam.up.set(1,.21,0);
    const right = new T.Vector3().crossVectors(cam.up,dir).normalize();
    const neck = new T.Vector3(...s.wp('neck'));
    neck.y -= .015;
    renderer.setDrawingBufferSize(W,H,1);
    const canvas = document.createElement('canvas');
    canvas.width=W; canvas.height=H;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    const collar=[], shoulder=[], before=ink.frames;
    for (let k=0; k<=16; ++k) {
      const shift=k/8;
      const target=neck.clone().addScaledVector(right,span*shift/H);
      cam.position.copy(target).addScaledVector(dir,1.14);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      renderer.render(scene,cam);
      ctx.drawImage(renderer.domElement,0,0);
      const pixels=ctx.getImageData(0,0,W,H).data;
      const tone=[], edge=[];
      // Second darkest red sample across the whole stroke, independent of
      // the exact position of its centre and rejecting isolated dark specks.
      for (let y=296; y<450; ++y) {
        let lo=255, second=255;
        for (let x=430; x<525; ++x) {
          const r=pixels[4*(y*W+x)];
          second=Math.min(second,Math.max(lo,r));
          lo=Math.min(lo,r);
        }
        tone.push(second);
      }
      // Interpolate the first dark edge on a plain stretch of stage. Remove
      // the known camera travel before measuring the residual in pixels.
      for (let y=16; y<194; ++y) {
        const green=x=>pixels[4*(y*W+x)+1];
        let x=492;
        while (x<626 && green(x)>96) ++x;
        if (x===492 || x===626) throw Error('Missing upper sleeve on row '+y);
        edge.push(x-1+(green(x-1)-96)/(green(x-1)-green(x))+shift);
      }
      collar.push(tone);
      shoulder.push(edge);
    }
    const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
    const rms=rows=>Math.sqrt(mean(rows[0].map((_,i)=>{
      const avg=mean(rows.map(r=>r[i]));
      return mean(rows.map(r=>(r[i]-avg)**2));
    })));
    if (!ink.enabled || ink.lastErr) throw Error(ink.lastErr || 'Outline fallback');
    return {frames:ink.frames-before, collarMean:mean(collar.flat()), collarRms:rms(collar), shoulderPx:rms(shoulder)};
  });
  assert.deepEqual(errors,[]);
  assert.equal(stats.frames,17);
  // The old shader measured 3.88 red levels and 0.180 px at this framing.
  // A missing stroke must not pass just because the patch is uniform.
  assert.ok(stats.collarMean>50 && stats.collarMean<100, JSON.stringify(stats));
  assert.ok(stats.collarRms<1.5 && stats.shoulderPx<.15, JSON.stringify(stats));
  console.log('PASS V4 outline motion',stats);
} finally {
  await browser?.close();
  server.close();
}
