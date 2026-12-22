// node tests/camera-lens.mjs [site] [--save-sheet <pngPath>]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './harness.mjs';

const args = process.argv.slice(2);
let siteDir = 'site';
let sheetPath = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--save-sheet' && args[i + 1]) { sheetPath = args[++i]; }
  else if (!args[i].startsWith('-')) siteDir = args[i];
}

async function runDesktop(browser, origin) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (/shader error|webgl.*(error|invalid)|ssoutline fallback|toon skin failed/i.test(m.text())) {
      errors.push(m.text().slice(0, 550));
    }
  });
  try {
    await p.goto(origin + '/?body=next3&anim=bboy-airchair-a&clean=1&gldebug=1&art=court-ink&scene=graffiti-cypher');
    await p.waitForFunction(() => window.__poseStudio?.ready, { timeout: 120000 });
    await p.evaluate(async () => {
      const w = window.__poseStudio.wardrobe;
      if (w?.applyLook) await w.applyLook('flow-03');
    });
    await p.waitForFunction(() => !window.__poseStudio.wardrobe?.busy, { timeout: 60000 });
    await p.waitForTimeout(250);

    // 1) 画风仅作用于人物：切不同画风时，3D 场景背景像素完全保持干净一致，只有人物风格变化
    const bgCheck = await p.evaluate(() => {
      const s = window.__poseStudio;
      const styles = ['cel', 'court-ink', 'pen', 'watercolor', 'pop-noir', 'fashion-ink', 'wool-felt', 'vinyl-toy'];
      const maskCv = s.photo.render({ theme: 'transparent', ratio: '1:1', frame: false, keepCam: false, art: 'cel', lens: 'standard' });
      const maskData = maskCv.getContext('2d').getImageData(0, 0, maskCv.width, maskCv.height).data;
      const shots = {};
      for (const st of styles) {
        const cv = s.photo.render({ theme: 'graffiti-cypher', ratio: '1:1', frame: false, keepCam: false, art: st, lens: 'standard' });
        const g = cv.getContext('2d');
        shots[st] = { w: cv.width, h: cv.height, data: g.getImageData(0, 0, cv.width, cv.height).data };
      }
      const ref = shots['cel'];
      const bgDeltas = {};
      const bodyDeltas = {};
      for (const st of styles.slice(1)) {
        const cur = shots[st];
        let bgSum = 0, bgN = 0, bodySum = 0, bodyN = 0;
        for (let y = 12; y < cur.h - 12; y += 5) {
          for (let x = 12; x < cur.w - 12; x += 5) {
            const idx = (y * cur.w + x) * 4;
            const d = (Math.abs(cur.data[idx] - ref.data[idx]) + Math.abs(cur.data[idx + 1] - ref.data[idx + 1]) + Math.abs(cur.data[idx + 2] - ref.data[idx + 2])) / 3;
            const alpha = maskData[idx + 3];
            const inCornerBg = alpha === 0 && ((y < cur.h * 0.24 && (x < cur.w * 0.24 || x > cur.w * 0.76)) || (y > cur.h * 0.84 && (x < cur.w * 0.24 || x > cur.w * 0.76)));
            if (inCornerBg) { bgSum += d; bgN++; }
            else if (alpha > 245) { bodySum += d; bodyN++; }
          }
        }
        bgDeltas[st] = +(bgSum / Math.max(bgN, 1)).toFixed(3);
        bodyDeltas[st] = +(bodySum / Math.max(bodyN, 1)).toFixed(2);
      }
      return { bgDeltas, bodyDeltas };
    });
    for (const [st, d] of Object.entries(bgCheck.bgDeltas)) {
      assert.ok(d < 1.2, `3D background changed under art style ${st}: mean delta=${d}`);
    }
    assert.ok(bgCheck.bodyDeltas['pen'] > 6, `Character did not stylize for pen: ${bgCheck.bodyDeltas['pen']}`);
    assert.ok(bgCheck.bodyDeltas['watercolor'] > 6, `Character did not stylize for watercolor: ${bgCheck.bodyDeltas['watercolor']}`);
    assert.ok(bgCheck.bodyDeltas['pop-noir'] > 6, `Character did not stylize for pop-noir: ${bgCheck.bodyDeltas['pop-noir']}`);

    // 2) 地面机位（Floor Cam）：点击开启后处于低机位仰拍、强行向下拖也不穿地、底部地板像素可见
    await p.click('#floorCamBtn');
    await p.waitForSelector('#camRigBar:not([hidden])');
    const floorState = await p.evaluate(() => {
      const s = window.__poseStudio;
      const rig = s.cameraRig;
      // 模拟疯狂向下拖仰拍（试图穿透地板）
      s.agent.orbitCamera(0, -65);
      const yAfterDrop = s.camera.position.y;
      const aimY = s.mob.orbit.target.y;
      const cv = s.photo.render({ theme: 'graffiti-cypher', ratio: '16:9', frame: false, keepCam: true, lens: 'standard' });
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      // 检查画面最底部 8%（地板近景区域）是否非黑非空且存在真实地面颜色
      let lumSum = 0, n = 0;
      for (let y = Math.floor(cv.height * 0.90); y < cv.height - 2; y += 3) {
        for (let x = 20; x < cv.width - 20; x += 8) {
          const i = (y * cv.width + x) * 4;
          lumSum += (d[i] + d[i + 1] + d[i + 2]) / 3;
          n++;
        }
      }
      return {
        floorActive: rig.floorActive,
        minFloorY: rig.minFloorY,
        yAfterDrop: +yAfterDrop.toFixed(4),
        aimY: +aimY.toFixed(4),
        bottomLum: +(lumSum / Math.max(n, 1)).toFixed(1),
      };
    });
    assert.equal(floorState.floorActive, true);
    assert.ok(floorState.yAfterDrop >= floorState.minFloorY - 1e-4, `Camera dropped below floor: ${floorState.yAfterDrop}`);
    assert.ok(floorState.yAfterDrop < floorState.aimY, `Camera is not shooting upward: y=${floorState.yAfterDrop}, targetY=${floorState.aimY}`);
    assert.ok(floorState.bottomLum > 35, `Floor pixels missing at bottom edge: lum=${floorState.bottomLum}`);

    // 3) 点地面摆机位：开启摆放 -> 点击地面前方位置 -> 机位准确落点且保持离地高度
    await p.click('#camRigPlace');
    assert.equal(await p.evaluate(() => window.__poseStudio.cameraRig.placing), true);
    const box = await p.locator('#stage > canvas').boundingBox();
    // 点在画面下方偏右的地板位置
    await p.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.72);
    await p.mouse.click(box.x + box.width * 0.56, box.y + box.height * 0.72);
    await p.waitForTimeout(150);
    const placed = await p.evaluate(() => {
      const s = window.__poseStudio, rig = s.cameraRig;
      rig.setHeightCm(10);
      rig.setAimMode('high');
      return {
        placing: rig.placing,
        floorActive: rig.floorActive,
        spot: rig.lastSpot,
        camPos: s.camera.position.toArray().map(v => +v.toFixed(3)),
        targetY: +s.mob.orbit.target.y.toFixed(3),
      };
    });
    assert.equal(placed.placing, false);
    assert.equal(placed.floorActive, true);
    assert.ok(Array.isArray(placed.spot) && placed.spot.length === 2, 'Expected placed floor XZ spot');
    assert.ok(Math.abs(placed.camPos[1] - 0.10) < 0.015, `Expected 10cm floor height, got ${placed.camPos[1]}`);
    assert.ok(placed.targetY > placed.camPos[1] + 0.35, `Expected upward look target, got ${placed.targetY}`);

    // 4) 固定机位切换 6 种光学镜头（标准 / 广角 / 鱼眼 / 全景 / 景深 / 冲击）与荷式斜拍：机位不动、焦段准确、成像显著区分
    const lensCheck = await p.evaluate(() => {
      const s = window.__poseStudio, rig = s.cameraRig;
      const p0 = s.camera.position.toArray();
      const ids = ['standard', 'wide', 'fisheye', 'panoramic', 'dof', 'impact'];
      const imgs = {};
      const fovs = {};
      const maxPosDrift = [];
      for (const id of ids) {
        rig.setLens(id, { silent: true });
        fovs[id] = s.camera.fov;
        const curP = s.camera.position.toArray();
        maxPosDrift.push(Math.hypot(curP[0] - p0[0], curP[1] - p0[1], curP[2] - p0[2]));
        const cv = s.photo.render({ theme: 'graffiti-cypher', ratio: '16:9', frame: false, keepCam: true, lens: id, roll: 0 });
        imgs[id] = { w: cv.width, h: cv.height, data: cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data };
      }
      // 荷式斜拍（Dutch Angle）验证：相机光轴真实倾斜、成像显著旋转
      rig.setLens('fisheye', { silent: true });
      rig.setRollDeg(18, { silent: true });
      const rollApplied = rig.rollDeg;
      const tiltedCv = s.photo.render({ theme: 'graffiti-cypher', ratio: '16:9', frame: false, keepCam: true, lens: 'fisheye', roll: 18 });
      const tilted = { w: tiltedCv.width, h: tiltedCv.height, data: tiltedCv.getContext('2d').getImageData(0, 0, tiltedCv.width, tiltedCv.height).data };
      rig.setRollDeg(0, { silent: true });
      const diff = (a, b) => {
        let sum = 0, n = 0;
        for (let i = 0; i < a.data.length; i += 24) {
          sum += (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3;
          n++;
        }
        return +(sum / Math.max(n, 1)).toFixed(2);
      };
      return {
        fovs,
        rollApplied,
        maxDrift: +Math.max(...maxPosDrift).toFixed(4),
        deltas: {
          wideVsStd: diff(imgs.wide, imgs.standard),
          fisheyeVsStd: diff(imgs.fisheye, imgs.standard),
          fisheyeVsWide: diff(imgs.fisheye, imgs.wide),
          panoVsWide: diff(imgs.panoramic, imgs.wide),
          dofVsStd: diff(imgs.dof, imgs.standard),
          impactVsStd: diff(imgs.impact, imgs.standard),
          impactVsWide: diff(imgs.impact, imgs.wide),
          dutchTiltVsLevel: diff(tilted, imgs.fisheye),
        },
      };
    });
    assert.deepEqual(lensCheck.fovs, { standard: 35, wide: 64, fisheye: 104, panoramic: 94, dof: 26, impact: 56 });
    assert.equal(lensCheck.rollApplied, 18);
    assert.ok(lensCheck.maxDrift < 0.005, `Camera moved when swapping lenses on fixed floor spot: ${lensCheck.maxDrift}`);
    for (const [pair, val] of Object.entries(lensCheck.deltas)) {
      assert.ok(val > 3.0, `Expected visible optical difference for ${pair}, got ${val}`);
    }

    // 5) 棚拍出图弹窗：地面机位下自动勾选「当前机位」并展示 6 个镜头按钮 + 3 个斜拍角度按钮
    await p.click('#photoBtn');
    await p.waitForSelector('.ps-lens-seg [data-pl="impact"]');
    const photoUi = await p.evaluate(() => ({
      keepCamOn: document.querySelector('[data-po="keepCam"]')?.classList.contains('on'),
      lensCount: document.querySelectorAll('.ps-lens-seg [data-pl]').length,
      rollCount: document.querySelectorAll('.ps-lens-seg [data-proll]').length,
    }));
    assert.equal(photoUi.keepCamOn, true);
    assert.equal(photoUi.lensCount, 6);
    assert.equal(photoUi.rollCount, 3);
    await p.keyboard.press('Escape');

    // 5b) 子弹时间 360° 环绕预览 + 无缝循环轨迹 + 原生视频录制验收
    await p.click('#bulletBtn');
    await p.waitForSelector('#bulletBar:not([hidden])');
    const btCheck = await p.evaluate(async () => {
      const s = window.__poseStudio, rig = s.cameraRig, bt = rig.bulletTime;
      bt.setPlaying(false);
      bt.setPath('wave');
      rig.setLens('fisheye', { silent: true });
      rig.setRollDeg(12, { silent: true });
      const pts = [];
      let minY = Infinity;
      for (const ph of [0, 0.25, 0.5, 0.75, 1.0]) {
        bt.stepAt(ph);
        const pos = s.camera.position.toArray();
        pts.push(pos);
        minY = Math.min(minY, pos[1]);
      }
      const loopErr = Math.hypot(pts[4][0] - pts[0][0], pts[4][1] - pts[0][1], pts[4][2] - pts[0][2]);
      const oppDist = Math.hypot(pts[2][0] - pts[0][0], pts[2][2] - pts[0][2]);
      const rec = await bt.recordVideo({ durationSec: 1.2, width: 640, height: 360, fps: 15, download: false });
      bt.stop({ restoreCamera: false, silent: true });
      rig.setRollDeg(0, { silent: true });
      return {
        minY: +minY.toFixed(4),
        loopErr: +loopErr.toFixed(4),
        oppDist: +oppDist.toFixed(3),
        recBytes: rec?.blob?.size || 0,
        recExt: rec?.ext || null,
        recFrames: rec?.frames || 0,
        stopped: !bt.active,
      };
    });
    assert.ok(btCheck.minY >= 0.044, `Bullet-time wave dipped below floor: ${btCheck.minY}`);
    assert.ok(btCheck.loopErr < 0.01, `Bullet-time 360° loop not seamless: err=${btCheck.loopErr}`);
    assert.ok(btCheck.oppDist > 1.0, `Bullet-time did not orbit opposite side: dist=${btCheck.oppDist}`);
    assert.ok(btCheck.recBytes > 4096, `Bullet-time video recording too small: ${btCheck.recBytes}`);
    assert.equal(btCheck.stopped, true);

    // 6) 可选：生成 6 宫格视觉验收拼图（覆盖斜拍、冲击 24mm、子弹时间 360° 环绕、85mm 景深、画风仅作用于人物）
    if (sheetPath) {
      const dataUrl = await p.evaluate(() => {
        const s = window.__poseStudio, rig = s.cameraRig, bt = rig.bulletTime;
        const W = 720, H = 480, PAD = 16, LH = 34;
        const out = document.createElement('canvas');
        out.width = W * 3 + PAD * 4;
        out.height = (H + LH) * 2 + PAD * 3;
        const g = out.getContext('2d');
        g.fillStyle = '#14171f';
        g.fillRect(0, 0, out.width, out.height);

        s.art.set('court-ink', { silent: true });
        s.scene.set('graffiti-cypher', { silent: true });
        rig.placeAt(0.55, 1.48, { height: 11, aim: 'mid', silent: true });

        const panels = [
          { label: '1. 斜拍 +16° · 地面 8mm 鱼眼（街头海报动势）', fn: () => s.photo.render({ theme: 'graffiti-cypher', ratio: '16:9', frame: false, keepCam: true, lens: 'fisheye', roll: 16, art: 'court-ink' }) },
          { label: '2. 冲击 24mm · 爆发径向模糊（人物锐利 · 背景冲刺）', fn: () => {
            rig.placeAt(0.45, 1.75, { height: 16, aim: 'mid', silent: true });
            return s.photo.render({ theme: 'graffiti-cypher', ratio: '16:9', frame: false, keepCam: true, lens: 'impact', roll: 0, art: 'court-ink' });
          } },
          { label: '3. 冲击 24mm + 斜拍 +14° · 霓虹舞台高能拉焦', fn: () => {
            rig.placeAt(0.55, 1.85, { height: 18, aim: 'mid', silent: true });
            return s.photo.render({ theme: 'neon-block', ratio: '16:9', frame: false, keepCam: true, lens: 'impact', roll: 14, art: 'court-ink' });
          } },
          { label: '4. 子弹时间 360°（0° 起点 · 地面鱼眼 + 斜拍 -14°）', fn: () => {
            rig.placeAt(0.45, 1.55, { height: 12, aim: 'mid', silent: true });
            bt.start({ play: false, silent: true });
            bt.setPath('wave');
            bt.stepAt(0.0);
            const cv = s.photo.render({ theme: 'battle-stage', ratio: '16:9', frame: false, keepCam: true, lens: 'fisheye', roll: -14, art: 'court-ink' });
            return cv;
          } },
          { label: '5. 子弹时间 360°（120° 波浪高点 · 同一环绕轨迹）', fn: () => {
            bt.stepAt(0.333);
            return s.photo.render({ theme: 'battle-stage', ratio: '16:9', frame: false, keepCam: true, lens: 'fisheye', roll: -14, art: 'court-ink' });
          } },
          { label: '6. 子弹时间 360°（240° 侧背 · 景深 85mm 散景虚化）', fn: () => {
            bt.stepAt(0.666);
            const cv = s.photo.render({ theme: 'battle-stage', ratio: '16:9', frame: false, keepCam: true, lens: 'dof', roll: 0, art: 'court-ink' });
            bt.stop({ restoreCamera: false, silent: true });
            return cv;
          } },
        ];
        panels.forEach((panel, idx) => {
          const col = idx % 3, row = Math.floor(idx / 3);
          const x = PAD + col * (W + PAD), y = PAD + row * (H + LH + PAD);
          const cv = panel.fn();
          g.drawImage(cv, x, y, W, H);
          g.fillStyle = '#1d222e';
          g.fillRect(x, y + H, W, LH);
          g.fillStyle = '#edf1f7';
          g.font = '600 15px "Microsoft YaHei","PingFang SC",sans-serif';
          g.textBaseline = 'middle';
          g.fillText(panel.label, x + 12, y + H + LH / 2);
        });
        return out.toDataURL('image/png');
      });
      fs.writeFileSync(sheetPath, Buffer.from(dataUrl.split(',')[1], 'base64'));
      console.log('Saved visual sheet:', sheetPath);
    }

    assert.deepEqual(errors, []);
    console.log('PASS desktop camera-lens & bullet-time', { bgCheck, floorState, lensCheck, btCheck });
  } finally {
    await p.close();
  }
}

