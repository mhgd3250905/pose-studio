// node tests/anime-styles.mjs [site]
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './harness.mjs';

const modes = ['cel','shinkai','indie','pen','sketch','watercolor','oil','oil-classic','gouache','arcane','ghibli','cel-anime','court-ink','pop-noir','risograph','concept-paint','fashion-ink','wool-felt','vinyl-toy'];

// Keep reference images in the browser. Compare only shared opaque foreground,
// so neither the background nor subpixel differences at the silhouette can pass.
function sample({id, art, scene = 'none'}) {
  const s = window.__poseStudio, ss = window.__ssOutline;
  const index = s.art.modes.indexOf(id), before = ss.frames;
  if (s.art.style !== id || ss.art !== index || s.scene.id !== scene) throw Error('Unexpected preview for '+id);
  const canvas = s.photo.render({theme:'transparent', ratio:'1:1', frame:false, art});
  if (!ss.enabled || ss.lastErr || ss.frames <= before) throw Error(ss.lastErr || 'SS outline inactive for '+id);
  if (s.art.style !== id || ss.art !== index || s.scene.id !== scene) throw Error('Preview not restored for '+id);
  const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  const key = art || id, refs = window.__animeSamples ??= {};
  if (pixels[3] !== 0) throw Error('Opaque background in '+key);
  for (const [other, ref] of Object.entries(refs)) {
    let sum = 0, count = 0;
    for (let i = 0; i < pixels.length; i += 16) {
      if (pixels[i+3] < 245 || ref[i+3] < 245) continue;
      for (let c = 0; c < 3; c++) sum += Math.abs(pixels[i+c] - ref[i+c]);
      count++;
    }
    if (count < 1000) throw Error('Missing subject in '+key+' or '+other);
    const delta = sum / (3 * count);
    if (key === other ? delta > 0.75 : delta < 1.5) {
      throw Error(key+' vs '+other+' in '+scene+' with '+id+' selected, mean RGB difference '+delta.toFixed(2));
    }
  }
  refs[key] ??= pixels;
}

async function exercise(browser, origin, phone) {
  const p = await browser.newPage({viewport:phone ? {width:390,height:844} : {width:1440,height:900}, isMobile:phone, hasTouch:phone});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (/shader error|webgl.*(error|invalid)|ssoutline fallback|toon skin failed/i.test(m.text())) errors.push(m.text().slice(0,550));
  });
  const press = selector => phone ? p.tap(selector) : p.click(selector);
  const waitScene = id => p.waitForFunction(id => window.__poseStudio.scene.id === id &&
    window.__ssOutline.paperBg === (id === 'none'), id);
  async function changeScene(id) {
    if (!phone) await press('#scenePickBtn');
    await press((phone ? '#mSceneSeg' : '#scenePop')+' button[data-sc="'+id+'"]');
    await waitScene(id);
  }
  try {
    await p.goto(origin+'/?body=next3&anim=bboy-stand&clean=1&gldebug=1&art=cel&scene=none');
    await p.waitForFunction(phone => window.__poseStudio?.ready && (!phone || window.__psMobile?.on), phone, {timeout:120000});
    assert.deepEqual(await p.evaluate(() => {
      const s = window.__poseStudio;
      s.mob.pause();
      return [s.wardrobe.catalog.body, s.art.modes.slice(0,19)];
    }), ['body-next3.glb', modes]);
    await press(phone ? '#mWardrobeTab' : '#wardrobePickBtn');
    await press((phone ? '#mWardrobePanel' : '#wardrobePanel')+' [data-look="flow-03"]');
    await p.waitForFunction(() => {
      const w = window.__poseStudio.wardrobe;
      return !w.busy && !w.inspecting && document.querySelector('.wardrobe-fields[aria-busy="false"]');
    });
    assert.deepEqual(await p.evaluate(() => {
      const w = window.__poseStudio.wardrobe;
      return [w.selection, w.failedGarments];
    }), [{top:'fitted-tee', bottom:'loose-pants', footwear:'flow-shoes'}, []]);
    if (!phone) await press('#hairPickBtn');
    for (const style of ['buzz','afro','spiky']) {
      await press(phone ? `#mHairStyles [data-mhs="${style}"]` : `#hairPop [data-hs="${style}"]`);
      assert.deepEqual(await p.evaluate(() => {
        const visible = new Set();
        window.__poseStudio.bones.head.traverseVisible(m => {
          if (m.isMesh && m.userData.hairStyle) visible.add(m.userData.hairStyle);
        });
        return [...visible];
      }), [style]);
    }
    if (phone) await press('#mTabs [data-mtab="tool"]');
    await p.evaluate(sample, {id:'cel'});
    for (const [id, name] of [['ghibli','吉卜力'], ['cel-anime','赛璐璐'], ['court-ink','灌篮手绘'], ['pop-noir','先锋海报'], ['risograph','孔版印画'], ['concept-paint','概念手绘'], ['fashion-ink','潮漫线稿'], ['wool-felt','手工毛毡'], ['vinyl-toy','潮玩搪胶'], ['cel','平涂']]) {
      if (!phone) await press('#artPickBtn');
      const button = (phone ? '#mArtSeg' : '#artPop')+' button[data-art="'+id+'"]';
      assert.ok((await p.textContent(button)).includes(name), name);
      await press(button);
      await p.locator(button+'.on').waitFor({state:'attached'});
      await p.evaluate(sample, {id});

      if (id !== 'cel') {
        // The painted backgrounds must survive a trip through the photo
        // dialog. The transparent comparison above ignores all scenery.
        const background = await p.evaluate(() => {
          const s = window.__poseStudio;
          const shot = s.photo.render({theme:'none',ratio:'3:4',frame:false});
          const g = shot.getContext('2d');
          return [g.getImageData(2,2,1,1).data[3], g.getImageData(2,shot.height-3,1,1).data[3]];
        });
        assert.deepEqual(background,[255,255]);
      }
      // Split bright and dark scene coverage across devices. A temporary cel
      // export must neither inherit the scene lights nor recolor the next shot.
      if (id === 'court-ink' || id === (phone ? 'cel-anime' : 'ghibli')) {
        const scene = phone ? 'stage' : 'dancehall';
        await changeScene(scene);
        await p.evaluate(sample, {id, scene, art:'cel'});
        await waitScene(scene);
        await p.evaluate(sample, {id, scene});
        await waitScene(scene);
        await changeScene('none');
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS', phone ? 'phone' : 'desktop', 'Next 03 anime styles');
  } finally { await p.close(); }
}

const server = await serve(process.argv[2] || 'site', 0);
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined, args:process.platform === 'win32' ?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist'] :
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  for (const phone of [false,true]) await exercise(browser, 'http://127.0.0.1:'+server.address().port, phone);
} finally { await browser?.close(); server.close(); }
