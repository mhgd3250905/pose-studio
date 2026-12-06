// 同机位出图（单浏览器，端口 8961/8962 轮换，用后只关自己的 server/browser）：node tools/shots2.mjs <outdir> <models> <shots>
//   models: name=site[:glb]，逗号分隔（body：name 为 v5 时 body=v5，否则 v6j）；shots: pose:yaw:pitch:dist[:bone|ty]，逗号分隔（pose = out/pose-<pose>.json）
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [outd, ms, ss] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const MODELS = ms.split(',').map(e => { const [n, r] = e.split('='); const [site, glb] = r.split(':'); return { n, site, ov: glb ? { '/model/coach-v6j.glb': glb } : {}, body: n.startsWith('v5') ? 'v5' : 'v6j' }; });
const SHOTS = ss.split(',').map(s => { const [pose, yaw, pitch, dist, tgt] = s.split(':'); return { pose, yaw: +yaw, pitch: +pitch, dist: +dist, tgt: tgt || '1.18' }; });
const POSES = {}; for (const s of SHOTS) POSES[s.pose] ??= JSON.parse(fs.readFileSync(`out/pose-${s.pose}.json`, 'utf8'));
const W = +(process.env.W || 700), H = +(process.env.H || 900); const b = await browser(); let port = 8961; const log = [];
try { for (const m of MODELS) { const srv = await serve(m.site, port, m.ov);
    try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${m.body}`, { width: 400, height: 400 });
      const info = await p.evaluate(() => ({ ol: window.__poseStudio.outlineMode, jf: window.__jointFix?.info?.corrS || null }));
      for (const s of SHOTS) { const url = await p.evaluate(({ pose, s, W, H }) => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st);
          window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
          const V = S.bones.pelvis.position.constructor; let T; if (isNaN(+s.tgt)) { T = new V(); S.bones[s.tgt].getWorldPosition(T); } else T = new V(0, +s.tgt, 0);
          const cam = S.mob.camera; const r = s.yaw * Math.PI / 180, e = s.pitch * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(r) * Math.cos(e) * s.dist, T.y + Math.sin(e) * s.dist, T.z + Math.cos(r) * Math.cos(e) * s.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
          return S.snap(W, H); }, { pose: POSES[s.pose], s, W, H });
        fs.writeFileSync(`${outd}/${m.n}-${s.pose}-y${s.yaw}${s.pitch ? 'p' + s.pitch : ''}.png`, Buffer.from(url.split(',')[1], 'base64')); }
      log.push(`${m.n} ${JSON.stringify(info)} errs ${errs.length} ${errs.slice(0, 2).join(' | ').slice(0, 200)}`); await c.close();
    } finally { srv.close(); port = port === 8961 ? 8962 : 8961; } } } finally { await b.close(); }
console.log(log.join('\n'));
