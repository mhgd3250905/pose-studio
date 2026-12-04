// v4r2「固定哪一侧（转上身/转下身）」测试：node side.mjs <站点目录或 URL> <输出目录>
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from './harness.mjs';
const PORT = +(process.env.PORT || 8961);   // 端口可用环境变量 PORT 覆盖（同机多任务时避开占用）
const [target, out, PART = 'all'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, PORT) : null;
const ROOT = local ? 'http://127.0.0.1:' + PORT + '/' : target.replace(/\/?$/, '/');
const AIR = fs.readFileSync(decodeURIComponent(new URL('./fixtures/kaige-airchair-a-01.txt', import.meta.url).pathname), 'utf8').trim();
const R = {}; const ok = (k, v, info) => { R[k] = { ok: !!v, ...(info !== undefined ? { info } : {}) }; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
const b = await browser();
async function ctx(vp = { width: 1366, height: 768 }) { const c = await b.newContext({ viewport: vp }); if (!local) await c.route('**/*', async route => { const u = route.request().url();
  try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } }); return c; }
const E = (p, f, a) => p.evaluate(f, a);
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
// 在页面里：记录世界变换、比较
const HELP = () => {
  const S = window.__poseStudio; const ALL = Object.keys(S.getState().q);
  window.__W = () => Object.fromEntries(ALL.map(id => [id, { p: S.wp(id), q: S.wq(id) }]));
  window.__diff = (A, B, ids) => { let dp = 0, da = 0; for (const id of ids) { const a = A[id], b = B[id]; dp = Math.max(dp, Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2])); const dot = Math.abs(a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3]); da = Math.max(da, 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI); } return { mm: +(dp * 1000).toFixed(5), deg: +da.toFixed(5) }; };
  window.__UP = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand'];
  window.__LO = ['pelvis', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
  window.__crouch = () => { // 开哥那种蜷身定格：air chair A 底版 + 屈髋屈膝 + 弓背 + 骨盆前倾
    S.beginEdit(); const set = (id, e) => S.setJointEuler(id, e);
    set('pelvis', [70, 20, -15]); set('spineLower', [35, 5, 0]); set('spineUpper', [25, 0, 5]); set('leftThigh', [-110, 10, 20]); set('rightThigh', [-60, -10, -25]); set('leftShin', [120, 0, 0]); set('rightShin', [90, 0, 0]); S.endEdit(); };
};
const tolOK = d => d.mm < 0.1 && d.deg < 0.01;
let c, p, errs = [];
try {
  c = await ctx(); p = await c.newPage(); p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('dialog', d => d.accept());
  await p.goto(ROOT, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(600);
  await E(p, HELP);
  await E(p, async code => { const S = window.__poseStudio; await S.loadCode(code); document.getElementById('limitToggle').checked = false; document.getElementById('limitToggle').dispatchEvent(new Event('change')); window.__crouch(); S.select('pelvis'); }, AIR);
  if (PART !== '2') {
  // N1 默认：开关显示、默认是转全身/转上身，圆环挂在骨骼上
  const n1 = await E(p, () => { const t = document.getElementById('sideTg'); return { vis: !t.hidden && t.offsetWidth > 0, txt: t.textContent, on: t.querySelector('.on').dataset.side, inv: window.__poseStudio.inv, g: window.__poseStudio.gizmoTarget }; });
  ok('N1 toggle visible, default = parent fixed', n1.vis && n1.on === 'child' && !n1.inv && n1.g === 'pelvis' && /转下身/.test(n1.txt), n1);
  // N2 默认行为不变：骨盆滑块转全身（上身跟着动）
  const n2 = await E(p, () => { const S = window.__poseStudio, A = __W(); const num = document.querySelectorAll('#sliders input[type=number]')[1]; num.value = String(+num.value + 20); num.dispatchEvent(new Event('change')); const B = __W(); S.PS.getState && null; const r = __diff(A, B, __UP); document.getElementById('undo').click(); return r; });
  ok('N2 default mode unchanged (upper moves)', n2.deg > 5, n2);
  // N3 Tab 切到转下身
  await p.mouse.click(683, 400, { button: 'right' }).catch(() => { }); await p.focus('body').catch(() => { });
  await E(p, () => document.activeElement?.blur()); await p.keyboard.press('Tab'); await p.waitForTimeout(200);
  const n3 = await E(p, () => ({ inv: window.__poseStudio.inv, g: window.__poseStudio.gizmoTarget, on: document.querySelector('#sideTg .on').textContent, msg: document.getElementById('sideMsg').textContent, ms: window.__poseStudio.movingSet('pelvis') }));
  ok('N3 Tab → 转下身, gizmo on junction proxy, moving = pelvis+legs', n3.inv && n3.g === 'proxy' && n3.on === '转下身' && n3.ms.sort().join() === ['leftFoot', 'leftShin', 'leftThigh', 'pelvis', 'rightFoot', 'rightShin', 'rightThigh'].sort().join(), n3);
  await shot(p, 'N3-inverse-pelvis');
  // N4 骨盆选中 + 数字框 X/Y/Z：上身世界变换不变，下身转了，交界点不动
  const n4 = await E(p, () => { const S = window.__poseStudio, A = __W(); const nums = document.querySelectorAll('#sliders input[type=number]'); [[0, 25], [1, -30], [2, 15]].forEach(([i, d]) => { nums[i].value = String(+nums[i].value + d); nums[i].dispatchEvent(new Event('change')); }); const B = __W(); return { up: __diff(A, B, __UP), lo: __diff(A, B, ['leftFoot', 'rightFoot']), junction: __diff(A, B, ['spineLower']) }; });
  ok('N4 pelvis inverse via number inputs: upper fixed', tolOK(n4.up) && n4.lo.mm > 50 && n4.junction.mm < 0.1, n4);
  // N5 滑块（range input 事件）+ 吸附 15°
  await E(p, () => window.__poseStudio.snapDeg(15));
  const n5 = await E(p, () => { const S = window.__poseStudio; S.select('spineLower'); const A = __W(); const rng = document.querySelectorAll('#sliders input[type=range]')[0]; rng.value = '23'; rng.dispatchEvent(new Event('input')); rng.dispatchEvent(new Event('change')); const B = __W(); const v = +document.querySelectorAll('#sliders input[type=number]')[0].value; return { up: __diff(A, B, __UP.filter(x => x !== 'spineLower')), sl: __diff(A, B, ['spineLower']), lo: __diff(A, B, __LO), v }; });
  ok('N5 spineLower inverse slider + 15° snap: upper fixed', tolOK(n5.up) && tolOK(n5.sl) && n5.lo.deg > 1 && Math.abs(n5.v - 30) < 0.05, n5);
  await E(p, () => window.__poseStudio.snapDeg(0));
  // N6 真鼠标拖圆环（转下身）
  const n6 = await (async () => {
    await E(p, () => { const S = window.__poseStudio; S.select('pelvis'); S.fitView('video'); }); await p.waitForTimeout(500);
    const c0 = await E(p, () => { const S = window.__poseStudio, cam = S.camera, cv = document.querySelector('#stage canvas'), r = cv.getBoundingClientRect(); const v = S.sideProxy.position.clone().project(cam); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
    let hit = null;
    for (let rad = 20; rad < 220 && !hit; rad += 3) for (let a = 0; a < 360 && !hit; a += 10) { const x = c0.x + rad * Math.cos(a * Math.PI / 180), y = c0.y + rad * Math.sin(a * Math.PI / 180); await p.mouse.move(x, y); const ax = await E(p, () => window.__poseStudio.gizmoAxis); if (ax && /^[XYZ]$/.test(ax)) hit = { x, y, ax }; }
    if (!hit) return { hit: null };
    const A = await E(p, () => window.__A = __W());
    await p.mouse.down(); for (let k = 1; k <= 12; k++) { await p.mouse.move(hit.x + k * 4, hit.y + k * 3); } await p.waitForTimeout(150);
    const tint = await E(p, () => window.__poseStudio.PS && document.querySelector('#stage canvas') && true);
    await shot(p, 'N6-dragging'); await p.mouse.up(); await p.waitForTimeout(200);
    const r = await E(p, () => { const B = __W(); return { up: __diff(__A, B, __UP), lo: __diff(__A, B, __LO), j: __diff(__A, B, ['spineLower']) }; });
    return { hit, ...r };
  })();
  ok('N6 real mouse ring drag in 转下身: upper fixed, lower swings', n6.hit && tolOK(n6.up) && n6.lo.deg > 2, n6);
  // N7 撤销/重做 精确回到
  const n7 = await E(p, () => { const A = __W(); document.getElementById('undo').click(); const B = __W(); document.getElementById('redo').click(); const C = __W(); return { undoMoved: __diff(A, B, __LO).deg, redo: __diff(A, C, Object.keys(A)) }; });
  ok('N7 undo/redo', n7.undoMoved > 2 && n7.redo.mm < 1e-3 && n7.redo.deg < 1e-3, n7);
  // N8 限位开 + 超范围：被限位截住时仍保持上身不动
  const n8 = await E(p, () => { const S = window.__poseStudio; const lt = document.getElementById('limitToggle'); lt.checked = true; lt.dispatchEvent(new Event('change')); S.select('spineUpper'); const A = __W(); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[0].value = '80'; nums[0].dispatchEvent(new Event('change')); const B = __W(); const v = +nums[0].value; lt.checked = false; lt.dispatchEvent(new Event('change')); return { up: __diff(A, B, ['torso', 'neck', 'head', 'leftHand', 'rightHand', 'spineUpper']), lo: __diff(A, B, __LO), v }; });
  ok('N8 limits clamp keeps upper fixed', tolOK(n8.up) && n8.v <= 35.05 && n8.lo.deg > 0.5, n8);
  // N9 固定支撑点（右手）+ 转下身：手不动
  const n9 = await E(p, () => { const S = window.__poseStudio; S.pinSet('rightHand'); S.select('torso'); const h0 = S.pinPoint(); const A = __W(); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[2].value = String(+nums[2].value + 12); nums[2].dispatchEvent(new Event('change')); const h1 = S.pinPoint(); const B = __W(); S.pinSet(''); return { hand: Math.hypot(h0[0] - h1[0], h0[1] - h1[1], h0[2] - h1[2]) * 1000, up: __diff(A, B, ['torso', 'neck', 'head', 'leftHand', 'rightHand']), lo: __diff(A, B, __LO) }; });
  ok('N9 pinned hand stays (inverse torso)', n9.hand < 0.1 && tolOK(n9.up) && n9.lo.deg > 1, n9);
  // N10 自动贴地：触地后最低点在地面，读数刷新
  const n10 = await E(p, async () => { const S = window.__poseStudio; const ag = document.getElementById('autoGround'); ag.checked = true; ag.dispatchEvent(new Event('change')); S.select('pelvis'); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[0].value = String(+nums[0].value - 20); nums[0].dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 400)); const an = S.analyze(); ag.checked = false; ag.dispatchEvent(new Event('change')); return { an: an && { minY: an.minY ?? an.min ?? null, keys: Object.keys(an).slice(0, 12) }, hud: document.getElementById('hud').textContent.slice(0, 80) }; });
  ok('N10 auto-ground + readouts after inverse', n10.an && n10.hud.length > 5, n10);
  // N11 分享码 PS1 / PSA1 往返：世界变换（含骨盆位置）一致
  const n11 = await E(p, async () => { const S = window.__poseStudio; const A = __W(); const code = S.exportCode(), acode = S.PS.assetCode({ name: 'side' }); document.getElementById('resetAll').click(); await S.loadCode(code); const B = __W(); document.getElementById('resetAll').click(); await S.loadCode(acode); const C = __W(); const po = S.PS.parseCode(code).pose; return { ps1: __diff(A, B, Object.keys(A)), psa1: __diff(A, C, Object.keys(A)), p: po.p }; });
  ok('N11 PS1/PSA1 round-trip incl. root position', n11.ps1.mm < 0.2 && n11.psa1.mm < 0.2 && n11.ps1.deg < 0.05 && Math.hypot(...n11.p) > 0.01, n11);
  }
  if (PART !== '1') {
  // N12 姿势库保存 → 打开 往返
  await E(p, () => { window.__poseStudio.select('pelvis'); window.__poseStudio.setInv(true); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[1].value = String(+nums[1].value + 33); nums[1].dispatchEvent(new Event('change')); window.__poseStudio.PS.lib.saveAs(); });
  await p.waitForSelector('#modal:not([hidden]) input[name=name]', { timeout: 10000 }); await p.fill('#modal input[name=name]', '转下身测试'); await p.click('#modalBtns button.primary'); await p.waitForTimeout(1500);
  const n12b = await E(p, async () => { const S = window.__poseStudio, L = S.PS.lib; const A = __W(); const id = L.doc.id; const all = await (await import('./store.js')).store.all(); const a = all.find(x => x.id === id), seed = all.find(x => x.id === 'seed-kaige-airchair-a-01'); await L.open(seed); await new Promise(r => setTimeout(r, 500)); const mid = __diff(A, __W(), ['leftFoot']).mm; await L.open(a, { force: true }); await new Promise(r => setTimeout(r, 800)); const B = __W(); return { id, mid, d: __diff(A, B, Object.keys(A)), name: L.doc.name }; });
  ok('N12 library save/open round-trip', n12b.id && n12b.mid > 10 && n12b.name === '转下身测试' && n12b.d.mm < 0.2 && n12b.d.deg < 0.05, n12b);
  // N13 膝盖反向（四肢）：选左膝切转身体，左小腿+左脚不动，身体绕膝转
  const n13 = await E(p, () => { const S = window.__poseStudio; S.select('leftShin'); const t = document.querySelector('#sideTg').textContent; const A = __W(); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[0].value = String(+nums[0].value - 25); nums[0].dispatchEvent(new Event('change')); const B = __W(); return { t, fixed: __diff(A, B, ['leftShin', 'leftFoot']), body: __diff(A, B, ['head', 'pelvis']) }; });
  ok('N13 knee inverse: shin+foot fixed, body swings', tolOK(n13.fixed) && n13.body.mm > 20 && /转身体/.test(n13.t), n13);
  // N14 世界方向圆环 + 拖动，Alt 临时切换
  const n14 = await E(p, () => { const S = window.__poseStudio; S.setInv(false); S.select('spineLower'); return S.gizmoTarget; });
  await p.keyboard.down('Alt'); await p.waitForTimeout(100); const n14b = await E(p, () => ({ inv: window.__poseStudio.inv, g: window.__poseStudio.gizmoTarget })); await p.keyboard.up('Alt'); await p.waitForTimeout(100); const n14c = await E(p, () => ({ inv: window.__poseStudio.inv, g: window.__poseStudio.gizmoTarget }));
  ok('N14 hold Alt = temporary flip', n14 === 'spineLower' && n14b.inv && n14b.g === 'proxy' && !n14c.inv && n14c.g === 'spineLower', { n14, n14b, n14c });
  // N15 截图：转下身高亮
  await E(p, () => { const S = window.__poseStudio; S.setInv(true); S.select('pelvis'); S.fitView('video'); }); await p.waitForTimeout(600); await shot(p, 'N15-inverse-tint');
  await E(p, () => { const S = window.__poseStudio; S.setInv(false); }); await p.waitForTimeout(1800); await shot(p, 'N15-default');
  }
  ok('N16 no page errors (part ' + PART + ')', errs.length === 0, errs);
} catch (e) { console.error('TEST CRASH', e); R.crash = String(e.stack || e); }
finally { await b.close(); srv?.close(); fs.writeFileSync(`${out}/result.json`, JSON.stringify(R, null, 1)); const f = Object.entries(R).filter(([k, v]) => k !== 'crash' && !v.ok).map(([k]) => k); console.log('SUMMARY', Object.keys(R).length, 'tests,', f.length, 'fail', f, R.crash ? 'CRASH' : ''); }
