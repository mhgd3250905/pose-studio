// v4r6 关节快捷选择悬浮按钮回归：node jointfab.mjs <站点目录或 URL> <输出目录>
// 390×844 触屏（CDP 触摸）：按钮位置/尺寸/不冲突、展开、逐个点全部 20 个关节确认选中正确并自动收起、高亮、点空白收起不误操作、
// 抽屉收起时可用、拖手脚模式、横屏 844×390、电脑端不出现。本地目录 → 127.0.0.1:8961；URL → curl 转发。一次只开一个浏览器。
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from './harness.mjs';
const PORT = +(process.env.PORT || 8961);   // 端口可用环境变量 PORT 覆盖（同机多任务时避开占用）
const [target, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, PORT) : null;
const ROOT = local ? 'http://127.0.0.1:' + PORT + '/' : target.replace(/\/?$/, '/');
const R = {}; let nfail = 0;
const ok = (k, v, info) => { R[k] = { ok: !!v, ...(info !== undefined ? { info } : {}) }; if (!v) nfail++; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await browser();
async function ctx(vp, touch = true) {
  const c = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  if (!local) await c.route('**/*', async route => { const u = route.request().url();
    try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } });
  return c;
}
async function page(c, q = '') {
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(ROOT + q, { waitUntil: 'load', timeout: 150000 });
  await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile, null, { timeout: 200000 });
  await p.waitForTimeout(1200);
  if (await p.isVisible('#modal:not([hidden])')) { await p.click('#modalBtns button.primary'); await p.waitForTimeout(300); }
  return { p, errs, cdp: await c.newCDPSession(p) };
}
const E = (p, f, a) => p.evaluate(f, a);
const T = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: i, radiusX: 6, radiusY: 6, force: 1 })) });
async function tap(cdp, x, y) { await T(cdp, 'touchStart', [[x, y]]); await sleep(60); await T(cdp, 'touchEnd', []); await sleep(260); }
// 浮层有 0.24 s 弹出动画：量节点位置前等动画结束（量到缩放中的位置会点偏）
const settle = p => p.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => 0))));
const rectOf = (p, sel) => E(p, s => { const e = document.querySelector(s); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, sel);
const overlap = (a, c) => a && c && a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
const inside = (a, c) => a && c && a.l >= c.l - 0.5 && a.r <= c.r + 0.5 && a.t >= c.t - 0.5 && a.b <= c.b + 0.5;
const st = p => E(p, () => ({ ...window.__psMobile.state(), open: window.__psMobile.jointPopOpen, M: window.__poseStudio.mob.selected, name: document.getElementById('mSelName').textContent }));
const nodes = async p => { await settle(p); return nodes0(p); };
const nodes0 = p => E(p, () => [...document.querySelectorAll('#mMap3 .jp')].map(b => { const r = b.getBoundingClientRect(); return { id: b.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, sel: b.classList.contains('sel') }; }));
async function allJoints(p, cdp, tag) {
  const fab = await rectOf(p, '#mJointFab'); const bad = []; let n = 0;
  const ids = (await nodes(p)).map(o => o.id);
  for (const id of ids) {
    if (!(await st(p)).open) await tap(cdp, fab.cx, fab.cy);
    const ns = await nodes(p), me = ns.find(o => o.id === id);
    await tap(cdp, me.x, me.y);
    const s = await st(p), J = await E(p, id => window.__poseStudio.mob.J[id].name, id);
    // 重新展开看高亮：只有这一个 .sel，抽屉两处小人图也同步
    await tap(cdp, fab.cx, fab.cy);
    const hl = await E(p, id => ({ pop: [...document.querySelectorAll('#mMap3 .jp.sel')].map(b => b.dataset.id), drawer: [...document.querySelectorAll('#mMap2 .jp.sel')].map(b => b.dataset.id), lab: document.getElementById('mJpSel').textContent }), id);
    const good = s.sel === id && s.M === id && !s.open && s.name === J && hl.pop.length === 1 && hl.pop[0] === id && hl.drawer[0] === id && hl.lab.includes(J);
    if (!good) bad.push({ id, s, hl }); n++;
  }
  await tap(cdp, fab.cx, fab.cy);   // 收起
  ok(`${tag} tap every joint in popover → selected, auto-close, highlighted (${n})`, n === 20 && !bad.length, bad.slice(0, 3));
}
try {
  // ---------- 390×844 竖屏 ----------
  let c = await ctx({ width: 390, height: 844 }); let { p, errs, cdp } = await page(c);
  ok('J0 mobile mode on', await E(p, () => window.__psMobile.on));
  const fab = await rectOf(p, '#mJointFab'), stage = await rectOf(p, '#stage'), mode = await rectOf(p, '#mMode'), views = await rectOf(p, '#mViews'), drawer = await rectOf(p, '#mDrawer');
  ok('J1 FAB visible, round ≥ 44 px, bottom-right of canvas above drawer, same height as 旋转/拖手脚 bar',
    fab && fab.w >= 44 && fab.h >= 44 && stage.r - fab.r <= 12 && fab.b <= drawer.t + 0.5 && drawer.t - fab.b <= 12 && Math.abs(fab.b - mode.b) <= 4 && !overlap(fab, mode) && !overlap(fab, views),
    { fab, mode: [mode.l, mode.r, mode.b], drawerTop: drawer.t, stageR: stage.r });
  await E(p, () => window.__psMobile.select('leftForearm')); await sleep(300);
  const fine = await rectOf(p, '#mFine');
  ok('J2 no clash with 细 button (shown when a joint is selected)', fine && !overlap(fab, fine) && !overlap(fine, mode), { fine });
  await E(p, () => window.__psMobile.deselect()); await sleep(200);
  // 展开
  await tap(cdp, fab.cx, fab.cy); await sleep(250); await settle(p);
  let s = await st(p); const pop = await rectOf(p, '#mJointPop'), top = await rectOf(p, '#mTop');
  ok('J3 tap FAB → popover opens (aria-expanded), inside canvas, not over top bar / drawer / FAB',
    s.open && (await E(p, () => document.getElementById('mJointFab').getAttribute('aria-expanded'))) === 'true' && inside(pop, stage) && !overlap(pop, top) && !overlap(pop, drawer) && !overlap(pop, fab), { pop, stage });
  const ns = await nodes(p); const minHit = Math.min(...ns.map(o => Math.min(o.w, o.h)));
  ok('J4 20 joint nodes, each hit box ≥ 44 px', ns.length === 20 && minHit >= 44, { n: ns.length, minHit });
  await p.screenshot({ path: `${out}/J-390-open.png` });
  // 点按钮收起
  await tap(cdp, fab.cx, fab.cy); s = await st(p);
  ok('J5 tap FAB again → closes', !s.open);
  // 逐个关节
  await allJoints(p, cdp, 'J6 portrait');
  // 点空白收起：不选中、不转动、不转视角
  await E(p, () => window.__psMobile.select('rightShin')); await sleep(200);
  await tap(cdp, fab.cx, fab.cy);
  const q0 = await E(p, () => JSON.stringify(window.__poseStudio.getState().q)), cam0 = await E(p, () => window.__poseStudio.mob.camera.position.toArray().join());
  await settle(p);
  const em = await E(p, () => { const r = document.getElementById('stage').getBoundingClientRect(), bad = ['mJointPop', 'mJointFab', 'mMode', 'mViews', 'mFine'].map(id => document.getElementById(id)).filter(e => e && e.offsetParent).map(e => e.getBoundingClientRect());
    for (let y = r.top + 20; y < r.bottom - 20; y += 10) for (let x = r.left + 14; x < r.right - 60; x += 10) if (!bad.some(b => x > b.left - 8 && x < b.right + 8 && y > b.top - 8 && y < b.bottom + 8)) return [x, y]; return null; });
  await T(cdp, 'touchStart', [em]); for (let k = 1; k <= 6; k++) { await T(cdp, 'touchMove', [[em[0] + k * 8, em[1]]]); await sleep(25); } await T(cdp, 'touchEnd', []); await sleep(300);
  s = await st(p);
  const q1 = await E(p, () => JSON.stringify(window.__poseStudio.getState().q)), cam1 = await E(p, () => window.__poseStudio.mob.camera.position.toArray().join());
  ok('J7 tap/drag outside closes popover and does nothing else', !s.open && s.sel === 'rightShin' && q0 === q1 && cam0 === cam1, { open: s.open, sel: s.sel, poseSame: q0 === q1, camSame: cam0 === cam1 });
  // 点抽屉按钮（外部）只收起，不触发
  await tap(cdp, fab.cx, fab.cy);
  const rs = await rectOf(p, '#mReset'); const q2 = await E(p, () => window.__poseStudio.mob.jointEuler('rightShin').join());
  await E(p, () => window.__poseStudio.setJointEuler('rightShin', [30, 0, 0])); const q3 = await E(p, () => window.__poseStudio.mob.jointEuler('rightShin').join());
  await tap(cdp, rs.cx, rs.cy); s = await st(p); const q4 = await E(p, () => window.__poseStudio.mob.jointEuler('rightShin').join());
  ok('J8 tap on a drawer button while open = just close (button not fired)', !s.open && q4 === q3, { q2, q3, q4 });
  // 拖手脚模式下也能用（与抽屉小人图一致：切回旋转并选中）
  await p.tap('#mMode [data-mm="ik"]'); await sleep(200);
  await tap(cdp, fab.cx, fab.cy); let me = (await nodes(p)).find(o => o.id === 'spineUpper'); await tap(cdp, me.x, me.y); s = await st(p);
  ok('J9 in 拖手脚 mode: popover select works (switches to 旋转)', s.sel === 'spineUpper' && s.tool === 'rotate' && !s.open, s);
  // 抽屉收起时
  await p.tap('#mCollapse'); await sleep(500);
  const stage2 = await rectOf(p, '#stage'), fab2 = await rectOf(p, '#mJointFab'), drawer2 = await rectOf(p, '#mDrawer');
  await tap(cdp, fab2.cx, fab2.cy); await settle(p); const pop2 = await rectOf(p, '#mJointPop');
  me = (await nodes(p)).find(o => o.id === 'leftFoot'); await tap(cdp, me.x, me.y); s = await st(p);
  ok('J10 drawer collapsed: FAB above drawer, popover inside canvas, select works', fab2.b <= drawer2.t + 0.5 && inside(pop2, stage2) && s.sel === 'leftFoot' && !s.open && s.name === (await E(p, () => window.__poseStudio.mob.J.leftFoot.name)), { fab2: [fab2.t, fab2.b], drawerTop: drawer2.t, pop2, stage2, s });
  await tap(cdp, fab2.cx, fab2.cy); await sleep(200); await p.screenshot({ path: `${out}/J-390-collapsed-open.png` }); await tap(cdp, fab2.cx, fab2.cy);
  await p.tap('#mCollapse'); await sleep(400);
  // 副页打开时收起
  // 浮层开着时点顶栏菜单 = 第一下只收起（与点其他外部一致），第二下才打开菜单；程序打开副页也会先收起浮层
  await tap(cdp, fab.cx, fab.cy); const mb = await rectOf(p, '#mMenuBtn'); await tap(cdp, mb.cx, mb.cy); s = await st(p); const m1 = await E(p, () => document.getElementById('mMenu').hidden);
  await tap(cdp, mb.cx, mb.cy); const m2 = await E(p, () => document.getElementById('mMenu').hidden); await E(p, () => window.__psMobile.closeSheets());
  await tap(cdp, fab.cx, fab.cy); await E(p, () => window.__psMobile.openSheet('share')); const s3 = await st(p), m3 = await E(p, () => document.getElementById('mShare').hidden);
  ok('J11 menu while open: 1st tap closes popover only, 2nd opens menu; opening a sheet closes the popover', !s.open && m1 && !m2 && !s3.open && !m3, { m1, m2, s3open: s3.open, m3 });
  await E(p, () => window.__psMobile.closeSheets());
  ok('J12 no page errors (portrait)', !errs.length, errs.slice(0, 5));
  await c.close();
  // ---------- 横屏 844×390 ----------
  ({ p, errs, cdp } = await page(c = await ctx({ width: 844, height: 390 })));
  const lf = await rectOf(p, '#mJointFab'), ls = await rectOf(p, '#stage'), lm = await rectOf(p, '#mMode'), ld = await rectOf(p, '#mDrawer');
  ok('J13 landscape: FAB inside canvas bottom-right, not over drawer column / mode bar', lf && inside(lf, ls) && ls.r - lf.r <= 12 && !overlap(lf, ld) && !overlap(lf, lm) && Math.abs(lf.b - lm.b) <= 4, { lf, ls: [ls.r, ls.b], ld: ld.l });
  await tap(cdp, lf.cx, lf.cy); await settle(p); const lp = await rectOf(p, '#mJointPop'); const lns = await nodes(p);
  ok('J14 landscape: popover fits inside canvas, nodes ≥ 44 px, does not cover FAB', inside(lp, ls) && !overlap(lp, lf) && Math.min(...lns.map(o => Math.min(o.w, o.h))) >= 44, { lp, side: await E(p, () => document.getElementById('mJointPop').classList.contains('side')) });
  await p.screenshot({ path: `${out}/J-844-open.png` });
  await tap(cdp, lf.cx, lf.cy);
  await allJoints(p, cdp, 'J15 landscape');
  ok('J16 no page errors (landscape)', !errs.length, errs.slice(0, 5));
  await c.close();
  // ---------- 电脑端：不出现 ----------
  ({ p, errs } = await page(c = await ctx({ width: 1366, height: 768 }, false), '?mobile=0'));
  ok('J17 desktop: FAB / popover / bubble not shown', await E(p, () => !window.__psMobile.on && ['mJointFab', 'mJointPop', 'mBubble'].every(id => { const e = document.getElementById(id); return !e || getComputedStyle(e).display === 'none'; })));
  await c.close();
} catch (e) { console.log('CRASH', e.stack); nfail++; }
fs.writeFileSync(`${out}/result.json`, JSON.stringify(R, null, 1));
console.log(`SUMMARY ${Object.keys(R).length} tests, ${nfail} fail`);
await b.close(); srv?.close(); process.exit(0);
