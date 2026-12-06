// 同机位出图：node shots.mjs <site> <outdir> <jobs.json> <body...>
// jobs: [{id, pose:{q,p} | anim:'bboy-x', cam:{p:[..],t:[..],f}, w,h}]
import fs from 'node:fs';
import { serve, browser, open } from '../v4test/harness.mjs';
const [site, out, jobsF, ...bodies] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(jobsF, 'utf8'));
const port = 8961; const srv = await serve(site, port); const b = await browser();
const anims = {}; for (const j of jobs) if (j.anim && !anims[j.anim]) anims[j.anim] = JSON.parse(fs.readFileSync(site + '/anim/' + j.anim + '-v3r3.json', 'utf8'));
try {
  for (const body of bodies) {
    const t0 = Date.now();
    const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${body}`, { width: 900, height: 700 });
    console.log(body, 'ready', (Date.now() - t0) / 1000, 's', JSON.stringify(await p.evaluate(() => ({ jf: !!window.__jointFix, wf: !!window.__wristFix, bones: Object.keys(window.__poseStudio.bones).length, jfInfo: window.__jointFix?.info }))));
    for (const j of jobs) {
      const pose = j.pose || anims[j.anim].frames[0]; const cam = j.cam || anims[j.anim].cams.v0;
      const url = await p.evaluate(({ pose, cam, w, h, alpha, joints }) => {
        const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st);
        const T = S.camera.constructor; const c = S.camera.isPerspectiveCamera ? S.camera.clone() : null; c.fov = cam.f || 32; c.aspect = w / h; c.near = 0.05; c.far = 50; c.position.fromArray(cam.p); c.up.set(0, 1, 0); c.lookAt(...cam.t); c.updateProjectionMatrix(); c.updateMatrixWorld();
        const img = S.renderView({ w, h, cam: c, transparent: !!alpha, anno: false }).canvas.toDataURL('image/png');
        const px = {}; for (const jn of joints || []) { const v = S.bones[jn].getWorldPosition(new S.bones[jn].position.constructor()).project(c); px[jn] = [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }
        return joints ? JSON.stringify({ img, px }) : img;
      }, { pose, cam, w: j.w || 600, h: j.h || 600, alpha: j.alpha, joints: j.joints });
      let img = url; if (j.joints) { const o = JSON.parse(url); img = o.img; fs.writeFileSync(`${out}/${j.id}__${body}.json`, JSON.stringify(o.px)); }
      fs.writeFileSync(`${out}/${j.id}__${body}.png`, Buffer.from(img.split(',')[1], 'base64'));
    }
    console.log(body, 'errs', JSON.stringify(errs)); await c.close();
  }
} finally { await b.close(); srv.close(); }
