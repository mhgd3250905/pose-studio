import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, sep, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync,brotliCompressSync,constants } from 'node:zlib';
import { createHash } from 'node:crypto';
import { isViewerAsset, garmentSource, garments } from './view-assets.mjs';
import { assetKey, prepared } from './precompress.mjs';
import { hairModel } from './view-hair.mjs';
import { bodySource, bodyTransfer, packBody } from './body.mjs';
import { downloadQueue } from './traffic.mjs';
import { createIdentity } from './identity.mjs';
import { attachAudit } from './audit.mjs';
import { preferredLanguage, pageLanguage, errorMessage } from './language.mjs';
import { regions } from './regions.mjs';
import { createProjects, fail } from './projects.mjs';
import { staticBases } from '../site/static-project.js';

const site = realpathSync(fileURLToPath(new URL('../site',import.meta.url)));
const portal = realpathSync(fileURLToPath(new URL('./public',import.meta.url)));
const bootTemplate = readFileSync(resolve(portal,'boot.html'),'utf8');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json','.glb':'model/gltf-binary',
  '.webp':'image/webp','.svg':'image/svg+xml','.bin':'application/octet-stream'};
const viewerImports=JSON.stringify({imports:{three:'/three.module.min.js',
  'three/addons/':'/viewer/vendor/addons/','/viewer/vendor/three.module.min.js':'/three.module.min.js'}});
const importsHash=createHash('sha256').update(viewerImports).digest('base64');
const notFound = () => fail(404,'资源不存在');
const garmentIds=new Set(['none',...garments.map(path=>path.split('/').at(-1).slice(0,-4))]);

function stillPage({name,cover},language) {
  const title=name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  // Save validation admits only a bounded base64 JPEG. Keep the same constraint
  // here when rendering older revisions directly into an HTML attribute.
  if (cover.length>96000 || !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(cover)) notFound();
  const html=asset(portal,'still.html');
  const words=language==='en' ? ['en','Gallery','Still image','Artwork','zh','中文'] :
    ['zh-CN','作品广场','静态作品','作品画面','en','English'];
  const fields={STILL_TITLE:title,STILL_IMAGE:cover,LANG:words[0],GALLERY:words[1],
    TYPE:words[2],ALT:words[3],TO:words[4],SWITCH:words[5]};
  html.body=Buffer.from(html.body.toString().replace(/\{\{(\w+)\}\}/g,(_,key)=>fields[key]));
  return html;
}

async function parseBody(req,max) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'需要 JSON 请求');
  let size = 0;
  const parts = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size>max) fail(413,'请求超过大小限制');
    parts.push(chunk);
  }
  let value;
  try { value=JSON.parse(Buffer.concat(parts).toString()); } catch { fail(400,'JSON 无效'); }
  if (!value || typeof value!=='object' || Array.isArray(value)) fail(400,'请求格式无效');
  return value;
}

function asset(root,relative,req,res) {
  if (!/^[\w.\/-]+$/.test(relative) || relative.split('/').some(s=>s.startsWith('.') || !s)) notFound();
  const type = types[extname(relative)];
  if (!type) notFound();
  try {
    const file = realpathSync(resolve(root,relative));
    if (!file.startsWith(root+sep)) notFound();
    const info=statSync(file);
    if (!info.isFile()) notFound();
    // Only authenticated, unpersonalised editor resources can be revalidated.
    if (req && /\.(js|css|json|webp|svg|bin|glb)$/.test(relative)) {
      const tag='W/"'+info.size+'-'+info.mtimeMs+'"';
      res.setHeader('Cache-Control','private, no-cache, must-revalidate');
      res.setHeader('ETag',tag);
      res.setHeader('Vary','Accept-Encoding');
      if (req.headers['if-none-match']===tag) { res.writeHead(304); res.end(); return null; }
    }
    return {type,body:readFileSync(file),program:/\.(js|css)$/.test(relative)};
  } catch {}
  notFound();
}

