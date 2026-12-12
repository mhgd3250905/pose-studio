// node tests/next03-studio.mjs [site] [desktop|phone]
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browser, serve} from './harness.mjs';

const models = {next3:['body-next3.glb',3], next2:['body-next2.glb',2], next:['body-next.glb',null], v6j:['body.glb',null]};
const sizes = {desktop:{width:1440,height:900}, phone:{width:390,height:844}};
const base = '?clean=1&ssol=0&anim=bboy-stand&body=next3&top=box-tee&bottom=barrel-pants&footwear=low-sneakers';
const specimens = ['next2/barrel-pants.glb','next2/box-tee.glb','next2/low-sneakers.glb'];

async function check(b, url, device) {
  const phone = device === 'phone', errors = [], requests = [];
  const p = await b.newPage({viewport:sizes[device], isMobile:phone, hasTouch:phone});
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (m.type()==='error' && m.text().includes('THREE.')) errors.push(m.text());
  });
  p.on('request', req => {
    const file = new URL(req.url()).pathname.split('/model/wardrobe/')[1];
    if (file?.endsWith('.glb')) requests.push(file);
  });
  const press = key => phone ? p.tap(key) : p.click(key);
  const open = () => press(phone ? '#mMenuBtn' : '[aria-label="选择人体模型"]');
  const toggle = phone ? '#mInspectBodyBtn' : '#inspectBodyBtn';
  async function ready(id) {
    await p.waitForFunction(mobile => window.__poseStudio?.ready &&
      (!mobile || window.__psMobile?.on && document.querySelector('#mBodyList [data-body=next3]')),
      phone, {timeout:120000});
    const actual = await p.evaluate(() => {
      const s=window.__poseStudio;
      return [s.wardrobe?.catalog.body,s.tissue?.version||null,s.wardrobeError||null,!!s.tissue?.report.glute];
    });
    assert.deepEqual(actual, [...models[id], null, id==='next3']);
    if (id==='next3') assert.match(await p.textContent('#bodyName'), /Next 03/);
  }
  async function appearance(inspect) {
    await p.waitForFunction(value => {
      const w = window.__poseStudio.wardrobe;
      return !w.busy && w.inspecting===value && new URL(location.href).searchParams.get('inspect')===(value?'1':'0');
    }, inspect);
    const state = await p.evaluate(() => {
      const s=window.__poseStudio, body=[], visible=new Set();
      s.bones.pelvis.parent.traverse(m=>{
        if (!m.isSkinnedMesh || m.userData.__outline || m.parent.isSkinnedMesh) return;
        const item=m.userData.wardrobe;
        if (!item) body.push(m.material.uniforms?.uInspectBody?.value);
        else if (m.visible) visible.add(item.id);
      });
      const culled=s.wardrobe.coverageStats.body.some(part=>part.culled>0);
      return {body,visible:[...visible].sort(),culled,pose:s.getState().q};
    });
    assert.ok(state.body.length && state.body.every(x=>x===inspect));
    assert.deepEqual(state.visible, inspect ? [] : ['barrel-pants','box-tee','low-sneakers']);
    assert.equal(state.culled,!inspect);
    return state.pose;
  }
  try {
    await p.goto(url+base, {timeout:120000});
    await ready('next3');
    const pose = await appearance(true);
    assert.deepEqual(requests, ['body-next3.glb']);
    await press(phone?'#mWardrobeTab':'#wardrobePickBtn');
    const tissue=(phone?'#mWardrobePanel':'#wardrobePanel')+' .arm-contact-option input';
    for (const enabled of [false,true]) {
      await press(tissue);
      assert.equal(await p.evaluate(()=>window.__poseStudio.tissue.enabled),enabled);
      assert.deepEqual(await appearance(true),pose);
    }
    if (!phone) await press('#wardrobePickBtn');
    await open();
    assert.equal((await p.textContent(toggle)).trim(),'恢复穿搭');
    await press(toggle);
    assert.deepEqual(await appearance(false),pose);
    assert.deepEqual(requests.slice(1).sort(),specimens);
    await p.reload({timeout:120000});
    await ready('next3');
    await appearance(false);
    await open();
    assert.equal((await p.textContent(toggle)).trim(),'素体检查');
    await press(toggle);
    await appearance(true);
    for (const id of ['next2','next','v6j','next3']) {
      await open();
      await press((phone?'#mBodyList':'#bodyMenu')+' [data-body="'+id+'"]');
      await p.waitForURL(u=>u.searchParams.get('body')===id);
      await ready(id);
    }
    await appearance(true);
    assert.deepEqual(errors,[]);
    console.log('PASS',device,'Next 03 default skin, sample outfit, reload and model menu');
  } finally { await p.close(); }
}
const server = await serve(process.argv[2] || 'site', 0);
let b;
try {
  b = process.platform==='win32' && !process.env.CHROMIUM_PATH
    ? await chromium.launch({args:['--use-gl=angle','--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist']})
    : await browser();
  for (const device of process.argv[3] ? [process.argv[3]] : Object.keys(sizes)) {
    assert.ok(sizes[device]);
    await check(b, 'http://127.0.0.1:'+server.address().port+'/', device);
  }
} finally { await b?.close(); server.close(); }
