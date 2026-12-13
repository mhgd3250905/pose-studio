import fs from 'node:fs';
import {signer,sha} from './signing.mjs';
const name='pose-studio-hub-preview';
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
if(!/^[a-f0-9]{32}$/.test(account)||!token) throw Error('需要 Cloudflare 专用配置');
const api=async (key,method='GET',data)=>{
  const options={Authorization:'Bearer '+token};
  let body=data;
  if(data && !(data instanceof FormData)){options['Content-Type']='application/json';body=JSON.stringify(data)}
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/'+key,{
    method,body,headers:options,redirect:'error',signal:AbortSignal.timeout(45000)});
  const json=await res.json().catch(()=>({}));
  if(!res.ok||!json.success)throw Error(key+' HTTP '+res.status+' '+(json.errors||[]).map(x=>x.code+' '+x.message?.replace(/[a-f\d]{24,}/ig,'[id]')).join(',').slice(0,280));
  return json.result;
};
const settings=new URL('../hub-channel.json',import.meta.url);
const [sub,buckets,scripts]=await Promise.all(['workers/subdomain','r2/buckets','workers/scripts'].map(p=>api(p)));
if(!sub?.subdomain)throw Error('缺少测试子域');
const url='https://'+name+'.'+sub.subdomain+'.workers.dev';
const old=fs.existsSync(settings)?JSON.parse(fs.readFileSync(settings)):null;
const script=scripts.find(s=>s.id===name), bucket=buckets.buckets.find(b=>b.name===name);
if(!old&&(script||bucket))throw Error('已有同名资源，未更改');
const key=signer(!old);
if(old&&(old.url!==url||old.publicKey!==key.publicKey))throw Error('配置与现有签名不匹配');
const source=fs.readFileSync(new URL('./worker.mjs',import.meta.url));
if(!old)fs.writeFileSync(settings,JSON.stringify({url,publicKey:key.publicKey},null,2)+'\n',{flag:'wx'});
if(!bucket){await api('r2/buckets','POST',{name});console.log('bucket created');}
const endpoint='workers/scripts/'+name;
if(script&&!process.argv.includes('--update-preview'))throw Error('预览资源已存在，更新须明确指定 --update-preview');
const data=new FormData();
data.set('metadata',JSON.stringify({main_module:'worker.mjs',compatibility_date:'2025-09-01',
  bindings:[{name:'LIBRARY',type:'r2_bucket',bucket_name:name},{name:'VERIFY_KEY',type:'plain_text',text:key.verifyKey}]}));
data.set('worker.mjs',new Blob([source],{type:'application/javascript+module'}),'worker.mjs');
const r=await api(endpoint,'PUT',data);
await api(endpoint+'/subdomain','POST',{enabled:true,previews_enabled:false});
console.log(JSON.stringify({name,workerSha:sha(source),deployed:r.modified_on||true}));
