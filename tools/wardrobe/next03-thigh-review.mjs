// node tools/wardrobe/next03-thigh-review.mjs [out/thigh-render] [--baseline|--preview]
// Use the studio renderer on both sides, with hipSolver=legacy on the left.
// Optional POSE_BASELINE_GLB replaces only the old page's Next 03 asset.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../../tests/harness.mjs';

const args = process.argv.slice(2);
const out = resolve(args.find(s=>!s.startsWith('--')) || 'out/thigh-render');
mkdirSync(out,{recursive:true});
const save = (name,data)=>writeFileSync(join(out,name),data);
const hash = data=>createHash('sha256').update(data).digest('hex');
const versions = () => Object.fromEntries(['model/wardrobe/body-next3.glb','app.js','jointfix.js','toon-r6.js',
  ...readdirSync('site').filter(name=>/^tissue(-.*)?\.js$/.test(name))
].map(path=>[path,hash(readFileSync(join('site',path)))]));
const files = versions(), modelSHA256 = files['model/wardrobe/body-next3.glb'];
const original = process.env.POSE_BASELINE_GLB ? readFileSync(process.env.POSE_BASELINE_GLB) : null;
const baselineSHA256 = original ? hash(original) : modelSHA256;
const changedBody = baselineSHA256 !== modelSHA256;
const angles = [0,15,30,45,60,75,90,100];
const views = {
  front:{name:'正面', dir:[0,0,1], shift:[.012,-.054,0], wideShift:[0,-.213,0]},
  side:{name:'左侧', dir:[1,0,0], shift:[0,-.054,.064], wideShift:[0,-.213,.145]},
  oblique:{name:'左前侧', dir:[.76,.025,1], shift:[.05,-.054,.046], wideShift:[.024,-.213,.073]},
};
const poses = [
  ...[0,90,-90].map(n=>({id:'front-'+(n===0?'0':n>0?'plus':'minus'),view:'front',n,angles:[0,n,0]})),
  ...angles.flatMap(n=>['side','oblique'].map(view=>({id:view+'-'+n,view,n,angles:[-n,0,0]})))
];
// A fixed wide frame keeps the hip and knee in view throughout a raise.
const shots = [false,true].flatMap(wide=>poses.map(s=>({...s,wide,id:(wide?'wide-':'')+s.id})));
const size={w:864,h:720};

async function capture(browser,origin,legacy,reference) {
  const part=legacy?'before':'after', frames={}, cameras={}, errors=[];
  const p=await browser.newPage({viewport:{width:1152,height:840}});
  p.on('pageerror',e=>errors.push(e.message));
  const query='?body=next3&'+(legacy?'hipSolver=legacy&':'')+'inspect=1&clean=1&anim=base-tpose';
  try {
    const bodyURL = origin+'/model/wardrobe/body-next3.glb';
    if (legacy && original) {
      await p.route(bodyURL,route=>route.fulfill({body:original,contentType:'model/gltf-binary'}));
    }
    const expectedSHA256=legacy ? baselineSHA256 : modelSHA256;
    const request=p.waitForResponse(bodyURL);
    await p.goto(origin+'/'+query);
    assert.equal(hash(await (await request).body()),expectedSHA256,'Browser received an unexpected body');
    await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await p.evaluate(legacy=>{
      const s=window.__poseStudio;
      if (s.wardrobe?.catalog.body!=='body-next3.glb' || !s.wardrobe.inspecting ||
          s.tissue?.version!==3 || !s.tissue.enabled || s.wardrobe.coverageStats.body.some(g=>g.culled)) {
        throw Error('Expected Next 03 with active tissue and visible full skin');
      }
      for (const key of ['twist','thighs']) {
        if (Object.hasOwn(s.tissue.report,key)===legacy) throw Error('Wrong hip solver for '+key);
      }
      s.mob.pause();
      s.mob.renderer.setAnimationLoop(null);
    },legacy);
    for (const shot of shots) {
      const {id,view}=shot, file=part+'-'+id+'.png', station=view+shot.wide;
      const {dataUrl,frame}=await p.evaluate(async ({shot,view,cam,size})=>{
        const s=window.__poseStudio, T=s.mob.THREE;
        const info=await s.agent.applySpec({base:'base-tpose',rom:{on:false},pose:{leftThigh:shot.angles}});
        if (info.warnings?.length || info.base!=='base-tpose') throw Error('Failed to apply T-pose');
        if (!cam) {
          const shift=shot.wide ? view.wideShift : view.shift, height=shot.wide ? .845 : .47;
          const target=new T.Vector3(...s.wp('pelvis')).add(new T.Vector3(...shift));
          const pos=target.clone().addScaledVector(new T.Vector3(...view.dir).normalize(),height/(2*Math.tan(11*Math.PI/180)));
          cam={p:pos.toArray(),t:target.toArray(),o:1,f:22};
        }
        s.applyCamState(cam);
        const {dataUrl}=s.agent.render({keepCam:true,...size});
        const joints=s.mob.JOINTS.map(j=>{
          const actual=s.bones[j.id].quaternion;
          const expected=new T.Quaternion();
          if (j.id==='leftThigh') expected.setFromEuler(new T.Euler(...shot.angles.map(a=>a*Math.PI/180),'XYZ'));
          if (expected.angleTo(actual)>1e-6) throw Error(j.id+' angle changed in '+shot.id);
          return [j.id,actual.toArray(),s.wp(j.id)];
        });
        return {dataUrl,frame:{camera:cam,actual:s.camState(),joints,code:s.exportCode()}};
      },{shot,view:views[view],cam:reference?.frames[id].camera||cameras[station],size});
      if (reference) assert.deepEqual(frame,reference.frames[id],id+' changed the camera, joint angle or position');
      cameras[station]=frame.camera;
      frames[id]=frame;
      save(file,Buffer.from(dataUrl.split(',')[1],'base64'));
      console.log(file,shot.angles);
    }
    // Replay one embedded link per solver in the actual studio. PS1 rounds
    // to four decimal places, so allow only that serialization tolerance.
    const sample=legacy?'front-minus':'side-90';
    await p.goto(origin+'/'+query+'#p='+encodeURIComponent(frames[sample].code));
    await p.reload();
    await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    const restored=await p.evaluate(()=>{
      const s=window.__poseStudio;
      return [s.camState(),s.bones.leftThigh.quaternion.toArray(),s.wardrobe.inspecting];
    });
    const expected=frames[sample].joints.find(j=>j[0]==='leftThigh')[1];
    assert.ok(restored[1].every((v,i)=>Math.abs(v-expected[i])<.0001), 'PS1 changed the thigh angle');
    assert.deepEqual(restored[0],frames[sample].actual);
    assert.ok(restored[2]);
    assert.deepEqual(errors,[]);
    save(part+'.json',JSON.stringify({modelSHA256:expectedSHA256,query,frames},null,2));
    return {frames,query};
  } finally { await p.close(); }
}

