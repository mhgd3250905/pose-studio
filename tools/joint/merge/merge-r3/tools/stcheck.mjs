// merge-r3 核对（版本串 r3a+nt1+st1+nt2+at1+ft1b、neckTwist.mode cap2、limbTwist.skeletons 2；其余同 rom-r2/tools/stcheck.mjs）。st1 合并核对：版本串、skeletons、限位关时「转下身」骨盆 Y ±30 的 phiDeg()；顺带限位开时同操作（腰椎被夹到 8°）。node stcheck.mjs <site>
import { pathToFileURL } from 'node:url';
const [site] = process.argv.slice(2);
const H = await import(pathToFileURL(process.env.HARNESS).href);
const PORT = +(process.env.PORT || 8974); const srv = await H.serve(site, PORT); const b = await H.browser();
try {
  const { p, c, errs } = await H.open(b, `http://127.0.0.1:${PORT}/?clean=1&anim=bboy-stand`);
  const r = await p.evaluate(() => { const S = window.__poseStudio, I = window.__jointFix.info; const out = { version: I.version, skeletons: I.spineTwist?.skeletons, share: I.spineTwist?.share, neckMode: I.neckTwist?.mode, limbSk: I.limbTwist?.skeletons, wrev: window.__wristFix?.stats?.rev };
    const turn = (on, d) => { document.getElementById('resetAll').click(); S.rom.set(on); S.select('pelvis'); S.setInv(true); const n = document.querySelectorAll('#sliders input[type=number]')[1]; n.value = String(+n.value + d); n.dispatchEvent(new Event('change')); window.__jointFix.update(); return { phi: I.spineTwist.phiDeg().map(x => +(+x).toFixed(2)), slEu: S.jointEuler('spineLower').map(x => +x.toFixed(2)), romOn: S.rom.on }; };
    out.off30 = turn(false, 30); out.offM30 = turn(false, -30); out.on30 = turn(true, 30); S.setInv(false); S.rom.set(true); return out; });
  console.log(JSON.stringify(r)); console.log('errs', JSON.stringify(errs));
  const ok = r.version === 'r3a+nt1+st1+nt2+at1+ft1b' && Math.abs(Math.abs(r.off30.phi[0]) - 27.6) < 0.05 && Math.abs(Math.abs(r.off30.phi[1]) - 15.62) < 0.05 && Math.abs(Math.abs(r.offM30.phi[0]) - 27.6) < 0.05 && r.neckMode === 'cap2' && r.limbSk === 2 && !errs.length;
  console.log((ok ? 'PASS' : 'FAIL') + ' st1 merge check');
  await p.close(); await c.close();
} finally { await b.close(); srv.close(); }
