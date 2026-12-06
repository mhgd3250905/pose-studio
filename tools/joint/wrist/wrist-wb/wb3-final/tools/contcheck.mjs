// W-B（r3b）连续性核对（页面）：左右两侧，前臂旋前旋后 x 从 X0 连续转到 X1（默认 −175→175，步 5°；X0=-250 X1=250 看 ±270° 回落），肘屈 e、手扭转 h；
// 每步读 6 节扭转链 + 3 节腕弯骨 + 代理骨的世界朝向，报相邻两步的最大转角（应 ≈ 步长，不应出现整圈甩）。由 wrist-wa/tools/wa-contcheck.mjs 改（加右侧、加 φ/θ 范围）。
// node tools/contcheck.mjs <site> [port]
import { serve, browser, open } from '../../../../offload/offload-next3/lib/harness.mjs';
const [site, port0] = process.argv.slice(2); const X0 = +(process.env.X0 || -175), X1 = +(process.env.X1 || 175); const port = +(port0 || 8962);
const srv = await serve(site, port); const b = await browser();
try { const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 200, height: 150 });
  console.log('rev', await p.evaluate(() => window.__wristFix?.stats?.rev || 'r2'));
  for (const s of ['left', 'right']) for (const [e, h] of [[0, 0], [90, 0], [135, 0], [45, 20]]) {
    const r = await p.evaluate(({ s, e, h, X0, X1 }) => { const W = window.__wristFix; W.stats.wraps = 0; W.stats.seeks = 0; const S = window.__poseStudio, B = S.bones; const Q = B.pelvis.quaternion.constructor, E = new (Object.getPrototypeOf(B.pelvis.rotation).constructor)();
      let R0 = B.pelvis; while (R0.parent) R0 = R0.parent; const names = []; B[s + 'Forearm'].traverse(o => { if (o.isBone && (/Twist|WristBend/.test(o.name) || o.userData.waProxy)) names.push(o); });
      B[s + 'Forearm'].quaternion.identity(); B[s + 'Hand'].quaternion.identity(); W.update();
      const sg = s === 'left' ? 1 : -1;   // 右侧屈肘方向镜像
      let prev = null, mx = 0, at = null; const th = [], ph = [];
      for (let x = X0; x <= X1; x += 5) { E.set(x * Math.PI / 180, -sg * e * Math.PI / 180, 0, 'XYZ'); B[s + 'Forearm'].quaternion.setFromEuler(E); E.set(h * Math.PI / 180, 0, 0, 'XYZ'); B[s + 'Hand'].quaternion.setFromEuler(E);
        W.update(); R0.updateMatrixWorld(true);
        const cur = names.map(o => o.getWorldQuaternion(new Q()));
        if (prev) cur.forEach((q, i) => { const a = 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[i])))) * 180 / Math.PI; if (a > mx) { mx = a; at = [x, names[i].name + (names[i].userData.waProxy ? '(proxy)' : '')]; } });
        prev = cur; th.push(W.stats.theta[s]); ph.push(W.stats.phi?.[s] ?? 0); }
      return { n: names.length, mx: +mx.toFixed(2), at, wraps: W.stats.wraps, seeks: W.stats.seeks, theta: [Math.min(...th), Math.max(...th)], phi: [Math.min(...ph), Math.max(...ph)] }; }, { s, e, h, X0, X1 });
    console.log(`${s} 肘屈 ${e} 手扭转 ${h}：x ${X0}→${X1} 步 5°，${r.n} 根骨相邻步最大转角 ${r.mx}°（${JSON.stringify(r.at)}），φ 范围 ${JSON.stringify(r.phi)} θh 范围 ${JSON.stringify(r.theta)}，wraps ${r.wraps} seeks ${r.seeks}`); }
  console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { await b.close(); srv.close(); }