function show({shots,images,links}){
  const $=selector=>document.querySelector(selector);
  let view='side', bend=90, twist=90, split=false, wide=true;
  const angles=$('#angles'), pair=$('#pair'), range=$('#split');
  function refresh(){
    const n=view==='front'?twist:bend;
    const candidates=shots.filter(r=>r.view===view&&r.wide===wide);
    const row=candidates.find(r=>r.n===n);
    const label=n===0?'站立 0°':view==='front'?'大腿轴转 '+(n>0?'+':'−')+'90°':'屈髋 '+n+'°';
    for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(view===b.dataset.view));
    for(const b of document.querySelectorAll('[data-shot]'))b.setAttribute('aria-pressed',String((b.dataset.shot==='wide')===wide));
    const choices=candidates.map(r=>r.n);
    angles.replaceChildren(...choices.map(a=>{
      const b=document.createElement('button');
      b.textContent=(view==='front'&&a>0?'+':'')+String(a).replace('-','−')+'°';
      b.setAttribute('aria-pressed',String(n===a));
      b.onclick=()=>{if(view==='front')twist=a;else bend=a;refresh();};
      return b;
    }));
    $('#note').textContent=view==='front'?'正面看 T 字站姿，人物左腿在画面右边。仅调整大腿 Y 轴。':'左腿直膝前抬。仅调整大腿 X 轴，Y 轴和 Z 轴保持 0°。';
    for(const type of ['before','after']){
      const item=$('#'+type);
      item.src=images[type][row.id];
      item.alt=label+' · '+(type==='before'?'调整前':'调整后');
      const anchor=$('#to-'+type);
      if (links[type][row.id]) anchor.href=links[type][row.id];
      else {
        anchor.href=item.src;
        anchor.download='next03-before-'+row.id+'.png';
      }
    }
    $('#current').textContent=label;
    pair.classList.toggle('split',split);
    $('#mode').setAttribute('aria-pressed',String(split));
    $('#mode').textContent=split?'并排对比':'拖动对比';
    range.hidden=!split;
    $('#hint').textContent=split?'拖动竖线可查看同一位置的变化。':'用左右方向键逐档切换角度。';
  }
  function step(d){
    const items=Array.from(angles.children),i=items.findIndex(b=>b.getAttribute('aria-pressed')==='true');
    items[(i+d+items.length)%items.length].click();
  }
  document.addEventListener('keydown',e=>{
    if(e.target===range)return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();step(e.key==='ArrowRight'?1:-1);
    }
  });
  for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{
    if ((view==='front'?twist:bend)===0) twist=bend=0;
    view=b.dataset.view;
    refresh();
  };
  for(const b of document.querySelectorAll('[data-shot]'))b.onclick=()=>{wide=b.dataset.shot==='wide';refresh();};
  $('#mode').onclick=()=>{split=!split;refresh();};
  range.oninput=()=>pair.style.setProperty('--cut',range.value+'%');
  refresh();
}

