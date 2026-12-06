// 站姿与不涉及限位的姿势：rom-r2/site 与基底 neck-yaw/site-nt（= 线上 d735c8d7）逐顶点 + 画布像素对比。
// node vparity.mjs <newSite> <baseSite> <out>   （单浏览器，两个站点顺序打开）
import fs from 'node:fs'; import { pathToFileURL } from 'node:url'; import { execFileSync } from 'node:child_process';
const [ns, bs, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const H = await import(pathToFileURL(process.env.HARNESS).href);
const PORT = +(process.env.PORT || 8974);
const s1 = await H.serve(ns, PORT), s2 = await H.serve(bs, PORT + 5); const b = await H.browser();
// 姿势：站姿底版原样；两个范围内的小幅姿势（四元数直接写入）；air chair A 默认页（超限，数据原样载入）
const e2q = (x, y, z) => { const r = Math.PI / 180, [a, bb, c] = [x * r / 2, y * r / 2, z * r / 2]; const [c1, s1_, c2, s2_, c3, s3] = [Math.cos(a), Math.sin(a), Math.cos(bb), Math.sin(bb), Math.cos(c), Math.sin(c)];
  return [s1_ * c2 * c3 + c1 * s2_ * s3, c1 * s2_ * c3 - s1_ * c2 * s3, c1 * c2 * s3 + s1_ * s2_ * c3, c1 * c2 * c3 - s1_ * s2_ * s3]; };
const POSES = {
  stand: null,
  mild1: { spineLower: e2q(10, 3, 4), neck: e2q(10, 15, 0), leftUpperArm: e2q(0, 0, 40), rightUpperArm: e2q(0, 0, -30), leftForearm: e2q(0, 0, 30), leftThigh: e2q(-30, 5, 5), leftShin: e2q(40, 0, 0), leftFoot: e2q(10, 0, 0) },
  mild2: { torso: e2q(5, 10, 3), head: e2q(-10, 20, 0), rightThigh: e2q(-60, 0, -10), rightShin: e2q(80, 0, 0), leftHand: e2q(0, 10, 20), rightForearm: e2q(0, 0, -60) },
};
async function measure(port, tag) {
  const res = {};
  for (const [name, P] of Object.entries(POSES)) {
    const { p, c } = await H.open(b, `http://127.0.0.1:${port}/?clean=1&anim=bboy-stand`);
    const r = await p.evaluate(P => { const S = window.__poseStudio; if (P) { const s = S.getState(); for (const [k, q] of Object.entries(P)) s.q[k] = q; S.setState(s); }
      window.__jointFix?.update(); S.bones.pelvis.updateWorldMatrix(true, true);
      const ms = []; S.bones.pelvis.parent.traverse(o => { if (o.isSkinnedMesh && !o.userData.__outline) ms.push(o); });
      const V = new S.bones.pelvis.position.constructor(); const arr = [];
      for (const m of ms) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, V); m.localToWorld(V); arr.push(V.x, V.y, V.z); } }
      const over = S.rom ? { on: S.rom.on, temp: S.rom.temp } : null;
      return { n: arr.length / 3, meshes: ms.length, v: arr, over, q: S.getState().q }; }, P);
    await p.waitForTimeout(500);
    const cv = await p.$('#stage canvas'); await cv.screenshot({ path: `${out}/${tag}-${name}.png` });
    res[name] = r; await p.close(); await c.close();
  }
  return res;
}
const out_ = { };
try {
  const A = await measure(PORT, 'new'), B = await measure(PORT + 5, 'base');
  for (const k of Object.keys(POSES)) { const a = A[k], bb = B[k]; let md = 0; if (a.n === bb.n) for (let i = 0; i < a.v.length; i++) md = Math.max(md, Math.abs(a.v[i] - bb.v[i]));
    let qd = 0; for (const j in bb.q) bb.q[j].forEach((x, i) => qd = Math.max(qd, Math.abs(x - a.q[j][i])));
    let px = 'n/a'; try { px = execFileSync('python3', ['-c', `from PIL import Image, ImageChops; a=Image.open('${out}/new-${k}.png').convert('RGB'); b=Image.open('${out}/base-${k}.png').convert('RGB'); d=ImageChops.difference(a,b); bb=d.getbbox(); print(sum(1 for p in d.getdata() if p!=(0,0,0)), bb, a.size)`]).toString().trim(); } catch (e) { px = 'err ' + e.message.slice(0, 80); }
    out_[k] = { verts: a.n, vertsBase: bb.n, meshes: a.meshes, maxVertDiffM: md, maxQDiff: qd, pixelsDiff: px, rom: a.over };
    console.log((md < 1e-9 && /^0 /.test(px) ? 'PASS ' : 'FAIL ') + k + ' ' + JSON.stringify(out_[k])); }
} finally { fs.writeFileSync(out + '/vparity.json', JSON.stringify(out_, null, 1)); await b.close(); s1.close(); s2.close(); }
