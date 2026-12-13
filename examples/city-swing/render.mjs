import {chromium} from 'playwright'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
const cwd=fileURLToPath(new URL('.',import.meta.url)), site=path.resolve(cwd,'../../site')
const [mode='check',start='0',end='456']=process.argv.slice(2)
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']})
try {
 const page=await browser.newPage({viewport:{width:1000,height:700}})
 page.on('console',m=>{if(['error','log'].includes(m.type()))console.log(m.text().slice(0,650))})
 page.on('pageerror',e=>console.error(e))
 // Only this isolated in-memory response exposes the Studio sampler. No project file is patched.
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url()), f=path.resolve(site,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname))
   if(url.host!=='127.0.0.1:8296'||!f.startsWith(site+path.sep)||!fs.existsSync(f))return route.abort()
   if(f===path.join(site,'app.js'))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+'\nwindow.studioBridge={THREE,agentSampleSequenceTime,renderView,wp,bones};'})
   return route.fulfill({path:f})
 })
 await page.goto('http://127.0.0.1:8296/?studio=next&body=next3&inspect=0&anim=bboy-stand&clean=1&mobile=0')
 await page.waitForFunction(()=>window.__poseStudio?.ready&&window.studioBridge&&window.__ssOutline?.frames)
 const seq=JSON.parse(fs.readFileSync(cwd+'flight.json'))
 const diags=await page.evaluate(seq=>window.__poseStudio.agent.loadSequence(seq),seq)
 fs.writeFileSync(cwd+'check.json',JSON.stringify(diags,null,2))
 console.log('ROM',diags.keyframes.filter(k=>k.romOverCount).map(k=>k.label))
 await page.addScriptTag({path:cwd+'scene.js'})
 const full=['film','hero'].includes(mode)
 await page.evaluate(w=>window.prepare(w),full?1920:960)
 const check=mode==='check'||mode==='hero'
 const frames=check? (mode==='hero'?[+start]:[3,15,22,46,77,99,130,137,165,194,233,248,277,310,326,338,358,375,402,448]) :Array.from({length:+end- +start},(_,i)=>i+ +start)
 let ff,done
 if(!check){
 ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','-','-c:v','libx264','-preset','fast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',cwd+mode+'.mp4'],{stdio:['pipe','inherit','inherit']})
 done=once(ff,'exit')
 }
 const now=Date.now()
 for(const i of frames){
  const data=await page.evaluate(i=>window.draw(i),i)
  const buf=Buffer.from(data.split(',')[1],'base64')
  if(check)fs.writeFileSync(cwd+mode+i+'.jpg',buf)
  else if(!ff.stdin.write(buf))await once(ff.stdin,'drain')
  if(i%30===0||check)console.log(i,Math.round((Date.now()-now)/100)/10)
 }
 if(ff){ff.stdin.end();if((await done)[0])throw Error('ffmpeg failed')}
 if(mode==='check'){
 let board=spawn('ffmpeg',['-y','-loglevel','error',...frames.flatMap(i=>['-i',cwd+'check'+i+'.jpg']),'-filter_complex',frames.map((_,i)=>'['+i+':v]scale=416:234[s'+i+'];').join('')+frames.map((_,i)=>'[s'+i+']').join('')+'xstack=inputs='+frames.length+':layout='+frames.map((_,i)=>(i%4)*416+'_'+Math.floor(i/4)*234).join('|'),'-q:v','2','-frames:v','1',cwd+'board.jpg'],{stdio:'inherit'})
 await once(board,'exit')
 }
} finally {await browser.close()}
