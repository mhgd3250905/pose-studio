// merge-e2k m1 页面核对（由 e2-page 改：去掉 ±180 连续性；加 jointFix.info）。原：E2 页面核对（无头 Chromium 只开一个）：(1) 页面 = CPU 逐顶点（同 elbow-e1/tools/pagecheck.mjs 口径：比较「页面−CPU」相对 REST 的变化）；
// (2) 代理骨：各 Skeleton 里不再出现 xxUpperArmTwistK 名字（点选/toon 按骨名查到 xxUpperArm）；(3) ±180 连续性：上臂扭转链 + 代理骨 + 前臂扭转链/腕弯/前臂代理，相邻步最大转角、wraps/seeks。
// node tools/e2-page.mjs <site> <port> <poses.json,...> <id,id,...>
import fs from 'node:fs';
import { serve, browser, open } from '../../../../offload/offload-next3/lib/harness.mjs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const [site, port0, pfs, ids] = process.argv.slice(2); const port = +port0; WA.on = true; WA.mode = 'sepa';
const M = await loadModel(site + '/model/coach-v6j.glb'); const ALL = pfs.split(',').flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8'))); const poses = ids.split(',').map(i => ALL.find(p => p.id === i));
const srv = await serve(site, port); const b = await browser();
try {
  const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 160, height: 120 });
  const info = await p.evaluate(() => { const S = window.__poseStudio; let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; const names = new Set(); let nsk = 0; R0.traverse(o => { if (o.isSkinnedMesh && o.skeleton) { nsk++; o.skeleton.bones.forEach(x => names.add(x.name)); } });
    return { rev: window.__wristFix?.stats?.rev, ua: window.__wristFix?.stats?.ua, wa: window.__wristFix?.wa, skinned: nsk, twistNamesInSkeleton: [...names].filter(n => /UpperArmTwist/.test(n)), jf: window.__jointFix?.info, uaProxyParents: ['left', 'right'].map(s => S.bones[s + 'UpperArmTwist1']?.children.filter(x => x.userData.uaProxy).length) }; });
  console.log('page', JSON.stringify(info));
  const R = {};
  for (const P of poses) {
    const pv = await p.evaluate(pose => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p || [0, 0.9633, 0.0082]; st.n = []; st.ar = []; st.f = null; S.setState(st);
      const W = window.__wristFix; { /* 静态姿势：先过一次静止（展开分支回到 0 附近 = CPU 主值），再摆本姿势 */ const s0 = S.getState(); const q0 = {}; for (const k in st.q) q0[k] = [0, 0, 0, 1]; S.setState({ ...s0, q: q0 }); W?.update(); S.setState(st); }
      W?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
      const out = {}; const v = new (S.bones.pelvis.position.constructor)(); R0.traverse(o => { if (!o.isSkinnedMesh || o.userData.__outline) return; const n = o.geometry.attributes.position.count; if (out[n]) return; const a = new Array(n * 3);
        for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); a[3 * i] = v.x; a[3 * i + 1] = v.y; a[3 * i + 2] = v.z; } out[n] = a; });
      const hp = {}; for (const s of ['leftHand', 'rightHand', 'leftForearm', 'rightForearm', 'leftUpperArm', 'rightUpperArm']) { const w = new (S.bones.pelvis.position.constructor)(); S.bones[s].getWorldPosition(w); hp[s] = w.toArray(); }
      return { out, hp, phi: W?.stats?.phi, psi: W?.stats?.psi }; }, { q: P.q, p: P.p });
    const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
    const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
    const rep = []; for (const pi of [0, 4, 1, 2]) { const Y = out[pi]; const A = pv.out[M.P[pi].pos.n]; if (!A) { rep.push(`prim${pi}:nomesh`); continue; } const D = Y.map((y, i) => A[i] - y); if (P.id === 'REST') R[pi] = D; const R0 = R[pi]; let mx = 0;
      for (let i = 0; i < Y.length / 3; i++) mx = Math.max(mx, Math.hypot(D[3*i]-R0[3*i], D[3*i+1]-R0[3*i+1], D[3*i+2]-R0[3*i+2])); rep.push(`prim${pi} ${(mx * 1000).toFixed(3)}`); }
    let dh = 0; for (const s of Object.keys(pv.hp)) dh = Math.max(dh, Math.hypot(...new T.Vector3().setFromMatrixPosition(W[s]).toArray().map((x, i) => x - pv.hp[s][i])));
    console.log(`${P.id} φ ${JSON.stringify(pv.phi)} ψ ${JSON.stringify(pv.psi)} | 页面−CPU（相对 REST）最大 mm：${rep.join(' ')} | 手/前臂/上臂骨位置差 ${(dh * 1000).toFixed(4)} mm`);
  }
  console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { await b.close(); srv.close(); }
