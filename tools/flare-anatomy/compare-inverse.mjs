/** Same WebGL context, view, pose, palette and light for both sides. */
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.env.FLARE_ATLAS_OUT || 'out/flare-inverse');
const data=path=>JSON.parse(readFileSync(path,'utf8').split('const data=')[1].split(';')[0]);
const html=root+'/Flare-Inverse.html';
const baseline=data('out/flare-heat/Flare-Heat.html'),now=data(html);
assert.deepEqual(now.frames,baseline.frames);
assert.deepEqual(now.heat.curve,baseline.heat.curve);
assert.deepEqual(now.heat.palette,baseline.heat.palette);
const {curve,flags}=now.heat.estimate;
assert.equal(curve.length,162);
for(const [i,row] of curve.entries()){
  assert.equal(row.length,35);
  assert(row.every((v,j)=>v>=0&&v<=1&&Math.abs(v-curve[(i+1)%162][j])<.18));
}
assert(flags.every((v,i)=>!!(v&4)===now.frames[i].lock.every(Boolean)));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']});
try{
const page=await browser.newPage({viewport:{width:1600,height:900}});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,500))});
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto(pathToFileURL(html).href);
await page.waitForFunction(()=>window.atlas?.data.heat.estimate);
assert.equal(await page.textContent('#method .on'),'逆动力学估算');
await page.click('#method button:nth-child(2)');
assert.equal(await page.textContent('#frame'),'F 041');
assert((await page.textContent('#warning')).includes('人工'));
await page.click('#method button:first-child');
await page.click('#next');
assert.equal(await page.textContent('#frame'),'F 042');
await page.click('#prev');
await page.mouse.move(0,0);
await page.screenshot({path:root+'/interactive.jpg',quality:95});
await page.setViewportSize({width:390,height:844});
await page.click('#method button:nth-child(2)');
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.click('#method button:first-child');
await page.setViewportSize({width:1600,height:900});
await page.addStyleTag({content:'#stage{width:960px!important;height:744px!important}'});
await page.waitForFunction(()=>document.querySelector('#scene').width===960);
await page.evaluate(()=>{
  const el=id=>document.getElementById(id);
  const {heat}=atlas.data;
  const out=document.createElement('canvas');
  out.width=1920; out.height=1080;
  const g=out.getContext('2d',{alpha:false});
  const label=(v,x,y,size,colour,align='left',bold=500,font='Microsoft YaHei')=>{
    g.textAlign=align;g.fillStyle=colour;g.font=bold+' '+size+'px "'+font+'",sans-serif';g.fillText(v,x,y);
  };
  const text='#eaf7ff',aqua='#74e4ce',dim='#acc8d4',amber='#ffc076';
  const rect=(x,y,w,h,col,r=0)=>{g.fillStyle=col;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()};
  const scale=g.createLinearGradient(87,0,307,0);
  heat.palette.forEach((c,i)=>scale.addColorStop(i/(heat.palette.length-1),c));
  const cols=heat.palette.map(h=>h.slice(1).match(/../g).map(x=>parseInt(x,16)));
  function paint(v){
    const t=v*(cols.length-1),i=Math.min(cols.length-2,Math.floor(t));
    return 'rgb('+cols[i].map((x,k)=>Math.round(x+(cols[i+1][k]-x)*(t-i))).join(',')+')';
  }
  window.pair=(f,pass)=>{
    const flag=heat.estimate.flags[f];
    const yaw=pass===1?Math.PI:0;
    atlas.show(f,1,0,yaw,.15,1.04);
    rect(0,0,1920,1080,'#081825');
    const first=el('method').firstElementChild.classList.contains('on')?1:0;
    for(const id of [first,1-first]){
      if(id!==first)el('method').children[1-id].click();
      const x=id*960;
      const sky=g.createRadialGradient(x+480,443,50,x+480,443,566);
      sky.addColorStop(0,'#17394b');sky.addColorStop(1,'#081825');
      rect(x,95,960,744,sky);
      g.drawImage(el('scene'),x,95);
      g.drawImage(el('overlay'),x,95);
      const colour=id?aqua:dim;
      const start=x+(id?332:344);
      rect(start,29,42,42,id?'#174c48':'#243b4a',8);
      label(id?'B':'A',start+21,59,26,colour,'center',700,'Consolas');
      label(id?'逆动力学估算':'人工编排',start+62,63,34,text,'left',650);
      const track=(id?heat.estimate:heat).curve[f];
      rect(x+44,839,872,1,'#31505f');
      [2,5,8,9].forEach((index,k)=>{
        const cx=x+155+k*215;
        label(heat.regions[index][1],cx,884,23,text,'center');
        label('左',cx-83,920,17,dim,'center');
        label('右',cx+83,920,17,dim,'center');
        for(let s=0;s<2;s++){
          const v=track[index+1+s*heat.regions.length],w=64*v;
          rect(cx+(s?3:-67),906,64,13,'#203d4e',3);
          rect(cx+(s?3:-3-w),906,w,13,paint(v),3);
        }
      });
    }
    rect(959,101,2,831,'#244354');
    label('FLARE',960,45,27,text,'center',700,'Arial');
    label('F '+String(f).padStart(3,'0'),960,78,24,aqua,'center',600,'Consolas');
    label((pass===1?'背面':'正面')+'　'+(pass===2?'原速':'¼ 速')+'　 /　 '+el('support').textContent,55,147,22,dim);
    if(flag)label(flag&1?'平衡误差较大':flag&2?'对滤波敏感':'双掌分力为估算',1864,147,21,amber,'right');
    const u=1820/162;
    for(let j=0;j<162;j++){
      const code=heat.estimate.flags[j];
      rect(50+u*j,956,u+.5,7,code&3?'#d49a52':code&4?'#668aac':'#305163');
    }
    g.beginPath();g.arc(50+(f+.5)*u,959,9,0,Math.PI*2);g.fillStyle='#ebfffd';g.fill();
    label('低',51,1010,20,dim);
    rect(87,997,220,10,scale,4);
    label('高',322,1010,20,dim);
    label('仅看同一肌群的相对变化  ·  非实测肌电',379,1011,21,text);
    label('金色段  平衡误差较大',1540,1011,20,amber,'right');
    label('蓝色段  双掌分力为估算',1869,1011,20,'#96badf','right');
    label('BodyParts3D © The Database Center for Life Science   ·   CC BY 4.0   /   Human Atlas   ·   模型配准、绑定与着色改编',51,1053,16,'#8ca8b7');
    label('POSE STUDIO   /   NEXT 04',1870,1053,18,dim,'right',500,'Consolas');
    return out.toDataURL('image/jpeg',.96).split(',')[1];
  };
});
const snap=async(f,p,name)=>{
  const buf=await page.evaluate(([f,p])=>window.pair(f,p),[f,p]);
  writeFileSync(root+'/'+name+'.jpg',Buffer.from(buf,'base64'));
  if(errors.length)throw Error(errors[0]);
};
for(const f of [0,41,73,82,99,121,132])await snap(f,0,'compare'+f);
await snap(41,1,'back');
if(process.argv.includes('--movie')){
  mkdirSync(root+'/film',{recursive:true});
  let i=0;
  for(const p of [0,1,2]){
    for(let n=0;n<(p===2?81:162);n++)await snap(p===2?(4*n)%162:n,p,'film/'+String(i++).padStart(4,'0'));
  }
  const out=root+'/Flare-Inverse-vs-Manual.mp4';
  const info=JSON.parse(readFileSync(root+'/sources.json','utf8'));
  execFileSync('ffmpeg',['-v','error','-y','-framerate','30','-i',root+'/film/%04d.jpg','-frames:v',String(i),'-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart','-metadata','comment='+info.attribution+' Next 04. Authored versus inverse dynamics illustration, not EMG.',out]);
  execFileSync('ffmpeg',['-v','error','-xerror','-i',out,'-f','null','-']);
}
console.log('Identical poses & authored baseline, toggle and render checks OK');
}finally{await browser.close()}
