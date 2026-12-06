// 对比图：现网 merge-s2 vs W2（w2d）同机位：node tools/sheet-w2.mjs <out.png>
import fs from 'node:fs'; import { browser } from '../../../offload/offload-next3/lib/harness.mjs';
const [out] = process.argv.slice(2); const D = 'qa/shots-w2';
const COLS = [['base', '现网 merge-s2（5372cac0）'], ['w2', 'W2 = W1 站姿腰侧 + corrW（w2d 9e28f182）']];
const ROWS = [['stand-y0', '站姿 正面（肩→胯）', [70, 170, 560, 560]], ['stand-y-25', '站姿 转 25°（肩→胯）', [70, 170, 560, 560]],
  ['SF-min-min-0-y0', 'SF-min-min（屈+侧屈）正面', [0, 0, 700, 900]], ['SF-max-0-0-y60', 'SF-max（矢状面极限）侧 60°', [0, 0, 700, 900]], ['SL-x25-y0-z0-y0', '侧屈 25° 正面', [0, 0, 700, 900]], ['ST-x0-y30-z0-y-25', '扭转 30° 转 25°', [0, 0, 700, 900]]];
const img = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); const cw = 420;
let h = `<html><body style="margin:0;background:#fff;font-family:'Noto Sans CJK SC',sans-serif"><div style="padding:8px 10px;font-size:17px;font-weight:600">Pose Studio · 腰侧 W2 vs 现网（页面同机位渲染，2026-12-05）</div><table style="border-collapse:collapse"><tr><td></td>${COLS.map(c => `<td style="font-size:13px;padding:3px">${c[1]}</td>`).join('')}</tr>`;
for (const [r, lab, [x, y, w, hh]] of ROWS) { const sc = cw / w; h += `<tr><td style="writing-mode:vertical-rl;font-size:12px;padding:2px;width:26px">${lab}</td>`;
  for (const [c] of COLS) h += `<td style="padding:3px"><div style="width:${cw}px;height:${Math.round(hh * sc)}px;overflow:hidden;position:relative;border:1px solid #ccc"><img src="${img(`${D}/${c}-${r}.png`)}" style="position:absolute;left:${-x * sc}px;top:${-y * sc}px;width:${700 * sc}px"></div></td>`; h += '</tr>'; }
h += `</table></body></html>`;
const b = await browser(); try { const c = await b.newContext({ viewport: { width: 960, height: 800 } }); const p = await c.newPage(); await p.setContent(h); await p.waitForTimeout(400); await p.screenshot({ path: out, fullPage: true }); } finally { await b.close(); }
console.log('ok', out);
