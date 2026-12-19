// Cross-browser filesystem pose library & custom directory switching test.
// Run with: node tests/local-library-dir.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { browser } from './harness.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pose-local-lib-'));
const dirDefault = path.join(tmp, 'default-lib');
const dirCustom = path.join(tmp, 'custom-lib');
const cfgPath = path.join(tmp, 'config.json');
const port = Number(process.env.PORT || 8991);
const origin = `http://127.0.0.1:${port}`;

const srvProc = spawn(process.execPath, ['tools/studio-server.mjs', 'site', String(port)], {
  cwd: process.cwd(),
  env: { ...process.env, STRICT_PORT: '1', POSE_LIBRARY_DIR: dirDefault, POSE_CONFIG_PATH: cfgPath },
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('studio-server boot timeout')), 15000);
  let stderr = '';
  srvProc.stderr.on('data', d => { stderr += d.toString(); });
  srvProc.stdout.on('data', d => {
    if (d.toString().includes('READY ')) { clearTimeout(timer); resolve(); }
  });
  srvProc.on('exit', code => { clearTimeout(timer); reject(new Error(`studio-server exited ${code}: ${stderr}`)); });
});

let chrome;
try {
  // 1) Token security check: unauthenticated API request MUST return 403
  const unauth = await fetch(origin + '/__local-lib/assets');
  assert.equal(unauth.status, 403, 'API must reject requests without token');

  chrome = await browser();

  // 2) Browser A: pre-seed an existing pose in Browser A's IndexedDB BEFORE first connect to verify auto-migration!
  const ctxA = await chrome.newContext({ viewport: { width: 1366, height: 800 } });
  const pageA = await ctxA.newPage();
  const errsA = [];
  pageA.on('pageerror', e => errsA.push(e.message));
  pageA.on('console', m => { if (m.type() === 'error') errsA.push(m.text()); });

  await pageA.route(origin + '/preseed', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await pageA.goto(origin + '/preseed');
  await pageA.evaluate(() => new Promise((res, rej) => {
    const req = indexedDB.open('next:pose-studio-v4', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('assets', 'readwrite');
      tx.objectStore('assets').put({
        id: 'legacy-browser-a-pose',
        name: '旧浏览器动作A',
        tags: ['breaking'],
        note: '来自浏览器A旧IDB',
        base: 'bboy-stand',
        code: 'PS1.N4IgxgFgpmCmIC4QBoQGEBOAjGAbAUwB0BbAUyQDMBLJAZwFcwBPAd0gCMAnCAZ24FcA9kwAm-ALrIAljAD2zAFbImAW0kBfIA',
        created: 1700000000000,
        updated: 1700000001000,
        versions: [],
      });
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
    req.onerror = () => rej(req.error);
  }));

  await pageA.goto(origin + '/?studio=next&clean=1');
  await pageA.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio.PS?.lib?.fs?.mode === 'server', null, { timeout: 60000 });
  await pageA.waitForTimeout(400);

  // Verify legacy pose migrated automatically onto disk in dirDefault/poses/!
  assert.ok(fs.existsSync(path.join(dirDefault, 'poses', 'legacy-browser-a-pose.json')), 'Legacy IDB pose must migrate to default project dir');

  // Save a brand-new pose in Browser A
  await pageA.click('#saveBtn');
  await pageA.waitForSelector('#modal:not([hidden]) input[name=name]', { timeout: 10000 });
  await pageA.fill('#modal input[name=name]', '跨浏览器动作B');
  await pageA.fill('#modal input[name=tags]', 'breaking, air chair');
  await pageA.click('#modalBtns .primary');
  await pageA.waitForTimeout(600);

  const diskFiles = fs.readdirSync(path.join(dirDefault, 'poses')).filter(f => f.endsWith('.json'));
  assert.ok(diskFiles.length >= 2, 'Default dir should contain migrated + newly saved pose');
  const chipTxt = await pageA.locator('#backupChip span').textContent();
  assert.match(chipTxt, /目录：default-lib/);
  assert.deepEqual(errsA, []);

  // 3) Open COMPLETELY ISOLATED Browser B (fresh IndexedDB + fresh localStorage) -> MUST see BOTH poses immediately!
  const ctxB = await chrome.newContext({ viewport: { width: 1366, height: 800 } });
  const pageB = await ctxB.newPage();
  const errsB = [];
  pageB.on('pageerror', e => errsB.push(e.message));
  pageB.on('console', m => { if (m.type() === 'error') errsB.push(m.text()); });

  await pageB.goto(origin + '/?studio=next&clean=1');
  await pageB.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio.PS?.lib?.fs?.mode === 'server', null, { timeout: 60000 });
  await pageB.getByRole('button', { name: '作品库' }).click();
  await pageB.waitForTimeout(300);

  const cardsB = await pageB.evaluate(() => [...document.querySelectorAll('#libGrid .card .nm')].map(el => el.textContent.trim()));
  console.log('Browser B cards (shared default dir):', cardsB);
  assert.ok(cardsB.includes('旧浏览器动作A'), 'Browser B must see migrated pose from Browser A');
  assert.ok(cardsB.includes('跨浏览器动作B'), 'Browser B must see newly saved pose from Browser A');

  // 4) Switch to CUSTOM directory via the directory UI in Browser B (with copyCurrent checked by default)
  await pageB.click('#libDirBtn');
  await pageB.waitForSelector('#dirPathInput', { timeout: 5000 });
  await pageB.fill('#dirPathInput', dirCustom);
  await pageB.click('#dirApplyBtn');
  await pageB.waitForFunction(() => document.querySelector('#dirResetBtn') !== null, null, { timeout: 10000 });

  assert.ok(fs.existsSync(path.join(dirCustom, 'poses', 'legacy-browser-a-pose.json')), 'Custom dir must receive copied poses');
  const customFiles = fs.readdirSync(path.join(dirCustom, 'poses')).filter(f => f.endsWith('.json'));
  assert.equal(customFiles.length, diskFiles.length, 'All poses copied to custom dir');

  // 5) Open 3rd ISOLATED Browser C -> MUST automatically follow the custom directory persisted on disk!
  const ctxC = await chrome.newContext({ viewport: { width: 1366, height: 800 } });
  const pageC = await ctxC.newPage();
  await pageC.goto(origin + '/?studio=next&clean=1');
  await pageC.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 60000 });
  const infoC = await pageC.evaluate(() => window.__poseStudio.PS.lib.fs.info());
  console.log('Browser C active dir:', { dir: infoC.dir, isDefault: infoC.isDefault, live: infoC.live });
  assert.equal(path.resolve(infoC.dir).toLowerCase(), path.resolve(dirCustom).toLowerCase());
  assert.equal(infoC.isDefault, false);

  // 6) Click '恢复默认（项目目录）' in Browser B -> resets back to default dir cleanly!
  await pageB.click('#dirResetBtn');
  await pageB.waitForFunction(() => document.querySelector('#dirResetBtn') === null, null, { timeout: 10000 });
  const infoAfterReset = await pageB.evaluate(() => window.__poseStudio.PS.lib.fs.info());
  assert.equal(infoAfterReset.isDefault, true);
  assert.equal(path.resolve(infoAfterReset.dir).toLowerCase(), path.resolve(dirDefault).toLowerCase());
  assert.deepEqual(errsB, []);

  await ctxA.close();
  await ctxB.close();
  await ctxC.close();
  console.log('PASS cross-browser local-library-dir (migration + shared read/write + custom dir + reset + token guard)');
} finally {
  await chrome?.close();
  srvProc.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
