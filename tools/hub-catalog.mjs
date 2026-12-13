import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID, verify, createPublicKey } from 'node:crypto';

export const formats=['animate','apply','glb','project','look','hand','world','camera','object','reference'];
const digest=b=>createHash('sha256').update(b).digest('hex');
const isDigest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const maxIndex=8*1024*1024;
const validStrings=a=>Array.isArray(a)&&a.every(s=>typeof s==='string');
const validFile=f=>f&&isDigest(f.sha256)&&['json','glb'].includes(f.ext)&&
  Number.isSafeInteger(f.bytes)&&f.bytes>0&&f.bytes<=32*1024*1024;

function parseIndex(bytes,expected) {
  if(expected&&digest(bytes)!==expected) throw Error('目录指纹不符');
  const c=JSON.parse(bytes);
  if(c.format!=='pose-hub-studio@1'||!Array.isArray(c.entries)||!c.entries.length) throw Error('无法读取 Hub 目录版本');
  const seen=new Set();
  for(const a of c.entries) {
    const key=a.id+'@'+(a.version??'');
    if(typeof a.id!=='string'||!/^[\w-]+$/.test(a.id)||seen.has(key)||!a.name||!a.type||
       (a.version!==undefined&&(typeof a.version!=='string'||!/^[\w.-]+$/.test(a.version)))||
       !validStrings(a.tags)||!validStrings(a.aliases??[])||!Object.keys(a.files??{}).length||
       !Array.isArray(a.dependencies??[])||!(a.dependencies??[]).every(validFile)) throw Error('资产 ID 与版本重复或资料不完整 '+key);
    seen.add(key);
    for(const [kind,f] of Object.entries(a.files)){
      if(!formats.includes(kind)||!validFile(f)||f.ext!==(kind==='glb'?'glb':'json')) throw Error('文件索引无效 '+key);
    }
  }
  return c;
}

function atomicWrite(dest,data) {
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  const tmp=dest+'.'+randomUUID();
  try {
    fs.writeFileSync(tmp,data,{flag:'wx'});
    fs.renameSync(tmp,dest);
  } finally { fs.rmSync(tmp,{force:true}); }
}

function checkChannel(channel,publicKey) {
  if(!isDigest(channel.sha256)||typeof channel.signature!=='string'||!publicKey||
    createPublicKey(publicKey).asymmetricKeyType!=='ed25519'||
    !verify(null,Buffer.from('pose-hub-studio@1:'+channel.sha256),publicKey,Buffer.from(channel.signature,'base64')))
    throw Error('频道签名无效');
}

