// 关节根治 r3 回归（由 jointr1 派生）：v6j 槽位 = r3 模型（肩辅助骨 + 髋/裆重布线辅助链 + adapt 折缝集中）、屏幕空间描边默认 / ?ssol=0 回外壳；其余同 jointr1：默认新模型 v6j、一键切回 V5（姿势保留）、分享码互通、CPU 取样与离线蒙皮一致、手机菜单入口
// 用法：node tests/jointr3.mjs [站点目录=site] [输出目录=tests/out/jointr1] [部分 1|2|all=all]（2 核机器上一部分约 1.5 分钟）
import fs from 'node:fs';
import { serve, browser, open } from './harness.mjs';
const PORT = +(process.env.PORT || 8962);   // 端口可用环境变量 PORT 覆盖（同机多任务时避开占用）
const root = process.argv[2] || decodeURIComponent(new URL('../site', import.meta.url).pathname), out = process.argv[3] || 'tests/out/jointr3'; fs.mkdirSync(out, { recursive: true });
const part = process.argv[4] || 'all';
const srv = await serve(root, PORT); const b = await browser(); let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const POSE = { leftUpperArm: [0.6, 0.1, 0.3, 0.73], leftScapula: [0, 0, 0.34, 0.94], leftThigh: [-0.77, 0, 0.3, 0.56], rightThigh: [-0.6, 0, -0.2, 0.77], rightShin: [0.8, 0, 0, 0.6] };
try {
  if (part !== '2') {
  const nf = []; const { p, c, errs } = await open(b, 'http://127.0.0.1:' + PORT + '/?clean=1');
  p.on('response', r => { if (r.status() >= 400) nf.push(r.status() + ' ' + r.url()); });
  const s0 = await p.evaluate(() => ({ body: window.__poseStudio.body, jf: window.__jointFix?.info, wf: !!window.__wristFix, btn: !document.getElementById('bodyBtn').hidden, name: document.getElementById('bodyName').textContent, url: location.search }));
  console.log(JSON.stringify(s0));
  ok(s0.body === 'v6j' && s0.jf?.helpers >= 16 && /^r3/.test(s0.jf?.version) && s0.jf?.dqsVerts > 1000 && s0.wf, '默认入口 = v6j r3（' + s0.jf?.version + '，' + s0.jf?.helpers + ' 根肩髋辅助骨、DQS 顶点 ' + s0.jf?.dqsVerts + '、腕修复在）');
  { const o = await p.evaluate(() => ({ mode: window.__poseStudio.outlineMode, ss: !!window.__ssOutline })); ok(o.mode === 'ss' && o.ss, '默认屏幕空间描边：' + o.mode); }
  { const h = await p.evaluate(() => { const B = window.__poseStudio.bones, Q = B.pelvis.quaternion.constructor; const S = window.__poseStudio; const s = S.getState(); s.q.leftThigh = [-0.5, 0, 0, 0.866]; S.setState(s); window.__jointFix.update();
      const n = Object.keys(B).filter(k => /^leftHipBlend\d$/.test(k)).length; const a = [1, 2, 3, 4, 5].map(k => B['leftHipBlend' + k] ? B['leftHipBlend' + k].quaternion.angleTo(new Q()) : -1); return { n, a, full: B.leftThigh.quaternion.angleTo(new Q()) }; });
    ok(h.n === 5 && h.a.every((x, i) => i === 0 || x >= h.a[i - 1] - 1e-6) && h.a[4] <= h.full + 1e-6, `髋辅助链 5 节按顺序分摊大腿旋转（${h.a.map(x => (x * 57.3).toFixed(0)).join('/')}° / ${(h.full * 57.3).toFixed(0)}°）`); }
  ok(s0.btn && /关节/.test(s0.name), '顶栏有「模型」切换按钮：' + s0.name);
  // 摆姿势 + 记分享码
  const st = await p.evaluate(P => { const S = window.__poseStudio; const s = S.getState(); for (const [k, q] of Object.entries(P)) { const l = Math.hypot(...q); s.q[k] = q.map(x => x / l); } S.setState(s); return { code: S.exportCode(), q: S.getState().q }; }, POSE);
  // CPU 取样（getVertexPosition，DQS 补丁）与按骨骼矩阵手算的 DQS 一致；且辅助骨跟随
  const cpu = await p.evaluate(() => { const S = window.__poseStudio, B = S.bones; window.__jointFix.update(); B.pelvis.updateWorldMatrix(true, true);
    const m = []; window.__poseStudio.bones.pelvis.parent.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.dqsW && !o.userData.__outline) m.push(o); });
    const mesh = m[0], A = mesh.geometry.attributes.dqsW; let idx = -1; for (let i = 0; i < A.count; i++) if (A.getX(i) > 0.99) { idx = i; break; }
    const v = new B.pelvis.position.constructor(); mesh.getVertexPosition(idx, v);
    const half = B.leftShoulderBlend2.quaternion.angleTo(new B.pelvis.quaternion.constructor()), full = B.leftUpperArm.quaternion.angleTo(new B.pelvis.quaternion.constructor());
    return { n: m.length, idx, v: v.toArray(), half, full };
  });
  // ShoulderBlend2 期望值（CHANGELOG #35）：模型 extras.jointFix 给该辅助骨写了自适应过渡带（helper.ad → adapt：span/bmin/c…，s1a）时，
  //   按与运行时 jointfix.js update() 同一公式算期望转角；没写（V5/v3r3 等无自适应参数的模型）时仍按固定一半 = 上臂旋转 / 2（原意）。
  const SB = (() => { const d = fs.readFileSync(root + '/model/coach-v6j.glb'), j = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString('utf8')).extras?.jointFix || {};
    const h = (j.helpers || []).find(x => x.name === 'leftShoulderBlend2'); return { h, a: h?.ad ? j.adapt?.[h.ad] || null : null }; })();
  const sbWant = SB.a ? await p.evaluate(({ h, a }) => { const B = window.__poseStudio.bones, Q = B.pelvis.quaternion.constructor, V = B.pelvis.position.constructor; const I = new Q();
      const q = B[h.src].quaternion.clone().normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      const d0 = new V(...a.d0), dv = d0.clone().applyQuaternion(B[a.src].quaternion); const th = Math.acos(Math.max(-1, Math.min(1, dv.dot(d0)))) * 180 / Math.PI;
      const b = a.bmin >= 1 ? 1 : Math.min(1, Math.max(a.bmin, a.c * th / a.span)); let f = b >= 1 ? h.f : Math.min(1, Math.max(0, (h.x - (1 - b)) / b));
      if (a.crease) { const t2 = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI, kap = Math.min(1, a.k * a.span / Math.max(t2, 1e-6)); f = kap * h.x + (1 - kap) * (h.x >= a.xc ? 1 : 0); }
      let e; if (a.swing) { const pp = q.x * d0.x + q.y * d0.y + q.z * d0.z, tw = new Q(d0.x * pp, d0.y * pp, d0.z * pp, q.w); if (tw.length() < 1e-8) tw.identity(); else tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
        const sw = q.clone().multiply(tw.clone().invert()); if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w); e = I.clone().slerp(sw, f).multiply(I.clone().slerp(tw, f)); }
      else e = I.clone().slerp(q, f);
      return { want: e.angleTo(I), th, b, f }; }, SB) : null;
  ok(cpu.n > 0 && cpu.idx >= 0 && cpu.v.every(Number.isFinite), 'CPU 取样（DQS 顶点 #' + cpu.idx + '）有限值');
  if (sbWant) ok(Math.abs(cpu.half - sbWant.want) < 1e-3, `ShoulderBlend2 = 自适应过渡带期望值（${(cpu.half * 57.3).toFixed(1)}° / 期望 ${(sbWant.want * 57.3).toFixed(1)}°，上臂 ${(cpu.full * 57.3).toFixed(1)}°，摆角 ${sbWant.th.toFixed(1)}°，β ${sbWant.b.toFixed(3)}，份额 ${sbWant.f.toFixed(3)}）`);
  else ok(Math.abs(cpu.half - cpu.full / 2) < 1e-3, `ShoulderBlend2 = 上臂旋转的一半（${(cpu.half * 57.3).toFixed(1)}° / ${(cpu.full * 57.3).toFixed(1)}°）`);
  await p.screenshot({ path: out + '/v6j.png' });
  // 一键切 V5
  await Promise.all([p.waitForNavigation({ timeout: 120000 }), p.click('#bodyBtn')]);
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 }); await p.waitForTimeout(800);
  const s1 = await p.evaluate(() => ({ body: window.__poseStudio.body, jf: !!window.__jointFix, url: location.search, q: window.__poseStudio.getState().q, code: window.__poseStudio.exportCode(), name: document.getElementById('bodyName').textContent }));
  ok(s1.body === 'v5' && !s1.jf && /body=v5/.test(s1.url), '点按钮后切到 V5：' + s1.url + ' · ' + s1.name);
  let dq = 0; for (const k of Object.keys(st.q)) dq = Math.max(dq, ...st.q[k].map((x, i) => Math.abs(x - s1.q[k][i])));
  ok(dq < 1e-4, '切换后姿势保留（四元数最大差 ' + dq.toExponential(1) + '）');
  { const d = await p.evaluate(([a, b]) => { const S = window.__poseStudio, A = S.PS.parseCode(a).pose, B = S.PS.parseCode(b).pose; let m = 0; for (const k of Object.keys(A.q)) for (let i = 0; i < 4; i++) m = Math.max(m, Math.abs(A.q[k][i] - B.q[k][i])); return { mA: A.m, mB: B.m, m, keys: Object.keys(A.q).length === Object.keys(B.q).length }; }, [st.code, s1.code]);
    ok(d.mA === d.mB && d.keys && d.m < 2e-4, `V5 与 v6j 分享码格式相同（m=${d.mB}，关节数相同，四元数差 ${d.m.toExponential(1)}，只差 4 位小数取整）`); }
  await p.screenshot({ path: out + '/v5.png' });
  // 再切回
  await Promise.all([p.waitForNavigation({ timeout: 120000 }), p.click('#bodyBtn')]);
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 });
  ok(await p.evaluate(() => window.__poseStudio.body === 'v6j'), '再点一次切回 v6j');
  ok(errs.length === 0, 'v6j/V5 页面报错 0 ' + JSON.stringify(errs)); ok(nf.length === 0, '无 4xx/5xx 资源 ' + JSON.stringify(nf));
  await c.close();
  }
  if (part !== '1') {
  // 别名 ?model=v6j / ?model=v5、?body=v3r3（v3r7 线上模型）
  for (const [q, want] of [['model=v5', 'v5'], ['model=v6j', 'v6j'], ['model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&body=v3r3', 'v3r3']]) {
    const r = await open(b, 'http://127.0.0.1:' + PORT + '/?clean=1&' + q); const s = await r.p.evaluate(() => ({ body: window.__poseStudio.body, url: location.search, bones: Object.keys(window.__poseStudio.bones).length }));
    ok(s.body === want && r.errs.length === 0, `?${q} → body=${s.body}（骨骼 ${s.bones}）${r.errs.length ? ' 报错 ' + r.errs : ''}`); await r.c.close(); }
  // ?ssol=0 回反向外壳描边
  { const r = await open(b, 'http://127.0.0.1:' + PORT + '/?clean=1&ssol=0'); const s = await r.p.evaluate(() => ({ mode: window.__poseStudio.outlineMode, hulls: (() => { let n = 0; window.__poseStudio.bones.pelvis.parent.traverse(o => { if (o.userData.__outline && o.visible) n++; }); return n; })() }));
    ok(s.mode === 'hull' && s.hulls > 0 && r.errs.length === 0, `?ssol=0 → 外壳描边（${s.mode}，可见外壳 ${s.hulls}）`); await r.c.close(); }
  // 手机菜单入口
  { const r = await open(b, 'http://127.0.0.1:' + PORT + '/?clean=1&mobile=1', { width: 390, height: 844 }); await r.p.waitForTimeout(500);
    const s = await r.p.evaluate(() => ({ hid: document.getElementById('mBodyItem')?.hidden, t: document.getElementById('mBodyName')?.textContent }));
    ok(s.hid === false && /关节/.test(s.t), '手机「更多」菜单有人体模型切换：' + s.t); await r.c.close(); }
  }
} finally { await b.close(); srv.close(); }
console.log(fail ? `FAIL ${fail}` : 'ALL PASS'); process.exitCode = fail ? 1 : 0;