const css=`
*{box-sizing:border-box}body{margin:0;background:#faf9f6;color:#1c3340;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif}
main{max-width:1192px;margin:auto;padding:24px}header,nav,.caps,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header,.caps,footer{justify-content:space-between}h1{font-size:27px;line-height:1.4;margin:0}
small{font-size:13px;letter-spacing:2px;color:#21655e;font-weight:700}nav{margin-top:12px}
button{font:inherit;color:#223f49;background:white;border:1px solid #d4dad7;border-radius:9px;padding:5px 15px;cursor:pointer}
button[aria-pressed=true]{background:#165850;border-color:#165850;color:#fff}#mode{margin-left:auto}
p{color:#51646c;margin:12px 0;font-size:15px}.caps{font-size:19px;font-weight:650;margin:0 3px 8px}
.caps span:last-child,.after{color:#126358}#current{text-align:center;font-size:16px;color:#52686b;font-weight:500}
#pair{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:14px;overflow:hidden;border-radius:12px;background:#faf9f6}
img{display:block;width:100%;min-width:0;border-radius:10px}
#pair.split{display:block;max-width:864px;margin:auto;--cut:50%;isolation:isolate}
.split #after{position:absolute;inset:0;clip-path:inset(0 0 0 var(--cut))}
.split:after{content:'↔';position:absolute;top:85%;left:var(--cut);width:32px;line-height:32px;text-align:center;color:white;background:#116359;font-weight:700;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}
.split:before{content:'';position:absolute;top:0;bottom:0;left:var(--cut);width:2px;background:#116359;z-index:1;pointer-events:none}
#split{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;touch-action:pan-y}
.split:focus-within{outline:2px solid #165850}
footer{margin-top:12px;font-size:14px;color:#53666e}a{color:#186c67;text-decoration:none}
@media(max-width:680px){main{padding:13px}h1{font-size:21px}small{font-size:11px}button{padding:5px 10px;font-size:14px}nav{gap:6px}
#mode{margin-left:0}#angles{display:grid;grid-template-columns:repeat(4,1fr)}#pair{gap:5px}p{font-size:14px}.caps{font-size:16px}#hint{order:3;width:100%}}
`;

