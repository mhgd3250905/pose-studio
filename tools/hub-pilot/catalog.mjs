// Offline registration. No import or evaluation of code in references.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {validateGLB} from '../../site/world-objects.js';
import {formats} from '../hub-catalog.mjs';

const commit='958341413e1f83f494829b34d4e9599d02ba55e1';
const baseline='0b9ce6e43930962d6fea3baf2652fe56023d689a11c0ffbb15182722e5df9879';
const sha=data=>createHash('sha256').update(data).digest('hex');
const encode=value=>JSON.stringify(value)+'\n';
const labels={
  'h-db-curl':{aliases:['哑铃弯举','哑铃交替屈肘']},
  'h-db-hammer-curl':{aliases:['锤式弯举','哑铃锤举'],support:['双脚支撑'],loop:true},
  'h-squat':{aliases:['自重深蹲','深蹲'],support:['双脚支撑'],loop:true},
  's-9090':{aliases:['90/90 前倾拉伸'],support:['坐姿']},
  'air-chair-a':{aliases:['单手定格'],support:['单手支撑'],loop:false},
  flare:{aliases:['托马斯','全旋','Flair'],support:['单手支撑','双手支撑'],loop:true},
  'breaking-airflare':{aliases:['AF','Airflare'],support:['单手支撑','腾空'],loop:false},
  'breaking-2000':{aliases:['2000'],support:['单手支撑']},
  'wood-chair':{aliases:['木头椅子']},
};

export function inventory(repo) {
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
  const show=p=>git('show',commit+':'+p);
  const index=show('catalog/ai-tags/library-index.md');
  const {actionIds}=JSON.parse(show('catalog/ai-tags/published-r2-v46.json'));
  const rows=[...index.matchAll(/^\| \[([^\]]+)\]\(actions\/([\w-]+)\.json\).*? \| .*? \| ([^|]+) \|/gm)]
    .map(([,name,id,status])=>({name,id,status:status.split(']')[0].replace('[','')}));
  const excluded=rows.filter(r=>!actionIds.includes(r.id));
  if(new Set(rows.map(r=>r.id)).size!==644||rows.length!==644||new Set(actionIds).size!==588||
     rows.some(r=>actionIds.includes(r.id)!==(['r2-v46 已收录','公开展示'].includes(r.status)))||
     excluded.filter(r=>r.status==='设计候选').length!==54||excluded.filter(r=>r.status==='本机成片已验收').length!==2)
    throw Error('Hub 总表或 r2-v46 范围变动，请重新审核');
  const models=JSON.parse(show('breaking-sci/assets/indie-studio/manifest.json')).assets;
  const tree=git('ls-tree','-r',commit,'--','drill-anim','tools/action-completion-v3-r2','docs/diagnostics');
  const blobs=new Map([...tree.matchAll(/^100\d+ blob (\w+)\t(.+)$/gm)].map(([,hash,p])=>[p,hash]));
  return {excluded,actionIds,models,blobs};
}

export function scan(data) {
  JSON.parse(data,(key,v)=>{
    if(/^(password|secret|api[_-]?key|access[_-]?token|authorization|cookie|private[_-]?key|token)$/i.test(key))
      throw Error('疑似敏感信息字段');
    if(typeof v==='string'&&/(?:\b[a-z]:[\\/]|\/(?:Users|home|root|mnt)\/|\\\\[\w.-]+\\|(?:https?|file):\/\/|[\w.+-]+@[\w.-]+\.\w+|private key|password|secret|api[_-]?key|access[_-]?token|bearer\s+\S+|gh[pousr]_[a-z0-9]{20,})/i.test(v))
      throw Error('疑似私有路径、外链或敏感信息');
    return v;
  });
}

function checkSources(data,entry,blobs) {
  const ref=JSON.parse(data);
  if(ref.commit!==commit||ref.id!==entry.id||ref.name.zh!==entry.name||!ref.roots.length||
    ref.roots.some(p=>!ref.sources.some(s=>s.path===p))) throw Error('来源不符 '+entry.id);
  if(entry.id==='s-9090'&&(entry.files.reference.sha256!=='b5788e2707ca18e373adc5703ec4ed4227c337770a68df60dd9a9581d32e9fec'||
    ref.roots.join()!=='drill-anim/specs/s-9090-r4.js')) throw Error('s-9090 仅允许前倾拉伸 r4');
  for(const s of ref.sources) {
    // The old git archive may have converted line endings on Windows.
    const matches=[s.text,s.text.replaceAll('\r\n','\n')].some(t=>
      createHash('sha1').update('blob '+Buffer.byteLength(t)+'\0'+t).digest('hex')===blobs.get(s.path));
    if(!matches||sha(s.text)!==s.sha256) throw Error('脚本来源不符 '+s.path);
  }
}

