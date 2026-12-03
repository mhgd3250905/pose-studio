// UI 截图集：node uishots.mjs <站点目录或 URL> <输出目录> [themes=light,dark]
// 本地目录 → 127.0.0.1:8964。一次只开一个浏览器。
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from './harness.mjs';
const [target, out, THEMES = 'light', PART = 'abc'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, 8964) : null;
const ROOT = local ? 'http://127.0.0.1:8964/' : target.replace(/\/?$/, '/');
const b = await browser();
async function ctx(vp) { const c = await b.newContext({ viewport: vp }); if (!local) await c.route('**/*', async route => { const u = route.request().url();
  try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } }); return c; }
const errsAll = [];
async function page(c, theme) { const p = await c.newPage(); p.on('pageerror', e => errsAll.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errsAll.push(m.text()); }); p.on('dialog', d => d.accept());
  if (theme) await p.addInitScript(t => { try { localStorage.setItem('ps4-theme', t); } catch (e) { } }, theme);
  await p.goto(ROOT, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(900);
  await p.waitForFunction(() => document.querySelector('#libGrid .card img'), null, { timeout: 30000 }).catch(() => { }); return p; }
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const E = (p, f, a) => p.evaluate(f, a);
const has = (p, sel) => E(p, s => !!document.querySelector(s), sel);
try {
  for (const theme of THEMES.split(',')) {
    const T = theme === 'light' ? '' : '-' + theme;
    let c, p;
    if (PART.includes('a')) { c = await ctx({ width: 1366, height: 768 }); p = await page(c, theme);
    await shot(p, `01-1366-default${T}`);
    // 选骨盆 + 转下身 + 参考照片
    await E(p, () => { const S = window.__poseStudio; S.select('pelvis'); S.setInv(true); });
    await p.waitForTimeout(500); await shot(p, `02-1366-pelvis-inv${T}`);
    await E(p, () => { const S = window.__poseStudio; S.setInv(false); S.select('leftThigh'); const cv = document.createElement('canvas'); cv.width = 400; cv.height = 600; const g = cv.getContext('2d'); g.fillStyle = '#8aa7c7'; g.fillRect(0, 0, 400, 600); g.fillStyle = '#fff'; g.font = '60px sans-serif'; g.fillText('PHOTO', 80, 300); S.setRef({ src: cv.toDataURL('image/jpeg', .8), op: .4, s: .8, x: .15, y: 0, flip: false, behind: true }); });
    await p.waitForTimeout(300); await p.click('#refBtn'); await p.waitForTimeout(300); await shot(p, `03-1366-refphoto${T}`);
    await p.click('#refClose').catch(() => { }); await E(p, () => window.__poseStudio.setRef(null));
    // 导出菜单
    await p.click('#exportBtn'); await p.waitForTimeout(250); await shot(p, `04-1366-exportmenu${T}`); await p.keyboard.press('Escape'); await E(p, () => document.body.click());
    // 保存弹窗
    await p.click('#saveBtn'); await p.waitForTimeout(400); await shot(p, `05-1366-savemodal${T}`); await p.keyboard.press('Escape');
    // 标注页（空）、资产页
    await p.click('[data-tab="anno"]'); await p.waitForTimeout(200); await shot(p, `06-1366-annotab${T}`);
    await p.click('[data-tab="asset"]'); await p.waitForTimeout(200); await shot(p, `07-1366-assettab${T}`);
    await p.click('[data-tab="joint"]');
    // 回收站（空）
    await p.click('#libTrash'); await p.waitForTimeout(250); await shot(p, `08-1366-trash${T}`); await p.click('#libTrash');
    // 帮助
    await p.keyboard.press('?'); await p.waitForTimeout(300); await shot(p, `09-1366-help${T}`); await p.keyboard.press('Escape');
    // 专注模式（若有）
    if (await has(p, '#focusBtn')) { await p.keyboard.press('\\'); await p.waitForTimeout(500); await shot(p, `10-1366-focus${T}`); await p.keyboard.press('\\'); await p.waitForTimeout(300); }
    // 悬停 + 吐司
    await E(p, () => (window.__poseStudio.toast || window.__poseStudio.PS.toast)('已保存「示例」', { label: '撤销', fn: () => { } })); await p.waitForTimeout(250); await shot(p, `11-1366-toast${T}`);
    await c.close(); }
    if (PART.includes('b')) { c = await ctx({ width: 1366, height: 768 }); p = await page(c, theme);
    for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 768], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(700); await shot(p, `12-${w}x${h}${T}`); }
    await c.close(); }
    if (PART.includes('c')) {
    c = await ctx({ width: 1366, height: 768 }); p = await c.newPage(); p.on('pageerror', e => errsAll.push('pageerror: ' + e.message));
    if (theme) await p.addInitScript(t => { try { localStorage.setItem('ps4-theme', t); } catch (e) { } }, theme);
    await p.goto(ROOT + '?anim=flare-arm8legs&clean=1', { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(800);
    await E(p, () => window.__poseStudio.goFrame(40)); await p.waitForTimeout(500); await shot(p, `13-1366-flare${T}`); await c.close(); }
  }
} catch (e) { console.error('CRASH', e); }
finally { await b.close(); srv?.close(); console.log('errors', JSON.stringify(errsAll)); }
