// 页面同机位出图（单浏览器，端口 8966/8967，用后只关自己的 server/browser；已存在的图跳过 → 可分段续跑）
// node tools/shots.mjs <site> <jobs.json> <outdir>   jobs: [{name, pose:{q,p}, yaw, pitch, dist, tgt(bone|y), marks:[[x,y,z,label],...]}]
// 输出 <outdir>/<name>.png 与 <outdir>/<name>.json（marks 的屏幕像素坐标，供标注）
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [site, jf, outd] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const JOBS = JSON.parse(fs.readFileSync(jf, 'utf8')).filter(j => !fs.existsSync(`${outd}/${j.name}.png`));
const W = +(process.env.W || 560), H = +(process.env.H || 700); const BUD = +(process.env.TMAX || 90) * 1000; const t0 = Date.now();
if (!JOBS.length) { console.log('nothing to do'); process.exit(0); }
const port = +(process.env.PORT || 8966); const srv = await serve(site, port); const b = await browser(); let done = 0; let errsAll = [];
try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${process.env.BODY || "v6j"}`, { width: 400, height: 400 });
  const info = await p.evaluate(() => ({ ol: window.__poseStudio.outlineMode, jf: !!window.__jointFix }));
  for (const j of JOBS) { if (Date.now() - t0 > BUD) break;
    const r = await p.evaluate(({ j, W, H }) => { const S = window.__poseStudio; const st = S.getState(); const pose = j.pose; st.q = { ...st.q }; for (const k in st.q) st.q[k] = pose.q[k] || [0, 0, 0, 1]; for (const k in pose.q) st.q[k] = pose.q[k];
        st.p = pose.p || [0, 0.9633286653284275, 0.0082285]; st.n = []; st.ar = []; st.f = null; S.setState(st);
        window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
        const V = S.bones.pelvis.position.constructor; let T; if (typeof j.tgt === 'string') { T = new V(); S.bones[j.tgt].getWorldPosition(T); } else if (Array.isArray(j.tgt)) T = new V(...j.tgt); else T = new V(0, j.tgt ?? 1.0, 0);
        const cam = S.mob.camera; const rr = j.yaw * Math.PI / 180, e = (j.pitch || 0) * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * j.dist, T.y + Math.sin(e) * j.dist, T.z + Math.cos(rr) * Math.cos(e) * j.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
        const url = S.snap(W, H); const asp = cam.aspect; cam.aspect = W / H; cam.updateProjectionMatrix();
        const mk = (j.marks || []).map(m => { const v = new V(m[0], m[1], m[2]).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H, m[3] || '']; }); cam.aspect = asp; cam.updateProjectionMatrix();
        return { url, mk }; }, { j, W, H });
    fs.writeFileSync(`${outd}/${j.name}.png`, Buffer.from(r.url.split(',')[1], 'base64')); fs.writeFileSync(`${outd}/${j.name}.json`, JSON.stringify({ marks: r.mk, job: { ...j, pose: undefined } })); done++; }
  errsAll = errs; console.log(`outline ${JSON.stringify(info)} 本次 ${done} 张，剩 ${JOBS.length - done}，errs ${errs.length} ${errs.slice(0, 2).join(' | ').slice(0, 200)}`); await c.close();
} finally { await b.close(); srv.close(); }
