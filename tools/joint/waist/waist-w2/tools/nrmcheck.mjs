// 页面法线 morph 核对：node tools/nrmcheck.mjs <site> [port] → 每个带 morph 的蒙皮几何：morph 数、法线 morph 中 = 底法线本身 / 全零 / 非零 的个数；控制台报错
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [site, port0] = process.argv.slice(2); const port = +(port0 || 8964); const srv = await serve(site, port); const b = await browser();
try { const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 160, height: 120 });
  const r = await p.evaluate(() => { const S = window.__poseStudio; let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; const seen = new Set(), out = [];
    R0.traverse(o => { if (!o.isSkinnedMesh || o.userData.__outline) return; const G = o.geometry; if (seen.has(G) || !G.morphAttributes?.position?.length) return; seen.add(G); const N = G.morphAttributes.normal || [];
      let self = 0, zero = 0, nz = 0; for (const a of N) { if (a === G.attributes.normal) { self++; continue; } let any = false; for (let i = 0; i < a.count && !any; i++) if (a.getX(i) || a.getY(i) || a.getZ(i)) any = true; any ? nz++ : zero++; }
      out.push({ mat: o.material?.name, verts: G.attributes.position.count, morphPos: G.morphAttributes.position.length, morphNrm: N.length, nrmIsBase: self, nrmZero: zero, nrmNonzero: nz }); }); return { out, jf: window.__jointFix?.info?.corrW }; });
  console.log(JSON.stringify(r)); console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close(); } finally { await b.close(); srv.close(); }