export function verifyFile(root,f) {
  if(!/^[a-f0-9]{64}$/.test(f?.sha256)||!['json','glb'].includes(f.ext)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>32*1024*1024)
    throw Error('文件或依赖描述错误');
  const name=f.sha256+'.'+f.ext;
  const src=path.join(root,'files',name);
  if(!fs.existsSync(src)||!fs.lstatSync(src).isFile()) throw Error('缺失文件或依赖 '+name);
  const bytes=fs.readFileSync(src);
  if(bytes.length!==f.bytes||sha(bytes)!==f.sha256) throw Error('文件或依赖指纹不符 '+name);
  if(f.ext==='glb') {
    validateGLB(bytes);
    scan(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  } else scan(bytes);
  return {name,bytes};
}

export function register(root,repo,ids=[]) {
  const c=JSON.parse(fs.readFileSync(path.join(root,'catalog.json')));
  const all=new Set(c.entries.map(e=>e.id));
  if(all.size!==c.entries.length||new Set(ids).size!==ids.length) throw Error('重复 ID');
  if(ids.some(id=>!all.has(id))) throw Error('样本 ID 不存在');
  const initial=c.entries.slice(0,601);
  if(c.commit!==commit||sha(encode({...c,entries:initial}))!==baseline) throw Error('V02 快照不符，拒绝混用版本');
  const {actionIds,models,blobs,excluded}=inventory(repo);
  if(actionIds.some(id=>!initial.some(e=>e.id===id))) throw Error('缺失 r2-v46 ID');
  const files=new Map();
  const entries=[];
  for(const [i,e] of c.entries.entries()) {
    if(ids.length&&!ids.includes(e.id)) continue;
    const extra=i>=601;
    if(extra&&(e.review!=='checked'||e.visibility!=='public'||
      ![e.collection,e.source?.revision,e.id,e.name,e.en,e.type].every(v=>typeof v==='string'&&v.trim())||
      !/^[\w-]+$/.test(e.id)||![e.tags,e.aliases??[],e.compatibility??[]].every(a=>Array.isArray(a)&&a.every(v=>typeof v==='string'))||
      !Object.keys(e.files).length||Object.entries(e.files).some(([k,f])=>!formats.includes(k)||f.ext!==(k==='glb'?'glb':'json'))||
      excluded.some(row=>row.id===e.id))) throw Error('额外资产缺少公开审核、来源或仍在候选列表');
    const dependencies=e.dependencies??[];
    if(!Array.isArray(dependencies)) throw Error('依赖应为数组');
    for(const f of [...Object.values(e.files),...dependencies]) {
      const {name,bytes}=verifyFile(root,f);
      files.set(name,bytes);
      if(extra&&f===e.files.reference) {
        const ref=JSON.parse(bytes);
        if(ref.id!==undefined&&ref.id!==e.id) throw Error('参考文件 ID 不符 '+e.id);
      }
      if(!extra&&e.type==='motion'&&f===e.files.reference) checkSources(bytes,e,blobs);
      if(!extra&&e.type==='object'&&!models.some(m=>m.id===e.id&&m.sha256===f.sha256&&m.bytes===f.bytes))
        throw Error('模型来源不符 '+e.id);
    }
    const collection={motion:'training',pose:'poses',object:'ep948',animation:'breaking'}[e.type];
    const item={aliases:[],collection,...e,...(extra?{}:labels[e.id]),dependencies,
      source:{revision:commit,...e.source,sha256:sha(encode(e))},
      visibility:'public',review:'checked',
      compatibility:e.compatibility??Object.keys(e.files).map(k=>k==='reference'?'reference-only@1':k==='glb'?'glb@2':'studio-next03')};
    delete item.version;
    item.version='v'+sha(encode(item)).slice(0,16);
    entries.push(item);
  }
  const data=encode({...c,scope:c.scope+' reference 仅供阅读，不执行脚本。checked 仅表示已核对来源与文件。',entries});
  scan(data);
  return {data,files,excluded,entries};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [root,out,repo,...ids]=process.argv.slice(2);
  if(!repo) throw Error('node tools/hub-pilot/catalog.mjs <input> <new output> <Hub repo> [id ...]');
  const {data,files,entries,excluded}=register(root,repo,ids);
  fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
  fs.mkdirSync(out);
  fs.mkdirSync(path.join(out,'files'));
  for(const [name,bytes] of files) fs.writeFileSync(path.join(out,'files',name),bytes,{flag:'wx'});
  fs.writeFileSync(path.join(out,'catalog.json'),data,{flag:'wx'});
  console.log(JSON.stringify({entries:entries.length,files:files.size,excluded:excluded.length,sha256:sha(data)}));
}
