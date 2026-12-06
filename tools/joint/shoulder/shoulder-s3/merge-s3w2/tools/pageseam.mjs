// 页面逐帧跨 180° 缝：node tools/pageseam.mjs <site> [port]  左上臂沿 Euler x−90 y−90 z 85→95（0.5°/帧）与 x−45 y−135 同，每帧 setState → 两库 update → 读左肩区顶点（皮肤+上衣），报每帧最大位移 mm
import { serve, browser, open } from '../../../../offload/offload-next3/lib/harness.mjs';
import { loadModel, T } from '../lib/rig.mjs';
const [site, port0] = process.argv.slice(2); const port = +(port0 || 8966); const M = await loadModel(site + '/model/coach-v6j.glb');
const C = M.restW.leftUpperArm; const sel = {}; for (const pi of [0, 1]) { const X = M.P[pi].X; const s = []; for (let i = 0; i < X.length / 3; i++) if (X[3*i] > 0.05 && Math.hypot(X[3*i]-C.x, X[3*i+1]-C.y, X[3*i+2]-C.z) < 0.22) s.push(i); sel[M.P[pi].pos.n] = s; }
const srv = await serve(site, port); const b = await browser();
try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 160, height: 120 });
  for (const [x, y] of [[-90, -90], [-45, -135]]) { const r = await p.evaluate(({ x, y, sel }) => { const S = window.__poseStudio; const V = S.bones.pelvis.position.constructor; const Q = S.bones.pelvis.quaternion.constructor, E = S.bones.pelvis.rotation.constructor; const R = Math.PI / 180;
      let prev = null; const steps = [];
      for (let z = 85; z <= 95.001; z += 0.5) { const st = S.getState(); st.q = { ...st.q }; for (const k in st.q) st.q[k] = [0, 0, 0, 1]; st.q.leftUpperArm = new Q().setFromEuler(new E(x * R, y * R, z * R, 'XYZ')).toArray(); st.p = [0, 0.9633, 0.0082]; st.n = []; st.ar = []; st.f = null; S.setState(st);
        window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
        const cur = {}; const v = new V(); R0.traverse(o => { if (!o.isSkinnedMesh || o.userData.__outline) return; const n = o.geometry.attributes.position.count; const I = sel[n]; if (!I || cur[n]) return; const a = new Float64Array(I.length * 3); I.forEach((i, j) => { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); a[3*j] = v.x; a[3*j+1] = v.y; a[3*j+2] = v.z; }); cur[n] = a; });
        if (prev) { let mx = 0; for (const n in cur) { const A = cur[n], B = prev[n]; for (let j = 0; j < A.length / 3; j++) mx = Math.max(mx, Math.hypot(A[3*j]-B[3*j], A[3*j+1]-B[3*j+1], A[3*j+2]-B[3*j+2])); } steps.push([+z.toFixed(1), +(mx * 1000).toFixed(2)]); } prev = cur; }
      return steps; }, { x, y, sel });
    const mx = r.reduce((a, b) => b[1] > a[1] ? b : a); const med = r.map(s => s[1]).sort((a, b) => a - b)[Math.floor(r.length / 2)]; console.log(`x${x} y${y} 页面逐帧 中位 ${med} mm/0.5° 最大 ${mx[1]} @z${mx[0]} 比 ${(mx[1] / med).toFixed(2)}`); }
  console.log('errs', errs.length); await c.close(); } finally { await b.close(); srv.close(); }
