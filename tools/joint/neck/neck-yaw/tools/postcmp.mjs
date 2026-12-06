// neck-yaw 版：部署后同机位（开哥姿势颈部、转头扫描、站姿），只出 snap，不出 gizmo
// 部署后同机位对比：node postcmp.mjs <outdir> name=https://xxx.pose-studio.pages.dev ...（请求经 curl 转发，同 full.mjs 远程模式）
// 每站：① bboy-onehand 选中左髋（旋转圆环）c34/cside 整页截图；② snap 560×700：S-x0-y-135-z0 正/侧、站姿正面
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { browser } from '../../../offload/offload-next3/lib/harness.mjs';
const [outd, ...sites] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const J = JSON.parse(fs.readFileSync(`${process.env.PS_JOINT}/neck-yaw/out/jobs-shots.json`, 'utf8'));
const SN = ['kaige-nk-kaigecam', 'kaige-nk-q34', 'kaige-nk-side', 'kaige-nk-back', 'kaige-front', 'H-y90-q34', 'H-y-90-q34', 'H-y60-q34', 'stand-front', 'stand-nk-q34'].map(n => J.find(j => j.name === n));
const CAMS = [{ n: 'c34', yaw: 35, pitch: 12, dist: 2.2 }, { n: 'cside', yaw: 90, pitch: 5, dist: 2.0 }];
const b = await browser(); const meta = {};
try { for (const s of sites) { const i = s.indexOf('='); const nm = s.slice(0, i), base = s.slice(i + 1).replace(/\/?$/, '/');
  const c = await b.newContext({ viewport: { width: 1366, height: 768 } });
  await c.route('**/*', async route => { const u = route.request().url(); try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('#')[0].split('.').pop();
    const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json', png: 'image/png' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(base + '?model=v3r3&skin=toon&hair=spiky&anim=bboy-onehand&clean=1&body=v6j', { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready && window.__ssOutline, null, { timeout: 200000 }); await p.waitForTimeout(800);
  meta[nm] = { ver: await p.evaluate(() => window.__jointFix?.info?.version), nt: await p.evaluate(() => { const n = window.__jointFix?.info?.neckTwist; return n ? { share: n.share, mode: n.mode, sk: n.skeletons } : null; }), ss: await p.evaluate(() => ({ auxFixKnown: 'auxFix' in window.__ssOutline })) };
  for (const j of SN) { const url = await p.evaluate(j => { const S = window.__poseStudio; const st = S.getState(); const pose = j.pose; st.q = { ...st.q }; for (const k in st.q) st.q[k] = pose.q[k] || [0, 0, 0, 1]; for (const k in pose.q) st.q[k] = pose.q[k];
      st.p = pose.p || [0, 0.9633286653284275, 0.0082285]; st.n = []; st.ar = []; st.f = null; S.setState(st); window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
      const V = S.bones.pelvis.position.constructor; const T = Array.isArray(j.tgt) ? new V(...j.tgt) : new V(0, j.tgt ?? 1.0, 0); const cam = S.camera; const rr = j.yaw * Math.PI / 180, e = (j.pitch || 0) * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * j.dist, T.y + Math.sin(e) * j.dist, T.z + Math.cos(rr) * Math.cos(e) * j.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
      return S.snap(560, 700); }, j);
    fs.writeFileSync(`${outd}/${nm}-snap-${j.name}.png`, Buffer.from(url.split(',')[1], 'base64')); }
  meta[nm].errs = errs; await c.close(); } }
finally { await b.close(); }
fs.writeFileSync(`${outd}/meta.json`, JSON.stringify(meta)); console.log(JSON.stringify(meta));
