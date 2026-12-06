// 同机位出图 r3：node shots3.mjs <site> <outdir> <jobs.json> <变体...>   变体 = 名字:body[:额外query[:替换 v6j 的 glb]]，例 v5:v5  r3hull:v6j:ssol=0:model/coach-v6j-r3c1.glb
// jobs: [{id, base:'bboy-x'(可选), pose:{q(欧拉度 e 或四元数 q),p}, cam:{p,t,f} | cam:{rel:'pelvis', d:[x,y,z], t:[x,y,z](pelvis 局部), f}, w,h}]
import fs from 'node:fs';
import * as T from 'three/build/three.module.js';
import { serve, browser, open } from '../offload/lib/harness.mjs';
const [site, out, jobsF, ...bodies] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(jobsF, 'utf8'));
const q = e => new T.Quaternion().setFromEuler(new T.Euler(...e.map(x => x * Math.PI / 180), 'XYZ')).toArray();
for (const j of jobs) { const base = j.base ? JSON.parse(fs.readFileSync(site + '/anim/' + j.base + '-v3r3.json', 'utf8')) : null;
  const P = { q: { ...(base ? base.frames[0].q : {}) }, p: (j.pose && j.pose.p) || (base ? base.frames[0].p : [0, 0.96, 0]) };
  for (const [k, v] of Object.entries((j.pose && j.pose.q) || {})) P.q[k] = v; for (const [k, v] of Object.entries((j.pose && j.pose.e) || {})) P.q[k] = q(v);
  j._pose = P; if (!j.cam && base) j.cam = base.cams[j.view || 'v0']; }
const port = +(process.env.PORT || 8962); const b = await browser();
try {
  for (const spec of bodies) { const [vn, body, xq = '', glb = ''] = spec.split(':'); const srv = await serve(site, port, glb ? { '/model/coach-v6j.glb': glb } : {});
    const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=${process.env.ANIM || 'bboy-stand'}&clean=1&body=${body}${xq ? '&' + xq : ''}`, { width: 900, height: 700 });
    console.log(vn, 'outline', await p.evaluate(() => window.__poseStudio.outlineMode));
    console.log(body, 'jf', JSON.stringify(await p.evaluate(() => { const i = window.__jointFix?.info; return i ? { v: i.version, ct: i.contact, setup: i.ctSetupMs } : null; })));
    for (const j of jobs) {
      const url = await p.evaluate(async ({ pose, cam, w, h, dbg, code }) => {
        const S = window.__poseStudio; if (code) S.importCode(code, false); { let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.traverse(o => { if (o.userData.__outline) o.visible = dbg !== 'nool'; }); S.setOutline(dbg !== 'nool'); } if (dbg === 'cls' && !window.__clsDone) { window.__clsDone = 1; const TH = await import('three'); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; const ms = []; R0.traverse(o => { if (o.isSkinnedMesh && !o.userData.__outline) ms.push(o); });
          for (const m of ms) { const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count, col = new Float32Array(3 * n), names = m.skeleton.bones.map(b => b.name);
            for (let i = 0; i < n; i++) { let l = 0, r = 0, o = 0; for (let c = 0; c < 4; c++) { const nm = names[si.getComponent(i, c)], x = sw.getComponent(i, c); if (/^left(Thigh|Shin)/.test(nm)) l += x; else if (/^leftHipBlend/.test(nm)) l += x * (+nm.slice(-1)) / 4; else if (/^right(Thigh|Shin)/.test(nm)) r += x; else if (/^rightHipBlend/.test(nm)) r += x * (+nm.slice(-1)) / 4; else o += x; }
              col[3 * i] = l; col[3 * i + 1] = r; col[3 * i + 2] = o * 0.8; }
            g.setAttribute('color', new TH.BufferAttribute(col, 3)); m.material = new TH.MeshBasicMaterial({ vertexColors: true }); } }
        if (!code) { const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p; st.n = []; st.ar = []; st.f = null; S.setState(st); }
        const V = S.bones.pelvis.position.constructor; const c = S.camera.clone(); c.fov = cam.f || 32; c.aspect = w / h; c.near = 0.02; c.far = 50; c.up.set(0, 1, 0);
        if (cam.rel) { const B = S.bones[cam.rel]; B.updateWorldMatrix(true, false); const pp = new V(...cam.d).applyMatrix4(B.matrixWorld), tt = new V(...(cam.t || [0, 0, 0])).applyMatrix4(B.matrixWorld); if (cam.up) c.up.copy(new V(...cam.up).transformDirection(B.matrixWorld)); c.position.copy(pp); c.lookAt(tt); }
        else if (cam.tBone) { const B = S.bones[cam.tBone]; B.updateWorldMatrix(true, false); const tt = new V(...(cam.off || [0, 0, 0])).applyMatrix4(B.matrixWorld); c.position.fromArray(cam.p); if (cam.dist) c.position.sub(tt).setLength(cam.dist).add(tt); c.lookAt(tt); }
        else { c.position.fromArray(cam.p); c.lookAt(...cam.t); }
        c.updateProjectionMatrix(); c.updateMatrixWorld();
        return S.renderView({ w, h, cam: c, transparent: false, anno: false }).canvas.toDataURL('image/png');
      }, { pose: j._pose, cam: j.cam, w: j.w || 600, h: j.h || 600, dbg: j.dbg, code: j.code ? fs.readFileSync(j.code, 'utf8').trim() : null });
      if (process.env.DMT) console.log(j.id, 'dm ms', await p.evaluate(() => window.__jointFix?.info.ctLastMs));
      fs.writeFileSync(`${out}/${j.id}__${vn}.png`, Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log(vn, 'errs', JSON.stringify(errs)); await c.close(); srv.close();
  }
} finally { await b.close(); }
