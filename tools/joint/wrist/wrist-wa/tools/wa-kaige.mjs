// 开哥分享码载入后手位置核对：node tools/wa-kaige.mjs <site> <out.json> [port]
// 记录：分享码载入后 getState()（四元数，= 分享码内容）、左右手/前臂骨世界位置与朝向、「手」图元（顶点数 = prim4）全部顶点世界坐标、wristfix stats（φ/θ）。
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [site, outF, port0] = process.argv.slice(2); const port = +(port0 || 8962);
const code = fs.readFileSync(`${process.env.PS_WORK}/versions/model-joint-r1-2026-12-03/qa/user-poses/kaige-tear-2026-12-04.txt`, 'utf8').trim();
const srv = await serve(site, port); const b = await browser();
try { const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 400, height: 300 });
  const r = await p.evaluate(({ code, nHand }) => { const S = window.__poseStudio; S.importCode(code, false); S.renderView({ w: 64, h: 64, transparent: false, anno: false });
    let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true); window.__wristFix?.update(); R0.updateMatrixWorld(true);
    const V = S.bones.pelvis.position.constructor; const bw = {}; for (const n of ['leftHand', 'rightHand', 'leftForearm', 'rightForearm']) { const v = new V(); S.bones[n].getWorldPosition(v); const q = S.bones[n].getWorldQuaternion(S.bones[n].quaternion.clone()); bw[n] = { p: v.toArray(), q: q.toArray() }; }
    let hand = null; R0.traverse(o => { if (hand || !o.isSkinnedMesh || o.userData.__outline || o.geometry.attributes.position.count !== nHand) return; const n = nHand, a = []; const v = new V(); for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); a.push(v.x, v.y, v.z); } hand = a; });
    return { state: S.getState().q, bw, hand, stats: window.__wristFix?.stats, code2: S.exportCode ? S.exportCode() : null }; }, { code, nHand: 13398 });
  fs.writeFileSync(outF, JSON.stringify({ ...r, errs })); console.log('phi', JSON.stringify(r.stats?.phi), 'theta', JSON.stringify(r.stats?.theta), 'hand verts', r.hand?.length / 3, 'errs', JSON.stringify(errs).slice(0, 200)); await c.close();
} finally { await b.close(); srv.close(); }
