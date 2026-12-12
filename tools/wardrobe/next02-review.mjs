// node tools/wardrobe/next02-review.mjs [output-directory] [--baseline] [--outfits] [--tissue]
// Real in-app renders. A failed model load or any camera / pose mismatch aborts the comparison.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { serve } from '../../tests/harness.mjs';

const args = process.argv.slice(2);
const baselineOnly = args.includes('--baseline');
const inspecting = !args.includes('--outfits');
const tissueOnly = args.includes('--tissue');
const labels = tissueOnly ? ['贴合关闭','贴合开启'] : ['Next 01','Next 02'];
const out = resolve(args.find(arg => !arg.startsWith('--')) || 'out/next02-review');
const save = (file, data) => writeFileSync(join(out, file), data);
const tank = { top: 'tank', bottom: 'shorts', footwear: 'none' };
const tee = { top: 'box-tee', bottom: 'barrel-pants', footwear: 'low-sneakers' };
const hug = { base: 'base-tpose', pose: {
  leftScapula: [0,-23,0], rightScapula: [0,23,0],
  leftUpperArm: [0,-113,-11], rightUpperArm: [0,113,11],
  leftForearm: [0,-32,0], rightForearm: [0,32,0],
  spineLower: [5,0,0], spineUpper: [9,0,0], torso: [10,0,0],
} };
const chair = { base: 'bboy-airchair-a' };
const bend = (n, twist = 0) => ({ base: 'base-tpose', pose: {
  leftThigh: [-n * .53,0,0], leftShin: [n,twist,0], rightThigh: [14,0,-9],
} });
const knee = ['leftShin', [1,0,.015], .301, [0,0,-.1]];
const biceps = [['leftUpperArm','leftForearm'], [.55,.28,1], .495, [0,-.018,.04]];
const air = [['head','pelvis','leftFoot'], [0,0,1], 1.285, [-.044,-.032,0]];
// World-space camera height in metres. Reuse the *exact* Next 01 camera on Next 02.
const tuck = { base:'base-tpose', pose:{ leftThigh:[-124,0,12], rightThigh:[-124,0,-12],
  leftShin:[142,0,0], rightShin:[142,0,0], torso:[12,0,0], spineLower:[8,0,0], spineUpper:[12,0,0] } };
const elbow = { base:'base-tpose', pose:{ leftForearm:[0,-150,0],rightForearm:[0,150,0] } };
const shoulders = { base:'base-tpose', pose:{leftUpperArm:[0,-8,66],rightUpperArm:[0,8,66]} };
const hand = {base:'bboy-handstand', hands:{left:'support',right:'support'}};
const shots = [
  ...(inspecting ? [
    ['upper','正面 · 肩胸与手臂',{base:'bboy-stand'},['pelvis',[0,0,1],.95,[0,.073,0],800,880]],
    ['back','背面 · 肩胛与腰背',{base:'bboy-stand'},['torso',[.1,.04,-1],.79,[0,-.096,0]]],
    ['stance','全身站姿',{base:'bboy-stand'},['pelvis',[.43,.09,1],1.96,[0,-.05,0],632,916]],
    ['side','侧面轮廓',{base:'bboy-stand'},['pelvis',[1,.06,.13],1.96,[0,-.05,0],632,916]],
    ['ribs','拱背屈髋 · 胸腰交界',tuck,['pelvis',[.97,.14,.36],.72,[0,.16,0]]],
    ['sit','坐姿 · 腰髋',{base:'base-sit'},['pelvis',[.45,.2,1],.68,[0,.025,.10]]],
    ['shoulder','抬臂 · 肩与腋窝',shoulders,['torso',[.45,.27,1],.5,[.08,.105,0]]],
    ['elbow','屈肘 150°',elbow,['leftForearm',[.05,1,.05],.32,[-.065,0,.04]]],
    ['palms','倒立 · 掌根与手指',hand,['leftHand',[1,.01,.1],.22,[.07,.017,0]]],
    ['foot','前脚掌弯折',{base:'base-tpose',pose:{leftToe:[-55,0,0], rightThigh:[20,0,-22]}},['leftFoot',[1,.14,.14],.265,[0,.0,.061]]],
  ] : []),
  ['k120', '屈膝 120°', bend(120), knee],
  ['k145', '屈膝 145°', bend(145), knee],
  ['k150', '屈膝 150° · 扭转 20°', bend(150,20), knee],
  ['rear', '膝窝斜后方 · 145°', bend(145), ['leftShin', [1,.12,-.64], .299, [0,0,-.095]]],
  ['hug', '环抱 · 上臂与胸侧', hug, biceps],
  ['front', '环抱 · 双臂正面', hug, ['torso', [.05,.44,1], .786, [0,.053,.125]]],
  ['chair', '单手支撑', chair, air],
  ['load', '单手支撑 · 上臂', chair, [['rightForearm','rightUpperArm'], [.33,.22,1], .44, [0,-.031,0]]],
  ...(!inspecting ? [['sleeve', '环抱 · 短袖', hug, biceps, tee],
  ['kit', '短袖、长裤和低帮鞋', { base:'bboy-stand' }, ['pelvis', [.49,.1,1], 1.96, [0,-.05,0], 632,916], tee],
  ['kitChair', '单手支撑 · 长裤', chair, air, tee]] : []),
].map(([id, label, pose, view, clothes = tank]) => ({ id, label, pose, view, clothes }));

