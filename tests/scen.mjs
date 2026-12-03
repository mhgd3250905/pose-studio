// 以开哥视角走一遍：新建三角撑 → 放照片 → 固定右手 → 拖手脚 → 底版对照 → 存 → 再建一个 → 库里翻
import fs from 'node:fs'; import { serve, browser, open } from './harness.mjs';
const out = process.argv[2], SITE = process.argv[3] || decodeURIComponent(new URL('../site', import.meta.url).pathname); fs.mkdirSync(out, { recursive: true });   // 可选第 2 参数指定站点目录，默认本仓库 site/
const srv = await serve(SITE, 8962); const b = await browser();
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
try {
  const { p, errs } = await open(b, 'http://127.0.0.1:8962/', { width: 1366, height: 768 }); p.on('dialog', d => d.accept());
  await p.click('#newBtn'); await p.waitForTimeout(200); await shot(p, 's1-newmenu');
  await p.click('#newMenu button:has-text("三角撑")'); await p.waitForTimeout(800);
  await p.setInputFiles('#refFile', decodeURIComponent(new URL('./fixtures/kaige-airchair-a-01-v0.png', import.meta.url).pathname)); await p.waitForTimeout(800); await shot(p, 's2-photo');
  await p.click('#refClose');
  await p.selectOption('#pinSel', 'rightHand'); await p.click('[data-tool="ik"]'); await p.waitForTimeout(300);
  await p.evaluate(() => window.__poseStudio.setIkEnd('leftFoot')); await p.waitForTimeout(300); await shot(p, 's3-ik');
  await p.evaluate(() => { const S = window.__poseStudio, T = S.ikTarget; S.beginEdit(); S.ikBegin(); const p0 = S.wp('leftFoot'); T.position.set(p0[0] + 0.15, p0[1] + 0.2, p0[2]); S.solveIK('leftFoot', T.position); S.endEdit(); });
  await p.click('#tgGhost'); await p.waitForTimeout(500); await shot(p, 's4-ghost');
  await p.keyboard.press('Control+s'); await p.waitForSelector('#modal:not([hidden]) input[name=name]'); await shot(p, 's5-savedlg');
  await p.fill('#modal input[name=name]', '三角撑 抬左腿'); await p.click('#modalBtns button.primary');
  await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length === 2, null, { timeout: 30000 });
  await p.click('[data-tab="asset"]'); await p.waitForTimeout(300); await shot(p, 's6-assettab');
  await p.click('#newBtn'); await p.click('#newMenu button:has-text("单手倒立")'); await p.waitForTimeout(800);
  await p.evaluate(() => { const S = window.__poseStudio; S.select('leftThigh'); S.beginEdit(); S.setJointEuler('leftThigh', [-60, 0, 30]); S.endEdit(); });
  await p.click('#newBtn'); await p.click('#newMenu button:has-text("站姿")'); await p.waitForTimeout(500); await shot(p, 's7-confirmleave');
  await p.click('#modalBtns button:has-text("取消")');
  await p.keyboard.press('PageDown'); await p.waitForTimeout(500); await shot(p, 's8-pgdn-confirm');
  await p.click('#modalBtns button:has-text("不保存")'); await p.waitForTimeout(1500); await shot(p, 's9-opened');
  console.log(JSON.stringify(await p.evaluate(() => ({ doc: window.__poseStudio.PS.lib.doc.name, base: window.__poseStudio.PS.base }))), errs);
} finally { await b.close(); srv.close(); }