async function runMobile(browser, origin) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (/shader error|webgl.*(error|invalid)|ssoutline fallback|toon skin failed/i.test(m.text())) {
      errors.push(m.text().slice(0, 550));
    }
  });
  try {
    await p.goto(origin + '/?body=next3&anim=bboy-airchair-a&clean=1&gldebug=1&art=court-ink&scene=battle-stage');
    await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile?.on, { timeout: 120000 });
    await p.tap('#mTabs [data-mtab="tool"]');
    await p.waitForSelector('#mFloorCamBtn');
    await p.tap('#mFloorCamBtn');
    await p.tap('#mLensSeg [data-mlens="impact"]');
    await p.tap('#mRollSeg [data-mroll="15"]');
    await p.tap('#mBulletBtn');
    const res = await p.evaluate(() => ({
      floorActive: window.__poseStudio.cameraRig.floorActive,
      lensId: window.__poseStudio.cameraRig.lensId,
      rollDeg: window.__poseStudio.cameraRig.rollDeg,
      bulletActive: window.__poseStudio.cameraRig.bulletTime.active,
      camY: +window.__poseStudio.camera.position.y.toFixed(3),
    }));
    assert.equal(res.floorActive, true);
    assert.equal(res.lensId, 'impact');
    assert.equal(res.rollDeg, 15);
    assert.equal(res.bulletActive, true);
    assert.ok(res.camY >= 0.045);
    assert.deepEqual(errors, []);
    console.log('PASS mobile camera-lens & bullet-time', res);
  } finally {
    await p.close();
  }
}

const server = await serve(siteDir, 0);
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.platform === 'win32'
      ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist']
      : ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  await runDesktop(browser, origin);
  await runMobile(browser, origin);
} finally {
  await browser?.close();
  server.close();
}