// Loopback only. Counts response payloads, not ISP traffic or a guarantee on billing.
export function studioServer({region,filename,guard,httpsProxy=false,cnTunnel=false,limit,regionalLimit,publicBytes=256*1024**2,entryBytes=32*1024**2,totalBytes=1024**3}) {
  if (cnTunnel && (region!=='cn' || httpsProxy || guard?.region!=='cn')) throw Error('上海专用通道需要独立流量保护');
  if (httpsProxy && (!Object.hasOwn(regions,region) || guard?.region!==region)) throw Error('HTTPS 入口需要本区整机流量基线');
  if (guard?.region && guard.region!==region) throw Error('整机流量基线区域不匹配');
  if (!['cn','global'].includes(region) || ![publicBytes,entryBytes,totalBytes,limit,regionalLimit].every(
    n=>n===undefined || (Number.isSafeInteger(n) && n>=0)))
    throw Error('检查区域与流量配置');
  // This pilot is tied to the CN gateway. No request header or query can opt out.
  const ownerOnly=cnTunnel || (httpsProxy && region==='cn');
  if (ownerOnly) {
    totalBytes=Math.min(totalBytes,128*1024**2);
    entryBytes=Math.min(entryBytes,2*1024**2);
    publicBytes=Math.min(publicBytes,16*1024**2);
  }
  const db = new DatabaseSync(filename);
  let auth, projects, audit;
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2500');
    // Keep the old usage table for one-time import from pre-audit databases.
    db.exec('CREATE TABLE IF NOT EXISTS usage(month TEXT PRIMARY KEY,public INTEGER NOT NULL,private INTEGER NOT NULL) STRICT');
    auth = createIdentity(db,region,(...event)=>audit.record(...event));
    audit = attachAudit(db,filename,region);
    projects = createProjects(db,limit,regionalLimit,audit.record);
  } catch (e) {
    db.close();
    throw e;
  }
  const cookie = (httpsProxy || cnTunnel?'__Host-':'')+'studio_'+region;
  const downloads = guard ? downloadQueue(region,ownerOnly ? ()=>guard.check(pending) : undefined) : null;
  const rates = new Map();
  // Only shared art and programs. Keep the original combined memory ceiling.
  const modelCache = new Map();
  let cachedBytes=0;
  function cached(id,produce) {
    if (modelCache.has(id)) return modelCache.get(id);
    const body=produce();
    while (cachedBytes+body.length>32*1024**2 && modelCache.size) {
      const key=modelCache.keys().next().value;
      cachedBytes-=modelCache.get(key).length;
      modelCache.delete(key);
    }
    if (body.length<=32*1024**2) { modelCache.set(id,body); cachedBytes+=body.length; }
    return body;
  }
  // One process per region. Reserve before asynchronous password derivation or
  // a write so a committed mutation never loses its acknowledgement at cutoff.
  let pending = 0;
  let passwordBusy = false;
  let uploadBusy = false;
  function requireSpace(u,bytes) {
    guard?.check(pending+bytes);
    if (u.public+u.private+pending+bytes>totalBytes) fail(503,'本区本月响应额度已用完，请保留本机草稿');
  }
  function usage() {
    const month = new Date().toISOString().slice(0,7);
    db.prepare('INSERT OR IGNORE INTO trail.traffic(month,public,private) VALUES(?,0,0)').run(month);
    return {...db.prepare('SELECT * FROM trail.traffic WHERE month=?').get(month),publicBytes,entryBytes,totalBytes};
  }
  function throttle(req,group,count) {
    const now = Date.now();
    const key = req.socket.remoteAddress+group;
    let row = rates.get(key);
    if (!row || now>=row.end) rates.set(key,row={end:now+60000,n:0});
    if (++row.n>count) fail(429,'请求太频繁，请稍后重试');
  }
  const server = createServer(async(req,res)=>{
    let language = preferredLanguage(req,httpsProxy);
    // A dedicated client loopback address keeps this cookie separate from the V4 site.
    const host = cnTunnel ? '127.0.0.71:18971' : httpsProxy ? regions[region].host : '127.0.0.1:'+server.address().port;
    const origin = (httpsProxy?'https://':'http://')+host;
    const post = req.method==='POST';
    let isPublic = false, isEntry = false;
    let reserved = 0;
    let ownsPasswordSlot = false;
    let ownsUploadSlot = false;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    function viewerAsset(file) {
      // A cache hit must still pass the current session check after logout.
      const tag='W/"'+createHash('sha256').update(file.body).digest('base64url')+'"';
      res.setHeader('Cache-Control','private, no-cache, must-revalidate');
      res.setHeader('ETag',tag);
      res.setHeader('Vary','Accept-Encoding');
      if (req.headers['if-none-match']===tag) { res.writeHead(304); res.end(); return; }
      return send(file);
    }
    function compression(allowGzip,allowBr=true) {
      const accepted=(req.headers['accept-encoding']??'').toLowerCase().split(',');
      let best=null,weight=0;
      for (const token of accepted) {
        const match=/^\s*(br|gzip)(?:\s*;\s*q=([01](?:\.\d{0,3})?))?\s*$/.exec(token);
        if (!match || (match[1]==='gzip'?!allowGzip:!allowBr)) continue;
        const q=Number(match[2]??1);
        if (q>0 && q<=1 && (q>weight || (q===weight && match[1]==='br'))) {
          best=match[1];
          weight=q;
        }
      }
      return best;
    }
    function sendModel(relative,hair) {
      const source=relative===bodyTransfer?bodySource:garmentSource(relative);
      const load=()=>hair ? hairModel(hair[1])??notFound() : asset(site,source??relative).body;
      const encoding=compression(!!source);
      const body=encoding?cached(encoding+':'+relative,()=>{
        const original=load();
        if (source) {
          const bytes=prepared(assetKey(original,true),encoding);
          if (bytes) return bytes;
        }
        // No build on a shared host. A missing garment cache falls back to
        // the standard GLB path at its previous compression level.
        const pack=source && (!guard || relative===bodyTransfer);
        const input=pack?packBody(original):original;
        return encoding==='gzip'?gzipSync(input,{level:pack?4:2}):
          brotliCompressSync(input,{params:{[constants.BROTLI_PARAM_QUALITY]:pack?5:4}});
      }):load();
      if (encoding) res.setHeader('Content-Encoding',encoding);
      res.setHeader('Vary','Accept-Encoding');
      return viewerAsset({type:types[extname(relative)],body});
    }
    function send(data) {
      let {type,body} = data?.type && Buffer.isBuffer(data.body) ? data :
        {type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify(data??{ok:true}))};
      if (data?.program && Buffer.isBuffer(data.body) && body.length>=1024) {
        const encoding=compression(true);
        res.setHeader('Vary','Accept-Encoding');
        if (encoding) {
          const key=assetKey(body,false);
          body=cached(encoding+':'+key,()=>prepared(key,encoding)??(encoding==='br'?
            brotliCompressSync(body,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}):gzipSync(body,{level:6})));
          res.setHeader('Content-Encoding',encoding);
        }
      }
      if (!res.hasHeader('Content-Encoding') && body.length>1024 && compression(true,false) &&
          /^(text|application\/json|model\/gltf-binary)/.test(type)) {
        body = gzipSync(body,{level:type.startsWith('model/')?2:6});
        res.setHeader('Content-Encoding','gzip');
        res.setHeader('Vary','Accept-Encoding');
      }
      const u=usage();
      if (isPublic && u.public+body.length>publicBytes) fail(503,'本月公开展示流量已用完');
      if (isEntry && u.entry+body.length>entryBytes) fail(503,'本月未登录入口流量已用完');
      if (body.length>reserved) requireSpace(u,body.length-reserved);
      if (!post) downloads?.check(body.length);
      db.prepare('UPDATE trail.traffic SET public=public+?,private=private+?,entry=entry+? WHERE month=?')
        .run(isPublic?body.length:0,isPublic?0:body.length,isEntry?body.length:0,u.month);
      guard?.spend(body.length);
      res.writeHead(200,{'Content-Type':type,'Content-Length':body.length});
      if (!post && downloads) downloads.send(res,body);
      else res.end(body);
    }
    try {
      if (req.headers.host!==host || !/^\/(?![\/\\])/.test(req.url) ||
          (httpsProxy && req.headers['x-forwarded-proto']!=='https') ||
          (post && req.headers.origin!==origin) || req.headers['sec-fetch-site']==='cross-site' &&
          req.headers['sec-fetch-mode']!=='navigate') fail(403,'来源不匹配');
      if (!post && req.method!=='GET') fail(405,'不支持该请求方式');
      const {pathname:path,searchParams:q} = new URL(req.url,origin);
      // Another tab can change the cookie while this page remains in its original language.
      const requested=req.headers['x-studio-language'];
      if (path.startsWith('/api/') && (requested==='zh' || requested==='en')) language=requested;
      if (!post || path!=='/api/logout') guard?.check(pending);
      const token = req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
      if (ownerOnly && !(post && path==='/api/logout')) {
        throttle(req,'pilot',600);
        if (post && ['/api/register','/api/recover','/api/invites','/api/invites/revoke','/api/access'].includes(path))
          fail(403,'试用期间仅限站主使用');
        const entry=post ? path==='/api/login' : ['/','/portal.js','/portal.css','/favicon.ico','/api/me'].includes(path);
        if (!entry && !auth.session(token)?.admin) fail(401,'试用期间仅限站主使用');
        if (post && path==='/api/projects') {
          if (uploadBusy) fail(429,'请求太频繁，请稍后重试');
          uploadBusy=ownsUploadSlot=true;
        }
      }
      function localize(html) {
        language=pageLanguage(q,language,res,httpsProxy);
        if (language==='en') html.body=Buffer.from(html.body.toString().replace('lang="zh-CN"','lang="en"'));
        return html;
      }
      if (!post && path==='/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (post) throttle(req,'writes',120);
      if (post && ['/api/login','/api/register'].includes(path)) throttle(req,'auth',18);
      if (post && path==='/api/recover') throttle(req,'recover',8);
      const account = /^\/api\/account\/(recovery|password|signout-others|close)$/.exec(path);
      const purge = /^\/api\/projects\/([a-f0-9-]+)\/purge$/.exec(path);
      if (post && (account || purge)) throttle(req,'account',12);
      const data = post ? await parseBody(req,path==='/api/projects'?8*1024**2:8192) : null;
      if (post && path!=='/api/logout') {
        requireSpace(usage(),1024);
        // A single scrypt already needs ~128 MiB. On shared hosts reject
        // concurrent credential work instead of queuing passwords in memory.
        if (guard && (account || purge || ['/api/login','/api/register','/api/recover'].includes(path))) {
          if (passwordBusy) fail(429,'账号请求较多，请稍后重试');
          passwordBusy = ownsPasswordSlot = true;
        }
        pending += reserved = 1024;
      }
      // Recheck after asynchronous body reads, including a logout in another tab.
      const actor = auth.session(token);
      const user = ownerOnly && !actor?.admin ? null : actor;
      if (ownerOnly && post && path!=='/api/login' && path!=='/api/logout' && !user)
        fail(401,'试用期间仅限站主使用');
      isEntry=!post && !user && ['/','/portal.js','/portal.css','/api/me'].includes(path);
      const setSession = value => res.setHeader('Set-Cookie',cookie+'='+value+
        (httpsProxy || cnTunnel?'; Secure':'')+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(value?604800:0));
      if (!post && path==='/api/me') return send({region,user,...(user?{security:auth.security(token)}:{}),
        ...(ownerOnly?{ownerOnly:true}:{})});
      if (post && path==='/api/recover') {
        if (user) fail(409,'请先退出当前账号');
        return send(await auth.recover(data));
      }
      if (post && (path==='/api/login' || path==='/api/register')) {
        const session = await (path==='/api/login'?auth.login(data,ownerOnly):auth.register(data));
        auth.logout(token);
        setSession(session.token);
        return send({user:session.user,region});
      }
      if (!post && path==='/') {
        const html=localize(asset(portal,'index.html'));
        // Keep the initial page readable even if only part of the entry budget remains.
        const words=language==='en' ? {
          NAV:'Main navigation',GALLERY:'Gallery',STUDIO:'My Studio',ADMIN:'Admin',CLOSE:'Close',
          TO:'zh',SWITCH_LANG:'zh-CN',SWITCH:'中文',
          HINT:'Guests can browse still images. Invited creators can sign in to rotate and zoom static 3D poses.',
          LOADING:'Loading… If this page does not open, check your connection or try again later. The site may have reached its data limit.'
        } : {
          NAV:'主导航',GALLERY:'作品广场',STUDIO:'我的工作室',ADMIN:'管理',CLOSE:'关闭',
          TO:'en',SWITCH_LANG:'en',SWITCH:'English',
          HINT:'游客可浏览静态图片。受邀创作者登录后可旋转、缩放静态三维作品。',
          LOADING:'正在加载… 如果页面一直未打开，请检查网络或稍后重试。站点流量可能已达上限。'
        };
        if (ownerOnly) {
          words.HINT=language==='en'?'Only the site owner can sign in during this trial.':'试用期间仅限站主登录。';
          html.body=Buffer.from(html.body.toString().replace('<html ','<html data-owner-only '));
        }
        html.body=Buffer.from(html.body.toString().replace(/\{\{(\w+)\}\}/g,(_,key)=>words[key]));
        return send(html);
      }
      if (!post && ['/portal.js','/portal.css'].includes(path)) return send(asset(portal,path.slice(1)));
      const watch = /^\/api\/works\/([a-f0-9-]+)$/.exec(path);
      const page = /^\/watch\/([a-f0-9-]+)$/.exec(path);
      if (!user && (path.startsWith('/viewer/') || path==='/three.module.min.js' || path==='/watch.js')) notFound();
      if (!post && path.startsWith('/viewer/')) {
        isPublic=true;
        throttle(req,'assets',600);
        const relative=path.slice(8);
        if (relative===bodyTransfer || garmentSource(relative)) return sendModel(relative);
        const hair=/^hair\/([a-z]+)\.glb$/.exec(relative);
        if (!isViewerAsset(relative) && !hair) notFound();
        if (relative.endsWith('.glb')) return sendModel(relative,hair);
        return viewerAsset(asset(site,relative));
      }
      if (!post && (path==='/api/gallery' || watch || path==='/three.module.min.js' ||
          path==='/watch.js' || path==='/watch.css' || page)) {
        isPublic = true;
        throttle(req,'public',150);
        if (path==='/api/gallery') return send(projects.gallery(Number(q.get('page')??1),user));
        if (watch) return send(projects.watch(watch[1],user));
        if (path==='/three.module.min.js') {
          return viewerAsset(asset(site,'vendor/three.module.min.js'));
        }
        if (path==='/watch.js') return viewerAsset(asset(portal,'watch.js'));
        if (path==='/watch.css') return send(asset(portal,'watch.css'));
        const work=projects.watch(page[1],user,true);
        if (!user) return send(stillPage(work,pageLanguage(q,language,res,httpsProxy)));
        const html=localize(asset(portal,'watch.html'));
        const words=language==='en' ?
          {PREVIEW:'Preview',GALLERY:'Gallery',SWITCH:'中文',START:'Loading artwork…'} :
          {PREVIEW:'作品预览',GALLERY:'作品广场',SWITCH:'English',START:'正在载入作品…'};
        html.body=Buffer.from(html.body.toString().replace(/\{\{(\w+)\}\}/g,(_,key)=>words[key]).replace('VIEWER_IMPORTS',viewerImports));
        res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-"+importsHash+"'; img-src 'self' data: blob:; connect-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
        return send(html);
      }
      if (!user) fail(401,'请先登录创作者账号');
      if ((post || req.headers['x-studio-user']) && req.headers['x-studio-user']!==user.id)
        fail(403,'当前账号已变更，请重新打开工作室');
      if (!post && path==='/api/account/closure') return send(auth.closure(user));
      if (!post && path==='/closure.js') return send(asset(portal,'closure.js'));
      if (post && purge) return send(await auth.withPassword(token,data.password,
        actor=>projects.purge(actor,purge[1],data)));
      if (post && account) {
        const closing = account[1]==='close';
        if (closing && user.admin) fail(403,'站主账号不能注销');
        const result = closing ? await auth.closeAccount(token,data) : await auth.manage(token,account[1],data);
        if (closing || account[1]==='password') setSession('');
        return send(result);
      }
      if (!post && path.startsWith('/edit/')) {
        const relative=path.slice(6)||'index.html';
        if (/^seed-assets\.json\.*$/i.test(relative) || q.getAll('anim').some(id=>!staticBases.includes(id))) notFound();
        if (relative===bodyTransfer || garmentSource(relative)) return sendModel(relative);
        if (/^anim\//i.test(relative) && !staticBases.some(id=>relative==='anim/'+id+'-v3r3.json')) notFound();
        const hair=/^hair\/([a-z]+)\.glb$/.exec(relative);
        if (hair || (relative.endsWith('.glb') && isViewerAsset(relative))) return sendModel(relative,hair);
        const file=asset(site,relative,req,res);
        if (!file) return;
        if (file.type.startsWith('text/html')) {
          localize(file);
          if (language==='en') file.body=Buffer.from(file.body.toString().replace('正在加载人体模型…','Loading model…'));
          if (q.has('import') && (q.has('project') || q.has('version'))) notFound();
          const options={userId:user.id,region,staticOnly:true};
          if (q.has('project')) {
            // Reuse the ownership/version check. Only built-in IDs are safe
            // to embed in the inline script, never any free-form project data.
            const row=projects.read(user,q.get('project'),q.get('version'));
            const outfit=row.payload.look?.wardrobe;
            const slots=['top','bottom','footwear'];
            if (slots.every(slot=>garmentIds.has(outfit?.[slot])))
              options.initialOutfit=Object.fromEntries(slots.map(slot=>[slot,outfit[slot]]));
          }
          const config = JSON.stringify(options);
          const labels=language==='en' ?
            {START:'Opening the editor…',RETRY:'Retry',BACK:'Back to My Studio',SWITCH:'中文'} :
            {START:'正在打开编辑器…',RETRY:'重试',BACK:'返回工作室',SWITCH:'English'};
          const boot=bootTemplate.replace(/\{\{(\w+)\}\}/g,(_,key)=>labels[key]);
          file.body = Buffer.from(file.body.toString().replace('<head>',
            '<head><script>window.__STUDIO_ONLINE__='+config+'</script>').replace('<body>',()=>'<body>'+boot));
          res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; img-src 'self' blob: data:; connect-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
        }
        return send(file);
      }
      if (post && path==='/api/logout') {
        auth.logout(token); setSession('');
        res.writeHead(204); res.end(); return;
      }
      if (!post && path==='/api/admin') return send({...auth.overview(user),usage:usage()});
      if (!post && (path==='/api/admin/audit' || path==='/audit.js')) {
        if (!user.admin) fail(403,'仅站主可以查看管理记录');
        return send(path==='/audit.js' ? asset(portal,'audit.js') : audit.page(q.get('before')));
      }
      if (post && path==='/api/invites') return send(auth.invite(user,data.days));
      if (post && path==='/api/invites/revoke') return send(auth.revokeInvite(user,data.id));
      if (post && path==='/api/access') return send(auth.setAccess(user,data.id,data.enabled));
      const remove = /^\/api\/works\/([a-f0-9-]+)\/remove$/.exec(path);
      if (post && remove) return send(projects.remove(user,remove[1]));
      if (path==='/api/projects') return send(post?projects.save(user,data):projects.list(user,q.get('trash')==='1'));
      const match = /^\/api\/projects\/([a-f0-9-]+)(?:\/(versions|publish|unpublish|delete|restore))?$/.exec(path);
      if (match) {
        const [,id,op]=match;
        if (!post && !op) return send(projects.read(user,id,q.get('version')));
        if (!post && op==='versions') return send(projects.versions(user,id));
        if (post && op && op!=='versions') return send(projects.action(user,id,op,data.version));
      }
      notFound();
    } catch(e) {
      if (res.destroyed) return;
      for (const header of ['Content-Encoding','Content-Length','ETag']) res.removeHeader(header);
      if (e.status===503 && !post && req.headers['sec-fetch-mode']==='navigate') {
        res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
        return res.end(errorMessage(e,language));
      }
      res.writeHead(e.status??500,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:errorMessage(e,language)}));
    } finally {
      if (ownsPasswordSlot) passwordBusy=false;
      if (ownsUploadSlot) uploadBusy=false;
      pending -= reserved;
    }
  });
  if (ownerOnly) server.maxConnections=24;
  server.once('close',()=>db.close());
  return {auth,server,listen(port=0) {
    return new Promise((ok,reject)=>{
      server.once('error',reject);
      server.listen(port,'127.0.0.1',()=>ok('http://127.0.0.1:'+server.address().port));
    });
  }};
}
