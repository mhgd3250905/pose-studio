// 复现/确认：旋转 gizmo 圆环与描边交界毛刺。node gizmo.mjs <outdir> name=siteDir:port ...
// 每站：bboy-onehand，选中左髋显示旋转圆环，3 个机位截整页 png；新站另截 auxFix=false（等价旧代码）同帧对照；再截无 gizmo（Esc 取消选择，标记仍在）与 snap（隐藏辅助物）
import fs from 'node:fs'; import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [outd, ...sites] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const CAMS = [{ n: 'c34', yaw: 35, pitch: 12, dist: 2.2 }, { n: 'cside', yaw: 90, pitch: 5, dist: 2.0 }, { n: 'cfront', yaw: 0, pitch: 20, dist: 2.4 }];
const b = await browser(); const meta = {};
try { for (const s of sites) { const [nm, root, port] = s.split(/[=:]/); const srv = await serve(root, +port);
  try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-onehand&clean=1&body=v6j`, { width: 1366, height: 768 });
    await p.waitForFunction(() => window.__ssOutline, null, { timeout: 60000 });
    const shoot = async (tag) => { await p.waitForTimeout(700); await p.screenshot({ path: `${outd}/${nm}-${tag}.png` }); };
    const setcam = async (cm, jid) => p.evaluate(({ cm, jid }) => { const S = window.__poseStudio; const V = S.bones.pelvis.position.constructor; const T = S.bones[jid].getWorldPosition(new V());
      const cam = S.camera; const rr = cm.yaw * Math.PI / 180, e = cm.pitch * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * cm.dist, T.y + Math.sin(e) * cm.dist, T.z + Math.cos(rr) * Math.cos(e) * cm.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
      const v = T.clone().project(cam); const r = document.querySelector('canvas').getBoundingClientRect(); return [Math.round(r.left + (v.x + 1) / 2 * r.width), Math.round(r.top + (1 - v.y) / 2 * r.height)]; }, { cm, jid });
    meta[nm] = { centers: {} };
    await p.evaluate(() => { window.__poseStudio.setTool?.('rotate'); window.__poseStudio.select('leftThigh'); });
    meta[nm].gizmo = await p.evaluate(() => window.__poseStudio.gizmoTarget);
    for (const cm of CAMS) { meta[nm].centers[cm.n] = await setcam(cm, 'leftThigh'); await shoot(`gz-${cm.n}`);
      if (await p.evaluate(() => 'auxFix' in window.__ssOutline || true) && nm.startsWith('new')) { await p.evaluate(() => { window.__ssOutline.auxFix = false; }); await shoot(`gz-${cm.n}-auxoff`); await p.evaluate(() => { window.__ssOutline.auxFix = true; }); } }
    // 无 gizmo：取消选择
    await p.keyboard.press('Escape'); await p.mouse.click(5, 400).catch(() => {}); meta[nm].afterEsc = await p.evaluate(() => window.__poseStudio.gizmoTarget || null);
    await setcam(CAMS[0], 'leftThigh'); await shoot('nogz-c34');
    meta[nm].errs = errs; await c.close(); } finally { srv.close(); } } }
finally { await b.close(); }
fs.writeFileSync(`${outd}/meta.json`, JSON.stringify(meta, null, 1)); console.log(JSON.stringify(meta));
