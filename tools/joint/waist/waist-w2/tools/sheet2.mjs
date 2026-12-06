// 对比图：现网 vs w1 最终版（站姿正面 / 转 25°，肩到胯），单浏览器出图
import fs from 'node:fs'; import { browser } from '../../../offload/offload-next3/lib/harness.mjs';
const [out, fin = 'w3a', note = ''] = process.argv.slice(2); const D = 'qa/shots';
const COLS = [['base', '现网 joint（9759bb7e，sk2h）'], [fin, `腰侧修形 W1 最终版（${fin}）`]];
const ROWS = [['stand-y0', '默认站姿 正面', [70, 170, 560, 560]], ['stand-y-25', '默认站姿 转 25°', [70, 170, 560, 560]]];
const img = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); const cw = 520;
let h = `<html><body style="margin:0;background:#fff;font-family:'Noto Sans CJK SC',sans-serif"><div style="padding:8px 10px;font-size:18px;font-weight:600">Pose Studio · 站姿腰侧轮廓 现网 vs W1（页面同机位渲染，2026-12-05）</div><table style="border-collapse:collapse"><tr><td style="width:30px"></td>${COLS.map(c => `<td style="font-size:14px;padding:4px;text-align:center;width:${cw}px">${c[1]}</td>`).join('')}</tr>`;
for (const [r, lab, [x, y, w, hh]] of ROWS) { const sc = cw / w; h += `<tr><td style="writing-mode:vertical-rl;font-size:13px;padding:2px;width:30px">${lab}</td>`;
  for (const [c] of COLS) h += `<td style="padding:3px"><div style="width:${cw}px;height:${Math.round(hh * sc)}px;overflow:hidden;position:relative;border:1px solid #ccc"><img src="${img(`${D}/${c}-${r}.png`)}" style="position:absolute;left:${-x * sc}px;top:${-y * sc}px;width:${700 * sc}px"></div></td>`; h += '</tr>'; }
h += `</table><div style="font-size:12px;padding:6px 10px;color:#444;max-width:1100px">${note}</div></body></html>`;
fs.writeFileSync('qa/sheet2.html', h);
const b = await browser(); try { const c = await b.newContext({ viewport: { width: 1180, height: 800 } }); const p = await c.newPage(); await p.setContent(h); await p.waitForTimeout(400); await p.screenshot({ path: out, fullPage: true }); } finally { await b.close(); }
console.log('ok', out);
