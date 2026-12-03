// 快速摸底：直接给电脑端滑块派 input 事件（不走真实拖拽），全关节×三轴×限位开/关扫一遍，看读回、回跳、另两轴漂移。
// node slquick.mjs <站点目录> <out.json>
import fs from 'node:fs'; import { serve, open, browser } from './harness.mjs';
const [site, outf] = process.argv.slice(2);
const srv = await serve(site, 8967); const b = await browser();
const { p, errs } = await open(b, 'http://127.0.0.1:8967/?clean=1&mobile=0');
const res = await p.evaluate(async () => {
  const S = window.__poseStudio, rows = () => [...document.querySelectorAll('#sliders .sl')], out = [];
  for (const lim of [true, false]) {
    const t = document.getElementById('limitToggle'); if (t.checked !== lim) { t.checked = lim; t.dispatchEvent(new Event('change')); }
    for (const j of S.mob.JOINTS) for (let i = 0; i < 3; i++) {
      S.setJointEuler(j.id, [0, 0, 0]); S.select(j.id); S.mob.refreshUI();
      const r = rows()[i].querySelector('input[type=range]'), min = +r.min, max = +r.max, n0 = rows().map(x => +x.querySelector('input[type=number]').value);
      let prev = -1e9, rev = 0, drift = 0, lag = 0, first = null;
      for (let k = 0; k <= 72; k++) { const v = min + (max - min) * k / 72; r.value = v; r.dispatchEvent(new Event('input'));
        const n = rows().map(x => +x.querySelector('input[type=number]').value); const got = n[i];
        if (got < prev - 1e-6) { rev++; if (first == null) first = +((v - min) / (max - min)).toFixed(3) + '@' + v.toFixed(1); } prev = got;
        drift = Math.max(drift, ...[0, 1, 2].filter(a => a !== i).map(a => Math.abs(n[a] - n0[a]))); lag = Math.max(lag, Math.abs(+r.value - got)); }
      r.dispatchEvent(new Event('change'));
      out.push({ id: j.id, ax: 'XYZ'[i], lim, range: [min, max], end: prev, rev, drift: +drift.toFixed(2), lag: +lag.toFixed(2), firstRev: first });
    }
  }
  return out;
});
fs.writeFileSync(outf, JSON.stringify(res, null, 0));
const bad = res.filter(r => r.rev || r.drift > 0.05 || r.end < r.range[1] - 0.5);
console.log('sweeps', res.length, 'bad', bad.length); for (const r of bad) console.log(JSON.stringify(r));
console.log('errs', errs.length);
await b.close(); srv.close(); process.exit(0);
