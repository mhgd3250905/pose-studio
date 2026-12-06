// DETACH=1：隐藏 gizmo 根（同手机模式的做法；无圆环、标记仍在）。无 gizmo 逐像素：站姿 正/3/4/俯视，各截 live 整页（标记可见、无选中）与 snap（导出路径，辅助物隐藏）。node nogz.mjs <outdir> name=dir:port ...
import fs from 'node:fs'; import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [outd, ...sites] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const STAND = JSON.parse(fs.readFileSync(`${process.env.PS_JOINT}/ol-s4c-deploy/build/jobs-compare.json`, 'utf8')).find(j => j.name === '10-stand-front').pose;
const VIEWS = [{ n: 'front', yaw: 0, pitch: 0, dist: 2.8 }, { n: 'q34', yaw: 35, pitch: 10, dist: 2.8 }, { n: 'top', yaw: 0, pitch: 85, dist: 2.8 }];
const b = await browser(); const meta = {};
try { for (const s of sites) { const [nm, root, port] = s.split(/[=:]/); const srv = await serve(root, +port);
  try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 1366, height: 768 });
    await p.waitForFunction(() => window.__ssOutline, null, { timeout: 60000 });
    meta[nm] = { gizmoAtLoad: await p.evaluate(() => window.__poseStudio.gizmoTarget || null) };
    if (process.env.DETACH) await p.evaluate(() => { window.__poseStudio.mob.gizmo.getHelper().visible = false; }); meta[nm].afterDetach = await p.evaluate(() => window.__poseStudio.gizmoTarget || null);
    for (const v of VIEWS) { const url = await p.evaluate(({ v, pose }) => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q }; for (const k in st.q) st.q[k] = pose.q[k] || [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st); window.__jointFix?.update();
        const V = S.bones.pelvis.position.constructor; const T = new V(0, 1.0, 0); const cam = S.camera; const rr = v.yaw * Math.PI / 180, e = v.pitch * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * v.dist, T.y + Math.sin(e) * v.dist, T.z + Math.cos(rr) * Math.cos(e) * v.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
        return S.snap(560, 700); }, { v, pose: STAND });
      fs.writeFileSync(`${outd}/${nm}-snap-${v.n}.png`, Buffer.from(url.split(',')[1], 'base64')); await p.waitForTimeout(800); await p.screenshot({ path: `${outd}/${nm}-live-${v.n}.png` }); }
    meta[nm].gizmoEnd = await p.evaluate(() => window.__poseStudio.gizmoTarget || null); meta[nm].errs = errs; await c.close(); } finally { srv.close(); } } }
finally { await b.close(); }
fs.writeFileSync(`${outd}/meta.json`, JSON.stringify(meta)); console.log(JSON.stringify(meta));
