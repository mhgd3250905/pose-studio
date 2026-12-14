import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';
import { NEXT3_LOOKS } from '../site/wardrobe-palettes.js';

const app=studioServer({region:'cn',filename:':memory:'});
const origin=await app.listen();
const owner={email:'outfit@example.test',password:randomUUID()};
const looks=NEXT3_LOOKS.slice(1,3);
let b,id=null;
try {
  await app.auth.seedAdmin(owner.email,owner.password);
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(owner)});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const user=(await login.json()).user;
  for (const [baseVersion,{top,bottom,footwear,colors}] of looks.entries()) {
    const payload={base:'bboy-stand',pose:{},look:{wardrobe:{top,bottom,footwear,colors}},camera:{}};
    const res=await fetch(origin+'/api/projects',{method:'POST',
      headers:{origin,cookie,'x-studio-user':user.id,'content-type':'application/json'},
      body:JSON.stringify({id,baseVersion,name:'Outfit '+baseVersion,payload,
        preview:{fps:30,frames:[Array(63).fill(0)]}})});
    assert.equal(res.status,200);
    id=(await res.json()).id;
  }
  b=await browser();
  for (const version of [1,2]) {
    // A new browser profile has no saved wardrobe choices.
    const p=await b.newPage();
    const requests=[];
    p.on('request',r=>{
      const path=new URL(r.url()).pathname;
      if (/\/wardrobe\/next3\/.*\.(bin|glb)$/.test(path)) requests.push(path.split('/').pop());
    });
    const session=await p.request.post(origin+'/api/login',{headers:{origin},data:owner});
    assert.equal(session.status(),200);
    await p.goto(origin+'/edit/?project='+id+(version===1?'&version=1':''));
    await p.locator('#cloudSave:enabled').waitFor({timeout:65000});
    await p.waitForLoadState('networkidle');
    const {top,bottom,footwear}=looks[version-1];
    assert.deepEqual(await p.evaluate(()=>window.__poseStudio.wardrobe.selection),{top,bottom,footwear});
    console.log('Fresh context, revision',version,requests);
    assert.deepEqual(requests.sort(),[top,bottom,footwear].map(id=>id+'.bin').sort());
    await p.context().close();
  }
} finally {
  await b?.close();
  app.server.close();
}
