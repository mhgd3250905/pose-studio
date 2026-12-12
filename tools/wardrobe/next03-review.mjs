// node tools/wardrobe/next03-review.mjs out/next03/hip
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const dir=resolve(process.argv[2]||'out/next03/hip');
const info=JSON.parse(fs.readFileSync(join(dir,'hip.json'),'utf8'));
const make=(fn,unit)=>info.map(d=>fn(d).toFixed(1)).join(' → ')+' '+unit;
const poses=[
  ['tuck','深屈髋','从大腿上缘看向腹部，检查折缝和臀部下缘。'],
  ['rest','静立','沿腰侧往下看，检查臀腿连接处的横折。'],
  ['open','双腿外展','左右各外展 65°，检查髋外侧的凹槽。'],
  ['up','单腿高抬','左大腿屈髋 106°，检查两侧的形变。']
];
const views=[['oblique','后斜侧'],['side','正侧'],['back','背面'],['front','正面']];
const images={};
for(const data of info)for(const id of Object.keys(data.links)){
  const key='v'+data.version+'-'+id;
  images[key]='data:image/png;base64,'+fs.readFileSync(join(dir,key+'.png')).toString('base64');
}
function show({poses,views,info,images}) {
  const $=s=>document.querySelector(s);
  let pose=0,view=0;
  function controls(selector,items,chosen,change) {
    const root=$(selector);
    root.replaceChildren();
    items.forEach(([,name],i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent=name;
      b.setAttribute('aria-pressed',String(i===chosen));
      b.onclick=()=>{change(i);draw();};
      root.append(b);
    });
  }
  function draw(){
    const [key,name,note]=poses[pose], id=key+'-'+views[view][0];
    controls('#poses',poses,pose,i=>{pose=i;view=i===2?2:0;});
    controls('#views',views,view,i=>{view=i;});
    $('#note').textContent=note;
    for(const {version:v,links} of info){
      const item=$('#v'+v);
      item.querySelector('img').src=images['v'+v+'-'+id];
      item.querySelector('img').alt=name+' · '+views[view][1]+' · Next 0'+v;
      item.querySelector('a').href='http://127.0.0.1:8989/?body=next'+v+'&inspect=1&clean=1&anim=base-tpose'+links[id];
    }
  }
  draw();
}

const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>Pose Studio · 髋臀与大腿根</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;background:#fafaf7;color:#172e39;font:16px/1.6 system-ui,'Microsoft YaHei',sans-serif}
main{max-width:1100px;margin:auto;padding:20px}header,nav,figcaption{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
header,figcaption{justify-content:space-between}h1{font-size:26px;margin:0}small{letter-spacing:2px;font-weight:700;color:#197166}
header{margin-bottom:14px}button{cursor:pointer;border:1px solid #d7dfda;border-radius:8px;color:#2d4750;background:white;padding:6px 14px;font:inherit}
button[aria-pressed=true]{background:#174f4f;color:white;border-color:#174f4f}nav+nav{margin-top:8px}
section,footer{display:grid;grid-template-columns:1fr 1fr;gap:14px}footer{grid-template-columns:repeat(3,1fr);margin-top:20px}
figure{margin:0;min-width:0}figcaption{margin:0 0 8px;font-weight:650;font-size:19px}a{color:#186c67;font-size:14px;text-decoration:none}
img{display:block;width:100%;border-radius:12px}p{color:#50646d;margin:12px 0}b{color:#0b6b60;display:block;font-size:22px}
footer div{padding-top:10px;border-top:1px solid #b8cdcf}footer+p{font-size:14px}.print a{display:none}
@media(max-width:680px){main{padding:12px}footer{grid-template-columns:1fr}section{gap:6px}button{font-size:14px;padding:5px 9px}a{font-size:13px}}
</style><main><header><h1>髋臀与大腿根</h1><small>POSE STUDIO　/　NEXT 03</small></header>
<nav id="poses"></nav><nav id="views"></nav><p id="note"></p><section>
${info.map(({version:v})=>`<figure id="v${v}"><figcaption>Next 0${v}　${v===2?'调整前':'调整后'}<a target="_blank" rel="noopener noreferrer">在本机打开这个姿势 ↗</a></figcaption><img width="580" style="height:auto" alt=""></figure>`).join('')}
</section><footer>
<div>深屈髋 · 腹腿间隙<b>${make(d=>d.poses.tuck.gaps[3].gap,'mm')}</b></div>
<div>深屈髋 · 大腿前后厚度<b>${make(d=>d.poses.tuck.sections[1].depth,'mm')}</b></div>
<div>静立 · 臀后外侧凹陷<b>${make(d=>d.dip,'mm')}</b></div></footer>
<p>数值固定对应标注的动作。间隙沿骨盆前后方向在左侧取样，厚度取距左髋关节 110 mm 的模型截面。凹陷取后斜侧轮廓相对上下两点连线的距离。角度、相机与照明在两版间保持一致。打开本机编辑器后，按 X 可隐藏关节点。</p></main>
<script>(${show.toString()})(${JSON.stringify({poses,views,info,images}).replace(/</g,'\\u003c')})</script></html>`;
fs.writeFileSync(join(dir,'index.html'),html);
const b=await chromium.launch();
try {
  const page=await b.newPage({viewport:{width:1080,height:970}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(join(dir,'index.html')).href);
  await page.evaluate(()=>document.body.classList.add('print'));
  for(const [k,[name]] of poses.entries()) {
    await page.locator('#poses button').nth(k).click();
    await page.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())));
    await page.locator('section').screenshot({path:join(dir,name+'.png')});
    for(const [i] of views.entries()) {
      await page.locator('#views button').nth(i).click();
      await page.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())));
      assert.ok((await page.locator('#v3 a').getAttribute('href')).includes('#p=PS1.'));
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await b.close();
}
