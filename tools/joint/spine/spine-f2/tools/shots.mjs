// spine-f2 版：站点 base = seam-shoe-deploy（现网 4015cf3c）、cand = spine-f2/site、v5 = 现网站点 &body=v5（端口 8963/8964/8965）。
// 现网 vs 候选 同机位出图（单浏览器、顺序两个站点；端口 8963/8964；只关自己的 server/browser；已存在的图跳过 → 可续跑）
// node tools/shots.mjs <jobs.json> <outdir> [base|cand ...]
//   jobs: [{name, pose:{q,p}, yaw, pitch, dist, tgt(bone|[x,y,z]|y), q?(额外 URL 参数)}]
//   每个 job、每个站点输出 <outdir>/<site>/<name>.png（不透明，同页面底色）与 <name>-t.png（透明导出：背景/地面 alpha=0）
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const V = `${process.env.PS_JOINT}`;
const SITES = { base: [`${V}/seam-shoe-deploy/site`, 8963, ''], cand: [process.env.CAND || `${V}/spine-f2/site`, 8964, ''], v5: [`${V}/seam-shoe-deploy/site`, 8965, '&body=v5'] };
const [jf, outd, ...which] = process.argv.slice(2); const W = +(process.env.W || 560), H = +(process.env.H || 700); const BUD = +(process.env.TMAX || 95) * 1000; const t0 = Date.now();
const ALL = JSON.parse(fs.readFileSync(jf, 'utf8')); const b = await browser(); const log = [];
try {
  for (const sn of (which.length ? which : ['base', 'cand', 'v5'])) { const [root, port, xq] = SITES[sn]; const od = `${outd}/${sn}`; fs.mkdirSync(od, { recursive: true });
    const groups = {}; for (const j of ALL) if (!fs.existsSync(`${od}/${j.name}-t.png`)) (groups[j.q || ''] ??= []).push(j);
    for (const [qx, JOBS] of Object.entries(groups)) { if (Date.now() - t0 > BUD) break;
      const srv = await serve(root, port); let c;
      try { const o = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j${qx}${xq}`, { width: 400, height: 400 }); c = o.c; const p = o.p;
        const info = await p.evaluate(() => ({ ol: window.__poseStudio.outlineMode, shoeIn: (() => { const S = window.__poseStudio; let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; const o = []; R0.traverse(m => { if (m.isSkinnedMesh && m.material?.name === 'toon3r2-shoe') o.push([m.geometry.attributes.position.count, m.material.side]); }); return o; })(), hs: window.__jointFix?.info?.corrHS ?? null, sl: window.__jointFix?.info?.corrSL ?? null, st: window.__jointFix?.info?.corrST ?? null, body: window.__poseStudio.body }));
        let n = 0; for (const j of JOBS) { if (Date.now() - t0 > BUD) break;
          const r = await p.evaluate(({ j, W, H }) => { const S = window.__poseStudio; const st = S.getState(); const pose = j.pose; st.q = { ...st.q }; for (const k in st.q) st.q[k] = pose.q[k] || [0, 0, 0, 1]; for (const k in pose.q) st.q[k] = pose.q[k];
              st.p = pose.p || [0, 0.9633286653284275, 0.0082285]; st.n = []; st.ar = []; st.f = null; S.setState(st);
              window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
              const Vc = S.bones.pelvis.position.constructor; let T; if (typeof j.tgt === 'string') { T = new Vc(); S.bones[j.tgt].getWorldPosition(T); } else if (Array.isArray(j.tgt)) T = new Vc(...j.tgt); else T = new Vc(0, j.tgt ?? 1.0, 0);
              const cam = S.mob.camera; const rr = j.yaw * Math.PI / 180, e = (j.pitch || 0) * Math.PI / 180; S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * j.dist, T.y + Math.sin(e) * j.dist, T.z + Math.cos(rr) * Math.cos(e) * j.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
              const mk = () => { const c2 = cam.clone(); c2.aspect = W / H; c2.updateProjectionMatrix(); return c2; };
              const a = S.renderView({ w: W, h: H, transparent: false, anno: false, cam: mk() }).canvas.toDataURL('image/png');
              const t = S.renderView({ w: W, h: H, transparent: true, anno: false, cam: mk() }).canvas.toDataURL('image/png');
              return { a, t }; }, { j, W, H });
          fs.writeFileSync(`${od}/${j.name}.png`, Buffer.from(r.a.split(',')[1], 'base64')); fs.writeFileSync(`${od}/${j.name}-t.png`, Buffer.from(r.t.split(',')[1], 'base64')); n++; }
        log.push(`${sn}${qx} ${JSON.stringify(info)} 本次 ${n}/${JOBS.length} errs ${o.errs.length} ${o.errs.slice(0, 2).join(' | ').slice(0, 200)}`);
      } finally { if (c) await c.close(); srv.close(); } } }
} finally { await b.close(); }
console.log(log.join('\n'));
