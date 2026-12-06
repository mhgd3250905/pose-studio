// 站点自带动作逐帧顺序播放（循环 2 遍）时，页面 wristfix 实际驱动：|φ|max、|θh|max、wraps/seeks、扭转链+腕弯骨（相对前臂骨，局部）单帧最大转角。
// 在 r3c15（r2）与 W-B（r3b）站点各跑一次对比。node tools/animcheck.mjs <site> [port]
import fs from 'node:fs';
import { serve, browser, open } from '../../../../offload/offload-next3/lib/harness.mjs';
const [site, port0] = process.argv.slice(2); const port = +(port0 || 8963);
const anims = fs.readdirSync(site + '/anim').filter(f => f.endsWith('.json')).sort().map(f => [f, JSON.parse(fs.readFileSync(site + '/anim/' + f, 'utf8'))]).filter(([, d]) => d.frames);
const srv = await serve(site, port); const b = await browser();
try { const { p, errs, c } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=v6j`, { width: 200, height: 150 });
  console.log('rev', await p.evaluate(() => window.__wristFix?.stats?.rev || 'r2'));
  for (const [f, d] of anims) {
    const fr = d.frames.map(x => ({ lf: x.q.leftForearm || [0, 0, 0, 1], lh: x.q.leftHand || [0, 0, 0, 1], rf: x.q.rightForearm || [0, 0, 0, 1], rh: x.q.rightHand || [0, 0, 0, 1] }));
    const r = await p.evaluate((fr) => { const W = window.__wristFix, B = window.__poseStudio.bones, Q = B.pelvis.quaternion.constructor; const out = {};
      for (const s of ['left', 'right']) { const fa = B[s + 'Forearm'], h = B[s + 'Hand']; fa.quaternion.identity(); h.quaternion.identity(); W.update(); W.stats.wraps = 0; W.stats.seeks = 0;
        const bs = []; fa.traverse(o => { if (o.isBone && o !== fa && (/Twist|WristBend/.test(o.name) || o.userData.waProxy)) bs.push(o); });
        let prev = null, step = 0, mphi = 0, mth = 0;
        for (const x of [...fr, ...fr]) { fa.quaternion.set(...(s === 'left' ? x.lf : x.rf)); h.quaternion.set(...(s === 'left' ? x.lh : x.rh)); W.update();
          // 相对真前臂骨的局部朝向（代理骨在 fa 下，扭转链/腕弯骨也 attach 在 fa 下）
          const cur = bs.map(o => o.quaternion.clone());
          if (prev) cur.forEach((q, i) => { step = Math.max(step, 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[i])))) * 180 / Math.PI); });
          prev = cur; mphi = Math.max(mphi, Math.abs(W.stats.phi?.[s] ?? 0)); mth = Math.max(mth, Math.abs(W.stats.theta[s])); }
        out[s] = { phi: Math.round(mphi), th: Math.round(mth), wraps: W.stats.wraps, seeks: W.stats.seeks, step: Math.round(step) }; }
      return out; }, fr);
    console.log(`${f} ${fr.length}帧×2 ｜ ` + ['left', 'right'].map(s => `${s[0]} |φ|max ${r[s].phi}° |θh|max ${r[s].th}° 链单帧max ${r[s].step}° wraps ${r[s].wraps} seeks ${r[s].seeks}`).join(' ｜ ')); }
  console.log('errs', JSON.stringify(errs).slice(0, 300)); await c.close();
} finally { await b.close(); srv.close(); }
