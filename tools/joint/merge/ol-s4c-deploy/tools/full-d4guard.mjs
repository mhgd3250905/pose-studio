// 派生自 pose-studio-repo/tests/full.mjs（3b1ce78）——只改一处：D4 点撤销 toast 若 8 s 内点不到（本机慢、toast 已收起），改用 element.click() 触发同一按钮，并记 note.json；断言一字未改。仅用于把 D5 之后跑到，主结果仍以原 full.mjs 为准。
// v4 全功能无头测试：node full.mjs <站点目录或 URL> <输出目录>
// 本地目录 → 起 127.0.0.1:8960 静态服务；URL → 走 curl 转发。一次只开一个浏览器。
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { serve, browser } from '../../../../../tests/harness.mjs';
const PORT = +(process.env.PORT || 8960);   // 端口可用环境变量 PORT 覆盖（同机多任务时避开占用）
const [target, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const local = !/^https?:/.test(target);
const srv = local ? await serve(target, PORT) : null;
const ROOT = local ? 'http://127.0.0.1:' + PORT + '/' : target.replace(/\/?$/, '/');
const AIR = fs.readFileSync(decodeURIComponent(new URL(`file://${process.env.PS_REPO}/tests/fixtures/kaige-airchair-a-01.txt`).pathname), 'utf8').trim();
const PSK = fs.readFileSync(decodeURIComponent(new URL(`file://${process.env.PS_REPO}/tests/fixtures/psk-0118.txt`).pathname), 'utf8').trim();
const R = {}; const NOTE = {}; const ok = (k, v, info) => { R[k] = { ok: !!v, ...(info !== undefined ? { info } : {}) }; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
const b = await browser();
async function ctx(vp = { width: 1366, height: 768 }) { const c = await b.newContext({ viewport: vp, acceptDownloads: true }); if (!local) await c.route('**/*', async route => { const u = route.request().url();
  try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } }); return c; }
async function page(c, url) { const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('dialog', d => d.accept());
  await p.goto(url, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(600); return { p, errs }; }
const E = (p, f, a) => p.evaluate(f, a);
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
try {
  let c = await ctx(); let { p, errs } = await page(c, ROOT);
  // A 加载、种子资产、缩略图
  ok('A1 load no errors', errs.length === 0, errs);
  await p.waitForFunction(() => document.querySelector('#libGrid .card img'), null, { timeout: 60000 }).catch(() => { });
  ok('A2 seed asset with thumb', await E(p, () => !!document.querySelector('#libGrid .card[data-id="seed-kaige-airchair-a-01"] img')));
  await shot(p, 'A-default-1366');
  // B 旧码兼容：开哥 air chair 分享码
  const st = await E(p, async code => { const S = window.__poseStudio; await S.loadCode(code); return S.getState(); }, AIR);
  const want = await E(p, code => window.__poseStudio.PS.parseCode(code).pose, AIR);
  let md = 0; for (const [k, q] of Object.entries(want.q)) q.forEach((v, i) => md = Math.max(md, Math.abs(v - st.q[k][i])));
  ok('B1 airchair PS1 loads exactly', md < 1e-4 && st.b === 'bboy-airchair-a' && st.f === 0, { md, b: st.b });
  // C 保存流程
  await p.click('#saveBtn'); await p.waitForSelector('#modal:not([hidden]) input[name=name]');
  await p.fill('#modal input[name=name]', '测试 宽分腿'); await p.fill('#modal input[name=tags]', 'breaking, 测试'); await p.fill('#modal textarea[name=note]', '无头测试保存');
  await p.click('#modalBtns button.primary'); await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length === 2, null, { timeout: 30000 }).catch(() => { });
  const d1 = await E(p, () => ({ doc: window.__poseStudio.PS.lib.doc, dirty: window.__poseStudio.PS.lib.isDirty(), cards: document.querySelectorAll('#libGrid .card').length, title: document.getElementById('docName').textContent }));
  ok('C1 save new asset', d1.doc.id && !d1.dirty && d1.cards === 2 && d1.title === '测试 宽分腿', d1);
  await E(p, () => { const S = window.__poseStudio; S.select('leftShin'); S.beginEdit(); S.setJointEuler('leftShin', [60, 0, 0]); S.endEdit(); });
  ok('C2 edit makes dirty', await E(p, () => window.__poseStudio.PS.lib.isDirty() && !document.getElementById('docDirty').hidden));
  await p.keyboard.press('Control+s'); await p.waitForFunction(() => document.querySelectorAll('#verList .ver').length === 2, null, { timeout: 30000 }).catch(() => { });
  const d2 = await E(p, async () => { const PS = window.__poseStudio.PS; const id = PS.lib.doc.id; const all = await (await import('./store.js')).store.all(); const a = all.find(x => x.id === id); return { dirty: PS.lib.isDirty(), versions: a.versions.length, thumb: !!a.thumb, verUI: document.querySelectorAll('#verList .ver').length }; });
  ok('C3 Ctrl+S keeps version', !d2.dirty && d2.versions === 1 && d2.thumb && d2.verUI === 2, d2);
  // D 打开种子资产、复制、删除→撤销、彻底删除
  await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.waitForTimeout(800);
  const d3 = await E(p, code => { const S = window.__poseStudio, P = S.PS.parseCode(code).pose, s = S.getState(); let md = 0; for (const [k, q] of Object.entries(P.q)) q.forEach((v, i) => md = Math.max(md, Math.abs(v - s.q[k][i]))); return { md, name: S.PS.lib.doc.name, dirty: S.PS.lib.isDirty() }; }, AIR);
  ok('D1 open seed asset', d3.md < 1e-4 && d3.name.startsWith('air chair A 宽分腿') && !d3.dirty, d3);
  await p.hover('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"] .more'); await p.click('.cardmenu button:has-text("复制一份")'); await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length === 3, null, { timeout: 20000 }).catch(() => { });
  ok('D2 duplicate', await E(p, () => document.querySelectorAll('#libGrid .card').length === 3));
  const dupId = await E(p, () => [...document.querySelectorAll('#libGrid .card')].find(c => c.querySelector('.nm').textContent.endsWith('副本')).dataset.id);
  await p.hover(`#libGrid .card[data-id="${dupId}"]`); await p.click(`#libGrid .card[data-id="${dupId}"] .more`); await p.click('.cardmenu button:has-text("删除")'); await p.click('#modalBtns button.danger'); await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length === 2, null, { timeout: 20000 }).catch(() => { });
  ok('D3 delete to trash', await E(p, () => document.querySelectorAll('#libGrid .card').length === 2 && /回收站 1/.test(document.getElementById('libTrash').textContent)));
  try { await p.click('#toast button', { timeout: 8000 }); } catch (e) { NOTE.d4 = 'toast click timeout → element.click() fallback: ' + String(e.message).split('\n')[0]; await p.$eval('#toast button', x => x.click()).catch(e2 => { NOTE.d4 += ' | fallback failed: ' + String(e2.message).split('\n')[0]; }); }
  await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length === 3, null, { timeout: 20000 }).catch(() => { });
  ok('D4 undo delete', await E(p, () => document.querySelectorAll('#libGrid .card').length === 3));
  await p.hover(`#libGrid .card[data-id="${dupId}"]`); await p.click(`#libGrid .card[data-id="${dupId}"] .more`); await p.click('.cardmenu button:has-text("删除")'); await p.click('#modalBtns button.danger'); await p.waitForTimeout(500);
  await p.click('#libTrash'); await p.waitForTimeout(300); await shot(p, 'D-trash');
  await p.click(`#libGrid .card[data-id="${dupId}"] .more`); await p.click('.cardmenu button:has-text("彻底删除")'); await p.click('#modalBtns button.danger'); await p.waitForTimeout(500);
  ok('D5 purge', await E(p, async id => !(await (await import('./store.js')).store.get(id)), dupId)); await p.click('#libTrash');
  // E 搜索 / 标签筛选
  await p.fill('#libQ', '宽分腿'); await p.waitForTimeout(200); const n1 = await E(p, () => document.querySelectorAll('#libGrid .card').length);
  await p.fill('#libQ', ''); await p.click('#libTags .chip:has-text("测试")'); await p.waitForTimeout(200); const n2 = await E(p, () => document.querySelectorAll('#libGrid .card').length); await p.click('#libTags .chip:has-text("测试")');
  ok('E1 search & tag filter', n1 === 2 && n2 === 1, { n1, n2 });
  // F 撤销/重做
  const q0 = await E(p, () => window.__poseStudio.getState().q.rightThigh);
  await E(p, () => { const S = window.__poseStudio; S.select('rightThigh'); S.beginEdit(); S.setJointEuler('rightThigh', [-40, 10, 20]); S.endEdit(); });
  await p.keyboard.press('Control+z'); const q1 = await E(p, () => window.__poseStudio.getState().q.rightThigh);
  await p.keyboard.press('Control+Shift+z'); const q2 = await E(p, () => window.__poseStudio.getState().q.rightThigh);
  ok('F1 undo/redo', q0.every((v, i) => Math.abs(v - q1[i]) < 1e-6) && q2.some((v, i) => Math.abs(v - q0[i]) > 1e-3));
  // G 镜像、复制到另一侧
  const g = await E(p, () => { const S = window.__poseStudio; S.mirror('LR'); const s = S.getState(); const a = s.q.leftUpperArm, c = s.q.rightUpperArm; return Math.abs(a[0] - c[0]) + Math.abs(a[1] + c[1]) + Math.abs(a[2] + c[2]) + Math.abs(a[3] - c[3]); });
  ok('G1 mirror L→R', g < 1e-6, g);
  // H 固定支撑点
  const h = await E(p, () => { const S = window.__poseStudio; S.pinSet('rightHand'); const p0 = S.pinPoint(); S.select('spineLower'); S.beginEdit(); S.setJointEuler('spineLower', [25, 10, -10]); S.pinFix(); S.endEdit(); const p1 = S.pinPoint(); S.pinSet(''); return Math.hypot(p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]); });
  ok('H1 pin keeps right hand fixed', h < 0.003, { mm: h * 1000 });
  // I 贴地
  const gi = await E(p, () => { const S = window.__poseStudio; S.bones.pelvis.position.y += 0.1; S.groundNow(); return S.analyze().minY; });
  ok('I1 ground', Math.abs(gi) < 0.002, gi);
  // J IK
  const ik = await E(p, () => { const S = window.__poseStudio, T = S.ikTarget; S.setTool('ik'); S.setIkEnd('leftHand'); S.beginEdit(); S.ikBegin(); const p0 = S.wp('leftHand'); T.position.set(p0[0] + 0.12, p0[1] - 0.08, p0[2] + 0.05); S.solveIK('leftHand', T.position); S.endEdit(); const p1 = S.wp('leftHand'); const d = Math.hypot(p1[0] - T.position.x, p1[1] - T.position.y, p1[2] - T.position.z); S.setTool('rotate'); return d; });
  ok('J1 IK reaches target', ik < 0.003, { mm: ik * 1000 });
  const ik2 = await E(p, () => { const S = window.__poseStudio, T = S.ikTarget; S.setTool('ik'); S.setIkEnd('rightFoot'); S.beginEdit(); S.ikBegin(); const p0 = S.wp('rightFoot'), hp = S.wp('rightThigh'); T.position.set(p0[0] + (hp[0] - p0[0]) * .25 + 0.03, p0[1] + (hp[1] - p0[1]) * .25, p0[2] + (hp[2] - p0[2]) * .25); S.solveIK('rightFoot', T.position); S.endEdit(); const p1 = S.wp('rightFoot'); S.setTool('rotate'); return Math.hypot(p1[0] - T.position.x, p1[1] - T.position.y, p1[2] - T.position.z); });
  ok('J2 IK foot', ik2 < 0.003, { mm: ik2 * 1000 });
  // K 分析
  const an = await E(p, () => { const a = window.__poseStudio.analyze(); return { inside: a.inside, contacts: a.contacts, hud: document.getElementById('hud').innerText.slice(0, 120) }; });
  ok('K1 analysis + HUD', Array.isArray(an.contacts) && an.hud.length > 10, an);
  // L 标注 → 分享码往返 + decode.mjs
  await E(p, () => { const S = window.__poseStudio, V = S.bones.pelvis.position.constructor; S.pushUndo?.(); S.addNote('leftForearm', new V(0.05, 0.02, 0), '肘再锁直'); S.addArrow('leftShin', new V(0, -0.1, 0.05), 'rightShin', new V(0, -0.15, 0.05), '两膝再分开'); S.setJc('rightHand', '手指张开撑地'); });
  const code = await E(p, () => window.__poseStudio.exportCode());
  const dec = JSON.parse(execFileSync('node', [decodeURIComponent(new URL(`file://${process.env.PS_REPO}/tools/decode.mjs`).pathname), code], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  ok('L1 decode.mjs reads arrows/jc', dec.annotations.arrows.length === 1 && dec.annotations.jointComments[0].bone === 'rightHand' && dec.notes.length === 1, dec.annotations);
  await shot(p, 'L-annotations');
  // M 参考照片
  await E(p, () => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#4a90d9'; g.fillRect(0, 0, 400, 600); g.fillStyle = '#fff'; g.font = '60px sans-serif'; g.fillText('PHOTO', 80, 300); window.__poseStudio.setRef({ src: c.toDataURL('image/jpeg', .8), op: .45, s: 1, x: 0, y: 0, flip: false, behind: false }); });
  await p.waitForTimeout(300); await shot(p, 'M-ref-top');
  await p.click('#refBtn'); await p.click('#refBehind'); await p.waitForTimeout(300); await shot(p, 'M-ref-behind');
  ok('M1 ref photo layers', await E(p, () => !document.getElementById('refImg').hidden && document.getElementById('refImg').classList.contains('behind')));
  await p.click('#refBehind'); await p.click('#refClose');
  // N 导出
  const dl = async (sel) => { await p.click('#exportBtn'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(`[data-ex="${sel}"]`)]); const f = `${out}/ex-${sel}-${d.suggestedFilename()}`; await d.saveAs(f); return f; };
  const fpng = await dl('png'); const pinfo = execFileSync('python3', ['-c', `from PIL import Image;im=Image.open('${fpng}');print(im.size,im.mode,im.getpixel((2,2)),im.getpixel((800,800)))`]).toString().trim();
  ok('N1 transparent PNG', /RGBA \(0, 0, 0, 0\)/.test(pinfo), pinfo);
  const fs2 = await dl('sheet'); ok('N2 contact sheet', fs.statSync(fs2).size > 50000, fs2);
  const fk = await dl('kp2d'); const kp = JSON.parse(fs.readFileSync(fk, 'utf8')); ok('N3 keypoints2d', Object.keys(kp.joints).length >= 25 && kp.joints.head.inFrame, Object.keys(kp.joints).length);
  const fv = await dl('v5'); const v5 = JSON.parse(fs.readFileSync(fv, 'utf8')); ok('N4 v5 json', Object.keys(v5.pose.local).length === 20 && v5.rig.joints.length === 20 && v5.code.startsWith('PS1.'), v5.analysis);
  await p.click('#exportBtn'); await p.click('[data-ex="hark"]'); await p.waitForTimeout(300);
  const ht = await p.inputValue('#modalBody textarea'); await p.click('#modalBtns button:has-text("关闭")');
  const psa = ht.match(/PSA1\.\S+/)[0]; const dd = JSON.parse(execFileSync('node', [decodeURIComponent(new URL(`file://${process.env.PS_REPO}/tools/decode.mjs`).pathname), psa], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  ok('N5 发给Hark + PSA1 decode', /【Pose Studio 姿势】/.test(ht) && dd.format === 'pose-studio-asset@1' && dd.pose.annotations.arrows.length === 1, ht.split('\n').slice(0, 4));
  // N6 六视角透明 PNG
  { const got = []; const h = d => got.push(d.suggestedFilename()); p.on('download', h); await p.click('#exportBtn'); await p.click('[data-ex="png6"]'); await p.waitForTimeout(9000); p.off('download', h); ok('N6 six-view PNGs', got.length === 6, got.map(x => x.split('-')[1])); }
  // C4 重拍缩略图
  { const th0 = await E(p, async () => { const PS = window.__poseStudio.PS; return (await (await import('./store.js')).store.get(PS.lib.doc.id))?.thumb?.length; });
    await E(p, () => window.__poseStudio.fitView('back')); await p.click('[data-tab="asset"]'); await p.click('#rethumbBtn'); await p.waitForTimeout(2500);
    const th1 = await E(p, async () => { const PS = window.__poseStudio.PS; return (await (await import('./store.js')).store.get(PS.lib.doc.id))?.thumb?.length; }); await p.click('[data-tab="joint"]');
    ok('C4 re-thumbnail', th0 && th1 && th0 !== th1, { th0, th1 }); }
  // O 静态底版内切换 + 撤销
  await p.click('#baseRow button[data-base="bboy-handstand"]'); await p.waitForTimeout(300);
  if (await p.isVisible('#modal:not([hidden])')) await p.click('#modalBtns button.primary'); await p.waitForTimeout(500);
  const o1 = await E(p, () => ({ base: window.__poseStudio.PS.base, url: location.search, ready: window.__poseStudio.ready }));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  const o2 = await E(p, () => ({ base: window.__poseStudio.PS.base, notes: window.__poseStudio.notes.length }));
  ok('O1 in-app base switch + undo', o1.base === 'bboy-handstand' && /anim=bboy-handstand/.test(o1.url) && o2.base === 'bboy-airchair-a' && o2.notes === 1, { o1, o2 });
  // P 保存带标注+照片 → 草稿 → 刷新恢复
  await p.keyboard.press('Control+s'); await p.waitForFunction(() => !window.__poseStudio.PS.lib.isDirty(), null, { timeout: 30000 }).catch(() => { });
  await E(p, () => { const S = window.__poseStudio; S.select('head'); S.beginEdit(); S.setJointEuler('head', [10, 20, 0]); S.endEdit(); });
  await p.waitForTimeout(1200);
  const before = await E(p, () => ({ s: window.__poseStudio.getState(), name: window.__poseStudio.PS.lib.doc.name }));
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(1500);
  const after = await E(p, () => ({ s: window.__poseStudio.getState(), name: window.__poseStudio.PS.lib.doc.name, dirty: window.__poseStudio.PS.lib.isDirty(), ref: !!window.__poseStudio.ref }));
  let md2 = 0; for (const k in before.s.q) before.s.q[k].forEach((v, i) => md2 = Math.max(md2, Math.abs(v - after.s.q[k][i])));
  ok('P1 draft restore after reload', md2 < 1e-4 && after.name === before.name && after.dirty && after.s.ar.length === 1 && after.ref, { md2, name: after.name, dirty: after.dirty, ref: after.ref });
  // Q 库文件导出 → 新浏览器环境导入
  const [dlib] = await Promise.all([p.waitForEvent('download'), p.click('#libExport')]); const flib = `${out}/library.json`; await dlib.saveAs(flib);
  const libj = JSON.parse(fs.readFileSync(flib, 'utf8')); ok('Q1 export library', libj.format === 'pose-studio-library@1' && libj.assets.length >= 2, libj.assets.map(a => a.name));
  const decl = execFileSync('node', [decodeURIComponent(new URL(`file://${process.env.PS_REPO}/tools/decode.mjs`).pathname), flib], { stdio: ['ignore', 'pipe', 'pipe'] }); ok('Q2 decode.mjs library', JSON.parse(decl.toString()).assets.every(a => a.pose), null);
  ok('Q3 backup chip after export', await E(p, () => document.querySelector('#backupChip span').textContent), await E(p, () => document.querySelector('#backupChip span').textContent));
  await c.close();
  c = await ctx(); ({ p, errs } = await page(c, ROOT));
  await p.setInputFiles('#libFile', flib); await p.waitForFunction(() => /导入完成/.test(document.getElementById('modalDesc').textContent), null, { timeout: 30000 }).catch(() => { });
  const imp = await E(p, () => ({ msg: document.getElementById('modalDesc').textContent, cards: document.querySelectorAll('#libGrid .card').length }));
  ok('Q4 import library in fresh browser', imp.cards === libj.assets.filter(a => !a.deleted).length, imp);
  await p.click('#modalBtns button'); 
  // R 托马斯底版、工程码
  await c.close(); c = await ctx(); ({ p, errs } = await page(c, ROOT + '?anim=flare-arm8legs&clean=1'));
  const r1 = await E(p, async code => { const S = window.__poseStudio; const r = await S.loadCode(code); return { kind: r.kind, keys: Object.keys(S.keys).length, tl: !document.getElementById('timeline').hidden }; }, PSK);
  ok('R1 flare base + PSK1', r1.kind === 'project' && r1.keys > 0 && r1.tl && errs.length === 0, { r1, errs });
  await E(p, () => window.__poseStudio.goFrame(40)); await p.waitForTimeout(400); await shot(p, 'R-flare');
  // S 从静态底版点开托马斯资产会刷新并恢复（PS1 带 f）
  const flareCode = await E(p, () => window.__poseStudio.exportCode());
  await c.close(); c = await ctx(); ({ p, errs } = await page(c, ROOT));
  await E(p, code => window.__poseStudio.loadCode(code), flareCode); await p.waitForTimeout(1000);
  await p.waitForFunction(() => window.__poseStudio?.ready && /flare-arm8legs/.test(location.search), null, { timeout: 200000 }); await p.waitForTimeout(1500);
  ok('S1 cross-base load reloads into flare', await E(p, () => window.__poseStudio.frame === 40), await E(p, () => ({ f: window.__poseStudio.frame, s: location.search })));
  // T 悬停/点选（GPU 拾取）
  await c.close(); c = await ctx(); ({ p, errs } = await page(c, ROOT));
  const pk = await E(p, () => { const S = window.__poseStudio, cam = S.camera, cv = document.querySelector('#stage canvas'), r = cv.getBoundingClientRect(); const a = S.wp('rightThigh'), b = S.wp('rightShin'); const m = a.map((v, i) => (v + b[i]) / 2); const V = S.bones.pelvis.position.constructor; const v = new V(...m).project(cam); const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height; return { x, y, id: S.gpuPick(x, y) }; });
  ok('T1 GPU pick thigh', pk.id === 'rightThigh', pk);
  await p.mouse.move(pk.x, pk.y); await p.waitForTimeout(400); const tip = await E(p, () => !document.getElementById('hoverTip').hidden && document.getElementById('hoverTip').textContent);
  ok('T2 hover tip', tip === '右髋', tip);
  await p.mouse.click(pk.x, pk.y); await p.waitForTimeout(300); ok('T3 click selects', await E(p, () => document.getElementById('selName').textContent === '右髋'));
  await shot(p, 'T-hover');
  // U 视角 / 正交 / 吸附
  for (const [k, n] of [['1', 'front'], ['3', 'left'], ['6', 'q34']]) { await p.keyboard.press(k); await p.waitForTimeout(200); }
  await p.keyboard.press('o'); await p.waitForTimeout(300); await shot(p, 'U-ortho-q34'); const isO = await E(p, () => window.__poseStudio.camera.isOrthographicCamera); await p.keyboard.press('o');
  ok('U1 ortho toggle', isO);
  await E(p, () => window.__poseStudio.snapDeg(15)); const sn = await E(p, () => document.querySelector('#sliders input[type=range]').step); ok('U2 snap step', sn === '15', sn);
  // V 快捷键表、备份弹窗
  await p.keyboard.press('?'); await p.waitForTimeout(300); await shot(p, 'V-help'); await p.keyboard.press('Escape');
  await p.click('#backupChip'); await p.waitForTimeout(300); await shot(p, 'V-backup'); await p.keyboard.press('Escape');
  // W 不同尺寸布局
  for (const vp of [[1920, 1080], [1280, 720], [390, 844]]) { await p.setViewportSize({ width: vp[0], height: vp[1] }); await p.waitForTimeout(600); await shot(p, `W-${vp[0]}x${vp[1]}`); }
  // X 肢体复制/粘贴（镜像）
  const lx = await E(p, () => { const S = window.__poseStudio; S.select('leftUpperArm'); S.setJointEuler('leftUpperArm', [10, -40, 60]); document.getElementById('copyLimb').click(); S.select('rightForearm'); document.getElementById('pasteLimb').click(); const s = S.getState(), a = s.q.leftUpperArm, c = s.q.rightUpperArm; return Math.abs(a[0] - c[0]) + Math.abs(a[1] + c[1]) + Math.abs(a[2] + c[2]) + Math.abs(a[3] - c[3]); });
  ok('X1 limb copy → mirrored paste', lx < 1e-6, lx);
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.goto(ROOT + '?welcome=1', { waitUntil: 'load' }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(800);
  ok('X2 welcome dialog', await E(p, () => !document.getElementById('modal').hidden && /新版说明/.test(document.getElementById('modalTitle').textContent))); await shot(p, 'X-welcome');
  ok('Z no page errors (last page)', errs.length === 0, errs);
  await c.close();
} catch (e) { console.error('TEST CRASH', e); R.crash = String(e.stack || e); }
finally { await b.close(); srv?.close(); fs.writeFileSync(`${out}/result.json`, JSON.stringify(R, null, 1)); fs.writeFileSync(`${out}/note.json`, JSON.stringify(NOTE)); const f = Object.entries(R).filter(([k, v]) => k !== 'crash' && !v.ok).map(([k]) => k); console.log('SUMMARY', Object.keys(R).length, 'tests,', f.length, 'fail', f, R.crash ? 'CRASH' : ''); }
