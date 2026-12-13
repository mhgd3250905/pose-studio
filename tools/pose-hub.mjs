import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { formats, openCatalog } from './hub-catalog.mjs';

const commands=['overview','browse','search','inspect','related','pull','sync'];
const compact=a=>({id:a.id,version:a.version,collection:a.collection,name:a.name,type:a.type,formats:Object.keys(a.files)});
async function installProps(dependencies) {
  const props=dependencies.filter(d=>d.file.endsWith('.glb'));
  if(!props.length) return;
  const {validateGLB}=await import('../site/world-objects.js');
  const dir=process.env.POSE_STUDIO_PROPS_DIR||fileURLToPath(new URL('../site/props/',import.meta.url));
  fs.mkdirSync(dir,{recursive:true});
  for(const dep of props) {
    const data=fs.readFileSync(dep.file);
    validateGLB(data);
    const name=dep.sha256+'.glb';
    const target=path.join(dir,name);
    if(fs.existsSync(target)) {
      if(!fs.readFileSync(target).equals(data)) throw Error('同名道具内容不符，未覆盖 '+name);
    } else fs.writeFileSync(target,data,{flag:'wx'});
    dep.src='props/'+name;
  }
}
const norm = s => String(s).normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'');
const tokens = s => norm(s).replace(/弯局/g,'弯举').replace(/锤举/g,'锤式弯举')
  .replace(/(?:肱)?二头(?:肌)?/g,'二头').replace(/(?:帮我|给我|想要|拿着|拿|练习|练|的|用)/g,'')
  .split(/(哑铃|杠铃|二头|肱三头肌|徒手|站姿|坐姿|跪姿|单手|锤式|交替|弯举|深蹲|拉伸|手心相对|掌心相对)/).filter(Boolean);
function distance1(a,b) {
  if (a.length<3 || Math.abs(a.length-b.length)>1) return false;
  if(a.length>b.length) [a,b]=[b,a];
  let d=0;
  for(let i=0,j=0;j<b.length;j++,i++) {
    if(a[i]===b[j]) continue;
    if(++d>1) return false;
    if(a.length<b.length) i--;
  }
  return d===1;
}

function score(a,text) {
  const q=norm(text),names=[a.name,a.en,...a.aliases??[]].filter(Boolean).map(norm);
  if(a.id===text) return {rank:2000,match:['ID']};
  if(names.includes(q)) return {rank:1000,match:['名称或别名']};
  const words=tokens(text),tags=a.tags.map(norm);
  const match=[], label=norm(a.name);
  let rank=0;
  for(const term of words) {
    const points=names.some(n=>n.includes(term))?20:tags.some(n=>n.includes(term))?14:norm(a.cue||'').includes(term)?5:0;
    if(!points) {
      if(names.some(n=>distance1(q,n))) return {rank:7,match:['近似拼写']};
      return null;
    }
    rank+=points;
    match.push(term);
  }
  if(!rank) return null;
  if(label.includes('接')&&!q.includes('接')) rank-=6;
  if(a.files.animate) rank+=2;
  return {rank,match};
}

function overview(entries) {
  const count=(items,key)=>items.reduce((n,a)=>n+Number(key(a)),0);
  const groups=key=>[...new Set(entries.map(key).filter(Boolean))];
  const types=items=>Object.fromEntries(groups(a=>a.type).map(type=>[type,count(items,a=>a.type===type)]).filter(([,n])=>n));
  const collections=groups(a=>a.collection).map(collection=>{
    const items=entries.filter(a=>a.collection===collection);
    return {collection,total:items.length,types:types(items)};
  });
  return {total:entries.length,collections,types:types(entries),
    formats:Object.fromEntries(formats.map(k=>[k,count(entries,a=>Object.hasOwn(a.files,k))]))};
}

function meters(s) {
  const m=/^(\d+(?:\.\d+)?)(毫米|厘米|米|mm|cm|m)$/i.exec(norm(s));
  if(!m||Number(m[1])<=0) throw Error('尺寸需要带单位，如 45cm、32mm');
  return Number(m[1])/({毫米:1000,厘米:100,米:1,mm:1000,cm:100,m:1}[m[2]]);
}
function sizeQuery(text,opt) {
  const dimensions={座高:'seat-height',椅高:'height',握把:'grip-diameter',握柄:'grip-diameter'};
  return norm(text).replace(/(座高|椅高|握把|握柄)?(?:直径|约)?(\d+(?:\.\d+)?(?:毫米|厘米|米|mm|cm|m))(座高|椅高|握把|握柄)?/g,
    (all,before,size,after)=>{
      const field=dimensions[before||after];
      if(!field) return all;
      if(opt[field]&&meters(opt[field])!==meters(size)) throw Error('尺寸条件冲突');
      opt[field]=size;
      return '';
    });
}
function filters(opt) {
  const tests=[];
  const add=(k,test)=>{ if(opt[k]!==undefined) tests.push([k,test]); };
  add('type',a=>a.type===opt.type);
  add('collection',a=>a.collection===opt.collection);
  add('version',a=>a.version===opt.version);
  add('format',a=>Object.hasOwn(a.files,opt.format));
  add('id',a=>a.id===opt.id);
  for(const key of ['equipment','muscle','support','contact']) {
    const aliases={哑铃:'dumbbell',杠铃:'barbell',二头:'biceps',肱二头肌:'biceps',座面:'seat',握把:'grip'};
    const value=norm(opt[key]);
    add(key,a=>{
      const values=key==='contact'?Object.keys(a.contacts??{}):key==='muscle'?a.muscles:a[key];
      return (values??[]).some(v=>norm(v)===value||norm(v)===aliases[value]);
    });
  }
  for(const key of ['loop','editable']) {
    if(opt[key]===undefined) continue;
    if(!['true','false'].includes(opt[key])) throw Error('--'+key+' 需要 true 或 false');
    add(key,a=>(key==='loop'?a.loop:Object.keys(a.files).some(k=>!['glb','reference'].includes(k)))===(opt[key]==='true'));
  }
  for(const [k,get] of Object.entries({
    'seat-height':a=>a.contacts?.seat?.y,
    'grip-diameter':a=>a.contacts?.grip?.diameterM,
    width:a=>a.boundsM?.max?.[0]-a.boundsM?.min?.[0],
    height:a=>a.boundsM?.max?.[1]-a.boundsM?.min?.[1],
    depth:a=>a.boundsM?.max?.[2]-a.boundsM?.min?.[2]
  })) {
    if(opt[k]===undefined) continue;
    const length=meters(opt[k]);
    add(k,a=>Math.abs(get(a)-length)<1e-6);
  }
  return {accept:a=>tests.every(([,test])=>test(a)),reasons:tests.map(([k])=>k+'='+opt[k])};
}

