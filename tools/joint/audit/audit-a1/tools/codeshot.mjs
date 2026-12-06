// 用页面自身 loadCode 导入开哥 PSA1 码（含其相机），截图并回读状态：node tools/codeshot.mjs <site> <codefile> <out.png>
import fs from 'node:fs'; import { serve, browser, open } from '../../../offload/offload-next3/lib/harness.mjs';
const [site, cf, op] = process.argv.slice(2); const code = fs.readFileSync(cf, 'utf8').trim(); const port = 8967;
const srv = await serve(site, port); const b = await browser();
try { const { p, c, errs } = await open(b, `http://127.0.0.1:${port}/?model=v3r3&skin=toon&hair=spiky&anim=bboy-stand&clean=1&body=${process.env.BODY || 'v6j'}`, { width: 731, height: 655 });
  const r = await p.evaluate(async (code) => { const S = window.__poseStudio; const res = await S.loadCode(code, { undoable: false }); await new Promise(r => setTimeout(r, 500)); window.__wristFix?.update(); window.__jointFix?.update(); const st = S.getState(); return { kind: res?.kind, q: st.q, p: st.p, url: S.snap(731, 655) }; }, code);
  fs.writeFileSync(op, Buffer.from(r.url.split(',')[1], 'base64')); fs.writeFileSync(op.replace('.png', '.json'), JSON.stringify({ kind: r.kind, q: r.q, p: r.p }));
  console.log('kind', r.kind, 'nonident', Object.entries(r.q).filter(([k, v]) => Math.abs(v[3]) < 0.99999).map(([k, v]) => k + ':' + v.map(x => x.toFixed(4))).join(' '), 'p', r.p, 'errs', errs.length); await c.close();
} finally { await b.close(); srv.close(); }
