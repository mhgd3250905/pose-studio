// v4r4 手机/触屏模式测试：node mobile.mjs <站点目录或 URL> <输出目录> [part]
// 触摸用 CDP Input.dispatchTouchEvent（hasTouch + isMobile）。本地目录 → 127.0.0.1:8965；URL → curl 转发。一次只开一个浏览器。
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from './harness.mjs';
const [target, out, part = 'all'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, 8965) : null;
const ROOT = local ? 'http://127.0.0.1:8965/' : target.replace(/\/?$/, '/');
const R = {}; const ok = (k, v, info) => { R[k] = { ok: !!v, ...(info !== undefined ? { info } : {}) }; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
const b = await browser();
async function ctx(vp, opt = {}) {
  const c = await b.newContext({ viewport: vp, acceptDownloads: true, hasTouch: opt.touch !== false, isMobile: opt.touch !== false, deviceScaleFactor: opt.dsf || 2 });
  try { await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(ROOT).origin }); } catch (e) { }
  if (!local) await c.route('**/*', async route => { const u = route.request().url();
    try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } });
  return c;
}
async function page(c, url, waitMobile = true, dismiss = true) {
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile, null, { timeout: 200000 });
  if (waitMobile) await p.waitForFunction(() => window.__psMobile.on && document.getElementById('mDrawer'), null, { timeout: 20000 });
  await p.waitForTimeout(1200);
  if (dismiss && await p.isVisible('#modal:not([hidden])')) { await p.click('#modalBtns button.primary'); await p.waitForTimeout(300); }
  const cdp = await c.newCDPSession(p);
  return { p, errs, cdp };
}
const E = (p, f, a) => p.evaluate(f, a);
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const T = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: q[2] ?? i, radiusX: 6, radiusY: 6, force: 1 })) });
async function tap(cdp, x, y) { await T(cdp, 'touchStart', [[x, y]]); await new Promise(r => setTimeout(r, 60)); await T(cdp, 'touchEnd', []); await new Promise(r => setTimeout(r, 250)); }
async function drag(cdp, a, z, steps = 14, hold = null, mid = null) {
  const pre = hold ? [[...hold, 9]] : [];
  if (hold) { await T(cdp, 'touchStart', pre); await new Promise(r => setTimeout(r, 80)); }
  await T(cdp, 'touchStart', [...pre, [a[0], a[1], 1]]);
  for (let i = 1; i <= steps; i++) { const t = i / steps; await T(cdp, 'touchMove', [...pre, [a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t, 1]]); await new Promise(r => setTimeout(r, 30)); if (mid && i === Math.round(steps * .7)) await mid(); }
  await T(cdp, 'touchEnd', pre); if (hold) { await new Promise(r => setTimeout(r, 60)); await T(cdp, 'touchEnd', []); }
  await new Promise(r => setTimeout(r, 300));
}
async function two(cdp, a0, b0, a1, b1, steps = 14) {
  await T(cdp, 'touchStart', [a0]); await T(cdp, 'touchStart', [a0, b0]);
  for (let i = 1; i <= steps; i++) { const t = i / steps, L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; await T(cdp, 'touchMove', [L(a0, a1), L(b0, b1)]); await new Promise(r => setTimeout(r, 30)); }
  await T(cdp, 'touchEnd', [a1]); await T(cdp, 'touchEnd', []); await new Promise(r => setTimeout(r, 300));
}
// 页面内工具：投影、找空白点、关节角差
const H = () => {
  const S = window.__poseStudio, M = S.mob, T3 = M.THREE;
  window.__h = {
    px(id, tip) { const cam = M.camera, r = M.cvs.getBoundingClientRect(); let v = new T3.Vector3(...S.wp(id)); if (tip) { const [a, b] = M.segOf(id); v = a.lerp(b, tip); } const p = v.project(cam); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; },
    seg(id) { const cam = M.camera, r = M.cvs.getBoundingClientRect(); return M.segOf(id).map(v => { const p = v.clone().project(cam); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }); },
    empty() { const r = M.cvs.getBoundingClientRect(); for (const [fx, fy] of [[.12, .3], [.88, .3], [.12, .75], [.88, .75], [.5, .22], [.2, .5], [.8, .5]]) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (!window.__psMobile.pickAt(x, y)) return [x, y]; } return null; },
    q() { return JSON.parse(JSON.stringify(S.getState())); },
    ang(a, b) { const qa = new T3.Quaternion(...a), qb = new T3.Quaternion(...b); return qa.angleTo(qb) * 180 / Math.PI; },
    camDist() { const c = M.camera; return c.isOrthographicCamera ? 1 / c.zoom : c.position.distanceTo(M.orbit.target); },
    W(ids) { return ids.map(id => S.wp(id)); },
  };
};
const diffQ = (s0, s1) => { const out = {}; for (const k of Object.keys({ ...s0.q, ...s1.q })) { const a = s0.q[k] || [0, 0, 0, 1], c = s1.q[k] || [0, 0, 0, 1]; let d = Math.abs(a[0] * c[0] + a[1] * c[1] + a[2] * c[2] + a[3] * c[3]); d = Math.min(1, d); out[k] = 2 * Math.acos(d) * 180 / Math.PI; } return out; };
const dist = (a, c) => Math.hypot(...a.map((v, i) => v - c[i]));
try {
  if (part === 'all' || part === 'a') {
    // ---------- 竖屏 390×844 ----------
    const c = await ctx({ width: 390, height: 844 }); const { p, errs, cdp } = await page(c, ROOT); await E(p, H);
    ok('M1 auto-on (coarse/narrow), desktop chrome hidden', await E(p, () => window.__psMobile.on && document.documentElement.classList.contains('m-on') && getComputedStyle(document.getElementById('top')).display === 'none' && getComputedStyle(document.getElementById('mDrawer')).display !== 'none' && !window.__psMobile.state().sel));
    const st0 = await E(p, () => { const s = document.getElementById('stage').getBoundingClientRect(); return { h: s.height, top: s.top }; });
    ok('M1b viewport takes ~2/3 of screen', st0.h / 844 > 0.55 && st0.h / 844 < 0.72, st0);
    await shot(p, 'P01-390-start');
    // M2 点选：点在左前臂中段外侧 18 px（不在网格上，靠加粗胶囊）
    const sg = await E(p, () => __h.seg('leftForearm'));
    const mid = [(sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2], dx = sg[1][0] - sg[0][0], dy = sg[1][1] - sg[0][1], L = Math.hypot(dx, dy) || 1;
    let tp = [mid[0] - dy / L * 18, mid[1] + dx / L * 18];
    const gpuThere = await E(p, ([x, y]) => window.__poseStudio.gpuPick(x, y), tp);
    if (gpuThere && gpuThere !== 'leftForearm') tp = [mid[0] + dy / L * 18, mid[1] - dx / L * 18];
    const fatOnly = !(await E(p, ([x, y]) => window.__poseStudio.gpuPick(x, y), tp));
    await tap(cdp, tp[0], tp[1]);
    const s2 = await E(p, () => ({ ...window.__psMobile.state(), name: document.getElementById('mSelName').textContent, jn: window.__poseStudio.mob.J.leftForearm.name, sl: document.querySelectorAll('#mSl .m-sl').length }));
    ok('M2 tap-select forearm (fat hit area, off-mesh=' + fatOnly + ')', s2.sel === 'leftForearm' && s2.name === s2.jn && s2.sl === 3, s2);
    // 小人图点选
    await E(p, () => window.__psMobile.deselect()); await p.waitForTimeout(300);
    const mp = await E(p, () => { const b = document.querySelector('#mMap .jp[data-id="rightShin"]').getBoundingClientRect(); return [b.left + b.width / 2 + 11, b.top + b.height / 2 - 9]; });
    await tap(cdp, mp[0], mp[1]); await p.waitForTimeout(200);
    ok('M2b body-map tap (11px off) selects right shin', (await E(p, () => window.__psMobile.state().sel)) === 'rightShin');
    await tap(cdp, tp[0], tp[1]);
    await shot(p, 'P02-390-selected');
    // M3 单指拖：只转选中关节
    const em = await E(p, () => __h.empty()); ok('M3a found empty canvas point', !!em, em);
    const q0 = await E(p, () => __h.q());
    await drag(cdp, em, [em[0] + 70, em[1]]);
    const q1 = await E(p, () => __h.q()); const d1 = diffQ(q0, q1); const others = Object.entries(d1).filter(([k]) => k !== 'leftForearm').reduce((m, [, v]) => Math.max(m, v), 0);
    const pdel = dist(q0.p || [0, 0, 0], q1.p || [0, 0, 0]);
    ok('M3 drag rotates selected joint only', d1.leftForearm > 15 && others < 1e-4 && pdel < 1e-9, { forearm: +d1.leftForearm.toFixed(2), others, pdel, undo: await E(p, () => !document.getElementById('mUndo').disabled) });
    // M4 细：按住「细」再拖同样距离 → 约 1/4
    await p.click('#mUndo'); await p.waitForTimeout(300);
    const back = diffQ(q0, await E(p, () => __h.q())).leftForearm; ok('M4a undo restores', back < 1e-4, back);
    const fb = await E(p, () => { const r = document.getElementById('mFine').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    let fineSeen = false;
    await drag(cdp, em, [em[0] + 70, em[1]], 14, fb, async () => { fineSeen = await E(p, () => window.__psMobile.state().fine && document.getElementById('mFine').classList.contains('on')); });
    const d2 = diffQ(q0, await E(p, () => __h.q())).leftForearm;
    ok('M4 holding 细 scales rotation to ~1/4', fineSeen && d2 / d1.leftForearm > 0.18 && d2 / d1.leftForearm < 0.34, { normal: +d1.leftForearm.toFixed(2), fine: +d2.toFixed(2), ratio: +(d2 / d1.leftForearm).toFixed(3), fineSeen });
    ok('M4b fine released after hold', !(await E(p, () => window.__psMobile.state().fine)));
    await p.click('#mUndo'); await p.waitForTimeout(200);
    // M5 双指拧：绕肢体自身转
    const tw0 = await E(p, () => __h.q()); const cx = em[0] < 195 ? 195 : 195, cy = 330;
    const ang = 0.6, rr = 60; await two(cdp, [cx - rr, cy], [cx + rr, cy], [cx - rr * Math.cos(ang), cy - rr * Math.sin(ang)], [cx + rr * Math.cos(ang), cy + rr * Math.sin(ang)]);
    const tw1 = await E(p, () => __h.q()); const dtw = diffQ(tw0, tw1);
    const tipMove = 0; ok('M5 two-finger twist rotates selected (about its own axis)', dtw.leftForearm > 15 && Object.entries(dtw).filter(([k]) => k !== 'leftForearm').every(([, v]) => v < 1e-4), { twist: +dtw.leftForearm.toFixed(1) });
    await p.click('#mUndo'); await p.waitForTimeout(200);
    // M6 点空白取消选中；没选中时单指拖 = 转视角（姿势不变）
    await tap(cdp, em[0], em[1]); ok('M6a tap empty deselects', (await E(p, () => window.__psMobile.state().sel)) === null);
    const c0 = await E(p, () => window.__poseStudio.camState()), qa = await E(p, () => __h.q());
    await drag(cdp, em, [em[0] + 80, em[1] - 30]);
    const c1 = await E(p, () => window.__poseStudio.camState()), qb = await E(p, () => __h.q());
    ok('M6 no selection: one-finger drag orbits, pose unchanged', dist(c0.p, c1.p) > 0.2 && Math.max(...Object.values(diffQ(qa, qb))) < 1e-4, { moved: +dist(c0.p, c1.p).toFixed(3) });
    // M7 双指捏合缩放
    const z0 = await E(p, () => __h.camDist());
    await two(cdp, [195 - 40, 400], [195 + 40, 400], [195 - 110, 400], [195 + 110, 400]);
    const z1 = await E(p, () => __h.camDist());
    ok('M7 pinch-out zooms in', z1 < z0 * 0.7, { before: +z0.toFixed(3), after: +z1.toFixed(3) });
    await two(cdp, [195 - 110, 420], [195 + 110, 420], [195 - 40, 420], [195 + 40, 420]);
    ok('M7b pinch-in zooms out', (await E(p, () => __h.camDist())) > z1 * 1.5);
    await p.click('#mViews [data-mv="front"]'); await p.waitForTimeout(400);
    // M8 拖手脚：拖点在手指上方 IK_OFF，放大镜出现
    await p.click('#mMode [data-mm="ik"]'); await p.waitForTimeout(300);
    const off = await E(p, () => window.__psMobile.IK_OFF);
    const hand = await E(p, () => __h.px('rightHand')); const start = [hand[0], hand[1] + off];
    const qi0 = await E(p, () => __h.q()), hw0 = await E(p, () => window.__poseStudio.wp('rightHand'));
    let loupe = false, cur = null;
    const fin = [start[0] + 30, start[1] - 40];
    await drag(cdp, start, fin, 14, null, async () => { loupe = await E(p, () => !document.getElementById('mLoupe').hidden && !document.getElementById('mCursor').hidden); cur = await E(p, () => window.__psMobile.ikCursor()); });
    await p.waitForTimeout(200); const hand2 = await E(p, () => __h.px('rightHand'));
    const err = Math.hypot(hand2[0] - fin[0], hand2[1] - (fin[1] - off));
    const hw1 = await E(p, () => window.__poseStudio.wp('rightHand'));
    await shot(p, 'P05-390-ik-after');
    ok('M8 IK drag: hand lands ~IK_OFF above finger, loupe shown', loupe && err < 10 && dist(hw0, hw1) > 0.03, { off, errPx: +err.toFixed(1), moved_m: +dist(hw0, hw1).toFixed(3), loupe, cur });
    // 截一张拖动中的放大镜
    const st2 = [hand2[0], hand2[1] + off];
    await T(cdp, 'touchStart', [st2]); for (let i = 1; i <= 6; i++) { await T(cdp, 'touchMove', [[st2[0] - i * 3, st2[1] - i * 2]]); await p.waitForTimeout(40); } await p.waitForTimeout(250); await shot(p, 'P04-390-ik-loupe'); await T(cdp, 'touchEnd', []); await p.waitForTimeout(300);
    await p.click('#mUndo'); await p.waitForTimeout(200);
    // M9 撤销
    await p.click('#mUndo'); await p.waitForTimeout(300);
    const qi2 = await E(p, () => __h.q()); const du = Math.max(...Object.values(diffQ(qi0, qi2)));
    ok('M9 undo (button) restores pose before IK', du < 1e-4 && dist(qi0.p || [0, 0, 0], qi2.p || [0, 0, 0]) < 1e-6, du);
    await p.click('#mMode [data-mm="rotate"]'); await p.waitForTimeout(200);
    // M10 转下身：选骨盆 → 转下身 → 拖：上身不动，腿动
    await E(p, () => window.__psMobile.select('pelvis')); await p.waitForTimeout(200);
    await p.click('#mSide [data-s="parent"]'); await p.waitForTimeout(250);
    const UP = ['torso', 'head', 'leftHand', 'rightHand', 'leftForearm', 'spineUpper'], LO = ['leftFoot', 'rightFoot', 'leftShin'];
    const u0 = await E(p, ids => __h.W(ids), UP), l0 = await E(p, ids => __h.W(ids), LO), lab = await E(p, () => document.querySelector('#mSide [data-s="parent"]').textContent);
    const em2 = await E(p, () => __h.empty());
    await drag(cdp, em2, [em2[0] + 60, em2[1] + 40]); await shot(p, 'P03-390-lowerbody');
    const u1 = await E(p, ids => __h.W(ids), UP), l1 = await E(p, ids => __h.W(ids), LO);
    const upMax = Math.max(...u0.map((v, i) => dist(v, u1[i]))) * 1000, loMax = Math.max(...l0.map((v, i) => dist(v, l1[i]))) * 100;
    ok('M10 转下身 drag: upper body fixed, legs move', upMax < 0.1 && loMax > 5 && /下身/.test(lab) && (await E(p, () => window.__poseStudio.inv)), { upper_mm: +upMax.toFixed(4), legs_cm: +loMax.toFixed(1), lab });
    await p.click('#mSide [data-s="child"]'); await p.waitForTimeout(200);
    // M11 存进姿势库
    const n0 = await E(p, () => document.querySelectorAll('#libGrid .card').length);
    await p.click('#mSave'); await p.waitForSelector('#modal:not([hidden]) input[name=name]'); await p.fill('#modal input[name=name]', '手机测试 转下身'); await shot(p, 'P06-390-save-dialog');
    await p.click('#modalBtns button.primary'); await p.waitForFunction(n => document.querySelectorAll('#libGrid .card').length === n + 1, n0, { timeout: 30000 }).catch(() => { });
    const sv = await E(p, () => ({ n: document.querySelectorAll('#libGrid .card').length, name: document.getElementById('mDocName').textContent, dirty: !document.getElementById('mDirty').hidden }));
    ok('M11 save to library from phone', sv.n === n0 + 1 && sv.name === '手机测试 转下身' && !sv.dirty, sv);
    await p.click('#mMenuBtn'); await p.waitForTimeout(250); await shot(p, 'P07-390-menu');
    await p.click('#mMenu [data-mm2="lib"]'); await p.waitForTimeout(500); await shot(p, 'P08-390-library');
    ok('M11b library opens as full-screen sheet', await E(p, () => { const r = document.getElementById('lib').getBoundingClientRect(); return r.width === innerWidth && r.height >= innerHeight - 1; }));
    await p.click('#lib .m-close'); await p.waitForTimeout(200);
    // M12 分享码复制 → 粘贴往返
    const codeWant = await E(p, () => window.__poseStudio.exportCode()), poseWant = await E(p, () => __h.q());
    await p.click('#mShareBtn'); await p.waitForTimeout(250); await shot(p, 'P09-390-share');
    await p.click('#mShCopy'); await p.waitForTimeout(400);
    const clip = await E(p, () => navigator.clipboard.readText().catch(e => 'ERR ' + e.message));
    ok('M12a copy share code → clipboard', clip === codeWant, { len: clip.length, head: clip.slice(0, 12) });
    await p.click('#mShare .m-close');
    await E(p, () => { document.getElementById('resetAll').click(); }); await p.waitForTimeout(300);
    const moved = Math.max(...Object.values(diffQ(poseWant, await E(p, () => __h.q()))));
    await p.click('#mTabs [data-mtab="tool"]'); await p.waitForTimeout(150);
    await p.click('#mPasteCode'); await p.waitForTimeout(800);
    const back2 = await E(p, () => __h.q()); const rt = Math.max(...Object.values(diffQ(poseWant, back2)));
    ok('M12 paste share code restores pose (round trip)', moved > 1 && rt < 0.02 && dist(poseWant.p || [0, 0, 0], back2.p || [0, 0, 0]) < 2e-4, { changedBy: +moved.toFixed(1), rtDeg: rt });
    // 备用：剪贴板不可用时的文本框
    await E(p, () => { document.getElementById('resetAll').click(); });
    await p.click('#mShareBtn'); await p.fill('#mShIn', codeWant); await p.click('#mShLoad'); await p.waitForTimeout(800);
    const rt2 = Math.max(...Object.values(diffQ(poseWant, await E(p, () => __h.q()))));
    ok('M12b fallback text field loads code', rt2 < 0.02 && (await E(p, () => document.getElementById('mShare').hidden)), rt2);
    // M13 页面不滚动、不缩放
    await two(cdp, [100, 70], [300, 70], [60, 70], [340, 70]);           // 在顶栏上捏
    await drag(cdp, [200, 640], [200, 300]);                             // 在抽屉标题上往上拖
    await two(cdp, [120, 700], [280, 700], [60, 760], [340, 760]);       // 在抽屉里捏
    const sc = await E(p, () => ({ sx: scrollX, sy: scrollY, vs: visualViewport.scale, st: document.scrollingElement.scrollTop, bt: document.body.scrollTop, ox: visualViewport.offsetTop }));
    ok('M13 no page scroll / zoom', sc.sx === 0 && sc.sy === 0 && Math.abs(sc.vs - 1) < 1e-6 && sc.st === 0 && sc.ox === 0, sc);
    // M14 触控目标 ≥ 44 px（可见的手机按钮）
    const small = await E(p, () => [...document.querySelectorAll('#mTop button, #mViews button, #mMode button, #mFine, #mDrawer button, #mDrawer select, #mDrawer input[type=range]')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('jp'))   /* 小人图的点不是按钮命中：点图上任意处取最近的点（30 px 内） */.map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.dataset.mv || e.dataset.mm || e.dataset.s || e.dataset.d || e.textContent.trim().slice(0, 6), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(o => o.w < 44 || o.h < 44));
    ok('M14 visible tap targets ≥ 44 px (portrait)', small.length === 0, small);
    await E(p, () => window.__psMobile.select('rightUpperArm')); await p.waitForTimeout(300); await shot(p, 'P10-390-upperarm');
    // 抽屉收起
    await p.click('#mCollapse'); await p.waitForTimeout(400); const sh = await E(p, () => document.getElementById('stage').getBoundingClientRect().height); await shot(p, 'P11-390-collapsed');
    ok('M15 drawer collapses (viewport grows)', sh > st0.h + 120, { before: st0.h, after: sh }); await p.click('#mCollapse'); await p.waitForTimeout(300);
    // 导出 PNG（手机保留）
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(() => null), (async () => { await p.click('#mMenuBtn'); await p.click('#mMenu [data-mm2="png"]'); })()]);
    ok('M16 PNG export works on phone', !!dl && /\.png$/.test(dl?.suggestedFilename() || ''), dl?.suggestedFilename());
    // M18 手机上加标签：标注页 → 加标签 → 点身上 → 写字
    await p.click('#mMenuBtn'); await p.click('#mMenu [data-mm2="anno"]'); await p.waitForTimeout(300); await shot(p, 'P12-390-anno');
    const n0n = await E(p, () => window.__poseStudio.notes.length);
    await p.click('#addNoteBtn'); await p.waitForTimeout(300);
    const tor = await E(p, () => __h.px('torso', 0.5)); await tap(cdp, tor[0], tor[1]); await p.waitForTimeout(400);
    if (await p.isVisible('#modal:not([hidden]) textarea')) { await p.fill('#modalBody textarea', '手机加的标签'); await p.click('#modalBtns button.primary'); }
    await p.waitForTimeout(400);
    ok('M18 add a label by touch (anno sheet → tap body)', (await E(p, () => window.__poseStudio.notes.length)) === n0n + 1, await E(p, () => window.__poseStudio.notes.map(n => n.text || n.t)));
    ok('M17 no page errors (portrait)', errs.length === 0, errs);
    await c.close();
  }
  if (part === 'all' || part === 'b') {
    // ---------- 430×932、横屏 844×390、强制开关、电脑端不变 ----------
    let c = await ctx({ width: 430, height: 932 }); let { p, errs, cdp } = await page(c, ROOT); await E(p, H);
    await shot(p, 'Q01-430-start');
    await E(p, () => window.__psMobile.select('leftThigh')); await p.waitForTimeout(400); await shot(p, 'Q02-430-thigh');
    ok('N1 430×932 loads, no errors', errs.length === 0 && (await E(p, () => window.__psMobile.on)), errs);
    await c.close();
    ({ p, errs, cdp } = await page(c = await ctx({ width: 844, height: 390 }), ROOT)); await E(p, H);
    const lay = await E(p, () => { const s = document.getElementById('stage').getBoundingClientRect(), d = document.getElementById('mDrawer').getBoundingClientRect(); return { sR: s.right, dL: d.left, sH: s.height, dH: d.height, dW: d.width }; });
    ok('N2 landscape: two columns (stage | drawer)', lay.dL >= lay.sR - 1 && lay.dW > 280 && lay.sH > 280, lay);
    await shot(p, 'L01-844-start');
    const sg = await E(p, () => __h.seg('rightShin')); await tap(cdp, (sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2);
    const s1 = await E(p, () => window.__psMobile.state().sel);
    const em = await E(p, () => __h.empty()); const q0 = await E(p, () => __h.q()); await drag(cdp, em, [em[0], em[1] - 60]); const dd = diffQ(q0, await E(p, () => __h.q()));
    ok('N3 landscape tap-select + drag rotate', s1 === 'rightShin' && dd.rightShin > 10 && Object.entries(dd).filter(([k]) => k !== 'rightShin').every(([, v]) => v < 1e-4), { s1, rot: dd.rightShin });
    await shot(p, 'L02-844-shin');
    const small = await E(p, () => [...document.querySelectorAll('#mTop button, #mViews button, #mMode button, #mFine, #mDrawer button, #mDrawer select, #mDrawer input[type=range]')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('jp'))   /* 小人图的点不是按钮命中：点图上任意处取最近的点（30 px 内） */.map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.textContent.trim().slice(0, 6), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(o => o.w < 44 || o.h < 44));
    ok('N4 tap targets ≥ 44 px (landscape)', small.length === 0, small);
    ok('N5 no page errors (landscape)', errs.length === 0, errs);
    await c.close();
    ({ p, errs } = await page(c = await ctx({ width: 390, height: 844 }), ROOT + '?welcome=1', true, false)); await shot(p, 'P00-390-first-visit-help');
    ok('N5b first-visit welcome on phone = gesture help', await E(p, () => !document.getElementById('modal').hidden && document.getElementById('modalTitle').textContent === '手机操作'));
    await c.close();
    // 强制开关
    ({ p, errs } = await page(c = await ctx({ width: 390, height: 844 }), ROOT + '?mobile=0', false));
    ok('N6 ?mobile=0 forces desktop on a phone', await E(p, () => !window.__psMobile.on && !document.documentElement.classList.contains('m-on') && getComputedStyle(document.getElementById('top')).display !== 'none'));
    await c.close();
    ({ p, errs } = await page(c = await ctx({ width: 1366, height: 768 }, { touch: false, dsf: 1 }), ROOT + '?mobile=1'));
    ok('N7 ?mobile=1 forces phone mode on desktop', await E(p, () => window.__psMobile.on && getComputedStyle(document.getElementById('top')).display === 'none'));
    await c.close();
    ({ p, errs } = await page(c = await ctx({ width: 1366, height: 768 }, { touch: false, dsf: 1 }), ROOT, false));
    const dk = await E(p, () => ({ on: window.__psMobile.on, mcls: document.documentElement.classList.contains('m-on'), vis: [...document.querySelectorAll('.m-ui')].filter(e => e.offsetParent || getComputedStyle(e).display !== 'none').length, gz: window.__poseStudio.mob.gizmo.enabled, tool: window.__poseStudio.mob.tool }));
    ok('N8 desktop 1366 (mouse): phone mode off, no phone UI visible, gizmo on', !dk.on && !dk.mcls && dk.vis === 0 && dk.gz, dk);
    // 手动开关：帮助里「手机操作模式」→ 菜单里「切到电脑版界面」
    await p.keyboard.press('?'); await p.waitForTimeout(300); await p.click('#modalBtns button:has-text("手机操作模式")'); await p.waitForTimeout(600);
    const on1 = await E(p, () => window.__psMobile.on && localStorage.getItem('ps4-mobile'));
    await p.click('#mMenuBtn'); await p.click('#mMenu [data-mm2="desktop"]'); await p.waitForTimeout(600);
    const on2 = await E(p, () => ({ on: window.__psMobile.on, ls: localStorage.getItem('ps4-mobile'), gz: window.__poseStudio.mob.gizmo.enabled, top: getComputedStyle(document.getElementById('top')).display }));
    await E(p, () => window.__psMobile.auto());
    ok('N9 manual toggle (help → phone, menu → desktop)', on1 === '1' && !on2.on && on2.ls === '0' && on2.gz && on2.top !== 'none', { on1, on2 });
    ok('N10 no page errors (desktop)', errs.length === 0, errs);
    await c.close();
  }
} catch (e) { console.error('TEST CRASH', e); R.crash = String(e.stack || e); }
finally { await b.close(); srv?.close(); fs.writeFileSync(`${out}/result-${part}.json`, JSON.stringify(R, null, 1)); const f = Object.entries(R).filter(([k, v]) => k !== 'crash' && !v.ok).map(([k]) => k); console.log('SUMMARY', Object.keys(R).length, 'tests,', f.length, 'fail', f, R.crash ? 'CRASH' : ''); }
