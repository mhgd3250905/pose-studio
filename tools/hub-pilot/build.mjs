// Produce a separate, immutable pilot directory. Only read tracked files at a fixed Hub revision.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { validateGLB } from '../../site/world-objects.js';

const [repo,dest,rev='origin/main'] = process.argv.slice(2);
if (!repo || !dest) throw Error('node tools/hub-pilot/build.mjs <Hub checkout> <new directory> [revision]');
const git = (...args) => execFileSync('git',['-C',repo,...args],{encoding:'utf8',windowsHide:true});
const commit = git('rev-parse','--verify','--end-of-options',rev+'^{commit}').trim();
const studio = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const selected = [
  'package.json','catalog/ai-tags','catalog/production/v3-text','drill-anim/specs','drill-anim/lib',
  'catalog/production/legacy-fix-r1/recipes/h-squat.json',
  'catalog/production/legacy-fix-r2/recipes/h-db-hammer-curl.json',
  'runtime/public/coach/flare-sequence.json','tools/airflare-r2-v39/track/breaking-airflare-r9g.json',
  'tools/v5/breaking/release/breaking-2000.json','breaking-sci/assets/indie-studio'
];
const out = path.resolve(dest);
if (fs.existsSync(out)) throw Error('请使用一个新的输出目录');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pose-hub-source-'));
const read = file => fs.readFileSync(path.join(temp,file));
const json = file => JSON.parse(read(file));
const entries=[];
function file(bytes,ext='json') {
  if (!Buffer.isBuffer(bytes)) bytes=Buffer.from(JSON.stringify(bytes)+'\n');
  const hash=sha(bytes), dest=path.join(out,'files',hash+'.'+ext);
  if (!fs.existsSync(dest)) fs.writeFileSync(dest,bytes,{flag:'wx'});
  return {sha256:hash,bytes:bytes.length,ext};
}

// Keep readable sources for the agent. Never import or run scripts from the catalogue.
function sourcesFor(paths) {
  const result=[];
  const seen=new Set();
  function include(p) {
    if (seen.has(p)) return;
    if (!/^(drill-anim|tools|docs)\/(?:[\w-]+\/)*[\w.-]+\.m?js$/.test(p)) throw Error('非法参考路径 '+p);
    seen.add(p);
    const text=fs.existsSync(path.join(temp,p)) ? read(p).toString('utf8') : git('show',commit+':'+p);
    result.push({path:p,sha256:sha(text),text});
    for (const [,ref] of text.matchAll(/(?:\bfrom\s*|\bimport\s*)['"](\.[^'"]+\.m?js)['"]/g)) {
      include(path.posix.join(path.posix.dirname(p),ref));
    }
  }
  paths.forEach(include);
  return result;
}

function training() {
  const {actionIds}=json('catalog/ai-tags/published-r2-v46.json');
  const dims=json('catalog/ai-tags/vocabulary.json').dimensions;
  const vocab=Object.assign({},...Object.values(dims).map(d=>d.values));
  for(const id of actionIds) {
    if(id==='breaking-airflare') continue;
    if(!/^[\w-]+$/.test(id)) throw Error('无效动作 ID '+id);
    const tag=json('catalog/ai-tags/actions/'+id+'.json');
    const text=json('catalog/production/v3-text/'+id+'.json');
    if(id!==text.id || id!==tag.id) throw Error('来源不一致 '+id);
    const adapted=['h-squat','h-db-hammer-curl'].includes(id);
    const roots=adapted ? [ 'drill-anim/specs/'+id+'-lfx1.js' ] :
      text.sources.filter(p=>p.startsWith('drill-anim/specs/') && p.endsWith('.js'));
    if(!roots.length) throw Error('缺少建模脚本 '+id);
    const sources=sourcesFor(roots);
    const cues=(text.cues||[]).map(c=>c.text.zh);
    const extra=adapted ? json(id+'.ref.json') : undefined;
    const asset={id,type:'motion',name:text.name.zh,en:text.name.en,
      equipment:tag.requiredEquipment, muscles:tag.primaryMuscles,
      related:tag.alternatives||[], tags:[], cue:cues[0],
      files:{reference:file({id,commit,name:text.name,cues,roots,sources,adaptation:extra})}};
    const terms=[...tag.requiredEquipment,...tag.primaryMuscles,...tag.bodyRegion,...tag.movementPattern];
    asset.tags=[...new Set(terms.flatMap(t=>[t,vocab[t]?.zh]).filter(Boolean))];
    if(!tag.requiredEquipment.length) asset.tags.push('徒手');
    if(id==='h-db-hammer-curl') asset.tags.push('锤举','手心相对','掌心相对','中立握','屈肘');
    if(adapted) asset.files.animate=file(json(id+'.json'));
    entries.push(asset);
  }
}
function otherAssets() {
  for(const [id,type,name,en,tags,src,mode] of [
    ['air-chair-a','pose','Air Chair A 宽分腿','Air Chair A',['单手','定格','Breaking'],'air-chair-a.json','apply'],
    ['flare','animation','托马斯全旋','Flare',['托马斯','Flair','全旋','单手支撑','Breaking'],'flare.ref.json','reference'],
    ['breaking-airflare','animation','空中托马斯','Air Flare',['AF','腾空','Breaking','r9g'],'air-flare.ref.json','reference'],
    ['breaking-2000','animation','2000s 右掌轴转','2000s',['2000','Breaking','r29'],'tools/v5/breaking/release/breaking-2000.json','reference']
  ]) entries.push({id,type,name,en,tags,files:{[mode]:file(json(src))}});
  const dir='breaking-sci/assets/indie-studio/';
  const names={'cyclorama':'摄影棚弧形背景','clock':'时钟','mat':'运动垫','rolled-towel':'卷毛巾','dark-chair':'深色椅子',
    'wood-chair':'木椅','speaker':'音箱','floor-lamp':'落地灯','floor-timer':'落地计时器','training-bag':'训练包'};
  for (const obj of json(dir+'manifest.json').assets) {
    const bytes=read(dir+obj.path);
    if(sha(bytes)!==obj.sha256 || bytes.length!==obj.bytes) throw Error('模型源校验失败 '+obj.id);
    validateGLB(bytes);
    entries.push({id:obj.id,type:'object',name:names[obj.id],en:obj.id.replaceAll('-',' '),
      tags:['EP948',...(obj.contacts?.seat?['家具','椅子','座椅','座高'+obj.contacts.seat.y+'米']:[])],
      contacts:obj.contacts,boundsM:obj.boundsM,files:{glb:file(bytes,'glb')}});
  }
}

try {
  git('archive','--format=tar','--output='+path.join(temp,'snapshot.tar'),commit,'--',...selected);
  execFileSync('tar',['-xf',path.join(temp,'snapshot.tar'),'-C',temp],{windowsHide:true});
  fs.mkdirSync(path.join(out,'files'),{recursive:true});
  const {buildMotions}=await import('./motion.mjs');
  const {buildPoses}=await import('./poses.mjs');
  await buildMotions(temp,temp);
  await buildPoses(temp,temp);
  training();
  otherAssets();
  const catalog={format:'pose-hub-studio@1',commit,studio,
    scope:'Hub 主线制作参考，训练 ID 范围取 r2-v46；非 App 母版，标签为草稿。Studio 文件为独立适配。',entries};
  const data=JSON.stringify(catalog)+'\n';
  fs.writeFileSync(path.join(out,'catalog.json'),data,{flag:'wx'});
  console.log(JSON.stringify({out,commit,studio,entries:entries.length,sha256:sha(data)}));
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
