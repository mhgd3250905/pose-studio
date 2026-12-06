// 同机位出图 现网(merge-s2/site) vs W2(site-full)（单浏览器，端口 8963/8964 轮换）：node tools/shots-w2.mjs <outdir>
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const V = `${process.env.PS_JOINT}`; const [outd] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const MODELS = [['base', V + '/merge-s2/site'], ['w2', V + '/waist-w2/site-full']];
const PP = JSON.parse(fs.readFileSync('out/poses-page.json', 'utf8')); const pose = id => { const P = id === 'stand' ? JSON.parse(fs.readFileSync('out/pose-stand.json', 'utf8')) : PP.find(p => p.id === id); return { q: P.q, p: P.p || [0, 0.9633, 0.0082] }; };
const SHOTS = [['stand', 0, 1.18, 1.75], ['stand', -25, 1.18, 1.75], ['SF-min-min-0', 0, 1.0, 1.9], ['SF-max-0-0', 60, 1.0, 1.9], ['SL-x25-y0-z0', 0, 1.05, 1.9], ['ST-x0-y30-z0', -25, 1.05, 1.9]];
const W = 700, H = 900; const b = await browser(); let port = 8963; const log = [];
try { for (const [name, site] of MODELS) { const srv = await serve(site, port);
    try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 400, height: 400 });
      for (const [id, yaw, ty, dist] of SHOTS) { const url = await p.evaluate(({ pose, s, W, H }) => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st);
          const cam = S.mob.camera; const r = s.yaw * Math.PI / 180; S.mob.orbit.target.set(0, s.ty, 0); cam.position.set(Math.sin(r) * s.dist, s.ty, Math.cos(r) * s.dist); cam.lookAt(0, s.ty, 0); cam.updateMatrixWorld(); S.mob.orbit.update(); return S.snap(W, H); }, { pose: pose(id), s: { yaw, ty, dist }, W, H });
        fs.writeFileSync(`${outd}/${name}-${id}-y${yaw}.png`, Buffer.from(url.split(',')[1], 'base64')); }
      const jf = await p.evaluate(() => window.__jointFix?.info?.corrW || null); log.push(`${name} corrW ${JSON.stringify(jf)} errs ${errs.length} ${errs.slice(0, 2).join(' | ').slice(0, 200)}`); await c.close();
    } finally { srv.close(); port = port === 8963 ? 8964 : 8963; } } } finally { await b.close(); }
console.log(log.join('\n'));
