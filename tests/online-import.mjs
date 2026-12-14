import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { studioServer } from '../online/server.mjs';
import { browser } from './harness.mjs';

const studio = studioServer({region:'global',filename:':memory:'});
const base = await studio.listen();
const email = 'owner@example.test', password = randomUUID();
const issues = [], posts = [];
let b, p;
try {
  const owner = await studio.auth.seedAdmin(email,password);
  const {code} = studio.auth.invite(owner,1);
  b = await browser();
  p = await b.newPage({viewport:{width:1366,height:830}});
  p.on('pageerror',e=>issues.push(e.message));
  p.on('request',r=>{
    if (r.method()==='POST' && r.url().startsWith(base+'/api/projects')) posts.push(r.postDataJSON());
  });
  const login = async (data,method) => {
    const response = await p.request.post(base+'/api/'+method,{headers:{Origin:base},data});
    assert.equal(response.status(),200);
  };
  const projects = async () => (await (await p.request.get(base+'/api/projects')).json()).projects;
  const start = async () => {
    await p.goto(base+'/#studio');
    await p.getByText('导入静态作品',{exact:true}).click();
    await p.locator('#importOwner').filter({hasText:'海外区 · '+email}).waitFor({timeout:90000});
  };
  const file = data => p.locator('#importFile').setInputFiles({
    name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  const status = text => p.locator('#importStatus').filter({hasText:text}).waitFor({timeout:12000});
  const preview = async () => {
    await p.locator('#importPreview').click();
    await status('已在本机预览');
    await p.waitForTimeout(1900);
  };
  const save = async () => {
    await p.locator('#importSave').click();
    await p.locator('#cloudStatus').filter({hasText:'已打开 v1'}).waitFor({timeout:90000});
    assert.equal(await p.locator('#cloudName').inputValue(),'定格');
    const {hands,look} = await p.evaluate(()=>window.__poseStudio.agent.inspect());
    assert.equal(hands.right,'victory');
    assert.equal(look.scene,'rooftop');
    return new URL(p.url()).searchParams.get('project');
  };
  await login({email,password},'login');
  await start();
  const source = await p.evaluate(async()=>{
    const {PS,agent}=window.__poseStudio;
    const {captureHubItem}=await import('/edit/hub-save.js');
    await agent.applySpec({base:'bboy-stand',hands:{right:'victory'},look:{
      scene:'rooftop',wardrobe:{look:'flow-warmup'},hair:{style:'afro',color:'brown'}}});
    return {asset:PS.assetCode({name:'定格',note:'secret-note'}),code:PS.exportCode(),
      payload:captureHubItem('project',agent.inspect(),null)};
  });
  const hub = {type:'project',format:'project',name:'定格',payload:source.payload};
  await file({...hub,payload:{...hub.payload,sequence:{keyframes:[]}}});
  await status('请选择静态姿势');
  assert.equal(await p.locator('#importSave').isDisabled(),true);
  await file({format:'pose-studio-library@1',assets:[
    {code:'PSK1.example',name:'动画'},{name:'定格',code:source.code,id:'secret-id',note:'secret-note',
      ref:{src:'secret-image'},versions:[{code:'secret-old'}]},{name:'删除',deleted:1,code:source.code},
      {code:source.code},{code:source.code,name:'未命名'}]});
  await p.locator('#importRow').waitFor();
  assert.equal(await p.locator('#importRow option').count(),4);
  await p.locator('#importPreview').click();
  await status('仅支持静态');
  await p.locator('#importRow').selectOption('1');
  await preview();
  mkdirSync('tests/out/online',{recursive:true});
  await p.screenshot({path:'tests/out/online/import.png'});
  const image=await p.locator('#importPanel img').elementHandle();
  await p.locator('#language').click();
  await status('Preview ready');
  assert.equal(await p.getAttribute('#importRow','aria-label'),'Choose a pose');
  assert.deepEqual(await p.locator('#importRow option').allTextContents(),['1 · 动画','2 · 定格','3 · Untitled','4 · 未命名']);
  assert.equal(await p.inputValue('#importRow'),'1');
  assert.equal(await p.inputValue('#importName'),'定格');
  assert.equal(await p.locator('#importOwner').textContent(),'Save to Global · '+email);
  assert.ok(await image.evaluate(el=>el.isConnected && el.naturalWidth>0));
  await p.screenshot({path:'tests/out/online/lang-import.png'});
  await p.locator('#language').click();
  await status('已在本机预览');
  assert.equal(await p.getAttribute('#importRow','aria-label'),'选择一件作品');
  assert.equal(await p.locator('#importRow option').nth(2).textContent(),'3 · 未命名');
  assert.equal(await p.inputValue('#importName'),'定格');
  assert.equal(posts.length,0);
  await p.locator('#importRow').selectOption('0');
  assert.equal(await p.locator('#importSave').isDisabled(),true);
  await p.locator('#importRow').selectOption('1');
  await preview();
  const first = await save();
  assert.ok(first);
  assert.doesNotMatch(JSON.stringify(posts),/secret-|PSA?1\./);
  await start();
  await file(hub);
  await preview();
  assert.equal(posts.length,1);
  const second = await save();
  assert.ok(second && first !== second);
  assert.equal(posts.length,2);
  assert.ok(posts.every(row=>row.id===null && row.baseVersion===0 && row.preview.frames.length===1));
  await start();
  await p.setViewportSize({width:390,height:844});
  await p.locator('#importCode').fill(source.asset);
  await preview();
  assert.ok(await p.locator('#importPanel').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await p.screenshot({path:'tests/out/online/import-mobile.png'});
  await p.getByText('取消',{exact:true}).first().click();
  await p.waitForURL(base+'/#studio');
  const saved=await projects();
  assert.equal(saved.length,2);
  assert.ok(saved.every(x=>!x.publicId && x.version===1));
  await start();
  await p.locator('#importCode').fill(source.asset);
  await preview();
  await login({email:'other@example.test',password,code},'register');
  await p.locator('#importSave').click();
  await p.getByText(/账号已变更/).waitFor();
  assert.deepEqual(await projects(),[]);
  assert.deepEqual(issues,[]);
  console.log('Static import, preview, private copies, cancel and account change passed');
} catch(error) {
  console.log('Import status',await p?.locator('#importStatus,#cloudStatus').allTextContents(),issues);
  throw error;
} finally {
  await b?.close();
  studio.server.close();
}
