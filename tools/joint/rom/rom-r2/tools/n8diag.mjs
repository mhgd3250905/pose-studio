// N8 诊断：复现 side.mjs N8（同样的蹲姿 __crouch + 转下身 + 开限位后胸椎 X 写 80），打印起点角度与生理限位判定；
// 变体 B：蹲姿里胸椎 X 25 → 10（留出空间），看 N8 判据是否满足。node n8diag.mjs <site> <out>
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [site, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const H = await import(pathToFileURL(process.env.HARNESS).href);
const PORT = +(process.env.PORT || 8974); const srv = await H.serve(site, PORT); const b = await H.browser();
const AIR = fs.readFileSync(`${process.env.PS_REPO}/tests/fixtures/kaige-airchair-a-01.txt`, 'utf8').trim();
const E = (p, f, a) => p.evaluate(f, a);
const HELP = () => {
  const S = window.__poseStudio; const ALL = Object.keys(S.getState().q);
  window.__W = () => Object.fromEntries(ALL.map(id => [id, { p: S.wp(id), q: S.wq(id) }]));
  window.__diff = (A, B, ids) => { let dp = 0, da = 0; for (const id of ids) { const a = A[id], b = B[id]; dp = Math.max(dp, Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2])); const dot = Math.abs(a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3]); da = Math.max(da, 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI); } return { mm: +(dp * 1000).toFixed(5), deg: +da.toFixed(5) }; };
  window.__UP = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand'];
  window.__LO = ['pelvis', 'leftThigh', 'leftShin', 'leftFoot', 'rightThigh', 'rightShin', 'rightFoot'];
  window.__crouch = () => { // 开哥那种蜷身定格：air chair A 底版 + 屈髋屈膝 + 弓背 + 骨盆前倾
    S.beginEdit(); const set = (id, e) => S.setJointEuler(id, e);
    set('pelvis', [70, 20, -15]); set('spineLower', [35, 5, 0]); set('spineUpper', [25, 0, 5]); set('leftThigh', [-110, 10, 20]); set('rightThigh', [-60, -10, -25]); set('leftShin', [120, 0, 0]); set('rightShin', [90, 0, 0]); S.endEdit(); };
};

const tolOK = d => d.mm < 0.1 && d.deg < 0.01;
try {
  for (const [variant, x] of [['A-orig', 25], ['B-spineUpperX10', 10]]) {
    const { p, c } = await H.open(b, `http://127.0.0.1:${PORT}/`);
    await E(p, HELP);
    const r = await E(p, async ([code, x]) => { const S = window.__poseStudio; await S.loadCode(code); const lt = document.getElementById('limitToggle'); lt.checked = false; lt.dispatchEvent(new Event('change'));
      window.__crouch(); if (x !== 25) { S.beginEdit(); S.setJointEuler('spineUpper', [x, 0, 5]); S.endEdit(); }
      S.select('pelvis'); S.setInv(true);
      const before = { eu: S.jointEuler('spineUpper'), rom: S.rom.check().spineUpper };
      lt.checked = true; lt.dispatchEvent(new Event('change')); S.select('spineUpper');
      const afterOn = { eu: S.jointEuler('spineUpper'), rng: [...document.querySelectorAll('#sliders input[type=range]')].map(e => [+e.min, +e.max]), toast: document.querySelector('#toast span')?.textContent };
      const A = __W(); const nums = document.querySelectorAll('#sliders input[type=number]'); nums[0].value = '80'; nums[0].dispatchEvent(new Event('change')); const B = __W(); const v = +nums[0].value;
      const res = { up: __diff(A, B, ['torso', 'neck', 'head', 'leftHand', 'rightHand', 'spineUpper']), lo: __diff(A, B, __LO), v, inv: S.inv };
      lt.checked = false; lt.dispatchEvent(new Event('change')); return { before, afterOn, res }; }, [AIR, x]);
    const pass = tolOK(r.res.up) && r.res.v <= 35.05 && r.res.lo.deg > 0.5;
    console.log((pass ? 'N8-criteria PASS ' : 'N8-criteria FAIL ') + variant + ' ' + JSON.stringify(r));
    await p.close(); await c.close();
  }
} finally { await b.close(); srv.close(); }
