// E2 页面核对（无头 Chromium 只开一个）：(1) 页面 = CPU 逐顶点（同 elbow-e1/tools/pagecheck.mjs 口径：比较「页面−CPU」相对 REST 的变化）；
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
    return { rev: window.__wristFix?.stats?.rev, ua: window.__wristFix?.stats?.ua, wa: window.__wristFix?.wa, skinned: nsk, twistNamesInSkeleton: [...names].filter(n => /UpperArmTwist/.test(n)), uaProxyParents: ['left', 'right'].map(s => S.bones[s + 'UpperArmTwist1']?.children.filter(x => x.userData.uaProxy).length) }; });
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
  // ±180 连续性
  for (const s of ['left', 'right']) for (const [e, h] of [[0, 0], [90, 0], [135, 0], [150, 0], [45, 20]]) {
    const r = await p.evaluate(({ s, e, h }) => { const W = window.__wristFix; W.stats.wraps = 0; W.stats.seeks = 0; const S = window.__poseStudio, B = S.bones; const Q = B.pelvis.quaternion.constructor, E = new (Object.getPrototypeOf(B.pelvis.rotation).constructor)();
      let R0 = B.pelvis; while (R0.parent) R0 = R0.parent; const names = []; B[s + 'UpperArm'].traverse(o => { if (o.isBone && (/Twist|WristBend/.test(o.name) || o.userData.waProxy || o.userData.uaProxy)) names.push(o); });
      B[s + 'Forearm'].quaternion.identity(); B[s + 'Hand'].quaternion.identity(); W.update(); W.stats.wraps = 0; W.stats.seeks = 0; const sg = s === 'left' ? 1 : -1;   // 计数从静止开始（含第一步 0→−175 的跳）
      let prev = null, mx = 0, mxU = 0, at = null; const ps = [], ph = [];
      for (let x = -175; x <= 175; x += 5) { E.set(x * Math.PI / 180, -sg * e * Math.PI / 180, 0, 'XYZ'); B[s + 'Forearm'].quaternion.setFromEuler(E); E.set(h * Math.PI / 180, 0, 0, 'XYZ'); B[s + 'Hand'].quaternion.setFromEuler(E);
        W.update(); R0.updateMatrixWorld(true); const cur = names.map(o => o.getWorldQuaternion(new Q()));
        if (prev) cur.forEach((q, i) => { const a = 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[i])))) * 180 / Math.PI; if (/UpperArm/.test(names[i].name) || names[i].userData.uaProxy) mxU = Math.max(mxU, a); if (a > mx) { mx = a; at = [x, names[i].name + (names[i].userData.waProxy ? '(前臂代理)' : names[i].userData.uaProxy ? '(上臂代理)' : '')]; } });
        prev = cur; ps.push(W.stats.psi?.[s] ?? 0); ph.push(W.stats.phi?.[s] ?? 0); }
      B[s + 'Forearm'].quaternion.identity(); B[s + 'Hand'].quaternion.identity(); W.update();
      return { n: names.length, mx: +mx.toFixed(2), mxU: +mxU.toFixed(2), at, wraps: W.stats.wraps, seeks: W.stats.seeks, psi: [Math.min(...ps), Math.max(...ps)], phi: [Math.min(...ph), Math.max(...ph)] }; }, { s, e, h });
    console.log(`连续性 ${s} 屈 ${e} 手扭 ${h}：x −175→175 步 5°，${r.n} 根骨相邻步最大转角 ${r.mx}°（${JSON.stringify(r.at)}），其中上臂链/代理 ${r.mxU}°；ψ ${JSON.stringify(r.psi)} φ ${JSON.stringify(r.phi)} wraps ${r.wraps} seeks ${r.seeks}`); }
  console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { await b.close(); srv.close(); }
