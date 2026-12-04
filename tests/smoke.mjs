import fs from 'node:fs';
import { serve, browser, open } from './harness.mjs';
const PORT = +(process.env.PORT || 8960);   // 端口可用环境变量 PORT 覆盖（同机多任务时避开占用）
const root = process.argv[2] || decodeURIComponent(new URL('../site', import.meta.url).pathname), out = process.argv[3] || 'tests/out/smoke'; fs.mkdirSync(out, { recursive: true }); const srv = await serve(root, PORT); const b = await browser();
try {
  const t0 = Date.now();
  const { p, errs } = await open(b, 'http://127.0.0.1:' + PORT + '/');
  console.log('load s', (Date.now() - t0) / 1000);
  await p.screenshot({ path: out + '/smoke-1366.png' });
  console.log(JSON.stringify(await p.evaluate(() => { const S = window.__poseStudio; const t = performance.now(); const a = S.analyze(); return { an: a, ms: performance.now() - t, title: document.title, lib: document.querySelectorAll('#libGrid .card').length }; })));
  console.log('errs', errs); if (errs.length) process.exitCode = 1;
} finally { await b.close(); srv.close(); }
