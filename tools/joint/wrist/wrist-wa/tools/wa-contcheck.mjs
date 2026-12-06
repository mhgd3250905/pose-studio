// 连续性核对（页面，wristfix-r3 的连续展开）：前臂旋前旋后 x 从 X0 连续转到 X1（默认 −175→175，步 5°，跨 ±180° 用 X0=-250 X1=250），可选肘屈 e、手扭转 h；
// 每步读 6 节扭转链 + 代理骨的世界朝向，报相邻两步的最大转角（应 ≈ 步长·k/6，不应出现整圈甩）。node tools/wa-contcheck.mjs <site> [port]
import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [site, port0] = process.argv.slice(2); const X0 = +(process.env.X0 || -175), X1 = +(process.env.X1 || 175); const port = +(port0 || 8962);
const srv = await serve(site, port); const b = await browser();
try { const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 200, height: 150 });
  for (const [e, h] of [[0, 0], [90, 0], [45, 20]]) {
    const r = await p.evaluate(({ e, h, X0, X1 }) => { window.__wristFix.stats.wraps = 0; window.__wristFix.stats.seeks = 0; const S = window.__poseStudio, B = S.bones; const Q = B.pelvis.quaternion.constructor, E = new (Object.getPrototypeOf(B.pelvis.rotation).constructor)();
      let R0 = B.pelvis; while (R0.parent) R0 = R0.parent; const names = []; B.leftForearm.traverse(o => { if (o.isBone && (/Twist|WristBend/.test(o.name) || o.userData.waProxy)) names.push(o); });
      B.leftForearm.quaternion.identity(); B.leftHand.quaternion.identity(); window.__wristFix.update();   // 每组前回静止（一步跳 >90° 会让下一步取主值，组间不带分支）
      let prev = null, mx = 0, at = null, mxH = 0; const th = []; const hq0 = new Q();
      for (let x = X0; x <= X1; x += 5) { E.set(x * Math.PI / 180, -e * Math.PI / 180, 0, 'XYZ'); B.leftForearm.quaternion.setFromEuler(E); E.set(h * Math.PI / 180, 0, 0, 'XYZ'); B.leftHand.quaternion.setFromEuler(E);
        window.__wristFix.update(); R0.updateMatrixWorld(true);   // 与 render 前同一个 drive()
        const cur = names.map(o => o.getWorldQuaternion(new Q())); const hq = B.leftHand.getWorldQuaternion(new Q());
        if (prev) cur.forEach((q, i) => { const a = 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[i])))) * 180 / Math.PI; if (a > mx) { mx = a; at = [x, names[i].name + (names[i].userData.waProxy ? '(proxy)' : '')]; } });
        prev = cur; th.push(window.__wristFix.stats.theta.left); }
      return { mx: +mx.toFixed(2), at, wraps: window.__wristFix.stats.wraps, seeks: window.__wristFix.stats.seeks, thetaRange: [Math.min(...th), Math.max(...th)] }; }, { e, h, X0, X1 });
    console.log(`肘屈 ${e} 手扭转 ${h}：x ${X0}→${X1} 步 5°，扭转链/代理骨相邻步最大转角 ${r.mx}°（${JSON.stringify(r.at)}），θ 范围 ${JSON.stringify(r.thetaRange)}，wraps ${r.wraps} seeks ${r.seeks}`); }
  console.log('errs', JSON.stringify(errs).slice(0, 200)); await c.close();
} finally { await b.close(); srv.close(); }
