// 同机位出图（单浏览器，端口 8963/8964）：node tools/shots.mjs <outdir> [cand=glb ...]
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const V = `${process.env.PS_JOINT}`; const [outd, ...extra] = process.argv.slice(2); fs.mkdirSync(outd, { recursive: true });
const MODELS0 = [['v5', V + '/merge-sk2h/site', 'v5', {}], ['k1b', V + '/joint-k1b/site', 'v6j', {}], ['sk2h', V + '/merge-sk2h/site', 'v6j', {}],
  ...[]];
const MODELS = [...(process.env.SKIP3 ? [] : MODELS0), ...extra.map(e => { const [n, f] = e.split('='); return [n, V + '/merge-sk2h/site', 'v6j', { '/model/coach-v6j.glb': f }]; })];
const POSES = { stand: JSON.parse(fs.readFileSync('out/pose-stand.json', 'utf8')), noise: JSON.parse(fs.readFileSync('out/pose-noise.json', 'utf8')) };
const SHOTS = (process.env.SHOTS || 'stand:0:1.18:1.75,stand:-25:1.18:1.75,noise:25:1.18:1.9,noise:-30:1.18:1.9').split(',').map(s => { const [pose, yaw, ty, dist] = s.split(':'); return { pose, yaw: +yaw, ty: +ty, dist: +dist }; });
const W = +(process.env.W || 700), H = +(process.env.H || 900);
const b = await browser(); let port = 8963; const log = [];
try {
  for (const [name, site, body, ov] of MODELS) {
    const srv = await serve(site, port, ov);
    try {
      const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${body}`, { width: 400, height: 400 });
      const info = await p.evaluate(() => ({ ol: window.__poseStudio.outlineMode, jf: !!window.__jointFix, fov: window.__poseStudio.mob.camera.fov }));
      for (const s of SHOTS) {
        const url = await p.evaluate(({ pose, s, W, H }) => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st);
          const cam = S.mob.camera; const r = s.yaw * Math.PI / 180; S.mob.orbit.target.set(0, s.ty, 0); cam.position.set(Math.sin(r) * s.dist, s.ty, Math.cos(r) * s.dist); cam.lookAt(0, s.ty, 0); cam.updateMatrixWorld(); S.mob.orbit.update();
          return S.snap(W, H); }, { pose: POSES[s.pose], s, W, H });
        const f = `${outd}/${name}-${s.pose}-y${s.yaw}.png`; fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); }
      log.push(`${name} ${JSON.stringify(info)} errs ${errs.length} ${errs.slice(0, 2).join(' | ').slice(0, 200)}`); await c.close();
    } finally { srv.close(); port = port === 8963 ? 8964 : 8963; }
  }
} finally { await b.close(); }
console.log(log.join('\n'));