const defaultConfig=new URL('./hub-channel.json',import.meta.url);
export async function openCatalog(cmd,opt,config) {
  const bundled=fileURLToPath(new URL('../hub/',import.meta.url));
  const local=process.env.POSE_HUB|| (fs.existsSync(path.join(bundled,'catalog.json'))?bundled:null);
  config??=fs.existsSync(defaultConfig)?JSON.parse(fs.readFileSync(defaultConfig)):{};
  const source=local||config.url;
  if(!source) throw Error('请安装含频道配置的版本或设置 POSE_HUB 为素材目录');
  if(opt.sha256!==undefined&&!isDigest(opt.sha256)) throw Error('目录指纹需 64 位小写十六进制');
  const remote=/^https?:/i.test(source);
  const cache=path.resolve(process.env.POSE_HUB_CACHE||path.join(process.env.LOCALAPPDATA||os.homedir(),'PoseStudio','hub-cache'));
  const folder=remote?path.join(cache,digest(source)):path.resolve(source);
  const network={requests:[],bytes:0};
  const endpoints=[source];
  if (!local && config.alternate==='https://posehub-preview.uuugk.win') endpoints.push(config.alternate);
  async function download(rel,limit) {
    try {
      return await request(endpoints[0],rel,limit);
    } catch(e) {
      // Retry connection failures on the other binding. Never retry validation failures.
      if(endpoints.length<2||!(e.name==='TimeoutError'||e instanceof TypeError||e.status>=500)) throw e;
      endpoints.reverse();
      return request(endpoints[0],rel,limit);
    }
  }
  async function request(endpoint,rel,limit) {
    const req={path:'/'+rel,status:null,bytes:0};
    network.requests.push(req);
    const ms=rel.startsWith('files/')?120000:rel==='channel.json'?6000:25000;
    const res=await fetch(endpoint.replace(/\/$/,'')+req.path,{redirect:'error',signal:AbortSignal.timeout(ms)});
    req.status=res.status;
    if(!res.ok||!res.body) {
      await res.body?.cancel();
      throw Object.assign(Error('素材服务 HTTP '+res.status),{status:res.status});
    }
    const chunks=[];
    for await(const chunk of res.body) {
      req.bytes+=chunk.length;
      network.bytes+=chunk.length;
      if(req.bytes>limit) throw Error('文件超过大小限制');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  const legacyIndex=path.join(folder,'catalog.json');
  const current=path.join(folder,'current.json');
  const catalogPath=sha=>path.join(folder,'catalogs',sha+'.json');
  function readCached(info) {
    if(!isDigest(info.sha256)) throw Error('本地目录指纹无效');
    if(info.mode==='signed') checkChannel(info,config.publicKey);
    return parseIndex(fs.readFileSync(catalogPath(info.sha256)),info.sha256);
  }
  let catalog,sourceMode,catalogSha256,warning;
  if(!remote) {
    const data=fs.readFileSync(legacyIndex);
    catalog=parseIndex(data,opt.sha256);
    catalogSha256=digest(data);
    sourceMode='local';
  } else {
    const url=new URL(source);
    if(url.username||url.password||url.search||url.hash||(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))) throw Error('请使用无凭据 HTTPS 目录或本机测试地址');
    let previous;
    if(fs.existsSync(current)) {
      try { previous=JSON.parse(fs.readFileSync(current)); } catch {}
    } else if(local&&fs.existsSync(legacyIndex)) {
      const data=fs.readFileSync(legacyIndex);
      const sha256=digest(data);
      parseIndex(data);
      atomicWrite(catalogPath(sha256),data);
      previous={mode:'legacy',sha256};
      atomicWrite(current,JSON.stringify(previous));
    }
    const pin=opt.sha256;
    if(!pin&&(opt.offline||(cmd!=='sync'&&['legacy','pinned'].includes(previous?.mode)))) {
      if(!previous) throw Error('离线缓存缺少目录，请联网同步');
      catalog=readCached(previous);
      catalogSha256=previous.sha256;
      sourceMode=opt.offline?'offline':previous.mode;
    } else {
      try {
        let info;
        if(pin) info={sha256:pin,mode:'pinned'};
        else {
          const channel=JSON.parse(await download('channel.json',16384));
          checkChannel(channel,config.publicKey);
          info={sha256:channel.sha256,signature:channel.signature,mode:'signed'};
        }
        catalogSha256=info.sha256;
        if(!(pin&&cmd==='sync'&&!opt.offline)) {
          try { catalog=readCached(info); } catch {}
        }
        if(!catalog) {
          if(opt.offline) throw Error('离线缓存缺少有效目录 '+pin);
          let data;
          // A manually pinned pilot server may only expose catalog.json.
          const legacyFirst=local&&pin&&cmd==='sync'&&source!==config.url&&!['signed','pinned'].includes(previous?.mode);
          const immutable='catalogs/'+catalogSha256+'.json';
          let rel=legacyFirst?'catalog.json':immutable;
          try { data=await download(rel,maxIndex); }
          catch(e) {
            if(!local||!pin||e.status!==404) throw e;
            rel=legacyFirst?immutable:'catalog.json';
            data=await download(rel,maxIndex);
          }
          if(rel==='catalog.json') info.mode='legacy';
          catalog=parseIndex(data,catalogSha256);
          atomicWrite(catalogPath(catalogSha256),data);
        }
        if(!pin||cmd==='sync') atomicWrite(current,JSON.stringify(info));
        sourceMode=info.mode;
      } catch(e) {
        if(pin||!previous||cmd==='sync') throw e;
        catalog=readCached(previous);
        catalogSha256=previous.sha256;
        sourceMode='fallback';
        warning='同步失败，沿用已校验缓存。'+e.message;
      }
    }
  }

  async function materialize(files) {
    const missing=[],resolved=new Map();
    for(const f of files) {
      const rel='files/'+f.sha256+'.'+f.ext;
      if(resolved.has(rel)) continue;
      const file=path.join(folder,rel);
      const valid=b=>b.length===f.bytes&&digest(b)===f.sha256;
      const cached=fs.existsSync(file)&&valid(fs.readFileSync(file));
      if(!cached) {
        if(!remote||opt.offline) { missing.push(rel); continue; }
        try {
          const data=await download(rel,f.bytes);
          if(!valid(data)) throw Error('素材校验失败');
          atomicWrite(file,data);
        } catch(e) { missing.push(rel+' '+e.message); continue; }
      }
      resolved.set(rel,{file,cached,sha256:f.sha256,bytes:f.bytes});
    }
    if(missing.length) throw Error((remote&&!opt.offline?'无法获取':'离线缺失或损坏')+' '+missing.join(', '));
    return [...resolved.values()];
  }
  const {commit,studio}=catalog;
  return {catalog,materialize,result:{ok:true,commit,studio,catalogSha256,sourceMode,warning,network}};
}
