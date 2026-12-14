import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

const app = studioServer({region:'global',filename:':memory:'});
const base = await app.listen();
const dir = 'tests/out/online';
mkdirSync(dir,{recursive:true});
const [password,changed,reset] = [randomUUID(),randomUUID(),randomUUID()];
const email = 'artist@example.test';
const issues = [];
let b;
async function login(p,secret,account=email) {
  await p.fill('input[name=email]',account);
  await p.fill('input[name=password]',secret);
  await p.locator('form button').click();
  await p.locator('a[href="/edit/"]').waitFor();
}
async function settings(p,action) {
  await p.getByRole('button',{name:'账号设置'}).click();
  await p.locator('#panel').getByText(action,{exact:true}).click();
}
async function submit(p,fields) {
  for (const [name,value] of Object.entries(fields)) await p.fill('#panel input[name='+name+']',value);
  await p.locator('#panel form button').click();
}
async function fits(p) {
  assert.ok(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],#panel')]
    .every(el=>el.scrollWidth <= el.clientWidth+1)),'page or dialog overflow');
}
async function cancelClosure(p) {
  await p.locator('#panel').getByRole('button',{name:'取消',exact:true}).click();
  await p.locator('dialog[open]').waitFor({state:'hidden'});
}
async function blockedClosure(p,active,trashed) {
  const response = p.waitForResponse(base+'/api/account/closure');
  await settings(p,'注销账号');
  assert.deepEqual(await (await response).json(),{active,trashed,published:0});
  const panel = p.locator('#panel');
  await panel.getByRole('button',{name:'取消',exact:true}).waitFor();
  const text = await panel.innerText();
  assert.match(text,new RegExp('工作室[^0-9]*'+active+'(?![0-9])'));
  assert.match(text,new RegExp('回收站[^0-9]*'+trashed+'(?![0-9])'));
  assert.doesNotMatch(text,/旧动画/);
  assert.equal(await panel.locator('form, input, button:has-text("确认注销")').count(),0);
  await fits(p);
  await cancelClosure(p);
}
async function checkClosure(p,origin,invite,peerInvite) {
  const width = p.viewportSize().width;
  const email = 'close-'+width+'@example.test';
  await p.goto(origin);
  await p.getByText('创作者登录',{exact:true}).click();
  assert.equal((await p.request.get(origin+'/closure.js')).status(),401);
  await p.getByText('有邀请码？注册账号').click();
  await p.fill('input[name=code]',invite.code);
  await login(p,password,email);
  const me = async () => (await (await p.request.get(origin+'/api/me')).json()).user;
  await settings(p,'注销账号');
  const confirm = p.locator('#panel').getByRole('button',{name:'确认注销',exact:true});
  await confirm.waitFor();
  for (const field of ['email','password']) assert.ok((await p.inputValue('#panel input[name='+field+']'))==='');
  await fits(p);
  await p.screenshot({path:dir+'/closure-'+width+'.png'});
  await cancelClosure(p);
  assert.equal((await me()).email,email);
  await settings(p,'注销账号');
  await confirm.waitFor();
  if (peerInvite) {
    // A different tab changed the shared cookie without a BroadcastChannel notification.
    const headers = {Origin:origin};
    const peer = {email:'peer@example.test',password:randomUUID(),code:peerInvite.code};
    assert.ok((await p.request.post(origin+'/api/register',{headers,data:peer})).ok());
    await submit(p,{email,password});
    await p.locator('#error').filter({hasText:'账号已变更'}).waitFor();
    assert.equal((await me()).email,peer.email);
    await cancelClosure(p);
    assert.ok((await p.request.post(origin+'/api/login',{headers,data:{email,password}})).ok());
    await p.reload();
    await settings(p,'注销账号');
  }
  await p.route('**/api/account/close',route=>route.abort(),{times:1});
  await submit(p,{email,password});
  await p.locator('#error').filter({hasText:'未收到注销结果'}).waitFor();
  assert.equal(await p.inputValue('#panel input[name=password]'),'');
  assert.equal((await me()).email,email);
  await p.fill('#panel input[name=email]',email);
  await p.fill('#panel input[name=password]',randomUUID());
  await confirm.click();
  await p.locator('#error').filter({hasText:'密码错误'}).waitFor();
  assert.equal((await me()).email,email);
  await fits(p);
  await p.fill('#panel input[name=email]',email);
  await p.fill('#panel input[name=password]',password);
  const response = p.waitForResponse(origin+'/api/account/close');
  await confirm.click();
  assert.ok((await response).ok());
  await p.locator('#account').getByText('创作者登录',{exact:true}).waitFor();
  await p.locator('h1').filter({hasText:'作品广场'}).waitFor();
  assert.equal(new URL(p.url()).hash,'#gallery');
  assert.equal(await me(),null);
}
async function checkTrash(p) {
  const {user} = await (await p.request.get(base+'/api/me')).json();
  const saved = await p.request.post(base+'/api/projects',{
    headers:{Origin:base,'X-Studio-User':String(user.id)},
    data:{id:null,baseVersion:0,name:'起势',cover:null,
      payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
      preview:{fps:30,frames:[Array(63).fill(0)]}}
  });
  assert.equal(saved.status(),200);
  const {id} = await saved.json();
  const trashIds = async () => (await (await p.request.get(base+'/api/projects?trash=1')).json()).projects.map(row=>row.id);
  const click = name => p.getByRole('button',{name,exact:true}).click();
  async function moveToTrash() {
    await p.locator('.item').filter({hasText:'起势'}).filter({hasText:'私有'}).waitFor();
    await click('删除');
    await click('确认删除');
    await p.getByText('还没有静态工程',{exact:true}).waitFor();
    await p.getByRole('link',{name:'回收站',exact:true}).click();
    await p.getByText('起势',{exact:true}).waitFor();
  }
  await p.reload();
  await blockedClosure(p,1,0);
  await moveToTrash();
  await blockedClosure(p,0,1);
  await click('恢复');
  await click('确认恢复');
  await p.getByText('回收站为空',{exact:true}).waitFor();
  await p.getByRole('link',{name:'返回工作室'}).click();
  await moveToTrash();
  await fits(p);
  await click('彻底删除');
  await fits(p);
  await p.screenshot({path:dir+'/trash-'+p.viewportSize().width+'.png'});
  await click('取消');
  assert.deepEqual(await trashIds(),[id]);
  await click('彻底删除');
  await p.fill('#panel input[name=password]',randomUUID());
  await click('确认彻底删除');
  await p.locator('#error').filter({hasText:'密码'}).waitFor();
  assert.deepEqual(await trashIds(),[id]);
  await p.fill('#panel input[name=password]',password);
  await click('确认彻底删除');
  await p.getByText('回收站为空',{exact:true}).waitFor();
  assert.deepEqual(await trashIds(),[]);
  await p.getByRole('link',{name:'返回工作室'}).click();
  await p.getByText('还没有静态工程',{exact:true}).waitFor();
}
async function getCode(p) {
  const code = await p.locator('#recovery-code').textContent();
  assert.ok(/^GLOBAL-R(?:-[0-9A-F]{8}){4}$/.test(code));
  await fits(p);
  assert.ok(await p.evaluate(value=>![location.href,JSON.stringify(localStorage),JSON.stringify(sessionStorage)]
    .some(text=>text.includes(value)),code));
  await p.getByText('我已保存',{exact:true}).click();
  await p.locator('#recovery-code').waitFor({state:'detached'});
  assert.ok(!((await p.content()).includes(code)));
  return code;
}
try {
  const admin = await app.auth.seedAdmin('owner@example.test',randomUUID());
  const invite = app.auth.invite(admin,1);
  b = await browser();
  const p = await b.newPage({viewport:{width:1366,height:828}});
  const phone = await b.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
  const origins = new Set([base]);
  for (const page of [p,phone]) {
    page.setDefaultTimeout(10000);
    page.on('pageerror',e=>issues.push(e.name));
    page.on('request',r=>{
      const url = new URL(r.url());
      if (!origins.has(url.origin) || url.searchParams.has('code')) issues.push('unexpected request');
    });
  }
  await p.goto(base);
  await p.getByText('创作者登录',{exact:true}).click();
  await p.getByText('有邀请码？注册账号').click();
  await p.fill('input[name=code]',invite.code);
  await login(p,password);
  await p.locator('.empty').filter({hasText:'「云保存」会把工程存入当前账号'}).waitFor();
  await p.locator('.recovery-reminder button').click();
  await submit(p,{password});
  const first = await getCode(p);
  assert.equal(await p.locator('.recovery-reminder').count(),0);
  await phone.goto(base);
  await phone.getByText('创作者登录',{exact:true}).tap();
  await login(phone,password);
  await phone.locator('.empty').filter({hasText:'「导入静态作品」选择文件或粘贴分享码'}).waitFor();
  await fits(phone);
  await checkTrash(p);
  await checkTrash(phone);
  await p.getByRole('button',{name:'账号设置'}).click();
  await p.locator('#panel').getByText('还有 1 处登录。').waitFor();
  await p.locator('.close').click();
  await phone.getByRole('button',{name:'账号设置'}).tap();
  await phone.locator('#panel').getByText('还有 1 处登录。').waitFor();
  await fits(phone);
  await phone.screenshot({path:dir+'/account-phone.png'});
  await phone.locator('#panel').getByText('退出其他设备',{exact:true}).tap();
  await submit(phone,{password});
  await phone.getByText('已退出其他设备',{exact:true}).waitFor();
  assert.equal((await (await p.request.get(base+'/api/me')).json()).user,null);
  await settings(phone,'更换恢复码');
  await submit(phone,{password});
  const second = await getCode(phone);
  assert.ok(first!==second);
  await settings(phone,'修改密码');
  await submit(phone,{password,newPassword:changed,confirmPassword:reset});
  await phone.locator('#error').filter({hasText:'不一致'}).waitFor();
  await submit(phone,{confirmPassword:changed});
  const third = await getCode(phone);
  assert.ok(second!==third);
  await login(phone,changed);
  await p.goto(base);
  await p.getByText('创作者登录',{exact:true}).click();
  await p.getByText('忘记密码',{exact:true}).click();
  await p.screenshot({path:dir+'/account-recover.png'});
  await submit(p,{email,code:second,newPassword:reset,confirmPassword:reset});
  await p.locator('#error').filter({hasText:'无效'}).waitFor();
  await submit(p,{code:third});
  const fourth = await getCode(p);
  assert.ok(third!==fourth);
  assert.equal((await (await phone.request.get(base+'/api/me')).json()).user,null);
  await login(p,reset);
  await p.getByRole('button',{name:'账号设置'}).click();
  await p.locator('#panel').getByText('目前只有这里登录了账号。').waitFor();
  await p.screenshot({path:dir+'/account-settings.png'});
  await p.locator('#panel').getByText('更换恢复码',{exact:true}).click();
  await p.route('**/api/me',route=>route.abort(),{times:1});
  await submit(p,{password:reset});
  await p.locator('#toast').filter({hasText:'网络恢复后'}).waitFor();
  assert.equal(await p.locator('#recovery-code').count(),0);
  await p.reload();
  await settings(p,'更换恢复码');
  await submit(p,{password:reset});
  await getCode(p);
  // Keep closure attempts independent of the per-IP account and purge limit.
  const closure = studioServer({region:'cn',filename:':memory:'});
  try {
    const origin = await closure.listen();
    origins.add(origin);
    const owner = await closure.auth.seedAdmin('owner@example.test',randomUUID());
    await checkClosure(p,origin,closure.auth.invite(owner,1),closure.auth.invite(owner,1));
    await checkClosure(phone,origin,closure.auth.invite(owner,1));
  } finally {
    closure.server.close();
  }
  assert.deepEqual(issues,[]);
  console.log('Account settings, trash, closure, mobile layout, signout, password change and recovery passed');
} finally {
  await b?.close();
  app.server.close();
}
