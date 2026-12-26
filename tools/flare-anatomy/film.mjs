/** node tools/flare-anatomy/build.mjs --soft, then node tools/flare-anatomy/film.mjs [--preview] */
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const root=resolve(process.env.FLARE_ATLAS_OUT || 'out/flare-soft');
const preview=process.argv.includes('--preview');
const credits=JSON.parse(readFileSync(root+'/sources.json','utf8')).attribution;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']});
try{
const page=await browser.newPage({viewport:{width:1600,height:900}});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto(pathToFileURL(root+'/Flare-Atlas.html').href);
await page.waitForFunction(()=>window.atlas?.data.shell);
await page.addStyleTag({content:`
header,footer,.heading,#legend,#view,#hint{display:none!important}
main{height:900px;display:block;background:radial-gradient(ellipse at 36% 46%,#183950 0%,#0b2132 41%,#071423 77%)}
#stage{width:1110px;height:780px;position:absolute;left:10px;top:0;background:none}
aside{position:absolute;right:0;top:175px;width:480px;height:510px;justify-content:center;background:none;border:0;padding:0 48px;gap:0;overflow:hidden}
aside:before{content:'';position:absolute;left:0;top:45px;height:420px;width:1px;background:linear-gradient(transparent,#56808d,transparent)}
#mast,#rail,#copy,#stamp{position:absolute;left:60px;right:60px;display:flex;align-items:center}
#mast{top:42px;gap:20px;font-size:25px;font-weight:600;letter-spacing:2px}
#mast b{font:italic 900 45px Arial;letter-spacing:-2px}#mast i{height:28px;width:2px;background:#69eccf;transform:skew(-18deg)}
#mast span,#stamp,#copy,#kicker{font:18px Consolas;letter-spacing:2px;color:#7cdccc}#mast span{margin-left:auto}
#stamp{top:110px;gap:16px;color:#92b2c1;letter-spacing:1px}
#kicker{font-size:20px;letter-spacing:3px}
#action{font-size:41px;font-weight:600;letter-spacing:2px;margin:14px 0 42px}
#part{font-weight:bold;font-size:34px;letter-spacing:1px;color:#ffb565}
#part:before{content:'';display:inline-block;width:12px;height:12px;background:#ffae54;box-shadow:0 0 16px #ff9f4599;border-radius:100%;margin:0 13px 6px 1px}
#idea{font-size:24px;line-height:1.7;color:#c0dbe4;margin:10px 0 33px;min-height:82px}
#measure{display:flex;align-items:center;gap:25px;border-top:1px solid #345061;padding-top:20px;font-size:20px;color:#a6c2cd}
#val{font:normal 45px Consolas;color:#77efda}
#rail{bottom:66px;gap:23px}
#rail div{border-top:3px solid #2e495b;flex:1;padding:13px 0 0;font-size:20px;color:#7c99a9}
#rail .active{border-top-color:#66ead4;color:#95ffed}
#rail span{font:19px Consolas;margin-right:18px}
#copy{bottom:20px;justify-content:space-between;font:15px Arial,'Microsoft YaHei';letter-spacing:.3px;color:#89a6b8}
#copy strong{font:17px 'Microsoft YaHei';color:#9fbdcd}
`});
await page.evaluate(()=>{
  document.body.className='film';
  document.querySelector('aside').innerHTML='<div id="kicker"></div><div id="action"></div><div id="part"></div><div id="idea"></div><div id="measure"><span id="metric"></span><span id="val"></span></div><div hidden><span id="step"></span><span id="phase"></span><span id="phaseNote"></span><span id="metricA"></span><span id="angleA"></span><span id="metricB"></span><span id="angleB"></span><span id="detail"></span><span id="muscles"></span><span id="auto"></span></div>';
  document.body.insertAdjacentHTML('beforeend','<div id="mast"><b>FLARE</b><i></i>托马斯全旋<span>POSE STUDIO　 /　 04</span></div><div id="stamp"></div><div id="rail"></div><div id="copy"><span>BodyParts3D © The Database Center for Life Science　·　CC BY 4.0　/　Human Atlas　·　配准、绑定与配色改编</span><strong>肌群功能示意　·　无肌电实测</strong></div>');
  const el=id=>document.getElementById(id);
  const scenes=[
    ['右手支撑','右肱三头肌','上臂后侧的肱三头肌<br>帮助支撑臂保持伸直。',1,'右肘角','B'],
    ['正面开腿','双侧臀中肌','臀中肌参与髋外展，<br>帮助双腿向两侧打开。',3,'双腿开合角','A'],
    ['低腿扫过','双侧股四头肌','大腿前侧的股四头肌<br>帮助双膝在扫动中保持伸展。',4,'左膝角','A'],
    ['左手支撑','左前锯肌','胸廓侧面的前锯肌<br>帮助肩胛骨贴稳肋骨。',2,'左肩臂夹角','A'],
    ['完整连贯动作','跟着支撑手看','看双手如何交替撑地，<br>髋和腿如何连续转过一圈。',0,'单圈时长','']
  ];
  el('rail').innerHTML=scenes.slice(0,4).map(([name],i)=>'<div><span>0'+(i+1)+'</span>'+name+'</div>').join('');
  window.pose=([f,t,full=false])=>{
    const i=full?4:f<50?0:f<90?1:f<108?2:3;
    const [title,part,idea,g,metric,ab]=scenes[i];
    const yaw=[.32,0,-.17,.36,0][i]*t;
    atlas.show(f,full?0:1,g,yaw,.15+t*[.045,.28,-.045,.045,0][i],.98+t*[.08,.16,.01,.08,0][i]);
    el('kicker').textContent=full?'REPLAY   /   1×':'PHASE   0'+(i+1)+'   /   04';
    el('action').textContent=!full&&f>=156?'双手回接':title;
    el('part').textContent=!full&&f>=156?'双侧前锯肌':part;
    el('idea').innerHTML=idea;
    el('metric').textContent=metric;
    el('val').textContent=full?'1.35 s':el('angle'+ab).textContent;
    el('stamp').textContent='F '+String(f).padStart(3,'0')+'   /   '+(full?'1×':t>0?'定格观察':'¼×');
    Array.from(el('rail').children).forEach((e,k)=>e.classList.toggle('active',k===i||full));
    el('part').style.color=full?'#77efda':'';
    el('part').style.display=full?'none':'';
  };
});
await page.waitForTimeout(180);
const dir=root+'/film';
mkdirSync(dir,{recursive:true});
const shots=[];
for(let j=0;j<162;j++){
  const f=(j+7)%162;
  // End on the double support before the first downbeat of the replay.
  if(f<7)break;
  shots.push([f,0,false]);
  if([41,73,99,121].includes(f)){
    for(let i=1;i<=60;i++)shots.push([f,Math.sin(Math.PI*i/61)**2,false]);
  }
}
for(let j=0;j<81;j++)shots.push([j*4%162,0,true]);
const set=preview?[[41,1],[73,1],[99,1],[121,1],[0,0,true],[156,0]]:shots;
for(const [i,args] of set.entries()){
  await page.evaluate(a=>window.pose(a),args);
  await page.screenshot({type:'jpeg',quality:96,path:preview?root+'/f'+args[0]+'.jpg':dir+'/'+String(i).padStart(4,'0')+'.jpg'});
  if(errors.length)throw Error(errors[0]);
}
if(!preview){
  execFileSync('ffmpeg',['-v','error','-y','-framerate','30','-i',dir+'/%04d.jpg','-frames:v',String(shots.length),'-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart','-metadata','comment='+credits+' Next 04 animation, rigging, selection, stylized overlay. No EMG.',root+'/Flare-04.mp4']);
  console.log(shots.length);
}
}finally{await browser.close()}