async function capture(browser, origin, variant, reference) {
  const page = await browser.newPage({ viewport: { width: 1152, height: 840 } });
  const errors = [], images = {}, frames = {};
  page.on('pageerror', e => errors.push(e.message));
  try {
    const query = new URLSearchParams({ body: tissueOnly ? 'next2' : variant, clean:'1', anim:'base-tpose', armVolume:'0',
      topc:'cream', botc:'indigo', shoec:'vintage', ...tank });
    if (inspecting) query.set('inspect','1');
    if (tissueOnly && !reference) query.set('tissue','0');
    await page.goto(origin + '/?' + query);
    await page.waitForFunction(() => window.__poseStudio?.ready, null, { timeout:120000 });
    const model = await page.evaluate(inspecting => {
      const s = window.__poseStudio;
      if (!s.wardrobe || s.wardrobeError) throw new Error('Wardrobe or body load failed');
      if (s.wardrobe.inspecting !== inspecting || (inspecting && s.wardrobe.coverageStats.body.some(g=>g.culled)))
        throw new Error('Expected an unmasked body');
      return { file:s.wardrobe.catalog.body, tissue:s.tissue?.version ?? null, enabled:s.tissue?.enabled ?? false };
    }, inspecting);
    if (reference || tissueOnly) assert.deepEqual(model, { file:'body-next2.glb', tissue:2, enabled:!!reference }, 'Missing Next 02 body or tissue system');
    else assert.deepEqual(model, { file:'body-next.glb', tissue:null, enabled:false }, 'Missing Next 01 baseline');
    for (const shot of shots) {
      const { id, clothes } = shot;
      const { dataUrl, frame } = await page.evaluate(async ({ shot, camera }) => {
        const s = window.__poseStudio, T = s.mob.THREE;
        const { view, pose, clothes } = shot;
        const spec = Object.keys(clothes).every(k => s.wardrobe.selection[k] === clothes[k])
          ? pose : { ...pose, look:{ wardrobe:clothes } };
        const info = await s.agent.applySpec(spec);
        if (info.warnings?.length) throw new Error(info.warnings.join(', '));
        const [pivot, dir, height, shift, w=960, h=640] = view;
        if (!camera) {
          const refs = Array.isArray(pivot) ? pivot : [pivot];
          const target = new T.Vector3(...shift);
          for (const name of refs) target.addScaledVector(new T.Vector3(...s.wp(name)), 1 / refs.length);
          const pos = target.clone().addScaledVector(new T.Vector3(...dir).normalize(), height / (2 * Math.tan(Math.PI * 11 / 180)));
          camera = { p:pos.toArray(), t:target.toArray(), f:22, o:1 };
        }
        s.applyCamState(camera);
        const { dataUrl } = s.agent.render({ keepCam:true, w, h });
        const frame = { camera, actual:s.camState(), w,h, base:info.base, joints:info.joints,
          positions:s.mob.JOINTS.map(j=>s.wp(j.id)), hands:info.hands, look:info.look };
        return { dataUrl, frame };
      }, { shot, camera:reference?.frames[id].camera });
      assert.equal(frame.base, shot.pose.base);
      for (const key of Object.keys(clothes)) assert.equal(frame.look.wardrobe[key], clothes[key]);
      if (shot.pose.pose?.leftShin) assert.deepEqual(frame.joints.leftShin, shot.pose.pose.leftShin);
      if (reference) assert.deepEqual(frame, reference.frames[id], 'Mismatched pose, wardrobe or camera: ' + id);
      images[id] = dataUrl;
      frames[id] = frame;
      save(variant + '-' + id + '.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
    }
    assert.deepEqual(errors, []);
    save(variant + '.json', JSON.stringify({ model, frames }, null, 2));
    console.log(variant, model, shots.length, 'frames');
    return { images, frames };
  } finally {
    await page.close();
  }
}

const style = `
  *{box-sizing:border-box}body{margin:0;color:#1b2f35;background:#faf9f5;font:16px/1.5 "Microsoft YaHei UI",sans-serif}
  main{max-width:1240px;margin:auto;padding:30px 38px}header,footer{display:flex;justify-content:space-between;align-items:center;gap:12px}
  header{padding-bottom:17px;border-bottom:2px solid #24393c}b{color:#176659;letter-spacing:3px;font:700 13px/2 Arial;letter-spacing:3px}
  h1{font-size:30px;letter-spacing:-.7px;margin:0}p,footer{font-size:14px;color:#546464}footer{margin-top:16px}
  section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
  figure{position:relative;overflow:hidden;background:#f5eee5;border-radius:12px;margin:0}
  img{display:block;width:100%;height:auto}mark{color:#fafff9;background:#165f56;border-radius:7px;padding:5px 14px;font-size:14px}
  figcaption{position:absolute;left:12px;top:12px;color:#fff;background:#34454b;padding:5px 11px;border-radius:6px;font-size:13px;font-weight:bold}
  figure:nth-child(2n) figcaption{background:#166457}nav{display:flex;gap:6px;flex-wrap:wrap;margin:17px 0}
  button{background:white;color:inherit;border:1px solid #ccdad4;border-radius:8px;font:inherit;font-size:15px;cursor:pointer;padding:6px 14px}
  button[aria-pressed=true]{background:#165f56;border-color:#165f56;color:white}button:hover{border-color:#165f56}
  #reveal{display:none;max-width:960px;margin:auto}#reveal img:nth-child(2){position:absolute;inset:0;clip-path:inset(0 0 0 var(--x))}
  #reveal:after{position:absolute;inset:0 auto 0 var(--x);content:'';width:2px;background:#165f56;pointer-events:none}
  #reveal span{position:absolute;right:12px;top:12px;background:#165f56;color:white;padding:5px 12px;border-radius:6px;font-size:13px;font-weight:bold}
  #slider{display:none;width:100%;accent-color:#165f56;cursor:ew-resize;margin:10px auto}main.compare #reveal,main.compare #slider{display:block}
  main.compare section{display:none}main.tall #reveal,main.tall #slider{max-width:455px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px 22px}.grid section{gap:5px}.grid h2{font-size:17px;margin:13px 0 8px}
  .grid h2 em{font:600 14px Arial;color:#177062;margin-right:10px}.grid figcaption{font:700 12px Arial;top:8px;left:8px;padding:4px 8px}
  @media(max-width:780px){main{padding:16px}h1{font-size:22px}button{font-size:13px;padding:6px 9px}header button{white-space:nowrap}
    header,footer{flex-wrap:wrap}section{grid-template-columns:1fr;gap:9px}figcaption{top:7px;left:7px;font-size:12px}}
`;
const shell = (body, control) => `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Pose Studio · ${labels.join(' 与 ')}</title>
  <style>${style}</style><main><header><div><b>POSE STUDIO　/　NEXT 02</b><h1>${tissueOnly?'软组织贴合':'人体重建'} · 同姿势对照</h1></div>
  ${control}</header>${body}
  <footer>同一动作、同一镜头，${inspecting?'两侧均显示完整素体':'服装采用各版本对应款式'}。${tissueOnly?'两侧均为 Next 02，关闭贴合时仍保留骨骼和基础屈伸形态。':'两版均关闭旧版手臂推开功能。'}</footer></main></html>`;

async function publish(browser, before, after) {
  const frame = (id, label) => [before, after].map((group, i) =>
    `<figure><img src="${group[id]}" alt="${label}"><figcaption>${labels[i]}</figcaption></figure>`).join('');
  const cards = (inspecting ? (tissueOnly ? ['hug','k150','elbow','palms','ribs','load'] : ['upper','stance','ribs','k150','hug','palms']) : ['k145', 'k150', 'hug', 'load', 'sleeve', 'kitChair']).map((id, i) => {
    const { label } = shots.find(s => s.id === id);
    return `<article><h2><em>0${i+1}</em>${label}</h2><section>${frame(id,label)}</section></article>`;
  });
  const gallery = shots.map(({ id,label }) => ({ id, label, a:before[id], b:after[id] }));
  const body = `<nav>${shots.map(s => '<button>' + s.label + '</button>').join('')}</nav>
    <section><figure><img alt="${labels[0]}"><figcaption>${labels[0]}</figcaption></figure>
      <figure><img alt="${labels[1]}"><figcaption>${labels[1]}</figcaption></figure></section>
    <figure id="reveal"><img alt="${labels[0]}"><img alt="${labels[1]}"><figcaption>${labels[0]}</figcaption><span>${labels[1]}</span></figure>
    <input type="range" value="50" id="slider" aria-label="左右移动对比线">
    <p>使用 ← → 切换动作。进入叠图模式后，可拖动滑块检查局部轮廓。</p>
    <script>
    const gallery=${JSON.stringify(gallery)}, main=document.querySelector('main'), buttons=[...document.querySelectorAll('nav button')];
    const toggle=document.querySelector('header button'), slider=document.getElementById('slider');
    let active=0;
    function show(i) {
      active=(i+gallery.length)%gallery.length;
      const current=gallery[active];
      document.querySelectorAll('img').forEach((image,j)=>image.src=(j%2 ? current.b : current.a));
      buttons.forEach((btn,j)=>btn.setAttribute('aria-pressed',String(j===active)));
      main.classList.toggle('tall',['kit','stance','side','upper'].includes(current.id));
    }
    slider.oninput=()=>main.style.setProperty('--x',slider.value+'%');
    toggle.onclick=()=>{toggle.textContent=main.classList.toggle('compare')?'并排对照':'叠图对照'};
    buttons.forEach((btn,i)=>btn.onclick=()=>show(i));
    document.addEventListener('keydown',e=>{
      if(e.target===slider)return;
      if(e.key==='ArrowLeft')show(active-1);
      if(e.key==='ArrowRight')show(active+1);
    });
    show(${tissueOnly ? shots.findIndex(s=>s.id==='hug') : 0});slider.oninput();
    </script>`;
  save('comparison.html', shell(body,'<button>叠图对照</button>'));
  save('sheet.html', shell('<div class="grid">' + cards.join('') + '</div>','<mark>'+labels.join('　/　')+'</mark>'));
  const page = await browser.newPage({ viewport:{width:1240,height:720}, deviceScaleFactor:1.5 });
  for (const file of ['sheet.html','comparison.html']) {
    await page.goto(pathToFileURL(join(out,file)).href);
    await page.evaluate(async () => {
      const check = () => Promise.all([...document.images].map(el => el.decode()));
      await check();
      for (const button of document.querySelectorAll('nav button')) { button.click(); await check(); }
      const toggle = document.querySelector('header button');
      if (toggle) { toggle.click(); if (!document.getElementById('reveal').offsetWidth) throw new Error('Comparison overlay hidden'); }
    });
    if (file==='sheet.html') await page.screenshot({ path:join(out,'comparison.png'), fullPage:true });
  }
  await page.close();
  console.log('Saved', join(out,'comparison.html'), join(out,'comparison.png'));
}

async function main() {
  mkdirSync(out, { recursive:true });
  const server = await serve('site', 0);
  let browser;
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ headless:true,
      ...(process.env.CHROMIUM_PATH && { executablePath:process.env.CHROMIUM_PATH }),
      args:process.platform === 'win32'
        ? ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']
        : ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader'] });
    const before = await capture(browser, origin, tissueOnly ? 'off' : 'next');
    if (baselineOnly) return;
    const after = await capture(browser, origin, 'next2', before);
    await publish(browser, before.images, after.images);
  } finally {
    await browser?.close();
    server.close();
  }
}

await main();
