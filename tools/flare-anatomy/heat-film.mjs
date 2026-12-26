import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.env.FLARE_ATLAS_OUT || 'out/flare-heat');
const info=JSON.parse(readFileSync(root+'/sources.json','utf8'));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']});
try{
const page=await browser.newPage({viewport:{width:1600,height:900}});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,500))});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,450))}});
await page.goto(pathToFileURL(root+'/Flare-Heat.html').href);
await page.waitForFunction(()=>window.atlas?.data.heat,undefined,{timeout:8000});
const {curve,regions}=await page.evaluate(()=>atlas.data.heat);
assert.equal(curve.length,162);
assert.equal(regions.length*2,Object.keys(info.groupsUsed).length);
for(const [f,c] of curve.entries())for(const [k,v] of c.entries()){
  assert(v>=0&&v<=1);
  assert(Math.abs(v-curve[(f+1)%162][k])<.14);
}
assert(curve[41][3+regions.length]>curve[41][3] && curve[121][3]>curve[121][3+regions.length]);
await page.click('#next');
assert.equal(await page.textContent('#frame'),'F 042');
await page.click('#prev');
await page.click('#play');
await page.waitForFunction(()=>atlas.frame!==41);
await page.click('#play');
for(const n of [1,3,2])await page.click('#layers button:nth-child('+n+')');
await page.click('#help');
assert(await page.isVisible('#info'));
await page.keyboard.press('Escape');
await page.mouse.move(0,0);
await page.evaluate(()=>atlas.show(41,1,0,0,.15));
await page.screenshot({path:root+'/interactive.jpg',quality:95});
await page.setViewportSize({width:390,height:844});
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.setViewportSize({width:1600,height:900});
await page.evaluate(()=>document.body.classList.add('film'));
await page.waitForTimeout(150);
async function snap(f,pass,name){
  await page.evaluate(([f,p])=>{
    document.body.dataset.shot=['正面　¼×','背面　¼×','正面　1×'][p];
    atlas.show(f,1,0,p===1?Math.PI:0,.15,1.03);
  },[f,pass]);
  await page.screenshot({path:root+'/'+name+'.jpg',quality:95});
}
for(const [f,p] of [[0,0],[41,0],[73,0],[82,0],[99,0],[121,0],[132,0],[41,1],[73,1],[121,1]])await snap(f,p,'p'+p+'-'+f);
if(errors.length)throw Error('Render error');
if(process.argv.includes('--movie')){
  mkdirSync(root+'/film',{recursive:true});
  let i=0;
  for(const p of [0,1,2]){
    for(let n=0;n<(p===2?81:162);n++){
      await snap(p===2?(4*n)%162:n,p,'film/'+String(i++).padStart(4,'0'));
    }
  }
  if(errors.length)throw Error('Render error');
  const out=root+'/Flare-Heat.mp4';
  execFileSync('ffmpeg',['-v','error','-y','-framerate','30','-i',root+'/film/%04d.jpg','-frames:v',String(i),'-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart','-metadata','comment='+info.attribution+' Next 04 illustration. Authored phase colours, not measured EMG.',out]);
  execFileSync('ffmpeg',['-v','error','-xerror','-i',out,'-f','null','-']);
}
console.log('OK',regions.length,curve.length);
}finally{await browser.close()}
