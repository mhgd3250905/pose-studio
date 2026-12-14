import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

const app = studioServer({region:'global',filename:':memory:'});
const base = await app.listen();
const audit = '/api/admin/audit';
const started = Date.now();
const root = {email:'owner@example.test',password:randomUUID()};
const artist = {email:'creator@example.test',password:randomUUID()};
const issues = [];
let b;

function client(page) {
  const headers = {Origin:base};
  return async (path,data,status=200) => {
    const r = data ? await page.request.post(base+path,{headers,data}) : await page.request.get(base+path);
    assert.equal(r.status(),status,path);
    assert.match(r.headers()['cache-control'],/no-store/);
    if (status!==200) return;
    const result = await r.json();
    if (result.user) headers['X-Studio-User'] = result.user.id;
    return result;
  };
}

async function checkPanel(page,width) {
  await page.setViewportSize({width,height:width===320?568:828});
  if (page.url()!==base+'/#admin') await page.goto(base+'/#admin');
  const button = name => page.getByRole('button',{name,exact:true});
  const panel = page.locator('#panel');
  await button('管理记录').click();
  await panel.getByText('注销账号',{exact:true}).waitFor();
  assert.equal(await panel.locator('.item').count(),20);
  assert.ok(await button('上一页').isDisabled());
  assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],#panel,.item')]
    .every(el=>el.scrollWidth<=el.clientWidth+1)),'audit overflow');
  await page.locator('dialog[open]').screenshot({path:'tests/out/online/audit-'+width+'.png'});
  await button('下一页').click();
  await panel.getByText('第 2 页',{exact:true}).waitFor();
  assert.equal(await panel.locator('.item').count(),3);
  assert.ok(await button('下一页').isDisabled());
  await button('上一页').click();
  await panel.getByText('注销账号',{exact:true}).waitFor();
  await page.locator('dialog .close').click();
  await page.locator('dialog[open]').waitFor({state:'hidden'});
  console.log('Audit panel passed at',width);
}

try {
  await app.auth.seedAdmin(root.email,root.password);
  b = await browser();
  const page = await b.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>issues.push(e.name));
  const admin = client(page), user = client(await b.newPage());
  const restricted = [audit,'/audit.js'];
  for (const url of restricted) await user(url,null,401);
  await admin('/api/login',root);
  assert.deepEqual(await admin(audit),{events:[],more:false});
  for (const cursor of ['0','-1','1.5','abc']) await admin(audit+'?before='+cursor,null,400);
  const invite = () => admin('/api/invites',{days:1});
  for (let i=0;i<6;i++) await invite();
  const revoked = await invite();
  await admin('/api/invites/revoke',{id:revoked.id});
  await user('/api/register',{...artist,code:revoked.code},400);
  const {code} = await invite();
  const {user:{id}} = await user('/api/register',{...artist,code});
  for (const url of restricted) await user(url,null,403);
  await user('/api/invites',{days:1},403);
  await admin('/api/access',{id,enabled:false});
  await admin('/api/access',{id,enabled:true});
  await user('/api/login',artist);
  const changed = await user('/api/account/password',{password:artist.password,newPassword:randomUUID()});
  artist.password = randomUUID();
  await user('/api/recover',{email:artist.email,code:changed.code,newPassword:artist.password});
  await user('/api/login',artist);

  const draft = {id:null,baseVersion:0,name:'私有草稿',cover:null,
    payload:{base:'bboy-stand',pose:{},look:{},camera:{}},preview:{fps:30,frames:[Array(63).fill(0)]}};
  const saved = await user('/api/projects',draft);
  const project = '/api/projects/'+saved.id;
  const change = op => user(project+'/'+op,{version:1});
  await user(project+'/publish',{version:2},409);
  await change('publish');
  await change('unpublish');
  const work = await change('publish');
  await admin('/api/works/'+work.id+'/remove',{});
  await change('delete');
  await change('restore');
  await change('delete');
  await user('/api/account/close',artist,409);
  const {projects:[{trashId}]} = await user('/api/projects?trash=1');
  await user(project+'/purge',{version:1,trashId,password:artist.password});
  await user('/api/account/close',artist);

  const first = await admin(audit);
  assert.equal(first.events.length,20);
  assert.equal(first.more,true);
  const second = await admin(audit+'?before='+first.events.at(-1).id);
  assert.equal(second.more,false);
  for (const result of [first,second]) assert.deepEqual(Object.keys(result).sort(),['events','more']);
  const events = [...first.events,...second.events];
  for (const [i,event] of events.entries()) {
    assert.deepEqual(Object.keys(event).sort(),['action','actor','at','id','target']);
    assert.ok(Number.isSafeInteger(event.id) && event.id>0 && (!i || event.id<events[i-1].id));
    assert.ok(Number.isSafeInteger(event.at) && event.at>=started && event.at<=Date.now());
    for (const ref of [event.actor,event.target]) assert.ok(/^[a-f0-9]{10}$/i.test(ref));
  }
  assert.deepEqual(events.reverse().map(e=>e.action),[
    ...Array(7).fill('inviteCreated'),'inviteRevoked','inviteCreated','accountCreated',
    'accountDisabled','accountEnabled','passwordChanged','passwordReset',
    'workPublished','workWithdrawn','workPublished','workRemoved',
    'projectTrashed','projectRestored','projectTrashed','projectPurged','accountClosed'
  ]);
  const event = action => events.find(e=>e.action===action);
  const owner = event('inviteCreated').actor, creator = event('accountCreated').target;
  assert.notEqual(owner,creator);
  assert.equal(event('accountDisabled').target,creator);
  assert.equal(event('passwordChanged').actor,creator);
  assert.equal(event('workRemoved').actor,owner);
  for (const e of events.filter(e=>/^(work|project)/.test(e.action)))
    assert.equal(e.target,event('workPublished').target);
  mkdirSync('tests/out/online',{recursive:true});
  for (const width of [1366,320]) await checkPanel(page,width);
  assert.deepEqual(issues,[]);
  console.log('Audit HTTP, desktop and 320px checks passed');
} finally {
  await b?.close();
  await new Promise(resolve=>app.server.close(resolve));
}
