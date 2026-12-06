// 线上 joint 预览截图 3 张：node liveshots.mjs <baseURL> <outdir>
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [B, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const H = await import(pathToFileURL(process.env.HARNESS).href); const b = await H.browser(); const log = {};
const snapAt = (p, f, o) => p.evaluate(({ o }) => { const S = window.__poseStudio; let R0 = S.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.updateMatrixWorld(true);
  const V = S.bones.pelvis.position.constructor; const T = S.bones[o.tgt].getWorldPosition(new V()); const cam = S.mob.camera; const rr = o.yaw * Math.PI / 180, e = (o.pitch || 0) * Math.PI / 180;
  S.mob.orbit.target.copy(T); cam.position.set(T.x + Math.sin(rr) * Math.cos(e) * o.dist, T.y + Math.sin(e) * o.dist, T.z + Math.cos(rr) * Math.cos(e) * o.dist); cam.lookAt(T); cam.updateMatrixWorld(); S.mob.orbit.update();
  return S.snap(o.W || 560, o.H || 700); }, { o }).then(u => fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')));
try {
  // 1 默认页：超限提示条 + 红点
  let { p, c, errs } = await H.open(b, B + '/?clean=1&rb=' + Date.now());
  log.s1 = await p.evaluate(() => { const S = window.__poseStudio; return { ver: window.__jointFix?.info?.version, on: S.rom.on, temp: S.rom.temp, over: S.rom.over().length, red: document.querySelectorAll('#jointList .jp.over').length, note: !document.getElementById('romNote').hidden, noteTx: document.querySelector('#romNote .tx')?.textContent }; });
  await p.screenshot({ path: `${out}/1-default-rom-note-reddots.png` }); log.s1.errs = errs.slice(); await p.close(); await c.close();
  // 2 膝不能反折
  ({ p, c, errs } = await H.open(b, B + '/?clean=1&anim=bboy-stand&rb=' + Date.now()));
  log.s2 = await p.evaluate(() => { const S = window.__poseStudio; S.select('leftShin'); const n = document.querySelectorAll('#sliders input[type=number]'); n[0].value = '-40'; n[0].dispatchEvent(new Event('change'));
    return { on: S.rom.on, flex: +S.rom.check().leftShin.v.flex.toFixed(2), min: +document.querySelectorAll('#sliders input[type=range]')[0].min, num: n[0].value, toast: document.querySelector('#toast span')?.textContent }; });
  await p.screenshot({ path: `${out}/2-knee-no-hyperext.png` });
  await snapAt(p, `${out}/2b-knee-no-hyperext-side.png`, { tgt: 'leftShin', yaw: 90, pitch: 0, dist: 1.4 }); log.s2.errs = errs.slice(); await p.close(); await c.close();
  // 3 限位关，转下身 45°，腰部特写
  ({ p, c, errs } = await H.open(b, B + '/?clean=1&anim=bboy-stand&rom=0&rb=' + Date.now()));
  log.s3 = await p.evaluate(() => { const S = window.__poseStudio, I = window.__jointFix.info; S.rom.set(false); S.select('pelvis'); S.setInv(true); const n = document.querySelectorAll('#sliders input[type=number]')[1]; n.value = String(+n.value + 45); n.dispatchEvent(new Event('change')); window.__jointFix.update();
    return { on: S.rom.on, phi: I.spineTwist.phiDeg().map(x => +(+x).toFixed(2)), slEu: S.jointEuler('spineLower').map(x => +x.toFixed(2)) }; });
  await p.screenshot({ path: `${out}/3-romoff-turnlower45-page.png` });
  await snapAt(p, `${out}/3-romoff-turnlower45-waist.png`, { tgt: 'spineLower', yaw: 25, pitch: 5, dist: 0.9 });
  await p.evaluate(() => window.__poseStudio.setInv(false)); log.s3.errs = errs.slice(); await p.close(); await c.close();
} finally { await b.close(); }
console.log(JSON.stringify(log, null, 1));
