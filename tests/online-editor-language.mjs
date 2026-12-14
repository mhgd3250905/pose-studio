import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

const studio = studioServer({region:'cn',filename:':memory:'});
const base = await studio.listen();
const email = 'owner@example.test', password = randomUUID();
const longTitle = '舞'.repeat(59)+'🎨';
const dir = 'tests/out/online';
const outfit = '[data-kind=wear][data-id=flow-warmup]';
const errors = [];
let b;

async function language(p, lang) {
  const save = p.locator('html[lang="' + lang + '"] #cloudSave:enabled');
  await save.filter({hasText:lang === 'en' ? /^Save to cloud$/ : /^云保存$/}).waitFor({timeout:90000});
}

async function session(p) {
  const {user} = await (await p.request.get(base + '/api/me')).json();
  assert.equal(user.email,email);
  assert.equal(await p.evaluate(() => window.__STUDIO_ONLINE__.userId),user.id);
  return user.id;
}

const inspect = p => p.evaluate(() => {
  const {look,spec} = window.__poseStudio.agent.inspect();
  return {wardrobe:look.wardrobe,pose:spec.pose};
});

async function exercise(width,height,mobile) {
  const title = mobile ? longTitle : '造型';
  const context = await b.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
  context.setDefaultTimeout(30000);
  context.on('page',page => page.on('pageerror',err => errors.push(err.message)));
  const p = await context.newPage();
  const press = loc => mobile ? loc.tap() : loc.click();
  await p.goto(base + '/?lang=en');
  await press(p.getByText('Sign in',{exact:true}));
  await p.fill('[name=email]',email);
  await p.fill('[name=password]',password);
  await press(p.locator('form button'));
  await p.getByText('New project',{exact:true}).waitFor();
  await p.goto(base + '/edit/?lang=en');
  await language(p,'en');
  assert.equal(await p.locator('#language').innerText(),'中文');
  assert.equal(await p.locator('#cloudBar a').innerText(),'‹ Studio');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if (!mobile) {
    assert.equal(await p.locator('#nxRail button[data-area=style]').innerText(),'Style');
    assert.match(await p.locator('#backupChip').getAttribute('title'),/Local library/);
    await p.locator('#saveBtn').click();
    await p.locator('#modalTitle').filter({hasText:'Save to pose library'}).waitFor();
    assert.match(await p.inputValue('#modalBody [name=name]'),/^Neutral stance /);
    assert.equal(await p.inputValue('#modalBody [name=tags]'),'Basic pose');
    await p.locator('#modalBtns').getByText('Cancel',{exact:true}).click();
    await p.fill('#cloudName','   ');
    await press(p.locator('#cloudSave'));
    await p.locator('#cloudStatus').filter({hasText:'Local draft only · Enter a project name.'}).waitFor();
    assert.deepEqual((await (await p.request.get(base+'/api/projects')).json()).projects,[]);
  }
  const owner = await session(p);
  const initial = await inspect(p);
  const doc = await p.evaluateHandle(() => document);
  if (mobile) {
    const projects = async () => (await (await p.request.get(base+'/api/projects')).json()).projects;
    const before = await projects();
    await p.fill('#cloudName',longTitle+'!');
    await press(p.locator('#cloudSave'));
    await p.locator('#cloudStatus').filter({hasText:'Use 60 characters or fewer'}).waitFor();
    assert.equal(await p.inputValue('#cloudName'),longTitle+'!');
    assert.deepEqual(await projects(),before);
  }
  await p.fill('#cloudName',title);
  if (mobile) await press(p.locator('#mWardrobeTab'));
  await press(p.locator(outfit));
  await p.locator(outfit + '[aria-pressed=true]').waitFor();
  const authored = await inspect(p);
  assert.notDeepEqual(authored.wardrobe,initial.wardrobe);
  for (const lang of ['zh-CN','en']) {
    await press(p.locator('#language'));
    await language(p,lang);
    assert.ok(await doc.evaluate(node => node === document),'Language change reloaded the editor');
    assert.equal(await session(p),owner);
    assert.equal(await p.inputValue('#cloudName'),title);
    assert.equal(await p.locator('#cloudBar a').innerText(),lang==='en'?'‹ Studio':'‹ 工作室');
    assert.ok(await p.evaluate(()=>['language','cloudName','cloudSave','cloudStatus'].every(id=>{
      const rect=document.getElementById(id).getBoundingClientRect();
      return rect.width>0 && rect.left>=0 && rect.right<=innerWidth+1;
    })));
    assert.deepEqual(await inspect(p),authored);
  }
  await doc.dispose();
  await press(p.locator('#cloudSave'));
  await p.locator('#cloudStatus').filter({hasText:/^Saved to cloud\b/}).waitFor();
  await p.screenshot({path:dir + '/lang-editor-' + width + '.png'});
  const url = p.url();
  assert.ok(new URL(url).searchParams.get('project'));
  await p.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await language(reopened,'en');
  assert.equal(await session(reopened),owner);
  assert.equal(await reopened.inputValue('#cloudName'),title);
  assert.deepEqual(await inspect(reopened),authored);
  await context.close();
  console.log('Editor language switch and cloud round trip passed at',width);
}

async function storageLimit() {
  const limited = studioServer({region:'global',filename:':memory:',limit:0});
  const url = await limited.listen();
  const p = await b.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
  p.on('pageerror',err=>errors.push(err.message));
  try {
    await limited.auth.seedAdmin(email,password);
    const login = await p.request.post(url+'/api/login',{headers:{Origin:url},data:{email,password}});
    assert.equal(login.status(),200);
    await p.goto(url+'/edit/?lang=en');
    await language(p,'en');
    await p.fill('#cloudName','保存');
    await p.locator('#cloudSave').tap();
    for (const message of ['Local draft only · Storage limit reached. The previous cloud version is safe.',
      '仅存本机 · 存储额度不足，云端原版本已保留','Local draft only · Storage limit reached. The previous cloud version is safe.']) {
      await p.locator('#cloudStatus').filter({hasText:message}).waitFor();
      assert.equal(await p.inputValue('#cloudName'),'保存');
      await p.locator('#language').tap();
    }
    assert.deepEqual((await (await p.request.get(url+'/api/projects')).json()).projects,[]);
    console.log('Storage error switches languages without losing the local edit');
  } finally {
    await p.close();
    limited.server.close();
  }
}

try {
  mkdirSync(dir,{recursive:true});
  await studio.auth.seedAdmin(email,password);
  b = await browser();
  await exercise(1366,768,false);
  await exercise(320,568,true);
  await storageLimit();
  assert.deepEqual(errors,[]);
} finally {
  await b?.close();
  studio.server.close();
}
