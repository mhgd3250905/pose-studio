import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';

const studio = studioServer({region:'cn', filename:':memory:'});
const base = await studio.listen();
const password = randomUUID();
const owner = 'owner@example.test';
const original = '云端原稿', offline = '离线修改';
const issues = [];
let b;
try {
  const admin = await studio.auth.seedAdmin(owner,password);
  const {code} = studio.auth.invite(admin,1);
  b = await browser();
  // Keep one browser profile across tab closes and account switches.
  const context = await b.newContext({viewport:{width:1366,height:830}});
  async function login(email,invite) {
    const res = await context.request.post(base + (invite ? '/api/register' : '/api/login'), {
      headers:{Origin:base}, data:{email,password,code:invite}
    });
    assert.equal(res.status(),200);
    assert.equal((await res.json()).user.email,email);
  }
  async function editor(url,decision) {
    const p = await context.newPage();
    const dialogs = [];
    p.on('pageerror',e => issues.push(e.message));
    p.on('dialog',d => {
      dialogs.push([d.type(),d.message()]);
      return decision === 'restore' ? d.accept() : d.dismiss();
    });
    await p.goto(url);
    await p.locator('#cloudSave:enabled').waitFor({timeout:90000});
    assert.equal(dialogs.length,decision ? 1 : 0);
    if (decision) {
      assert.equal(dialogs[0][0],'confirm');
      assert.match(dialogs[0][1],decision==='restore' ? /Restore the unsynced draft “离线修改”/ : /本机草稿「离线修改」.*恢复/);
    }
    return p;
  }
  const drafts = p => p.evaluate(async() => {
    const {store} = await import('/edit/store.js');
    return (await store.kvPrefix('online:draft:')).map(d => d.name);
  });
  const status = (p,text) => p.locator('#cloudStatus').filter({hasText:text}).waitFor();
  const hands = p => p.evaluate(() => window.__poseStudio.agent.inspect().hands);
  await login(owner);
  const fresh = base + '/edit/';
  const first = await editor(fresh);
  await first.locator('#cloudName').fill(original);
  await first.locator('#cloudSave').click();
  await status(first,'已云保存 v1');
  const url = first.url();
  assert.ok(new URL(url).searchParams.get('project'));
  assert.equal(await first.evaluate(()=>typeof window.__poseStudio.agent.loadSequence),'undefined');
  await first.waitForTimeout(1900);
  assert.equal((await (await first.request.get(base+'/api/projects')).json()).projects[0].version,1);
  const before = await hands(first);
  await first.locator('#language').click();
  await status(first,'Saved to cloud');
  await context.setOffline(true);
  await first.evaluate(() => window.__poseStudio.agent.applySpec({base:'bboy-stand',hands:{right:'victory'}}));
  const after = await hands(first);
  assert.notDeepEqual(after,before);
  await first.locator('#cloudName').fill(offline);
  await status(first,'Local draft only · Offline.');
  await first.locator('#language').click();
  await status(first,'仅存本机 · 断网');
  assert.deepEqual(await drafts(first),[offline]);
  await first.close();
  await context.setOffline(false);

  await login('other@example.test',code);
  const other = await editor(fresh);
  assert.deepEqual(await drafts(other),[]);
  await other.close();

  await login(owner);
  const declined = await editor(url,'decline');
  await status(declined,'已打开 v1');
  assert.equal(await declined.locator('#cloudName').inputValue(),original);
  assert.deepEqual(await hands(declined),before);
  assert.deepEqual(await drafts(declined),[offline]);
  await declined.close();

  const recovered = await editor(url+'&lang=en','restore');
  await status(recovered,'Local draft restored');
  await recovered.locator('#language').click();
  await status(recovered,'已恢复本机草稿');
  assert.equal(await recovered.locator('#cloudName').inputValue(),offline);
  assert.deepEqual(await hands(recovered),after);
  await recovered.locator('#cloudSave').click();
  await status(recovered,'已云保存 v2');
  assert.equal(recovered.url(),url);
  assert.deepEqual(await drafts(recovered),[]);
  await recovered.close();

  const synced = await editor(url);
  await status(synced,'已打开 v2');
  assert.equal(await synced.locator('#cloudName').inputValue(),offline);
  assert.deepEqual(await hands(synced),after);
  assert.deepEqual(issues,[]);
  console.log('Offline reopen, account isolation, decline, recovery and cloud reload passed');
} finally {
  await b?.close();
  studio.server.close();
}