const strings=['format','out','type','limit','offset','sha256','id','version','collection','equipment','muscle','support','contact',
  'loop','editable','seat-height','grip-diameter','width','height','depth'];
export async function runHub(args,config) {
  const {values:opt,positionals:[cmd='help',...rest]}=parseArgs({args,allowPositionals:true,options:{
    ...Object.fromEntries(strings.map(k=>[k,{type:'string'}])),offline:{type:'boolean'},help:{type:'boolean'}
  }});
  if(cmd==='help'||opt.help) return {ok:true,commands,formats,usage:'pose hub overview | browse [type] | search <text> | inspect/related/pull <id>[@version] | sync',
    options:strings.map(k=>'--'+k+' VALUE').concat('--offline'),
    source:'优先 POSE_HUB 指定的目录或 HTTPS 根地址，其次本机 hub，再次签名频道。--sha256 固定目录，--version 固定资产。'};
  if(!commands.includes(cmd)) throw Error('未知命令，请查看 hub help');
  if(opt.format&&!formats.includes(opt.format)) throw Error('未知格式');
  const {catalog:{entries,scope},result,materialize}=await openCatalog(cmd,opt,config);
  if(cmd==='sync'||cmd==='overview') return {...result,scope,sha256:result.catalogSha256,...overview(entries)};

  let q=rest.join(' ').trim();
  if(!q&&cmd!=='browse'&&!opt.id) throw Error('缺少关键词或资产 ID');
  const versioned=/^([\w-]+)@([\w.-]+)$/.exec(q);
  if(versioned) {
    if(opt.version&&opt.version!==versioned[2]) throw Error('资产版本条件冲突');
    q=versioned[1];
    opt.version=versioned[2];
    if(cmd==='search') opt.id=q;
  }
  let target;
  if(!['search','browse'].includes(cmd)) {
    const matches=entries.filter(a=>a.id===(q||opt.id)&&(!opt.version||a.version===opt.version));
    if(!matches.length) throw Error('没有这个 ID 或版本，请先 search');
    target=matches[0];
    if(cmd==='related') { delete opt.version; delete opt.id; }
  }
  if(cmd==='inspect') return {...result,scope,asset:target};
  if(cmd==='pull') {
    const mode=opt.format||formats.find(k=>target.files[k]);
    const f=target.files[mode];
    if(!f) throw Error('该素材只提供 '+Object.keys(target.files).join(', '));
    const output=path.resolve(opt.out||target.id+'.'+mode+'.'+f.ext);
    if(path.extname(output).toLowerCase()!=='.'+f.ext) throw Error('请使用 .'+f.ext+' 文件');
    const [main,...dependencies]=await materialize([f,...target.dependencies??[]]);
    await installProps(dependencies);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.copyFileSync(main.file,output,fs.constants.COPYFILE_EXCL);
    return {...result,id:target.id,version:target.version,format:mode,output,cached:main.cached,sha256:f.sha256,dependencies,
      use:{apply:'pose apply',animate:'pose animate',reference:'只读运动参考，不能直接传给 animate',glb:'pose import-glb',
        project:'pose apply，含 sequence 时可用 pose animate',world:'pose apply --world 或 pose animate --world',
        object:'pose apply --world',look:'pose apply',camera:'pose apply'}[mode]??'按登记的格式读取 JSON'};
  }
  if(cmd==='browse'&&q) opt.type=q;
  if(cmd==='search'&&q&&!entries.some(a=>a.id===q)) q=sizeQuery(q,opt);
  const {accept,reasons}=filters(opt);
  const limit=Number(opt.limit??12),offset=Number(opt.offset??0);
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(offset)||offset<0) throw Error('分页参数无效');
  const rows=[];
  for(const a of entries) {
    if(!accept(a)) continue;
    let hit={rank:1};
    if(cmd==='search'&&q) hit=score(a,q);
    if(cmd==='related') {
      if(a===target) continue;
      const common=a.tags.filter(t=>target.tags.includes(t));
      const linked=target.related?.includes(a.id);
      hit={rank:(linked?100:0)+common.length,match:linked?['目录关联',...common]:common};
    }
    if(hit?.rank>0) rows.push({...compact(a),rank:hit.rank,match:[...hit.match??[],...reasons]});
  }
  rows.sort((a,b)=>b.rank-a.rank||a.name.length-b.name.length);
  return {...result,total:rows.length,offset,items:rows.slice(offset,offset+limit).map(({rank,...a})=>a),
    ...(!rows.length?{hint:'缩短关键词或改用别名，用 hub overview、hub browse 浏览分类，或用 hub related ID 查找变体。'}:{})};
}
