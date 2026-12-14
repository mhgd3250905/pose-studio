import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

mkdirSync('tests/out/online',{recursive:true});
const studio = studioServer({region:'cn',filename:':memory:'});
const base = await studio.listen();
const password = randomUUID(), title = '保存 {{ALT}}';
await studio.auth.seedAdmin('owner@example.test', password);
const b = await browser(), issues = [];
async function page(width = 1366) {
  const p = await b.newPage({viewport:{width,height:830}});
  p.setDefaultTimeout(20000);
  p.on('pageerror', e => issues.push(e.message));
  await p.goto(base+'/?discard=1#gallery');
  await p.getByText('创作者登录',{exact:true}).waitFor();
  assert.equal(await p.locator('html').getAttribute('lang'),'zh-CN');
  assert.equal(await p.locator('#language').getAttribute('href'),'/?lang=en#gallery');
  await p.locator('#language').click();
  await p.locator('html[lang=en] #account button').waitFor();
  return p;
}
async function shot(p, name) {
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), name);
  await p.screenshot({path:'tests/out/online/lang-'+name+'.png',fullPage:true});
}
const click = (p,name) => p.getByText(name,{exact:true}).click();
async function submit(p, email) {
  await p.locator('[name=email]').fill(email);
  await p.locator('[name=password]').fill(password);
  await p.locator('form button').click();
}

async function entryLimit(entryBytes) {
  const service=studioServer({region:'global',filename:':memory:',entryBytes});
  const url=await service.listen();
  const guest=await b.newPage({viewport:{width:320,height:640}});
  try {
    const response=await guest.goto(url+'/?lang=en');
    if (entryBytes===0) {
      assert.equal(response.status(),503);
      assert.match(await guest.locator('body').innerText(),/signed-out visits/);
      const zh=await guest.goto(url+'/?lang=zh');
      assert.equal(zh.status(),503);
      assert.match(await guest.locator('body').innerText(),/未登录入口流量/);
    } else {
      assert.equal(response.status(),200);
      assert.equal(await guest.locator('h1').innerText(),'Gallery');
      assert.match(await guest.locator('#content').innerText(),/data limit/);
      assert.doesNotMatch(await guest.locator('body').innerText(),/\{\{|undefined/);
    }
  } finally {
    await guest.close();
    service.server.close();
  }
}

try {
  await entryLimit(0);
  await entryLimit(5200);
  const owner = await page();
  let audits = 0;
  owner.on('request',r=>{ if (new URL(r.url()).pathname === '/audit.js') audits++; });
  await click(owner,'Sign in');
  await submit(owner,'owner@example.test');
  await click(owner,'Admin');
  await owner.getByText('Creator accounts').waitFor();
  await owner.getByText(/Signed-out visits: .*32 MiB/).waitFor();
  assert.equal(audits,0);
  await shot(owner,'admin');
  await click(owner,'Create invite code');
  await click(owner,'Generate');
  const invite = await owner.getByLabel('One-time invite code').inputValue();
  await owner.getByLabel('Close',{exact:true}).click();
  await owner.getByText('Unused',{exact:true}).waitFor();
  await click(owner,'Audit log');
  await owner.locator('#panel .item h3').first().waitFor();
  assert.equal(audits,1);
  assert.equal(await owner.locator('#panel .item h3').first().textContent(),'Create invite code');
  await shot(owner,'audit');

  const p = await page(320);
  await click(p,'Sign in');
  await click(p,'Have an invite? Sign up');
  await shot(p,'signup');
  await p.locator('[name=code]').fill('invalid-invite');
  // A second tab using Chinese must not change this form's error language.
  await p.request.get(base+'/?lang=zh');
  await submit(p,'artist@example.test');
  await p.locator('#error').filter({hasText:'This invite code is invalid'}).waitFor();
  await p.request.get(base+'/?lang=en');
  await p.locator('[name=code]').fill(invite);
  await p.locator('form button').click();
  await p.getByText('New project',{exact:true}).waitFor();
  await p.locator('.empty').filter({hasText:'Save to cloud keeps your project private'}).waitFor();
  await shot(p,'new-studio');
  await click(p,'Account settings');
  await p.locator('#panel').getByText('Change password').waitFor();
  await shot(p,'settings');
  await p.getByLabel('Close',{exact:true}).click();
  await click(p,'Trash');
  await p.getByText('Trash is empty').waitFor();
  await shot(p,'trash');
  await p.locator('#language').click();
  await p.getByText('回收站为空').waitFor();
  await p.locator('#language').click();
  await p.getByText('Trash is empty').waitFor();

  // A legacy static preview exercises the signed-in viewer without downloading models.
  const frame = [
    0,920,0, 0,1060,0, 0,1190,0, 0,1300,0, 0,1460,0, 0,1520,0,
    180,1390,0, 440,1480,0, 550,1720,0, -180,1390,0, -430,1220,0, -660,1120,0,
    90,920,0, 150,490,20, 210,60,0, -90,920,0, -150,490,20, -210,60,0,
    0,1740,0, 230,60,145, -230,60,145
  ];
  const cover = await p.evaluate(()=>{
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#25282f';
    ctx.fillRect(0,0,480,300);
    ctx.fillStyle = '#ff704c';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Pose Studio',240,165);
    return canvas.toDataURL('image/jpeg');
  });
  const {user} = await (await p.request.get(base+'/api/me')).json();
  const saved = await p.request.post(base+'/api/projects',{
    headers:{Origin:base,'X-Studio-User':String(user.id)},
    data:{id:null,baseVersion:0,name:title,cover,preview:{fps:30,frames:[frame]},
      payload:{base:'bboy-stand',pose:{},look:{},camera:{}}}
  });
  assert.equal(saved.status(),200);
  await click(p,'Back to My Studio');
  await click(p,'Publish');
  assert.ok((await p.locator('#panel p').innerText()).includes(title));
  await shot(p,'publish');
  await p.locator('#panel button.primary').click();
  await p.getByText('View work',{exact:true}).waitFor();
  await shot(p,'studio');
  await click(p,'View work');
  await p.locator('#view').waitFor();
  await shot(p,'viewer');
  const canvas = await p.locator('#stage').elementHandle();
  for (const reset of ['视角复位','Reset view']) {
    await p.locator('#language').click();
    assert.equal(await p.locator('#reset').textContent(),reset);
    assert.equal(await p.locator('#name').textContent(),title);
    assert.ok(await canvas.evaluate(el=>el.isConnected));
  }

  const guest = await page();
  await guest.locator('.work').waitFor();
  assert.equal(await guest.locator('.work h3').textContent(),title);
  await shot(guest,'gallery');
  await guest.locator('.work').click();
  await guest.locator('.still img').evaluate(img=>img.decode());
  assert.equal(await guest.locator('script,canvas').count(),0);
  assert.equal(await guest.locator('.still img').getAttribute('alt'),'Artwork');
  assert.equal(await guest.locator('h1').textContent(),title);
  await shot(guest,'still');
  await guest.locator('#language').click();
  await guest.locator('html[lang=zh-CN] .still img').waitFor();
  assert.equal(await guest.locator('.still img').getAttribute('alt'),'作品画面');
  assert.equal(await guest.locator('h1').textContent(),title);
  assert.deepEqual(issues,[]);
  console.log('Portal and viewer language checks passed');
} finally {
  await b.close();
  studio.server.close();
}
