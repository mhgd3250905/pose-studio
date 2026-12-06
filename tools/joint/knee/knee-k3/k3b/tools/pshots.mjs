// merge-a5f2 版：tgt 可为骨名（取该骨世界位置，同 spine-f2 shots）
// 页面同机位出图：现网(site-base) vs 候选(site)，单浏览器顺序，端口按参数（a5e-deploy 用 8974/8975），只关自己的 server/browser；已存在的图跳过 → 可续跑
// node tools/pshots.mjs <jobs.json> <outdir> <siteName=dir:port> ...   jobs: [{name, pose(文件或{q,p}), yaw, pitch, dist, tgt}]
import fs from 'node:fs'; import { serve, browser, open } from '../../../../offload/offload-next3/lib/harness.mjs';
const [jf, outd, ...sites] = process.argv.slice(2); const W = +(process.env.W || 560), H = +(process.env.H || 700);
const ALL = JSON.parse(fs.readFileSync(jf, 'utf8')).map(j => ({ ...j, pose: typeof j.pose === 'string' ? JSON.parse(fs.readFileSync(j.pose, 'utf8')) : j.pose }));
const b = await browser(); const log = [];
try { for (const s of sites) { const [nm, root, port] = s.split(/[=:]/); const od = `${outd}/${nm}`; fs.mkdirSync(od, { recursive: true }); const JOBS = ALL.filter(j => !fs.existsSync(`${od}/${j.name}.png`)); if (!JOBS.length) continue;
    const srv = await serve(root, +port); let c;
    try { const o = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 400, height: 400 }); c = o.c; const p = o.p;
      const info = await p.evaluate(() => ({ ol: window.__poseStudio.outlineMode, jf: window.__jointFix?.info?.corrSA || null, ver: window.__jointFix?.info?.version }));
      for (const j of JOBS) { const r = await p.evaluate(({ j, W, H }) => { const S = window.__poseStudio; const st = S.getState(); const pose = j.pose; st.q = { ...st.q }; for (const k in st.q) st.q[k] = pose.q[k] || [0, 0, 0, 1]; for (const k in pose.q) st.q[k] = pose.q[k];
          st.p = pose.p || [0, 0.9633286653284275, 0.0082285]; st.n = []; st.ar = []; st.f = null; S.setState(st); window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
          const V = S.bones.pelvis.position.constructor; const T = Array.isArray(j.tgt) ? new V(...j.tgt) : typeof j.tgt === 'string' ? S.bones[j.tgt].getWorldPosition(new V()) : new V(0, j.tgt ?? 1.0, 0);
          const cam = S.mob.camera; const rr = j.yaw * Math.PI / 180, e = (j.pitch || 0) * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * j.dist, T.y + Math.sin(e) * j.dist, T.z + Math.cos(rr) * Math.cos(e) * j.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
          return { url: S.snap(W, H), w: window.__jointFix?.corrWeightsSA?.() || null }; }, { j, W, H });
        fs.writeFileSync(`${od}/${j.name}.png`, Buffer.from(r.url.split(',')[1], 'base64')); log.push([nm, j.name, r.w]); }
      console.log(nm, JSON.stringify(info), 'errs', o.errs.length, o.errs.slice(0, 2).join(' | ').slice(0, 200)); await c.close(); } finally { srv.close(); } } }
finally { await b.close(); }
console.log(JSON.stringify(log));
