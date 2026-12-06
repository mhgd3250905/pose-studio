import fs from 'node:fs'; import { browser } from '../../../offload/offload-next3/lib/harness.mjs';
const [out] = process.argv.slice(2); const D = 'qa/shots';
const COLS = [['v5', 'V5'], ['k1b', '12e94f0c（e1a+k1b）'], ['sk2h', 'bc7e629a 现 joint 预览（sk2h）'], ['a30r50', '实验 a30r50（站姿平顺但肩扫描大退，不可用）']];
const ROWS = [['stand-y0', '默认站姿 正面：①肩顶 ②腋下 ③腰侧（③四版相同=静止网格）', [80, 160, 560, 520]], ['stand-y-25', '默认站姿 转 25°：④肘外折观感', [20, 140, 640, 760]], ['noise-y25', '⑤噪点姿势（左臂前平举屈肘下垂，转 25°，无 UI）', [80, 150, 600, 560]]];
const img = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const cw = 330;
let h = `<html><body style="margin:0;background:#fff;font-family:'Noto Sans CJK SC',sans-serif"><div style="padding:8px 10px;font-size:18px;font-weight:600">Pose Studio 关节 · 站姿/噪点 对比（CPU 同算法 + 页面同机位渲染，2026-12-05）</div><table style="border-collapse:collapse;table-layout:fixed"><tr><td style="width:30px"></td>${COLS.map(c => `<td style="font-size:14px;padding:4px;text-align:center;width:${cw}px">${c[1]}</td>`).join('')}</tr>`;
for (const [r, lab, [x, y, w, hh]] of ROWS) { const sc = cw / w; h += `<tr><td style="writing-mode:vertical-rl;font-size:13px;padding:2px;width:30px;max-width:30px">${lab}</td>`;
  for (const [c] of COLS) { const f = `${D}/${c}-${r}.png`; h += `<td style="padding:3px"><div style="width:${cw}px;height:${Math.round(hh * sc)}px;overflow:hidden;position:relative;border:1px solid #ccc"><img src="${img(f)}" style="position:absolute;left:${-x * sc}px;top:${-y * sc}px;width:${700 * sc}px"></div></td>`; } h += '</tr>'; }
h += `</table><div style="font-size:12px;padding:6px 10px;color:#444">sk2h：肩顶变方/鼓、腋下躯干侧被拉进形成凹口与描边碎线、上臂外轮廓被撑直 → 前臂看着外折；腰侧拐点 V5 起就有（衬衫静止网格），与 r3/s1a/髋无关。</div></body></html>`;
fs.writeFileSync('qa/sheet.html', h);
const b = await browser(); try { const c = await b.newContext({ viewport: { width: 1440, height: 800 } }); const p = await c.newPage(); await p.setContent(h); await p.waitForTimeout(500); await p.screenshot({ path: out, fullPage: true }); } finally { await b.close(); }
console.log('ok', out);
