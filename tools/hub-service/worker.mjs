// Preview namespace only. The private R2 bucket has no public write or list route.
const enc = new TextEncoder();
function bytes(v) {return Uint8Array.from(atob(v),x=>x.charCodeAt(0));}
const sha=async buf=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(x=>x.toString(16).padStart(2,'0')).join('');
const fail=(code,why)=>new Response(why,{status:code,headers:{'Cache-Control':'no-store'}});
export default {
  async fetch(request,env) {
    const key=new URL(request.url).pathname.slice(1);
    const pointer=key==='channel.json';
    const match=/^(?:catalogs\/([a-f0-9]{64})\.json|files\/([a-f0-9]{64})\.(?:glb|json))$/.exec(key);
    if (!match&&!pointer) return fail(404,'unknown');
    if(['GET','HEAD'].includes(request.method)) {
      const asset=await (request.method==='GET'?env.LIBRARY.get(key):env.LIBRARY.head(key));
      if(!asset) return fail(404,'missing');
      return new Response(asset.body??null,{headers:{
        'Content-Type':key.endsWith('.glb')?'model/gltf-binary':'application/json; charset=utf-8',
        'Content-Length':String(asset.size),'X-Content-Type-Options':'nosniff',
        'Cache-Control':pointer?'no-store':'public, max-age=31536000, immutable',
        'ETag':asset.httpEtag
      }});
    }
    if(request.method!=='PUT') return fail(405,'read only');
    const h=request.headers;
    const digest=h.get('X-Content-SHA256'),prev=h.get('X-Previous')||'-',ts=h.get('X-Time');
    if(!/^[a-f0-9]{64}$/.test(digest)||!/^\d+$/.test(ts)||Math.abs(Date.now()-Number(ts))>180000)
      return fail(403,'publisher required');
    const bodyLimit=pointer?2048:key.startsWith('catalogs/')?8*1024*1024:32*1024*1024;
    if(!h.has('Content-Length')||Number(h.get('Content-Length'))>bodyLimit) return fail(413,'size');
    const pub=await crypto.subtle.importKey('spki',bytes(env.VERIFY_KEY),'Ed25519',false,['verify']);
    async function verify(text,sig){
      try {return await crypto.subtle.verify('Ed25519',pub,bytes(sig),enc.encode(text));}catch{return false;}
    }
    if(!await verify(['studio-put-v1',key,digest,prev,ts].join('\n'),h.get('X-Signature')))
      return fail(403,'publisher required');
    const buf=await request.arrayBuffer();
    if(buf.byteLength>bodyLimit || await sha(buf)!==digest) return fail(400,'checksum');
    if(!pointer) {
      if((match[1]||match[2])!==digest) return fail(400,'key');
      if(!await env.LIBRARY.head(key)) await env.LIBRARY.put(key,buf,{sha256:digest});
      return new Response(null,{status:204});
    }
    const {sha256,signature}=JSON.parse(new TextDecoder().decode(buf));
    if(!/^[a-f0-9]{64}$/.test(sha256)||!await verify('pose-hub-studio@1:'+sha256,signature)
       ||!await env.LIBRARY.head('catalogs/'+sha256+'.json')) return fail(400,'missing catalog');
    const old=await env.LIBRARY.get(key);
    if((old?(await old.json()).sha256:'-')!==prev) return fail(409,'changed');
    const onlyIf=old?{etagMatches:old.etag}:new Headers({'If-None-Match':'*'});
    const written=await env.LIBRARY.put(key,buf,{onlyIf});
    return written?new Response(null,{status:204}):fail(409,'changed');
  }
};
