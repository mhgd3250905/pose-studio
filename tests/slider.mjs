// v4r5 滑块回归：node slider.mjs <站点目录或 URL> <输出目录> <touch|mouse|btn> [关节,逗号分隔|all] [lim on|off|both] [steps]
// touch = 手机抽屉 X/Y/Z 滑块，390×844，CDP 触摸拖；mouse = 电脑右侧面板滑块，1366×768，鼠标拖；
// btn = 手机（v4r6 起无 ±1/±5 按钮）：数值框直接输入 + 拖动精度（相对拖、远离变细 ×1/4 ×1/10、放大数值不被手指挡、一次拖动 = 一步撤销）+ 第一屏三条滑条全可见；
// btnd = 电脑 −/+ 按钮 + 数字框输入（不变）。
// 每个关节每个轴从最左拖到最右，逐步断言：单调前进、到头、另两轴漂移 < 0.05°（显示值 + 四元数真值两种口径）、旋钮跟手（≤1 步长）、无回跳。
// 本地目录 → 127.0.0.1:8966；URL → curl 转发。一次只开一个浏览器。
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from './harness.mjs';
const [target, out, mode = 'touch', jarg = 'all', larg = 'both', stepArg = '24'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const STEPS = +stepArg;
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, 8966) : null;
const ROOT = local ? 'http://127.0.0.1:8966/' : target.replace(/\/?$/, '/');
const R = {}; let nfail = 0;
const ok = (k, v, info) => { R[k] = { ok: !!v, ...(info !== undefined ? { info } : {}) }; if (!v) nfail++; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); };
const ALL = ['pelvis', 'spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
const joints = jarg === 'all' ? ALL : jarg.split(',');
const lims = larg === 'both' ? [true, false] : [larg === 'on'];
const touch = mode === 'touch' || mode === 'btn';
const b = await browser();
const vp = touch ? { width: 390, height: 844 } : { width: 1366, height: 768 };
const c = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
if (!local) await c.route('**/*', async route => { const u = route.request().url();
  try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } });
