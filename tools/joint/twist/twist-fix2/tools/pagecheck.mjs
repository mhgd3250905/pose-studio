// twist-fix2 版：+ limbTwist φ（页面 / CPU）、wristfix ft1 门值。shoulder-s4 版：+ corrSF 页面权重（corrWeightsSF）。
// merge-a5f1 版：+ corrSA 页面权重（corrWeightsSA）。
// spine-f1 版：+ corrSL / corrST 页面权重（corrWeightsSL/ST）。seam-shoe 版：XG 组按 k 取页面权重（corrHS → corrWeightsHS），其余同 merge-s3w2/tools/pagecheck.mjs
// 页面实现 vs CPU 等价性核对：node tools/wa-pagecheck.mjs <site目录> <sim:0|1> <poses.json> <id,id,...> [port]
// 页面：setState(姿势，不贴地) → preSkin 同序（wristfix.update、jointfix.update）→ updateMatrixWorld → 每个蒙皮网格 getVertexPosition（含 DQS CPU 补丁）。
// 页面 toon 安装时会改皮肤图元少数顶点的静止位置（REST 就有 ~30 mm 差、与姿势无关），所以比较「页面−CPU」相对 REST 的变化（第一个 id 须为 REST）。
// CPU：offload-nex../lib/rig.mjs skinAll（SIMTWIST=1 时先按 W-A 把前臂扭转并进手，= wa-geoscan 的 simTwist）。按图元顶点数对上网格，报最大/均值顶点差（mm）。
import fs from 'node:fs';
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const [site, sim, pf, ids, port0] = process.argv.slice(2); const port = +(port0 || 8962);
const M = await loadModel(site + '/model/coach-v6j.glb'); const ALL = JSON.parse(fs.readFileSync(pf, 'utf8')); const poses = ids.split(',').map(i => ALL.find(p => p.id === i));
function simTwist(L) { for (const s of ['left', 'right']) { const f = L[s + 'Forearm']; if (!f) continue; let a = M.restW[s + 'Hand'].clone().sub(M.restW[s + 'Forearm']).normalize(); if (process.env.WAX !== 'a') a = new T.Vector3(a.x, 0, a.z).normalize();   // 默认 = 页面 wristfix-r3 的 ah（去肘铰链 y 分量）；WAX=a 用前臂骨轴本身
  const q = f.clone().normalize(); const p = q.x * a.x + q.y * a.y + q.z * a.z; let tw = new T.Quaternion(a.x * p, a.y * p, a.z * p, q.w); const l = Math.hypot(tw.x, tw.y, tw.z, tw.w); tw = l < 1e-9 ? new T.Quaternion() : new T.Quaternion(tw.x / l, tw.y / l, tw.z / l, tw.w / l);
  const sw = q.clone().multiply(tw.clone().invert()); L[s + 'Forearm'] = sw; L[s + 'Hand'] = tw.clone().multiply(L[s + 'Hand'] || new T.Quaternion()); } }
