// Explicitly started by the owner. Only selected data, never the browser library.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {publisher,encode,fileOf,filePath} from './publish.mjs';
import {sha} from './signing.mjs';
import {validateGLB} from '../../site/world-objects.js';

const site=fileURLToPath(new URL('../../site/',import.meta.url));
const permitted={
  pose:['apply','pose'],hand:['hand','fingers'],look:['look','look'],world:['world','world'],
  object:['object','world'],camera:['camera','camera'],'camera-track':['camera','cameraTrack'],
  animation:['animate','keyframes'],project:['project','pose']
};
const fileRef=/^props\/([a-f\d]{64})\.glb$/;
const clientError=(message,status=400)=>Object.assign(Error(message),{status});
const requireValid=(value,msg)=>{if(!value)throw clientError(msg);};
const bodyFields=new Set(['id','name','type','format','tags','baseVersion','payload']);
const scopeFields={
  pose:['base','pelvisOffset','scapula03','rom','pose','hands','fingers'],
  hand:['hands','fingers'],look:['look'],world:['look','world'],object:['world'],camera:['camera'],
  'camera-track':['cameraTrack','duration','camera','start'],
  animation:['fps','duration','holdStartFrames','holdEndFrames','keyframes','rom']
};
scopeFields.project=[...scopeFields.pose,'look','world','camera','sequence'];
function inspect(row){
  const {id,name,tags,type,format,payload,baseVersion}=row;
  requireValid(/^studio-[a-f0-9]{8,64}$/.test(id)&&Object.keys(row).every(k=>bodyFields.has(k)),'无效的单项作品 ID 或字段');
  requireValid(typeof name==='string'&&name.trim()&&name.length<=100&&Array.isArray(tags)&&tags.length<=20&&tags.every(t=>typeof t==='string'&&t.length<=48),'检查名称和标签');
  requireValid(Object.hasOwn(permitted,type)&&format===permitted[type][0]&&payload&&typeof payload==='object'&&
    Object.keys(payload).every(k=>scopeFields[type].includes(k))&&
    (payload[permitted[type][1]]||type==='hand'&&payload.hands||type==='world'&&payload.look?.scene),'不支持的素材内容');
  requireValid(baseVersion==null||/^v[0-9a-f]{16}$/.test(baseVersion),'版本无效');
  const refs=new Set();
  function walk(v,depth){
    requireValid(depth<40,'素材嵌套过深');
    if(typeof v==='string')requireValid(!/(?:\b[a-z]:[\\/]|https?:\/\/|file:|data:|[\\\/](?:Users|home)[\\\/]|private key|bearer\s)/i.test(v),'请先移除本机路径、外链或私人数据');
    if(!v||typeof v!=='object')return;
    for(const [k,value] of Object.entries(v)){
      requireValid(!/^(?:__proto__|prototype|constructor|thumb|ref|referenceImage|note|notes|secret|password|cookie|token|code|shareCode|history|backup)$/i.test(k),'不能发布参考图、备注、私钥或备份');
      if(k==='src'){
        requireValid(typeof value==='string'&&fileRef.test(value),'外部模型请先用 import-glb 导入');
        refs.add(value.slice(6));
      }
      walk(value,depth+1);
    }
  }
  walk(row,0);
  requireValid(refs.size<=64,'依赖过多');
  return [...refs].sort();
}
const short=e=>({id:e.id,name:e.name,version:e.version,tags:e.tags,type:e.type,format:Object.keys(e.files)[0]});
const owned=e=>e.collection==='studio'&&e.id.startsWith('studio-');
export function authorLibrary(svc,props){
  const current=async()=>{
    const previous=await svc.channel();
    if(previous==='-')throw clientError('预览频道没有初始目录',503);
    return {previous,c:await svc.catalog(previous)};
  };
  const target=name=>path.join(props,name);
  const candidates=name=>[target(name),path.join(site,'props',name)];
  function file(name){
    const p=candidates(name).find(p=>fs.existsSync(p)&&fs.lstatSync(p).isFile());
    if(!p)throw clientError('找不到依赖的 GLB，请先导入');
    const b=fs.readFileSync(p);
    requireValid(sha(b)+'.glb'===name,'模型指纹不匹配');
    validateGLB(b);return b;
  }
  async function publish(row){
    const refs=inspect(row);
    const {id,name,type,tags,format,payload,baseVersion}=row;
    const {previous,c}=await current();
    const existing=c.entries.find(e=>e.id===id);
    const bytes=encode(payload),f=fileOf(bytes);
    const version='v'+sha(encode({id,name,type,tags,format,hash:f.sha256})).slice(0,16);
    const receipt={ok:true,id,version,sha256:f.sha256,catalogSha256:previous};
    if(existing?.version===version)return receipt;
    if((existing?.version??null)!==(baseVersion??null)||existing&&(existing.type!==type||!owned(existing)))
      throw clientError('当前版本有变动，请读取云端后重新保存，或另存作品',409);
    if(c.entries.some(e=>e.id===id&&e.version===version))throw clientError('与历史版本相同，原版本仍可打开',409);
    const deps=[];
    for(const name of refs) {
      const data=file(name),meta=fileOf(data,'glb');
      if(!c.entries.some(e=>e.files.glb?.sha256===meta.sha256||e.dependencies?.some(d=>d.sha256===meta.sha256)))
        await svc.store(filePath(meta),data);
      deps.push(meta);
    }
    const entry={id,name,en:id,type,tags,aliases:[],version,baseVersion:baseVersion??null,
      collection:'studio',visibility:'public',review:'author',compatibility:['studio-next03'],
      source:{revision:c.studio,sha256:f.sha256},dependencies:deps,files:{[format]:f}};
    await svc.store(filePath(f),bytes);
    const hash=await svc.stage(encode({...c,entries:[entry,...c.entries]}));
    await svc.activate(hash,previous);
    return {...receipt,catalogSha256:hash};
  }
  async function assets(id,version){
    const {c}=await current();
    const list=c.entries.filter(owned);
    if(!id)return {ok:true,items:list.map(short)};
    const entry=list.find(e=>e.id===id&&e.version===version);
    if(!entry)throw clientError('未找到此版本',404);
    const meta=short(entry),f=entry.files[meta.format];
    const payload=JSON.parse(await svc.read(filePath(f),f.sha256));
    const refs=inspect({id,name:meta.name,tags:meta.tags,type:meta.type,format:meta.format,payload});
    for(const name of refs){
      const dep=entry.dependencies.find(d=>d.sha256+'.glb'===name&&d.ext==='glb');
      requireValid(dep,'目录缺少模型');
      if(!fs.existsSync(target(name))){
        const data=await svc.read(filePath(dep),dep.sha256);validateGLB(data);
        fs.mkdirSync(props,{recursive:true});
        fs.writeFileSync(target(name),data,{flag:'wx'});
      }
      file(name);
    }
    return {ok:true,...meta,payload};
  }
  return {publish,assets};
}

