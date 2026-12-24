// node tests/felt04-figure.mjs [destination]
import {chromium} from 'playwright';
import {existsSync,mkdirSync} from 'node:fs';
import {serve} from './harness.mjs';
import assert from 'node:assert/strict';

const dest=process.argv[2]||'out/felt04-form';
mkdirSync(dest,{recursive:true});
const server=await serve('site',0);
const root='http://127.0.0.1:'+server.address().port+'/felt04/';
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(chrome)?chrome:undefined),
    args:process.platform==='win32'?['--use-angle=d3d11','--ignore-gpu-blocklist']:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:1040},deviceScaleFactor:1.5});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(root+'standing.html');
  await page.waitForFunction(()=>window.standing04);
  async function check(button,name){
    const target=page.getByRole('button',{name:button,exact:true});
    await target.click();
    assert.equal(await target.getAttribute('aria-pressed'),'true');
    await page.locator('#stage').screenshot({path:dest+'/'+name+'.png'});
  }
  await check('三视对照','standing');
  await page.setViewportSize({width:780,height:1200});
  await check('正面','front');
  await check('斜侧面','quarter');
  await check('侧面','profile');
  await check('背面','back');
  await page.setViewportSize({width:972,height:956});
  await check('肩颈','shoulders');
  await check('手臂与手掌','arm');
  await check('腰胯与腿','legs');
  await check('足部','feet');
  await page.mouse.move(440,390);await page.mouse.down();
  await page.mouse.move(511,429,{steps:3});await page.mouse.up();
  await page.mouse.wheel(0,-160);
  await page.getByRole('button',{name:'复位'}).click();
  assert.equal(await page.locator('#angles [aria-pressed=true]').textContent(),'正面');
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:dest+'/mobile.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(root+'standing.html?costume=1');
  await page.waitForFunction(()=>window.standing04);
  await check('裤脚与鞋','legacy-shoes');
  // The original hand study shares the fibre shader and must remain usable.
  await page.goto(root+'atelier.html');
  await page.waitForFunction(()=>window.handStudy);
  await page.getByRole('button',{name:'掌心'}).click();
  await page.getByRole('button',{name:'半握'}).click();
  assert.deepEqual(errors,[]);
  console.log('Standing views, details, reset, mobile layout and arm study passed.');
}finally{
  await browser?.close();
  server.close();
}