const srv = await serve(site, port); const b = await browser();
try {
  const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 160, height: 120 });
  const info = await p.evaluate(() => ({ wf: window.__wristFix?.wa, jf: window.__jointFix?.info }));
  console.log("page wristfix.wa", JSON.stringify(info), "spineTwist", JSON.stringify(await p.evaluate(() => { const n = window.__jointFix?.info?.spineTwist; return n ? { ...n, phiDeg: undefined } : null; })), "neckTwist", JSON.stringify(await p.evaluate(() => { const n = window.__jointFix?.info?.neckTwist; return n ? { ...n, phiDeg: undefined } : null; })));
  for (const P of poses) {
    const pv = await p.evaluate(pose => { const S = window.__poseStudio; const st = S.getState(); st.q = { ...st.q, ...pose.q }; for (const k in st.q) if (!pose.q[k]) st.q[k] = [0, 0, 0, 1]; st.p = pose.p || [0, 0.9633, 0.0082]; st.n = []; st.ar = []; st.f = null; S.setState(st);
      window.__wristFix?.update(); window.__jointFix?.update(); let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
      const out = {}; const v = new (S.bones.pelvis.position.constructor)(); R0.traverse(o => { if (!o.isSkinnedMesh || o.userData.__outline) return; const n = o.geometry.attributes.position.count; if (out[n]) return; const a = new Array(n * 3);
        for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); a[3 * i] = v.x; a[3 * i + 1] = v.y; a[3 * i + 2] = v.z; } out[n] = a; });
      const hp = {}; for (const s of ['leftHand', 'rightHand', 'leftForearm']) { const w = new (S.bones.pelvis.position.constructor)(); S.bones[s].getWorldPosition(w); hp[s] = w.toArray(); }
      return { out, hp, lt: window.__jointFix?.info?.limbTwist?.phiDeg?.(), ftg: window.__wristFix?.stats?.ftGate, wrev: window.__wristFix?.stats?.rev, st: window.__jointFix?.info?.spineTwist?.phiDeg?.(), nt: window.__jointFix?.info?.neckTwist?.phiDeg?.(), phi: window.__wristFix?.stats?.phi, ws: window.__jointFix?.corrWeightsS?.(), ws3: window.__jointFix?.corrWeightsS3?.(), wp: window.__jointFix?.corrWeightsP?.(), whs: window.__jointFix?.corrWeightsHS?.(), wsl: window.__jointFix?.corrWeightsSL?.(), wst: window.__jointFix?.corrWeightsST?.(), wsa: window.__jointFix?.corrWeightsSA?.(), wsf: window.__jointFix?.corrWeightsSF?.() }; }, { q: P.q, p: P.p });
    const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); WA.on = !!+sim; WA.mode = process.env.WAMODE || "sep";
    const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
    const rep = []; globalThis.__R ??= {}; for (const pi of [0, 4, 1, 2]) { const Y = out[pi]; if (!Y) continue; const A = pv.out[M.P[pi].pos.n]; if (!A) { rep.push(`prim${pi}:nomesh`); continue; } const D = Y.map((y, i) => A[i] - y); if (P.id === 'REST') __R[pi] = D; const R = __R[pi]; let mx = 0, sm = 0, mx0 = 0, mxC = 0, nOff = 0; for (let i = 0; i < Y.length / 3; i++) { mx0 = Math.max(mx0, Math.hypot(D[3*i], D[3*i+1], D[3*i+2])); if (R && Math.hypot(R[3*i], R[3*i+1], R[3*i+2]) < 1e-7) mxC = Math.max(mxC, Math.hypot(D[3*i], D[3*i+1], D[3*i+2])); else nOff++; const d = R ? Math.hypot(D[3*i]-R[3*i], D[3*i+1]-R[3*i+1], D[3*i+2]-R[3*i+2]) : 0; mx = Math.max(mx, d); sm += d; } rep.push(`prim${pi} raw ${(mx0*1000).toFixed(1)} | minusREST max ${(mx*1000).toFixed(3)} mean ${(sm/(Y.length/3)*1000).toFixed(4)} mm | 静止无偏移顶点 max ${(mxC*1000).toFixed(4)} mm（toon 偏移顶点 ${nOff}）`); }
    const hw = new T.Vector3().setFromMatrixPosition(W.leftHand).toArray(); const dh = Math.hypot(...hw.map((x, i) => x - pv.hp.leftHand[i]));
    const { corrWS } = await import('../lib/rig.mjs'); const cw = corrWS(M, L) || []; const pw = pv.ws || []; const dw = Math.max(0, ...cw.map((x, i) => Math.abs(x - (pw[i] ?? 0))));
    const xw = {}; for (const X of (M.XG || [])) { const Q = {}; for (const [k, q] of Object.entries(L)) Q[k] = [q.x, q.y, q.z, q.w]; const cpu = X.fn(X.cfg, Q); const pg = (X.k === 'corrS3' ? pv.ws3 : X.k === 'corrHS' ? pv.whs : X.k === 'corrSL' ? pv.wsl : X.k === 'corrST' ? pv.wst : X.k === 'corrSA' ? pv.wsa : X.k === 'corrSF' ? pv.wsf : pv.wp) || []; xw[X.k] = [cpu.filter(x => x).length, Math.max(0, ...cpu.map((x, i) => Math.abs(x - (pg[i] ?? 0)))).toExponential(1)]; }
    console.log(P.id, 'XG组 [非零数, cpu−page]', JSON.stringify(xw));
    console.log(P.id, 'twist-fix2 limbPhi page', JSON.stringify(pv.lt), 'cpu', JSON.stringify(M.__ltPhi ? Object.fromEntries(Object.entries(M.__ltPhi).map(([k, v]) => [k, +(v * 180 / Math.PI).toFixed(2)])) : null), 'wrist rev', pv.wrev, 'ftGate page', JSON.stringify(pv.ftg));
    console.log(P.id, 'corrS w page', JSON.stringify((pw).map(x => +x.toFixed(3))), 'cpu−page max', dw.toExponential(1), rep.join(" | "), "phiPage", pv.nt, "spinePhiPage", JSON.stringify(pv.st), "spinePhiCPU", JSON.stringify(M.spineTw ? (await import("../src/jointtwist-spine.js")).spineTwistAngles(M.spineTw, Object.fromEntries(M.spineTw.bones.map(b => [b, L[b] ? [L[b].x, L[b].y, L[b].z, L[b].w] : null]))).map(v => +(v * 180 / Math.PI).toFixed(2)) : null), "leftHand pos diff mm", (dh * 1000).toFixed(4));
  }
  console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { await b.close(); srv.close(); }
