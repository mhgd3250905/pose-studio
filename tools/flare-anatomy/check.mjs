import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root=resolve(process.env.FLARE_ATLAS_OUT || 'out/flare-anatomy');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']});
try{
const page=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,260))});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,650))}});
await page.goto(pathToFileURL(root+'/Flare-Atlas.html').href);
await page.waitForFunction(()=>window.atlas,undefined,{timeout:10000});
const snap=async(name,...args)=>{
  await page.evaluate(a=>window.atlas.show(...a),args);
  await page.screenshot({type:'jpeg',quality:94,path:root+'/'+name+'.jpg',animations:'disabled'});
};
assert.deepEqual(await page.evaluate(()=>[atlas.data.frames.length,atlas.data.fps,atlas.data.frames.every(f=>f.joints.flat().every(Number.isFinite))]),[162,120,true]);
await page.click('#next');
assert.equal(await page.textContent('#frame'),'F 042');
await page.click('#prev');
assert.equal(await page.textContent('#angleB'),'180°');
await page.click('#muscles button:nth-child(4)');
assert.equal(await page.textContent('#metricA'),'左膝角');
await page.click('#auto');
await page.click('#play');
await page.waitForFunction(()=>atlas.frame!==41);
await page.click('#play');
await page.click('#view button:nth-child(4)');
await page.click('#layers button:nth-child(1)');
await page.click('#help');
assert(await page.isVisible('#info'));
await page.keyboard.press('Escape');
await page.evaluate(()=>atlas.show(0,1,0,0,.15,1));
await page.keyboard.press('ArrowLeft');
assert.equal(await page.textContent('#frame'),'F 161');
await page.keyboard.press('ArrowRight');
assert.equal(await page.textContent('#frame'),'F 000');
for(const f of [[41,1],[0,0],[81,1],[99,2],[62,1,2,2.7],[121,1,1,0]])await snap(f[0],...f);
await page.setViewportSize({width:390,height:844});
await snap('mobile',41,1,0);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.setViewportSize({width:1600,height:900});
await snap('Flare-Atlas',41,1,0,0,.15);
if(process.argv.includes('--movie')){
  mkdirSync(root+'/frames',{recursive:true});
  await page.addStyleTag({content:'*{transition:none!important} #hint{font-size:12px} #play{font-size:0} #play::before{content:"Ⅱ";font-size:18px}'});
  await page.evaluate(()=>document.getElementById('hint').textContent='BodyParts3D © The Database Center for Life Science  ·  CC BY 4.0  /  Human Atlas  ·  动作绑定与配色改编');
  let i=0;
  // First pass at quarter speed, then a slower pass with orbiting views.
  for(const pass of [0,1]){
    await page.locator('#rates button').nth(pass?0:1).click();
    await page.mouse.move(0,0);
    const count=pass?324:162;
    for(let j=0;j<count;j++){
      const f=pass?Math.floor(j/2):j;
      const t=j/count;
      const yaw=pass?Math.PI*2*(t-Math.sin(2*Math.PI*t)/(2*Math.PI)):0;
      const mode=pass?(f<27?0:f>=90&&f<128?2:1):1;
      await snap('frames/'+String(i++).padStart(4,'0'),f,mode,0,yaw,.15+.18*Math.sin(yaw/2),pass?.94:1);
    }
  }
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate','30','-i',root+'/frames/%04d.jpg','-frames:v',String(i),'-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart','-metadata','comment=BodyParts3D © The Database Center for Life Science via Human Atlas, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html — selected, rigged, animated and recolored.',root+'/Flare-Atlas.mp4']);
  console.log(i,'video frames');
}
if(errors.length)throw Error('Render error');
console.log('Flare Atlas OK');
}finally{await browser.close()}