function documentPage(data) {
  const leftLink=changedBody ? '<a id="to-before">保存原版大图 ↓</a>' :
    '<a id="to-before" target="_blank" rel="noopener noreferrer">在本机打开原版姿势 ↗</a>';
  const note=changedBody ? '新版大腿保留从髋到膝的收细，减轻肌肉分界处的起伏。选 0° 看静态轮廓，再切到 45° 和 90° 看抬腿时的厚度。' : '两版使用相同底模，仅切换髋部形变。';
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>大腿轮廓与髋部形变对照 · Next 03</title><style>${css}</style><main>
<header><h1>大腿轮廓与髋部形变</h1><small>POSE STUDIO　/　NEXT 03</small></header>
<nav aria-label="动作与机位"><button data-view="front">正面轴转</button><button data-view="side">侧面抬腿</button>
<button data-view="oblique">斜前抬腿</button>
<button data-shot="close">髋部近景</button><button data-shot="wide">完整大腿</button><button id="mode">拖动对比</button></nav>
<nav id="angles" aria-label="角度"></nav><p id="note"></p>
<div class="caps"><span>调整前</span><span id="current" aria-live="polite"></span><span>调整后</span></div>
<div id="pair"><img id="before"><img id="after"><input id="split" aria-label="新旧分界" type="range" min="0" max="100" value="50" hidden></div>
<footer>${leftLink}<span id="hint"></span>
<a id="to-after" target="_blank" rel="noopener noreferrer">在本机打开新版姿势 ↗</a></footer>
<p>${note}姿势、镜头和光照保持一致。为检查极限角度，已关闭关节限位。本页可离线查看，打开姿势需要本机站点运行在 8989 端口。</p></main>
<script>(${show.toString()})(${JSON.stringify(data).replace(/</g,'\\u003c')})</script></html>`;
}

async function publish(browser,before,after) {
  const images={before:{},after:{}}, links={before:{},after:{}};
  for (const {id} of shots) {
    for (const type of ['before','after']){
      images[type][id]='data:image/png;base64,'+readFileSync(join(out,type+'-'+id+'.png')).toString('base64');
      // Never advertise a link to an archived body the live website cannot serve.
      if (type==='before' && changedBody) continue;
      const query=type==='before'?before.query:after.query;
      links[type][id]='http://127.0.0.1:8989/'+query+'#p='+encodeURIComponent(before.frames[id].code);
    }
  }
  const changed=shots.filter(({id})=>images.before[id]!==images.after[id]).map(r=>r.id);
  console.log(changed.length,'of',shots.length,'images changed',changed);
  if (!args.includes('--preview')) {
    assert.ok(['front-plus','front-minus'].every(id=>changed.includes(id)), 'Missing change in one twist direction');
    assert.ok(changed.some(id=>id.startsWith('side-')), 'No visible change in hip flexion');
    if (!changedBody) assert.ok(!changed.some(id=>id.endsWith('-0')), 'Neutral pose changed');
  }
  save('manifest.json',JSON.stringify({baselineSHA256,modelSHA256,sha256:files,size,shots,changed},null,2));
  save('index.html',documentPage({images,links,shots}));
  const page=await browser.newPage({viewport:{width:1200,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(pathToFileURL(join(out,'index.html')).href);
    for (const wide of [false,true]) for (const view of ['front','side','oblique']) {
      await page.click(wide?'[data-shot="wide"]':'[data-shot="close"]');
      await page.click('[data-view="'+view+'"]');
      const buttons=page.locator('#angles button');
      assert.equal(await buttons.count(),view==='front'?3:8);
      for (let i=0;i<await buttons.count();i++) {
        await buttons.nth(i).click();
        const id=shots.filter(r=>r.view===view&&r.wide===wide)[i].id;
        if (changedBody) {
          assert.ok(await page.evaluate(()=>document.querySelector('#to-before').href===document.querySelector('#before').src));
          assert.equal(await page.locator('#to-before').getAttribute('download'),'next03-before-'+id+'.png');
        } else assert.equal(await page.locator('#to-before').getAttribute('href'),links.before[id]);
        assert.equal(await page.locator('#to-after').getAttribute('href'),links.after[id]);
        const dims=await page.evaluate(()=>Promise.all([...document.images].map(async img=>{
          await img.decode();return [img.naturalWidth,img.naturalHeight];
        })));
        assert.deepEqual(dims,[[size.w,size.h],[size.w,size.h]]);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.click('#mode');
    await page.focus('#split');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#pair')).getPropertyValue('--cut').trim()),'51%');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
  const boards=[
    ['compare','左髋与大腿根',['front-plus','side-90']],
    ['profile','大腿轮廓 · 站立与抬腿',['wide-side-0','wide-side-90']],
    ['twist','左大腿轴转',['front-plus','front-minus']],
    ['flexion','左腿前抬',['side-90','oblique-75']],
    ['standing','站立时的髋膝轮廓',['wide-front-0','wide-side-0','wide-oblique-0']],
    ['thigh','抬腿时的髋膝轮廓',['wide-side-45','wide-oblique-45','wide-side-90','wide-oblique-90']],
  ];
  const print=await browser.newPage({viewport:{width:1160,height:1200}});
  try {
    for(const [file,title,ids] of boards){
      const rows=ids.map(id=>{
        const shot=shots.find(r=>r.id===id);
        const label=views[shot.view].name+' · '+(shot.n===0?'站立':shot.view==='front'?'Y 轴 '+(shot.n>0?'+':'−')+'90°':'屈髋 '+shot.n+'°');
        return `<section><b>${label}</b><img src="${images.before[id]}"><img src="${images.after[id]}"></section>`;
      });
      await print.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>${css}
        main{padding:24px 28px 28px}header{margin-bottom:12px}section,.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;position:relative}
        section+section{margin-top:12px}section b{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:#fdfcf9;box-shadow:0 1px 6px #0001;border-radius:8px;padding:6px 14px;color:#203b46;font-size:17px}
        .cols{text-align:center;font-size:20px;margin-bottom:8px}h1{font-size:28px}
      </style><main><header><h1>${title}</h1><small>POSE STUDIO　/　NEXT 03</small></header>
      <div class="cols"><b>调整前</b><b class="after">调整后</b></div>${rows.join('')}</main></html>`);
      await print.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
      await print.locator('main').screenshot({path:join(out,file+'.png')});
    }
  } finally { await print.close(); }
}

const server=await serve('site',0);
let b;
try {
  const origin='http://127.0.0.1:'+server.address().port;
  b=await chromium.launch({args:process.platform==='win32'?
    ['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']:
    ['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const before=await capture(b,origin,true);
  if(!args.includes('--baseline')) {
    const after=await capture(b,origin,false,before);
    assert.deepEqual(versions(),files,'Studio files changed between captures');
    await publish(b,before,after);
  }
} finally {
  await b?.close();
  server.close();
}
