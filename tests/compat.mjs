// 旧入口兼容：?model=r17、?fx=0&ol=0、?anim=flare（v3 默认），以及 bboy 底版 #p= 链接
import fs from 'node:fs'; import { serve, browser, open } from './harness.mjs';
const out = process.argv[2], SITE = process.argv[3] || decodeURIComponent(new URL('../site', import.meta.url).pathname); fs.mkdirSync(out, { recursive: true });   // 可选第 2 参数指定站点目录，默认本仓库 site/
const srv = await serve(SITE, 8963); const b = await browser(); const R = {};
try {
  for (const [k, q] of [['r17', '?model=r17&clean=1'], ['fx0ol0', '?fx=0&ol=0&anim=flare-arm8legs&clean=1'], ['handstand', '?anim=bboy-handstand&clean=1']]) {
    const c = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const { p, errs } = await open(b, 'http://127.0.0.1:8963/' + q, undefined, c);
    const st = await p.evaluate(() => { const S = window.__poseStudio; const a = S.analyze(); return { base: S.PS.base, frame: S.frame, contacts: a.contacts, inside: a.inside, pick: !!S.gpuPick }; });
    if (k === 'r17') { await p.evaluate(() => window.__poseStudio.goFrame(30)); await p.waitForTimeout(400); }
    await p.screenshot({ path: `${out}/compat-${k}.png` });
    R[k] = { errs, st }; console.log(k, JSON.stringify(R[k])); await c.close();
  }
} finally { await b.close(); srv.close(); fs.writeFileSync(out + '/compat.json', JSON.stringify(R, null, 1)); }
