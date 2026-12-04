// 图像撕裂扫描（独立包版）：node tools/tearscan.mjs <模型> <poses.json> [输出json] [起始] [个数]
//   <模型> = v5 | 名字=路径.glb（例 r3=models/r3.glb）；输出默认 out/tear-<名字>.json，可断点续跑（已有的姿势跳过）。
// 每个姿势 × 4 个机位（髋：骨盆正前/左侧/斜下/右侧；肩：躯干正前/左/右/斜下），每机位渲染 带描边 / 去描边 / 线性深度 三遍：
//   ink = 带描边与去描边逐像素 RGB 差和 > 24、且在关节关注区（离髋/肩枢轴 26/22 cm 内）的像素数；
//   tear = ink 中，半径 R 像素圆内深度连续（最大深度差 < TAU 米）的像素数（落在连续表面中间的线 = 撕裂；贴着外轮廓/前后遮挡的正常描边不算）。
// 环境变量：W（渲染边长，默认 360）R（默认 5）TAU（默认 0.03）KEEP（tear ≥ KEEP 时存调试图到 DBGDIR）TMAX（本次最长毫秒，默认不限）PORT（默认 8963）GL CHROME
import fs from 'node:fs';
import { serve, browser, open, parseModel } from '../lib/harness.mjs';
const [spec, posesF, outArg, from = '0', count = '99999'] = process.argv.slice(2); const MD = parseModel(spec); const body = MD.body; const site = process.env.SITE || 'site';
const outF = outArg || `out/tear-${MD.name}.json`; fs.mkdirSync('out', { recursive: true });
const ALL = JSON.parse(fs.readFileSync(posesF, 'utf8')); const poses = ALL.slice(+from, +from + +count);
const res = fs.existsSync(outF) ? JSON.parse(fs.readFileSync(outF, 'utf8')) : {};
const todo = poses.filter(p => !res[p.id]); if (!todo.length) { console.log('nothing to do'); process.exit(0); }
const port = +(process.env.PORT || 8963); const srv = await serve(site, port, MD.override); const b = await browser(); const t0 = Date.now();
const DBG = process.env.DBGDIR; if (DBG) fs.mkdirSync(DBG, { recursive: true });
try {
  const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${body}${process.env.XQ ? "&" + process.env.XQ : ""}`, { width: 160, height: 120 });
  await p.evaluate(async () => {
    const TH = await import('three'); const S = window.__poseStudio; let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent;
    const skinned = []; R0.traverse(o => { if (o.isSkinnedMesh && !o.userData.__outline) skinned.push(o); });
    let renderer = null; const ob = skinned[0].onBeforeRender; skinned[0].onBeforeRender = function (r) { renderer = r; }; S.renderView({ w: 64, h: 64, transparent: false, anno: false }); skinned[0].onBeforeRender = ob; const modelRoot = skinned[0].parent;
    const inModel = o => { for (let x = o; x; x = x.parent) if (x === modelRoot) return true; return false; };
    // 深度 + 关注区：rg = 线性深度（16 位，0–16 m），b = 1 表示该像素的表面点离关注关节枢轴 < 半径（只统计身体关节区，鞋带/手指等细节不算）
    const uC = { value: [new TH.Vector3(), new TH.Vector3(), new TH.Vector3(), new TH.Vector3()] }, uRad = { value: 0.25 };
    const depthMat = new TH.ShaderMaterial({ uniforms: { uC, uRad }, vertexShader: `#include <common>
#include <skinning_pars_vertex>
varying float vZ; varying vec3 vW;
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vZ = -mv.z; gl_Position = projectionMatrix * mv; }`, fragmentShader: `uniform vec3 uC[4]; uniform float uRad; varying float vZ; varying vec3 vW;
void main() { float d = clamp(vZ / 16.0, 0.0, 0.99998); float hi = floor(d * 255.0) / 255.0; float lo = fract(d * 255.0);
  float m = 0.0; for (int i = 0; i < 4; i++) if (distance(vW, uC[i]) < uRad) m = 1.0; gl_FragColor = vec4(hi, lo, m, 1.0); }`, side: TH.DoubleSide });
    let rt = null; const buf = {};
    const pass = (cam, W, key) => { if (!rt || rt.width !== W) { rt = new TH.WebGLRenderTarget(W, W, { samples: 0 }); rt.texture.colorSpace = TH.SRGBColorSpace; } renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, key === 'D' ? 0 : 1); renderer.clear(); renderer.render(R0, cam); renderer.setRenderTarget(null);
      const a = buf[key] && buf[key].length === W * W * 4 ? buf[key] : (buf[key] = new Uint8Array(W * W * 4)); renderer.readRenderTargetPixels(rt, 0, 0, W, W, a); return a; };
    window.__tear = (pose, views, W, R, tau, keep, kind) => {
      const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p || [0, 0.9633, 0.0082]; st.n = []; st.ar = []; st.f = null; S.setState(st); S.groundNow(true);
      R0.updateMatrixWorld(true);
      const piv = kind === 'shoulder' ? ['leftUpperArm', 'rightUpperArm', 'leftUpperArm', 'rightUpperArm'] : ['leftThigh', 'rightThigh', 'pelvis', 'pelvis']; piv.forEach((nm, i) => S.bones[nm].getWorldPosition(uC.value[i])); uRad.value = kind === 'shoulder' ? 0.22 : 0.26;
      const cc = renderer.getClearColor(new TH.Color()), ca = renderer.getClearAlpha(); const out = [];
      const ols = []; R0.traverse(o => { if (o.userData.__outline) ols.push(o); }); const hid = []; R0.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.visible && !inModel(o)) hid.push(o); });
      for (const v of views) {
        const cam = new TH.PerspectiveCamera(v.f || 32, 1, 0.05, 20);
        if (v.abs) { cam.position.fromArray(v.abs.p); cam.lookAt(...v.abs.t); } else { const B = S.bones[v.rel]; B.updateWorldMatrix(true, false); const P0 = new TH.Vector3(...v.d).applyMatrix4(B.matrixWorld), T0 = new TH.Vector3(...(v.t || [0, 0, 0])).applyMatrix4(B.matrixWorld); cam.position.copy(P0); cam.lookAt(T0); } cam.updateMatrixWorld();
        hid.forEach(o => o.visible = false);
        ols.forEach(o => o.visible = true); if (S.setOutline) S.setOutline(true); const A = pass(cam, W, 'A').slice();
        ols.forEach(o => o.visible = false); if (S.setOutline) S.setOutline(false); const Bc = pass(cam, W, 'B');
        R0.overrideMaterial = depthMat; const D = pass(cam, W, 'D'); R0.overrideMaterial = null; hid.forEach(o => o.visible = true); ols.forEach(o => o.visible = true); if (S.setOutline) S.setOutline(true);
        const n = W * W, z = new Float32Array(n), roi = new Uint8Array(n);
        for (let i = 0; i < n; i++) { if (D[4 * i + 3] === 0) { z[i] = 1e9; continue; } z[i] = 16 * (D[4 * i] / 255 + D[4 * i + 1] / 255 / 255); roi[i] = D[4 * i + 2] > 127 ? 1 : 0; }
        let ink = 0, tear = 0; const mask = keep ? new Uint8Array(n) : null;
        for (let y = R; y < W - R; y++) for (let x = R; x < W - R; x++) { const i = y * W + x; if (z[i] > 1e8 || !roi[i]) continue; const df = Math.abs(A[4 * i] - Bc[4 * i]) + Math.abs(A[4 * i + 1] - Bc[4 * i + 1]) + Math.abs(A[4 * i + 2] - Bc[4 * i + 2]); if (df <= 24) continue; ink++;
          let ok = true; const z0 = z[i]; for (let dy = -R; dy <= R && ok; dy++) for (let dx = -R; dx <= R; dx++) { if (dx * dx + dy * dy > R * R) continue; const zz = z[i + dy * W + dx]; if (zz > 1e8 || Math.abs(zz - z0) > tau) { ok = false; break; } }
          if (ok) { tear++; if (mask) mask[i] = 1; } }
        const o = { ink, tear };
        if (keep && tear >= keep) { const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = W; const g = cv.getContext('2d'); const id = g.createImageData(W, W), id2 = g.createImageData(W, W);
          for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const s = 4 * ((W - 1 - y) * W + x), d = 4 * (y * W + x); for (let c = 0; c < 4; c++) { id.data[d + c] = A[s + c]; id2.data[d + c] = A[s + c]; } id.data[d + 3] = id2.data[d + 3] = 255; if (mask[(W - 1 - y) * W + x]) { id2.data[d] = 255; id2.data[d + 1] = 0; id2.data[d + 2] = 255; } }
          g.putImageData(id, 0, 0); g.putImageData(id2, W, 0); o.img = cv.toDataURL('image/png'); }
        out.push(o); }
      renderer.setClearColor(cc, ca); return out; };
  });
  const VIEWS = { hip: [{ rel: 'pelvis', d: [0, -0.05, 1.3], t: [0, -0.1, 0] }, { rel: 'pelvis', d: [1.25, -0.1, 0.35], t: [0, -0.1, 0] }, { rel: 'pelvis', d: [0.35, -0.95, 0.85], t: [0, -0.12, 0] }, { rel: 'pelvis', d: [-1.25, -0.1, 0.35], t: [0, -0.1, 0] }],
    shoulder: [{ rel: 'torso', d: [0, 0.1, 1.3], t: [0, 0.12, 0] }, { rel: 'torso', d: [1.25, 0.1, 0.3], t: [0.1, 0.12, 0] }, { rel: 'torso', d: [-1.25, 0.1, 0.3], t: [-0.1, 0.12, 0] }, { rel: 'torso', d: [0.4, -0.6, 1.0], t: [0, 0.15, 0] }] };
  const W = +(process.env.W || 360), R = +(process.env.R || 5), tau = +(process.env.TAU || 0.03), keep = +(process.env.KEEP || 0);
  let k = 0;
  for (const P of todo) { if (k && k % 25 === 0) { fs.writeFileSync(outF, JSON.stringify(res)); console.log(MD.name, k, '/', todo.length, ((Date.now() - t0) / 1000).toFixed(0) + 's'); } if (Date.now() - t0 > (+process.env.TMAX || 1e12)) break;
    const kind = P.set && P.set.startsWith('S') ? 'shoulder' : (P.kind || 'hip'); const r = await p.evaluate(({ pose, views, W, R, tau, keep, kind }) => window.__tear(pose, views, W, R, tau, keep, kind), { pose: { q: P.q, p: P.p }, views: P.cam ? [...VIEWS[kind], { abs: P.cam, f: P.cam.f }] : VIEWS[kind], W, R, tau, keep, kind });
    res[P.id] = r.map(o => ({ ink: o.ink, tear: o.tear })); if (DBG) r.forEach((o, vi) => { if (o.img) fs.writeFileSync(`${DBG}/${P.id}__v${vi}__${MD.name}.png`, Buffer.from(o.img.split(',')[1], 'base64')); }); k++; }
  console.log(MD.name, 'done', k, 'total', Object.keys(res).length, '/', ALL.length, (Date.now() - t0) / 1000, 's', 'errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { fs.writeFileSync(outF, JSON.stringify(res)); await b.close(); srv.close(); }