const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(ROOT + '?clean=1&mobile=' + (touch ? 1 : 0), { waitUntil: 'load', timeout: 150000 });
await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 });
await p.waitForTimeout(1200);
if (await p.isVisible('#modal:not([hidden])')) { await p.click('#modalBtns button.primary'); await p.waitForTimeout(300); }
// 提速：本测试只测滑块逻辑，不测画面 → 关掉 WebGL 绘制（swiftshader 一帧约 0.6 s）
if (process.env.SL_RENDER !== '1') await p.evaluate(() => { const r = window.__poseStudio.mob.renderer; r.render = () => { }; });
const cdp = touch ? await c.newCDPSession(p) : null;
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(q => ({ x: q[0], y: q[1], id: 1, radiusX: 4, radiusY: 4, force: 1 })) });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const E = (f, a) => p.evaluate(f, a);
// 页面内：读状态（拖的那根滑块值、三轴数值、真值四元数与「另两轴固定」期望的夹角）
await E(() => {
  const S = window.__poseStudio, T3 = S.mob.THREE, D = 180 / Math.PI;
  window.__sl = {
    rows() { return [...document.querySelectorAll('#sliders .sl')]; },
    mrows() { return [...document.querySelectorAll('#mSl .m-sl')]; },
    rng(i, mob) { return mob ? this.mrows()[i].querySelector('input[type=range]') : this.rows()[i].querySelector('input[type=range]'); },
    eul(id) { if (S.jointEuler) return S.jointEuler(id); return this.rows().map(r => +r.querySelector('input[type=number]').value); },
    nums() { return this.rows().map(r => +r.querySelector('input[type=number]').value); },
    q(id) { return S.bones[id].quaternion.toArray(); },
    // 期望：另两轴 = fixed，拖的轴 = 当前读数 → 组合四元数，与真值的夹角（度）
    trueDrift(id, i, fixed, v) { const e = fixed.slice(); e[i] = v; const qe = new T3.Quaternion().setFromEuler(new T3.Euler(e[0] / D, e[1] / D, e[2] / D, 'XYZ')); return S.bones[id].quaternion.angleTo(qe) * D; },
    read(id, i, mob, fixed) { const r = this.rng(i, mob), e = this.eul(id), n = this.nums(); return { rv: +r.value, min: +r.min, max: +r.max, step: +r.step, e, n, td: fixed ? this.trueDrift(id, i, fixed, e[i]) : 0 }; },
  };
});
async function prep(id, lim, axis = null) {
  await E(a => { window.__slAxis = a; }, axis);
  await E(([id, lim]) => {
    const S = window.__poseStudio, t = document.getElementById('limitToggle');
    if (t.checked !== lim) { t.checked = lim; t.dispatchEvent(new Event('change')); }
    const j = S.mob.J[id], L = (t.checked && j.lim) ? j.lim : [[-180, 180], [-180, 180], [-180, 180]];
    // 另两轴放在非零值（限位内 +20° 或范围中点），这样翻转/漂移一定看得见；被扫的轴先归 0
    const st = L.map(([a, b]) => Math.min(b, Math.max(a, 20)) === 0 ? (a + b) / 2 : Math.min(b, Math.max(a, 20)));
    S.setJointEuler(id, window.__slAxis == null ? [0, 0, 0] : st.map((v, k) => k === window.__slAxis ? 0 : v)); if (window.__psMobile?.on) window.__psMobile.select(id); else S.select(id); S.mob.refreshUI();
  }, [id, lim]);
  await sleep(250);
  if (touch) {   // 抽屉里的滑块滚进视口
    await E(i => { const r = document.querySelector('#mSl'); r && r.scrollIntoView({ block: 'center' }); }, 0); await sleep(150);
  }
}
async function rectOf(i) {
  return E(([i, mob]) => { const r = window.__sl.rng(i, mob); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2, w: b.width }; }, [i, touch]);
}
const ANGTOL = 0.05;
async function sweep(id, i, lim) {
  await prep(id, lim, i);
  const rc = await rectOf(i); await sleep(100);
  const x0 = rc.l + 1, x1 = rc.r - 1, y = rc.y;
  if (touch) await T('touchStart', [[x0, y]]); else { await p.mouse.move(x0, y); await p.mouse.down(); }
  await sleep(60);
  const s0 = await E(([id, i, m]) => window.__sl.read(id, i, m), [id, i, touch]);
  const fixed = s0.e.slice(); const log = []; let prev = s0.e[i], rev = 0, maxDrift = 0, maxTD = 0, maxLag = 0, maxNumDrift = 0;
  for (let k = 1; k <= STEPS; k++) {
    const x = x0 + (x1 - x0) * k / STEPS;
    if (touch) await T('touchMove', [[x, y]]); else await p.mouse.move(x, y);
    await sleep(25);
    const s = await E(([id, i, m, f]) => window.__sl.read(id, i, m, f), [id, i, touch, fixed]);
    const finger = s.min + (s.max - s.min) * Math.min(1, Math.max(0, (x - rc.l - 8) / (rc.w - 16)));   // 粗估：拇指中心可行程 ≈ 轨道减拇指宽
    const v = s.e[i]; if (v < prev - 1e-6) rev++; prev = v;
    const dr = Math.max(...[0, 1, 2].filter(a => a !== i).map(a => Math.abs(s.e[a] - fixed[a])));
    const nd = Math.max(...[0, 1, 2].filter(a => a !== i).map(a => Math.abs(s.n[a] - s0.n[a])));
    maxDrift = Math.max(maxDrift, dr); maxNumDrift = Math.max(maxNumDrift, nd); maxTD = Math.max(maxTD, s.td);
    maxLag = Math.max(maxLag, Math.abs(s.rv - v));   // 旋钮值 vs 关节真实读数（拦住 = 两者打架）
    log.push([+x.toFixed(1), +s.rv.toFixed(2), s.e.map(a => +a.toFixed(3)), +s.td.toFixed(4), +finger.toFixed(1)]);
  }
  if (touch) await T('touchEnd', []); else await p.mouse.up();
  await sleep(200);
  const sE = await E(([id, i, m, f]) => window.__sl.read(id, i, m, f), [id, i, touch, fixed]);
  const end = sE.e[i] >= sE.max - Math.max(sE.step, 0.5) - 1e-6;
  const pass = rev === 0 && end && maxDrift < ANGTOL && maxNumDrift < ANGTOL && maxTD < ANGTOL && maxLag <= Math.max(sE.step, 0.5) + 1e-6;
  const k = `${mode} ${id} ${'XYZ'[i]} lim=${lim ? 'on' : 'off'}`;
  ok(k, pass, { range: [sE.min, sE.max], end: +sE.e[i].toFixed(2), rev, drift: +maxDrift.toFixed(4), numDrift: +maxNumDrift.toFixed(3), trueDrift: +maxTD.toFixed(4), lag: +maxLag.toFixed(2) });
  if (!pass) fs.writeFileSync(`${out}/fail-${mode}-${id}-${'XYZ'[i]}-${lim ? 'on' : 'off'}.json`, JSON.stringify({ s0, log, sE }, null, 0));
}
// 按钮与数字框
async function buttons(id, lim) {
  for (let i = 0; i < 3; i++) {
    await prep(id, lim, i);
    const r = await E(async ([id, i, mob]) => {
      const S = window.__poseStudio, sl = window.__sl, sleep = ms => new Promise(r => setTimeout(r, ms)), D = 180 / Math.PI;
      const rng = sl.rng(i, false), min = +rng.min, max = +rng.max;
      const fixed0 = sl.eul(id).slice(); let bad = [], rev = 0, maxDr = 0, maxTD = 0, prev = -1e9;
      const chk = (tag) => { const e = sl.eul(id), n = sl.nums(); const dr = Math.max(...[0, 1, 2].filter(a => a !== i).map(a => Math.max(Math.abs(e[a] - fixed0[a]), Math.abs(n[a] - +fixed0[a].toFixed(1))))); const td = sl.trueDrift(id, i, fixed0, e[i]); maxDr = Math.max(maxDr, dr); maxTD = Math.max(maxTD, td); return e[i]; };
      // 1) 数字框：一串值（含 ±90 附近、超限），应当 = clamp(v)，另两轴不动
      const num = sl.rows()[i].querySelector('input[type=number]');
      for (const v of [min, -100, -91, -90, -89.5, -45, 0, 45, 89.5, 90, 91, 100, 135, max, max + 30, min - 30]) {
        num.focus(); num.value = String(v); num.dispatchEvent(new Event('change')); num.blur(); await sleep(5);
        const want = Math.min(max, Math.max(min, v)), got = chk('num ' + v); if (Math.abs(got - want) > 0.01) bad.push(['num', v, +got.toFixed(3), want]);
      }
      // 2) 按钮：从最小值一路 +（手机 +5，电脑 +）到最大值，再一路 −1 回去几步
      num.value = String(min); num.dispatchEvent(new Event('change')); await sleep(5); prev = chk();
      const plus = mob ? sl.mrows()[i].querySelector('button[data-d="5"]') : sl.rows()[i].querySelectorAll('button.nud')[1];
      const m1 = mob ? sl.mrows()[i].querySelector('button[data-d="-1"]') : sl.rows()[i].querySelectorAll('button.nud')[0];
      let n = 0; while (n++ < 200) { plus.click(); await sleep(3); const v = chk(); if (v < prev - 1e-6) rev++; if (Math.abs(v - prev) < 1e-9) break; prev = v; }
      const top = chk(); if (top < max - 1e-6) bad.push(['plus-end', +top.toFixed(3), max]);
      for (let k = 0; k < 6; k++) { m1.click(); await sleep(3); const v = chk(); if (v > prev + 1e-6) rev++; prev = v; }
      const dn = mob ? 1 : 5; if (Math.abs(chk() - (max - 6 * dn)) > 0.11 && max - 6 * dn >= min) bad.push(['minus', +chk().toFixed(3), max - 6 * dn]);
      return { bad, rev, maxDr: +maxDr.toFixed(4), maxTD: +maxTD.toFixed(4), range: [min, max] };
    }, [id, i, touch]);
    ok(`${mode} ${id} ${'XYZ'[i]} lim=${lim ? 'on' : 'off'} buttons+number`, !r.bad.length && !r.rev && r.maxDr < ANGTOL && r.maxTD < ANGTOL, r);
  }
}
// v4r6 手机：数值框 + 拖动精度
const T1 = (type, x, y) => T(type, type === 'touchEnd' ? [] : [[x, y]]);
const mval = i => E(i => { const v = document.querySelectorAll('#mSl .m-sl')[i].querySelector('.m-val input'); return v.value; }, i);
const bub = () => E(() => { const b = document.getElementById('mBubble'); if (b.hidden) return null; const r = b.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, out: b.querySelector('output').textContent, small: b.querySelector('small').textContent }; });
async function firstScreen(id) {
  await E(id => { window.__psMobile.select(id); document.getElementById('mBody').scrollTop = 0; }, id); await sleep(400);
  const r = await E(() => { const body = document.getElementById('mBody').getBoundingClientRect(), vh = innerHeight; return { body: [body.top, body.bottom], vh, trk: [...document.querySelectorAll('#mSl .m-trk')].map(t => { const b = t.getBoundingClientRect(); return [b.top, b.bottom, b.height]; }), val: [...document.querySelectorAll('#mSl .m-val')].map(t => { const b = t.getBoundingClientRect(); return [b.top, b.bottom]; }), btns: document.querySelectorAll('#mSl button').length, step: [...document.querySelectorAll('#mSl input[type=range]')].map(r => +r.step) }; });
  const vis = r.trk.length === 3 && r.trk.every(([t, b]) => t >= r.body[0] - 0.5 && b <= Math.min(r.body[1], r.vh) + 0.5) && r.val.every(([t, b]) => t >= r.body[0] - 0.5 && b <= r.body[1] + 0.5);
  await p.screenshot({ path: `${out}/first-screen-390x844-${id}.png` });
  ok(`btn first screen ${id}: X/Y/Z value + track all visible without scrolling, no ±buttons, step ≤ 0.1`, vis && r.btns === 0 && r.step.every(s => s > 0 && s <= 0.1), r);
}
async function mobileInput(id, lim) {
  for (let i = 0; i < 3; i++) {
    await prep(id, lim, i);
    // 1) 数值框直接输入（含 ±90 附近、超限、小数、全角负号）
    const r = await E(async ([id, i]) => {
      const S = window.__poseStudio, sl = window.__sl, sleep = ms => new Promise(r => setTimeout(r, ms));
      const rng = sl.rng(i, true), min = +rng.min, max = +rng.max, val = document.querySelectorAll('#mSl .m-sl')[i].querySelector('.m-val input');
      const fixed0 = sl.eul(id).slice(); let bad = [], maxDr = 0, maxTD = 0;
      const chk = () => { const e = sl.eul(id); maxDr = Math.max(maxDr, ...[0, 1, 2].filter(a => a !== i).map(a => Math.abs(e[a] - fixed0[a]))); maxTD = Math.max(maxTD, sl.trueDrift(id, i, fixed0, e[i])); return e[i]; };
      for (const v of [min, -100, -91, -90, -89.5, -45, 0, 12.34, 45, 89.5, 90, 91, 100, 135, max, max + 30, min - 30, '−33.3']) {
        val.focus(); val.value = String(v); val.dispatchEvent(new Event('change')); val.blur(); await sleep(5);
        const num = typeof v === 'string' ? -33.3 : v, want = Math.min(max, Math.max(min, num)), got = chk();
        if (Math.abs(got - want) > 0.01) bad.push(['val', v, +got.toFixed(3), want]);
        if (Math.abs(+val.value - +got.toFixed(1)) > 0.051) bad.push(['shown', v, val.value, +got.toFixed(2)]);
      }
      // 回到 0 准备拖
      val.value = '0'; val.dispatchEvent(new Event('change')); await sleep(5);
      return { bad, maxDr: +maxDr.toFixed(4), maxTD: +maxTD.toFixed(4), range: [min, max] };
    }, [id, i]);
    ok(`btn ${id} ${'XYZ'[i]} lim=${lim ? 'on' : 'off'} value box input`, !r.bad.length && r.maxDr < ANGTOL && r.maxTD < ANGTOL, r);
    // 2) 拖动精度（真触摸）：按下不跳值；上移进「超细」不改值；超细 1 px ≈ 0.1×；细 ×1/4；回到滑条 ×1；数值气泡在手指上方；一次拖动 = 一步撤销
    const g = await E(i => { const t = document.querySelectorAll('#mSl .m-trk')[i]; t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(), rg = t.querySelector('input'); return { l: b.left, w: b.width, cy: b.top + b.height / 2, min: +rg.min, max: +rg.max, undo: window.__poseStudio.mob ? document.getElementById('undo').disabled : null }; }, i);
    await sleep(120);
    const v = async () => (await E(([id, i]) => window.__sl.eul(id)[i], [id, i]));
    const v0 = await v(), dir = (g.max - v0) >= (v0 - g.min) ? 1 : -1;
    const k = (g.max - g.min) / Math.max(80, g.w - 28), x = g.l + g.w * (dir > 0 ? 0.3 : 0.7), y = g.cy, info = { k: +k.toFixed(4), dir }; const fails = [];
    await T1('touchStart', x, y); await sleep(60);
    if (Math.abs(await v() - v0) > 1e-6) fails.push('jump on press');
    let bb = await bub(); if (!bb) fails.push('no bubble on press');
    // 先横拖 8 px（正常速度），再竖着离开滑条：值不变、进「超细」
    await T1('touchMove', x + dir * 8, y); await sleep(30); const v1 = await v(); info.first8px = +(v1 - v0).toFixed(3);
    if (Math.abs((v1 - v0) * dir - Math.min(dir > 0 ? g.max - v0 : v0 - g.min, 8 * k)) > 0.05) fails.push('first horizontal move');
    await T1('touchMove', x + dir * 8, y - 70); await sleep(30); await T1('touchMove', x + dir * 8, y - 140); await sleep(40);
    if (Math.abs(await v() - v1) > 1e-6) fails.push('changed moving vertically');
    bb = await bub(); info.ultraLabel = bb?.small; if (!bb || !/1\/10/.test(bb.small)) fails.push('no ultra-fine label');
    if (!bb || bb.b > y - 140 - 8) fails.push(['bubble under finger', bb]);
    let pv = await v(); const d1 = [];
    for (let s1 = 1; s1 <= 10; s1++) { await T1('touchMove', x + dir * (8 + s1), y - 140); await sleep(25); const c = await v(); d1.push(+(c - pv).toFixed(4)); pv = c; }
    const tot1 = (pv - v1) * dir; info.ultra10px = +tot1.toFixed(3); info.ultraSteps = d1;
    if (Math.abs(tot1 - 10 * k * 0.1) > 0.02 + 1e-3 || d1.some(d => d * dir <= 0 || d * dir > 0.25)) fails.push('ultra-fine rate');
    bb = await bub(); if (!bb || Math.abs(parseFloat(bb.out) - +pv.toFixed(1)) > 0.051) fails.push(['bubble value', bb?.out, pv]);
    if (!globalThis.__bubShot) { globalThis.__bubShot = 1; await p.screenshot({ path: `${out}/drag-bubble-390x844-${id}-${'XYZ'[i]}.png` }); }
    await T1('touchMove', x + dir * 18, y - 80); await sleep(30); const vA = await v();
    await T1('touchMove', x + dir * 22, y - 80); await sleep(30); const vB = await v(); info.fine4px = +(vB - vA).toFixed(3);
    if (Math.abs((vB - vA) * dir - 4 * k * 0.25) > 0.02) fails.push('fine rate');
    await T1('touchMove', x + dir * 22, y); await sleep(30); const vC = await v();
    await T1('touchMove', x + dir * 32, y); await sleep(30); const vD = await v(); info.normal10px = +(vD - vC).toFixed(3);
    if (Math.abs((vD - vC) * dir - Math.min(dir > 0 ? g.max - vC : vC - g.min, 10 * k)) > 0.05) fails.push('normal rate');
    await T1('touchEnd'); await sleep(200);
    if (await bub()) fails.push('bubble stays after release');
    const shown = +(await mval(i)); if (Math.abs(shown - +vD.toFixed(1)) > 0.051) fails.push(['value box after drag', shown, vD, await E(i => { const a = document.activeElement; return [a?.tagName, a?.className, a?.closest?.('.m-sl') === document.querySelectorAll('#mSl .m-sl')[i], document.querySelectorAll('#mSl .m-sl')[i].querySelector('.m-val input').value]; }, i)]);
    // 一步撤销回到拖动前
    await E(() => document.getElementById('mUndo').click()); await sleep(150);
    const vU = await v(); info.afterUndo = +vU.toFixed(3); if (Math.abs(vU - v0) > 0.01) fails.push(['one undo should restore', vU, v0]);
    await E(() => document.getElementById('mRedo').click()); await sleep(100);
    // 轻点滑条（不移动）不改值
    const v5 = await v(); await T1('touchStart', g.l + g.w * 0.9, y); await sleep(50); await T1('touchEnd'); await sleep(150);
    if (Math.abs(await v() - v5) > 1e-6) fails.push('tap on track changed value');
    // 先竖着拖 = 滚动抽屉，不改值
    const st0 = await E(() => document.getElementById('mBody').scrollTop);
    await T1('touchStart', g.l + g.w * 0.5, y); for (let s2 = 1; s2 <= 5; s2++) { await T1('touchMove', g.l + g.w * 0.5 + s2, y - s2 * 12); await sleep(25); } await T1('touchEnd'); await sleep(150);
    const st1 = await E(() => document.getElementById('mBody').scrollTop); info.scroll = [st0, st1];
    if (Math.abs(await v() - v5) > 1e-6) fails.push('vertical-first drag changed value');
    if (!(st1 > st0 + 20)) fails.push('vertical-first drag did not scroll drawer');
    ok(`btn ${id} ${'XYZ'[i]} lim=${lim ? 'on' : 'off'} drag precision`, !fails.length, { fails, ...info });
  }
}
try {
  if (touch) ok('mobile mode on', await E(() => window.__psMobile?.on));
  if (mode === 'btn') { await firstScreen('spineLower'); await firstScreen('rightForearm'); }
  for (const lim of lims) for (const id of joints) {
    if (mode === 'btn') { await mobileInput(id, lim); continue; }
    if (mode === 'btnd') { await buttons(id, lim); continue; }
    for (let i = 0; i < 3; i++) await sweep(id, i, lim);
  }
  ok('no page errors', !errs.length, errs.slice(0, 5));
} catch (e) { console.log('CRASH', e.stack); nfail++; }
fs.writeFileSync(`${out}/result-${mode}-${jarg.replace(/,/g, '_').slice(0, 40)}-${larg}.json`, JSON.stringify(R, null, 1));
console.log(`SUMMARY ${Object.keys(R).length} tests, ${nfail} fail`);
await b.close(); srv?.close(); process.exit(0);
