/** Export clean character-only transparent PNGs from the frozen Flare R1 players. */
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {dirname,resolve,join} from 'node:path';
import {existsSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';

const modes={skeleton:[0,0],focus:[1,0],triceps:[1,1],serratus:[1,2],glutes:[1,3],quads:[1,4],manual:[1,0],inverse:[1,0]};
const {values:v}=parseArgs({options:Object.fromEntries(['files','mode','frames','size','yaw','pitch','out'].map(k=>[k,{type:'string'}]))});
const here=dirname(fileURLToPath(import.meta.url));
const files=resolve(v.files || (existsSync(join(here,'Flare-Atlas.html'))?here:'E:/AII-3D/3D-Anatomy-Studio/library/flare-motion-r1/files'));
const mode=v.mode||'skeleton',size=Number(v.size||1440),yaw=Number(v.yaw||0),pitch=Number(v.pitch??8.59436693);
const range=v.frames||'41';
if(!v.out||!Object.hasOwn(modes,mode)||!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(range))
  throw Error('Usage: node export.mjs --out NEW_FOLDER [--frames 0,41,73-90] [--mode '+Object.keys(modes).join('|')+'] [--yaw 0 --pitch 8.59 --size 1440 --files DIR]');
const frames=range.split(',').flatMap(pair=>{
  const [a,b=a]=pair.split('-').map(Number);
  if(b<a||b>161)throw Error('Frame range must be within 0..161');
  return Array.from({length:b-a+1},(_,i)=>a+i);
});
if(new Set(frames).size!==frames.length||!Number.isInteger(size)||size<256||size>4096||!Number.isFinite(yaw)||!(Math.abs(pitch)<90))throw Error('Invalid frames, camera or size');
const out=resolve(v.out);
if(existsSync(out))throw Error('Use a new output directory. Preserving '+out);
const html=join(files,['manual','inverse'].includes(mode)?'Flare-Inverse.html':'Flare-Atlas.html');
const credit=join(files,'署名与复用.md');
const hash=createHash('sha256').update(readFileSync(html)).digest('hex');
const manifest=join(files,'..','asset.json');
if(existsSync(manifest)){
  const asset=JSON.parse(readFileSync(manifest,'utf8'));
  const item=asset.files.find(e=>join(files,e.path)===html);
  if(asset.id!=='flare-motion-r1'||item?.sha256!==hash)throw Error('Unexpected player or manifest');
}
const project=process.env.POSE_STUDIO_ROOT||'E:/AII-3D/3D-Pose-Studio';
const req=createRequire(import.meta.url);
const {chromium}=req(req.resolve('playwright',{paths:[here,process.cwd(),project]}));
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:existsSync(chrome)?chrome:undefined,args:['--enable-webgl','--ignore-gpu-blocklist']});
try{
  const page=await browser.newPage({viewport:{width:1024,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(()=>window.atlas?.data.frames.length===162 && atlas.data.fps===120);
  await page.addStyleTag({content:'#stage{width:'+size+'px!important;height:'+size+'px!important;max-height:none!important}'});
  await page.waitForFunction(n=>document.querySelector('#scene').width===n&&document.querySelector('#scene').height===n,size);
  if(mode==='manual')await page.evaluate(()=>document.querySelector('#method button:nth-child(2)').click());
  mkdirSync(dirname(out),{recursive:true});
  mkdirSync(out);
  copyFileSync(credit,join(out,'署名与复用.md'),constants.COPYFILE_EXCL);
  const flags={};
  for(const f of frames){
    const [png,flag]=await page.evaluate(([f,m,g,y,p])=>{
      atlas.show(f,m,g,y*Math.PI/180,p*Math.PI/180,1.12);
      if(atlas.frame!==f)throw Error('Frame mismatch');
      return [document.querySelector('#scene').toDataURL('image/png').split(',')[1],atlas.data.heat?.estimate?.flags[f]];
    },[f,...modes[mode],yaw,pitch]);
    if(errors.length)throw Error(errors[0]);
    if(mode==='inverse')flags[f]=flag;
    writeFileSync(join(out,'F'+String(f).padStart(3,'0')+'.png'),Buffer.from(png,'base64'),{flag:'wx'});
  }
  writeFileSync(join(out,'export.json'),JSON.stringify({asset:'flare-motion-r1',sha256:hash,mode,frames,fps:120,yaw,pitch,size,flags},null,2),{flag:'wx'});
  console.log(mode,frames.length,'transparent PNGs',out);
}finally{await browser.close()}