const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.glb':'model/gltf-binary','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.jpg':'image/jpeg'};
export function authorServer({svc=publisher(),props=process.env.POSE_STUDIO_PROPS_DIR||path.join(process.env.LOCALAPPDATA,'PoseStudio','props')}={}){
  const nonce=randomBytes(32).toString('hex');
  const lib=svc?authorLibrary(svc,props):null;
  return http.createServer(async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    try{
      const host='127.0.0.1:'+req.socket.localPort, origin='http://'+host;
      if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)throw clientError('非本机工作台',403);
      const url=new URL(req.url,origin);
      const pathname=decodeURIComponent(url.pathname);
      if(pathname.startsWith('/__hub/')){
        if(!lib)return send(403,{ok:false,error:'当前为本机模式'});
        if(req.headers['sec-fetch-site']!=='same-origin')throw clientError('需要同源工作台',403);
        if(pathname==='/__hub/status'&&req.method==='GET')return send(200,{ok:true,nonce});
        if(req.headers['x-pose-nonce']!==nonce)throw clientError('工作台会话已更新',403);
        if(req.method==='POST'&&pathname==='/__hub/publish'&&req.headers.origin===origin&&req.headers['content-type']==='application/json'){
          let size=0;
          const chunks=[];
          for await(const chunk of req){
            if((size+=chunk.length)>8*1024*1024)throw clientError('单个作品超过 8 MiB',413);
            chunks.push(chunk);
          }
          const row=JSON.parse(Buffer.concat(chunks));
          return send(200,await lib.publish(row));
        }
        const m=/^\/__hub\/assets(?:\/(studio-[a-f0-9]{8,64})\/(v[a-f0-9]{16}))?$/.exec(pathname);
        if(req.method==='GET'&&m)return send(200,await lib.assets(m[1],m[2]));
        return send(405,{ok:false});
      }
      if(!['GET','HEAD'].includes(req.method))return send(405,{ok:false});
      const rel=pathname==='/'?'index.html':pathname.slice(1);
      if(!/^[\w./-]+$/.test(rel)||rel.split('/').some(s=>s.startsWith('.')||!s))return send(404,{ok:false});
      let fp=path.join(site,rel);
      const localIndex=/^props\/(?:next06|glb-pose(?:-next06-yellow)?)\.json$/.test(rel);
      if((fileRef.test(rel)||localIndex)&&fs.existsSync(path.join(props,rel.slice(6))))fp=path.join(props,rel.slice(6));
      if(!fs.existsSync(fp)||!fs.lstatSync(fp).isFile())return send(404,{ok:false});
      res.writeHead(200,{'Content-Type':mime[path.extname(fp)]||'application/octet-stream'});
      if(req.method==='HEAD')res.end();else fs.createReadStream(fp).on('error',()=>res.destroy()).pipe(res);
    }catch(e){
      const status=e.status|| (e instanceof SyntaxError?400:502);
      send(status,{ok:false,error:status===409?'频道已更新，请读取云端后重试':status<500?e.message:'同步未完成，请检查网络与频道状态'});
    }
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=authorServer();
  server.listen(Number(process.argv[2]||8991),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/?studio=next'));
}
