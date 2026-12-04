// v4r4 手机 / 触屏模式（mobile.js）
// 思路：把「选」和「转」分开，手指不用点准任何小东西。
//   点身体任意一段（加粗的命中范围）或小人图 = 选中；选中后单指在画面任何地方拖 = 转它；双指拧 = 绕肢体自身转；
//   没选中时单指拖 = 转视角，双指 = 缩放/平移；点空白 = 取消选中。拖手脚模式下拖点在手指上方约 2 cm，带放大镜。
// 只在 html.m-on 时生效；电脑端（m-off）不碰任何东西。所有新 DOM 带 .m-ui，电脑端 display:none。
import * as THREE from 'three';

const QS = new URLSearchParams(location.search);
const root = document.documentElement, app = document.getElementById('app');
const $ = id => document.getElementById(id);
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } } };
const V3 = THREE.Vector3;
const IK_OFF = 96;          // 拖手脚：拖点在手指上方约 2 cm（手机上 1 CSS px ≈ 0.16–0.2 mm）
const FINE = 0.25;          // 「细」：灵敏度 1/4
const ORBIT_K = 0.0085;     // 单指转视角 rad/px
const TAP_PX = 9;   // 没移动就算点（不限时长：慢机器上按下/抬起间隔可能很长，长按也当点选）
const RAD = { pelvis: .13, spineLower: .12, spineUpper: .12, torso: .13, neck: .06, head: .11, leftScapula: .06, rightScapula: .06,
  leftUpperArm: .06, rightUpperArm: .06, leftForearm: .052, rightForearm: .052, leftHand: .06, rightHand: .06,
  leftThigh: .085, rightThigh: .085, leftShin: .065, rightShin: .065, leftFoot: .065, rightFoot: .065 };

function autoWant() { return matchMedia('(pointer:coarse)').matches || innerWidth < 820; }
function forced() { const q = QS.get('mobile'); if (q === '1') return true; if (q === '0') return false; const p = LS.get('ps4-mobile'); if (p === '1') return true; if (p === '0') return false; return null; }
const want = () => { const f = forced(); return f == null ? autoWant() : f; };

const MOB = { on: false, sel: null, fine: false, fineLatch: false, drawer: true, ready: false };
let M = null, PS = null;
const ICO = n => `<svg class="i"><use href="#i-${n}"/></svg>`;

/* ---------- DOM ---------- */
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function buildDom() {
  const main = app.querySelector('main');
  app.insertBefore(el(`<header id="mTop" class="m-ui">
    <button id="mMenuBtn" class="mb" aria-label="菜单">${ICO('menu')}</button>
    <button id="mDoc" class="m-doc" aria-label="姿势名称"><span id="mDocName">未命名姿势</span><i id="mDirty" hidden></i></button>
    <button id="mUndo" class="mb" aria-label="撤销" disabled>${ICO('undo')}</button>
    <button id="mRedo" class="mb" aria-label="重做" disabled>${ICO('redo')}</button>
    <button id="mShareBtn" class="mb" aria-label="分享码">${ICO('qr')}</button>
    <button id="mSave" class="m-prim" aria-label="保存">${ICO('save')}<span>保存</span></button>
  </header>`), main);
  const stage = $('stage');
  stage.append(el(`<div id="mViews" class="m-ui m-ov">
      <button data-mv="front">正</button><button data-mv="left">侧</button><button data-mv="top">俯</button><button data-mv="q34">3/4</button>
      <button id="mFit" aria-label="对准">${ICO('focus')}</button></div>`));
  stage.append(el(`<div id="mMode" class="m-ui m-ov"><button data-mm="rotate" class="on">${ICO('rotate')}<span>旋转</span></button><button data-mm="ik">${ICO('ik')}<span>拖手脚</span></button></div>`));
  stage.append(el(`<button id="mFine" class="m-ui" aria-label="细调：按住时灵敏度 1/4，轻点一下锁定">细</button>`));
  // v4r6：关节快捷选择——右下角悬浮按钮，点开骨骼节点图（与抽屉小人图同一组件、同一选中逻辑）
  stage.append(el(`<button id="mJointFab" class="m-ui" aria-label="选关节" aria-expanded="false" aria-controls="mJointPop">${ICO('skel')}</button>`));
  stage.append(el(`<div id="mJointPop" class="m-ui m-ov" hidden role="dialog" aria-label="选关节">
      <div class="m-jp-h"><b>选关节</b><small id="mJpSel">未选中</small></div><div id="mMap3" class="m-map m-map-big"></div></div>`));
  document.body.append(el(`<div id="mBubble" class="m-ui" hidden><b></b><span></span><output></output><small></small></div>`));
  stage.append(el(`<div id="mLoupe" class="m-ui" hidden><canvas width="264" height="264"></canvas><i></i></div>`));
  stage.append(el(`<div id="mCursor" class="m-ui" hidden></div>`));
  stage.append(el(`<div id="mGest" class="m-ui m-ov" hidden></div>`));
  app.append(el(`<section id="mDrawer" class="m-ui">
    <div id="mHandle" aria-label="展开/收起"><i></i></div>
    <div class="m-dh">
      <div class="m-sel"><b id="mSelName">未选中</b><small id="mSelHint">点身体选一个部位</small></div>
      <div id="mSide" class="m-seg"><button data-s="child" class="on">转上身</button><button data-s="parent">转下身</button></div>
      <button id="mCollapse" class="mb" aria-label="收起">${ICO('chevron-down')}</button>
    </div>
    <div id="mBody">
      <div id="mEmpty"><div id="mMap" class="m-map"></div><p>点上面的小人图，或直接点画面里的身体。<br>选中后：单指拖画面任意处 = 转它；双指拧 = 绕肢体自身转。</p></div>
      <div id="mSl"></div>
      <div class="m-grid" id="mActs">
        <button id="mReset">${ICO('reset')}<span>复位</span></button>
        <button id="mOther">${ICO('flip')}<span>到另一侧</span></button>
        <button id="mGround">${ICO('ground')}<span>贴地</span></button>
        <button id="mMirror">${ICO('flip')}<span>镜像…</span></button>
      </div>
      <div class="m-rows">
        <label class="m-field"><span>固定支撑点</span><select id="mPin"><option value="">不固定</option><option value="rightHand">右手</option><option value="leftHand">左手</option><option value="rightFoot">右脚</option><option value="leftFoot">左脚</option><option value="head">头顶</option></select></label>
        <label class="m-switch"><span>解剖学限位</span><input type="checkbox" id="mLimit"><i></i></label>
      </div>
      <div class="m-share">
        <div class="m-sh"><b>分享码</b><small>手机 ⇄ 电脑互传姿势（不做云同步）</small></div>
        <div class="m-grid two"><button id="mCopyCode" class="m-prim2">${ICO('copy')}<span>复制分享码</span></button><button id="mPasteCode" class="m-prim2">${ICO('paste')}<span>粘贴分享码</span></button></div>
      </div>
      <div id="mMapBox"><div class="m-sh"><b>选部位</b></div><div id="mMap2" class="m-map"></div></div>
    </div>
  </section>`));
  // 全屏副页：菜单、分享码
  document.body.append(el(`<div id="mMenu" class="m-ui m-sheet" hidden>
    <div class="m-sheet-h"><b>Pose Studio</b><button class="mb m-close" aria-label="关闭">${ICO('x')}</button></div>
    <div class="m-sheet-b">
      <div class="m-list">
        <button data-mm2="lib">${ICO('folder')}<span><b>姿势库</b><small>打开、搜索、管理存过的姿势</small></span></button>
        <button data-mm2="anno">${ICO('note')}<span><b>标注</b><small>标签、箭头、关节备注（查看）</small></span></button>
        <button data-mm2="asset">${ICO('tag')}<span><b>名称 · 标签 · 备注</b><small>当前姿势的信息与历史版本</small></span></button>
        <button data-mm2="share">${ICO('qr')}<span><b>分享码</b><small>复制 / 粘贴，手机电脑互传</small></span></button>
      </div>
      <div class="m-lh">从底版新建</div><div class="m-list" id="mNewList"></div>
      <div class="m-lh">导出</div>
      <div class="m-list">
        <button data-mm2="png">${ICO('image')}<span><b>透明背景 PNG</b><small>当前视角，1600×1600</small></span></button>
        <button data-mm2="pngbg">${ICO('image')}<span><b>带背景 PNG</b><small>暖白底色</small></span></button>
        <button data-mm2="hark">${ICO('send')}<span><b>发给 Hark</b><small>复制名称、备注和资产码</small></span></button>
      </div>
      <div class="m-lh">界面</div>
      <div class="m-list">
        <button data-mm2="body" id="mBodyItem" hidden>${ICO('person')}<span><b id="mBodyName">人体模型</b><small>点一下切换「关节优化 r3」/「V5」对比，姿势保留</small></span></button>
        <button data-mm2="theme">${ICO('moon')}<span><b>深色 / 浅色</b></span></button>
        <button data-mm2="help">${ICO('help')}<span><b>手势说明</b></span></button>
        <button data-mm2="desktop">${ICO('panel-left')}<span><b>切到电脑版界面</b><small>平板接了鼠标时用；可在帮助里切回</small></span></button>
      </div>
      <p class="m-foot">参考照片编辑、六视角导出、关节备注编辑请在电脑上做；手机上只查看。</p>
    </div></div>`));
  document.body.append(el(`<div id="mShare" class="m-ui m-sheet" hidden>
    <div class="m-sheet-h"><b>分享码</b><button class="mb m-close" aria-label="关闭">${ICO('x')}</button></div>
    <div class="m-sheet-b">
      <p class="m-p">电脑和手机之间用分享码互传：一边复制，另一边粘贴就是同一个姿势（含标注）。</p>
      <button id="mShCopy" class="m-big">${ICO('copy')}<span>复制当前姿势的分享码</span></button>
      <textarea id="mShOut" readonly rows="4" aria-label="当前分享码"></textarea>
      <p class="m-small">复制不了时：点一下上面的框，长按「全选 → 拷贝」。</p>
      <div class="m-divider"></div>
      <button id="mShPaste" class="m-big soft">${ICO('paste')}<span>从剪贴板粘贴并载入</span></button>
      <textarea id="mShIn" rows="4" placeholder="或者把分享码 / 资产码 / 链接粘贴到这里（PS1.… / PSA1.…）" aria-label="粘贴分享码"></textarea>
      <button id="mShLoad" class="m-big ghost">${ICO('import')}<span>载入框里的分享码</span></button>
    </div></div>`));
  // 姿势库、右侧面板当全屏副页时的标题栏
  $('lib').prepend(el(`<div class="m-sheet-h m-ui"><b>姿势库</b><button class="mb m-close" data-close="lib" aria-label="关闭">${ICO('x')}</button></div>`));
  $('panel').prepend(el(`<div class="m-sheet-h m-ui"><b id="mPanelTitle">标注</b><button class="mb m-close" data-close="panel" aria-label="关闭">${ICO('x')}</button></div>`));
  // 额外图标
  const defs = document.querySelector('svg defs');
  defs.insertAdjacentHTML('beforeend', `<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></symbol><symbol id="i-skel" viewBox="0 0 24 24"><circle cx="12" cy="4.2" r="2.2"/><path d="M12 6.4v8.2M5 9.6l7-.8 7 .8M12 14.6l-3.6 6.2M12 14.6l3.6 6.2"/><circle cx="5" cy="9.6" r="1.25" fill="currentColor"/><circle cx="19" cy="9.6" r="1.25" fill="currentColor"/><circle cx="12" cy="14.6" r="1.25" fill="currentColor"/><circle cx="8.4" cy="20.8" r="1.25" fill="currentColor"/><circle cx="15.6" cy="20.8" r="1.25" fill="currentColor"/></symbol><symbol id="i-qr" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h7v-4"/></symbol>`);
}

/* ---------- 同步：顶栏、抽屉 ---------- */
function mirrorAttr(src, dst, attr) { const f = () => { if (attr === 'disabled') dst.disabled = src.disabled; else if (attr === 'hidden') dst.hidden = src.hidden; else dst.textContent = src.textContent; }; new MutationObserver(f).observe(src, { attributes: true, childList: true, characterData: true, subtree: true }); f(); }
let builtFor = null, slDrag = false;
function deskRows() { return [...$('sliders').querySelectorAll('.sl')]; }
// v4r6：每轴一行紧凑布局（色标 + 名称 + 数值输入），滑条紧随；去掉 ±1/±5 按钮。
// 滑条按「相对拖动」：按下不跳值，手指横移多少就转多少；拖动时手指往上（或往下）离开滑条越远越细
//（< 48 px ×1、48–120 px ×1/4、≥ 120 px ×1/10），当前值放大显示在手指上方。数值框可直接输入。
const SCRUB = [[48, 1, ''], [120, 0.25, '细 ×1/4'], [1e9, 0.1, '超细 ×1/10']];
let slD = null;
function axLims(i) { const r = deskRows()[i]?.querySelector('input[type=range]'); return r ? [+r.min, +r.max] : [-180, 180]; }
function axVal(i) { return M.selected ? M.jointEuler(M.selected)[i] : 0; }
function fmt(v) { return (Math.abs(v) < 0.05 ? 0 : v).toFixed(1); }
function buildSl() {
  const box = $('mSl'); box.innerHTML = ''; builtFor = M.selected;
  deskRows().forEach((d, i) => {
    const lab = d.querySelector('label'), ax = 'XYZ'[i], name = lab.title || lab.textContent.slice(1);
    const row = el(`<div class="m-sl ax-${ax.toLowerCase()}">
      <div class="m-sl-t"><b>${ax}</b><span>${name}</span><label class="m-val"><input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="${ax} ${name}（度，可直接输入）"><i>°</i></label></div>
      <div class="m-trk"><input type="range" tabindex="-1" aria-label="${ax} 轴"></div></div>`);
    const rng = row.querySelector('input[type=range]'), val = row.querySelector('.m-val input'), trk = row.querySelector('.m-trk');
    // 数值框：点开直接输入，回车/离开即生效（超出范围按限位夹紧）
    val.addEventListener('focus', () => setTimeout(() => { if (document.activeElement === val) val.select(); }, 0));   // select() 会重新抢焦点：只在仍有焦点时选中
    val.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); val.blur(); } else if (e.key === 'Escape') { val.value = fmt(axVal(i)); val.blur(); } });
    val.addEventListener('change', () => {
      const v = parseFloat(String(val.value).replace(/[−–—]/g, '-').replace(/[^\d.+-]/g, ''));
      if (!Number.isFinite(v) || !M.selected) { val.value = fmt(axVal(i)); return; }
      M.axisSet(i, v); M.axisEnd(i); syncNow(); val.value = fmt(axVal(i));   // 夹紧后的实际值写回（焦点还在框里时 syncSl 不改它）
    });
    // 滑条：相对拖动 + 远离变细
    trk.addEventListener('pointerdown', e => {
      if (e.button > 0 || !M.selected) return;
      try { trk.setPointerCapture(e.pointerId); } catch (_) { }
      const r = trk.getBoundingClientRect();
      slD = { i, id: e.pointerId, row, rng, trk, lx: e.clientX, x0: e.clientX, y0: e.clientY, cy: r.top + r.height / 2, top: r.top, w: r.width, v: axVal(i), mode: 'pend', moved: false, rate: 1 };
      slDrag = true; row.classList.add('drag'); bubble(e.clientX, e.clientY);
    });
    const mv = e => {
      if (!slD || slD.id !== e.pointerId) return;
      // 先判方向：先竖着动 = 滚动抽屉（滑条区 touch-action:none，自己滚）；先横着动 = 拖滑条，之后再上下移只改变精细度
      if (slD.mode === 'pend') {
        const ax = Math.abs(e.clientX - slD.x0), ay = Math.abs(e.clientY - slD.y0);
        if (Math.hypot(ax, ay) < 6) return;
        if (ay > ax * 1.5) { slD.mode = 'scroll'; slD.st0 = $('mBody').scrollTop; $('mBubble').hidden = true; row.classList.remove('drag'); }
        else { slD.mode = 'drag'; slD.lx = slD.x0; }
      }
      if (slD.mode === 'scroll') { $('mBody').scrollTop = slD.st0 - (e.clientY - slD.y0); return; }
      const dx = e.clientX - slD.lx, dy = Math.abs(e.clientY - slD.cy); slD.lx = e.clientX;
      slD.rate = SCRUB.find(z => dy < z[0])[1];
      if (!dx) { bubble(e.clientX, e.clientY); return; }
      slD.moved = true;
      const [lo, hi] = axLims(i), k = (hi - lo) / Math.max(80, slD.w - 28);
      slD.v = Math.min(hi, Math.max(lo, slD.v + dx * k * slD.rate));
      M.axisSet(i, slD.v); rng.value = String(axVal(i)); syncNow(); bubble(e.clientX, e.clientY);
    };
    const up = e => {
      if (!slD || slD.id !== e.pointerId) return;
      if (slD.moved) M.axisEnd(i);
      row.classList.remove('drag'); slD = null; slDrag = false; $('mBubble').hidden = true; sync();
    };
    trk.addEventListener('pointermove', mv); trk.addEventListener('pointerup', up); trk.addEventListener('pointercancel', up); trk.addEventListener('lostpointercapture', up);
    box.appendChild(row);
  });
}
function bubble(x, y) {
  if (!slD) return; const b = $('mBubble'), i = slD.i, z = SCRUB.find(z => z[1] === slD.rate);
  b.querySelector('b').textContent = 'XYZ'[i]; b.className = 'm-ui ax-' + 'xyz'[i] + (slD.rate < 1 ? ' fine' : '');
  b.querySelector('span').textContent = slD.row.querySelector('.m-sl-t span').textContent;
  b.querySelector('output').textContent = fmt(axVal(i)) + '°';
  b.querySelector('small').textContent = z[2] || '↑ 手指上移更细';
  b.hidden = false;
  const bw = b.offsetWidth || 180, left = Math.min(innerWidth - bw / 2 - 6, Math.max(bw / 2 + 6, x));
  b.style.left = left + 'px'; b.style.top = Math.max(8, Math.min(y, slD.top) - 22) + 'px';
}
function syncSl() {
  if (M.selected !== builtFor || $('mSl').children.length !== deskRows().length) buildSl();
  const ms = [...$('mSl').children], sn = M.snapDeg;
  deskRows().forEach((d, i) => {
    const m = ms[i]; if (!m) return; const rng = m.querySelector('input[type=range]'), val = m.querySelector('.m-val input'), [lo, hi] = axLims(i), v = axVal(i);
    rng.min = lo; rng.max = hi; rng.step = sn || 0.1; rng.value = String(v);
    if (document.activeElement !== val) val.value = fmt(v);
  });
}
function syncMap() {
  for (const box of [$('mMap'), $('mMap2'), $('mMap3')]) for (const b of box.querySelectorAll('.jp')) { const o = M.J[b.dataset.id]?.btn; if (!o) continue; b.className = o.className; b.classList.toggle('sel', b.dataset.id === MOB.sel); }
  $('mJpSel').textContent = MOB.sel ? '当前：' + M.J[MOB.sel].name : '未选中';
}
let syncQ = 0;
function sync() { if (syncQ) return; syncQ = requestAnimationFrame(() => { syncQ = 0; syncNow(); }); }
function syncNow() {
  if (!MOB.on || !M) return;
  const sel = MOB.sel, ik = M.tool === 'ik';
  app.classList.toggle('m-has-sel', !!sel);
  $('mSelName').textContent = sel ? M.J[sel].name : (ik ? '拖手脚' : '未选中');
  $('mSelHint').textContent = ik ? '按住手/脚（或它下方一点）拖，拖点在手指上方' : sel ? (M.invOn ? `拖画面 = 转${M.sideNames(sel)[1]}（黄色部分）` : '拖画面任意处 = 转它') : '点身体选部位 · 拖 = 转视角 · 双指 = 缩放';
  const side = $('mSide'); side.hidden = !sel || ik;
  if (sel) { const [a, b] = M.sideNames(sel); side.children[0].textContent = '转' + a; side.children[1].textContent = '转' + b; side.children[0].classList.toggle('on', !M.invOn); side.children[1].classList.toggle('on', M.invOn); side.classList.toggle('inv', M.invOn); }
  $('mEmpty').hidden = !!sel; $('mSl').hidden = !sel; $('mActs').hidden = !sel; $('mMapBox').hidden = !sel;
  if (sel) { syncSl(); $('mOther').disabled = $('copySide').hidden; }
  $('mPin').value = $('pinSel').value; $('mLimit').checked = $('limitToggle').checked;
  document.querySelectorAll('#mMode [data-mm]').forEach(b => b.classList.toggle('on', b.dataset.mm === (ik ? 'ik' : 'rotate')));
  $('mFine').hidden = !sel && !ik; $('mFine').classList.toggle('on', MOB.fine || MOB.fineLatch); $('mFine').classList.toggle('latch', MOB.fineLatch);
  syncMap();
}

/* ---------- 选中 ---------- */
const selMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: .34, depthTest: false }));
selMesh.renderOrder = 998; selMesh.visible = false;
function selectM(id, { buzz = true } = {}) {
  if (id !== MOB.sel) $('mBody').scrollTop = 0;
  MOB.sel = id; M.select(id);
  if (buzz) try { navigator.vibrate?.(12); } catch (e) { }
  sync();
}
function deselect() { MOB.sel = null; M.unmark(); selMesh.visible = false; sync(); }

/* ---------- 投影工具 ---------- */
function rect() { return M.cvs.getBoundingClientRect(); }
function toPx(v) { const r = rect(), p = v.clone().project(M.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height, p.z]; }
function camAxes() { const m = M.camera.matrixWorld.elements; return { right: new V3(m[0], m[1], m[2]).normalize(), up: new V3(m[4], m[5], m[6]).normalize(), back: new V3(m[8], m[9], m[10]).normalize() }; }
function pxPerM(at) { const a = toPx(at), b = toPx(at.clone().add(camAxes().right.multiplyScalar(0.1))); return Math.hypot(b[0] - a[0], b[1] - a[1]) * 10; }
function distSeg2(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }

// 点选：先精确拾取（GPU），点不中再用加粗的胶囊（每段身体的命中半径 + 16 px）
function pickAt(x, y) {
  const g = M.gpuPick(x, y); if (g) return g;
  M.bones.pelvis.updateWorldMatrix(true, true);
  const cand = []; const cp = M.camera.getWorldPosition(new V3());
  for (const j of M.JOINTS) {
    const [a, b] = M.segOf(j.id), pa = toPx(a), pb = toPx(b), mid = a.clone().lerp(b, .5);
    const rpx = RAD[j.id] * pxPerM(mid) + 16, d = distSeg2([x, y], pa, pb);
    if (d < rpx) cand.push({ id: j.id, s: d / rpx, z: cp.distanceTo(mid) });
  }
  if (!cand.length) return null;
  const z0 = Math.min(...cand.map(c => c.z)); let best = null, bs = 1e9;
  for (const c of cand) { const s = c.s + (c.z - z0) * 0.8; if (s < bs) { bs = s; best = c.id; } }
  return best;
}

/* ---------- 转关节（屏幕空间，相对关节） ----------
 * 单指：垂直于肢体（画面上）的分量 = 在画面平面里摆（末端跟着手指走）；顺着肢体的分量 = 往屏幕里压（往外推）/ 朝你抬（往回拉）。
 * 双指拧：绕肢体自身的轴转。限位、固定支撑点、转上身/转下身都走原来的解算。 */
let rot = null;
function rotSeg() {
  const id = MOB.sel; M.bones.pelvis.updateWorldMatrix(true, true);
  if (M.invOn) {
    const piv = M.wp(M.invKey(id)), ms = [...M.movingSet(id)], c = new V3(); for (const k of ms) c.add(M.segOf(k)[1]); c.multiplyScalar(1 / ms.length);
    return [piv, c.distanceTo(piv) < 0.03 ? piv.clone().add(new V3(0, -0.3, 0)) : c];
  }
  return M.segOf(id);
}
function rotBegin() {
  M.pause(); M.beginEdit();
  rot = { inv: M.invOn, D: new THREE.Quaternion() };
  if (rot.inv) M.invDragBegin();
  M.tintFlash();
}
function rotApply(dq) {
  const id = MOB.sel;
  if (rot.inv) { rot.D.premultiply(dq); M.invApply(rot.D); }
  else { M.setWorldQ(id, dq.multiply(M.wq(id))); M.applyLimit(id); M.pinFix(); }
  M.refreshUI(true); M.tintFlash();
}
function rotDrag(dx, dy) {
  const sens = (MOB.fine || MOB.fineLatch) ? FINE : 1;
  const [piv, tip] = rotSeg(), A = camAxes(), pp = toPx(piv), pt = toPx(tip);
  let sx = pt[0] - pp[0], sy = pt[1] - pp[1], L = Math.hypot(sx, sy);
  const Lfull = piv.distanceTo(tip) * pxPerM(piv);
  if (L < 2) { sx = 0; sy = 1; L = 1; }
  const ux = sx / L, uy = sy / L, Leff = Math.max(L, 0.35 * Lfull, 70);
  const th = (dx * uy - dy * ux) / Leff * sens, ph = (dx * ux + dy * uy) / Leff * sens;
  const sIn = A.right.clone().multiplyScalar(ux).addScaledVector(A.up, -uy).normalize();
  const a2 = new V3().crossVectors(A.back, sIn).normalize();
  const dq = new THREE.Quaternion().setFromAxisAngle(A.back, th).multiply(new THREE.Quaternion().setFromAxisAngle(a2, ph));
  rotApply(dq);
}
function rotTwist(da) {
  const sens = (MOB.fine || MOB.fineLatch) ? FINE : 1;
  const [piv, tip] = rotSeg(); let ax = tip.clone().sub(piv); if (ax.lengthSq() < 1e-8) ax = camAxes().back; ax.normalize();
  // 画面 y 向下：手指顺时针拧（da>0）= 朝向观看者的轴看是顺时针 → 绕「朝你」的轴负方向
  const towards = ax.dot(camAxes().back) >= 0 ? 1 : -1;
  rotApply(new THREE.Quaternion().setFromAxisAngle(ax, -da * sens * towards));
}
function rotEnd() { if (!rot) return; if (rot.inv) M.invEnd(); rot = null; M.endEdit(); sync(); }

/* ---------- 视角：单指转、双指缩放/平移 ---------- */
function orbitBy(dx, dy) {
  const cam = M.camera, t = M.orbit.target, off = cam.position.clone().sub(t), sp = new THREE.Spherical().setFromVector3(off);
  sp.theta -= dx * ORBIT_K; sp.phi = Math.max(0.05, Math.min(Math.PI - 0.05, sp.phi - dy * ORBIT_K));
  off.setFromSpherical(sp); cam.position.copy(t).add(off); cam.lookAt(t); M.orbit.update();
  clearViewOn();
}
function zoomBy(s) {   // s>1 放大
  const cam = M.camera, t = M.orbit.target;
  if (cam.isOrthographicCamera) { cam.zoom = Math.max(0.2, Math.min(8, cam.zoom * s)); cam.updateProjectionMatrix(); }
  else { const off = cam.position.clone().sub(t), d = Math.max(0.4, Math.min(12, off.length() / s)); cam.position.copy(t).add(off.setLength(d)); }
  M.orbit.update(); clearViewOn();
}
function panBy(dx, dy) {
  const cam = M.camera, t = M.orbit.target, A = camAxes(), h = rect().height;
  const wpp = cam.isOrthographicCamera ? (cam.top - cam.bottom) / cam.zoom / h : 2 * cam.position.distanceTo(t) * Math.tan(cam.fov * Math.PI / 360) / h;
  const mv = A.right.multiplyScalar(-dx * wpp).addScaledVector(A.up, dy * wpp);
  t.add(mv); cam.position.add(mv); M.orbit.update(); clearViewOn();
}
function clearViewOn() { document.querySelectorAll('#mViews [data-mv]').forEach(b => b.classList.remove('on')); }

/* ---------- 拖手脚（拖点在手指上方 IK_OFF px，带放大镜） ---------- */
let ik = null;
function ikEnds() { M.bones.pelvis.updateWorldMatrix(true, true); return Object.keys(M.IKCH).map(e => ({ e, p: toPx(M.wp(e)) })); }
function ikHit(x, y) {
  const ends = ikEnds(); let best = null, bd = 1e9;
  for (const c of ends) { const d = Math.hypot(c.p[0] - x, c.p[1] - (y - IK_OFF)); if (d < 60 && d < bd) { bd = d; best = c; } }
  if (best) return best;
  for (const c of ends) { const d = Math.hypot(c.p[0] - x, c.p[1] - y); if (d < 52 && d < bd) { bd = d; best = c; } }
  return best;
}
function ikBegin(hit, x, y) {
  M.pause(); M.setIkEnd(hit.e); MOB.sel = hit.e; M.beginEdit(); M.ikBegin();
  ik = { e: hit.e, g0: [hit.p[0] - x, hit.p[1] - y], x0: x, y0: y, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camAxes().back, M.wp(hit.e)) };
  try { navigator.vibrate?.(10); } catch (e) { }
  ikMove(x, y);
}
function ikCursor(x, y) { const tr = Math.min(1, Math.hypot(x - ik.x0, y - ik.y0) / 48), gx = ik.g0[0] * (1 - tr), gy = ik.g0[1] + (-IK_OFF - ik.g0[1]) * tr; return [x + gx, y + gy]; }
const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
function ikMove(x, y) {
  const [cx, cy] = ikCursor(x, y); ik.cur = [cx, cy];
  const r = rect(); _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); _ray.setFromCamera(_ndc, M.camera);
  const T = new V3(); if (!_ray.ray.intersectPlane(ik.plane, T)) return;
  M.ikTarget.position.copy(T); M.solveIK(ik.e, T); M.refreshUI(true);
  const sr = $('stage').getBoundingClientRect(), cur = $('mCursor'); cur.hidden = false; cur.style.transform = `translate(${cx - sr.left}px,${cy - sr.top}px)`;
  const lp = $('mLoupe'); lp.hidden = false; lp.classList.toggle('right', cx - sr.left < 170 && cy - sr.top < 230);
}
function ikEnd() { if (!ik) return; ik = null; $('mCursor').hidden = true; $('mLoupe').hidden = true; M.endEdit(); sync(); }
function drawLoupe() {
  if (!ik?.cur) return; const c = $('mLoupe').querySelector('canvas'), g = c.getContext('2d'), src = M.renderer.domElement, r = rect();
  const k = src.width / r.width, half = 34 * k, sx = (ik.cur[0] - r.left) * k - half, sy = (ik.cur[1] - r.top) * k - half;
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--vp-1') || '#faf6ef'; g.fillRect(0, 0, c.width, c.height);
  try { g.drawImage(src, sx, sy, half * 2, half * 2, 0, 0, c.width, c.height); } catch (e) { }
}

/* ---------- 触摸手势 ---------- */
const ptrs = new Map(); let G = null;
const two = () => { const [a, b] = [...ptrs.values()]; return { a: Math.atan2(b.y - a.y, b.x - a.x), d: Math.hypot(b.x - a.x, b.y - a.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; };
function gestureLabel(t) { const g = $('mGest'); if (!t) { g.hidden = true; return; } g.textContent = t; g.hidden = false; }
function passThrough() { return M.tool === 'note' || M.tool === 'arrow'; }
function onDown(e) {
  if (!MOB.on || e.target !== M.cvs || !MOB.ready || passThrough()) return;
  e.stopPropagation(); e.preventDefault(); try { M.cvs.setPointerCapture(e.pointerId); } catch (_) { }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY });
  if (ptrs.size === 1) {
    G = { k: 'pend', t0: e.timeStamp, x0: e.clientX, y0: e.clientY };
    if (M.tool === 'ik') { const h = ikHit(e.clientX, e.clientY); if (h) G.ikHit = h; }
  } else if (ptrs.size === 2) {
    if (G?.k === 'rot') rotEnd(); if (G?.k === 'ik') ikEnd();
    const t = two(); G = { k: 'two', a0: t.a, d0: t.d, c0: [t.cx, t.cy], last: t };
  } else G = { k: 'done' };
}
function onMove(e) {
  if (!ptrs.has(e.pointerId)) return; e.stopPropagation(); e.preventDefault();
  const p = ptrs.get(e.pointerId); p.lx = p.x; p.ly = p.y; p.x = e.clientX; p.y = e.clientY;
  if (!G) return;
  if (ptrs.size === 1) {
    const dx = p.x - p.lx, dy = p.y - p.ly;
    if (G.k === 'pend') {
      if (Math.hypot(p.x - G.x0, p.y - G.y0) < TAP_PX && !G.ikHit) return;
      if (G.ikHit) { G.k = 'ik'; ikBegin(G.ikHit, p.x, p.y); return; }
      if (MOB.sel && M.tool !== 'ik') { G.k = 'rot'; rotBegin(); gestureLabel(`转${M.J[MOB.sel].name}${(MOB.fine || MOB.fineLatch) ? ' · 细' : ''}`); rotDrag(p.x - G.x0, p.y - G.y0); return; }
      G.k = 'orbit'; orbitBy(p.x - G.x0, p.y - G.y0); return;
    }
    if (G.k === 'rot') rotDrag(dx, dy); else if (G.k === 'orbit') orbitBy(dx, dy); else if (G.k === 'ik') ikMove(p.x, p.y);
  } else if (ptrs.size === 2 && (G.k === 'two' || G.k === 'twist' || G.k === 'cam')) {
    const t = two(), L = G.last; let da = t.a - L.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    if (G.k === 'two') {
      let ta = t.a - G.a0; if (ta > Math.PI) ta -= 2 * Math.PI; if (ta < -Math.PI) ta += 2 * Math.PI;
      if (MOB.sel && M.tool !== 'ik' && Math.abs(ta) > 0.12 && Math.abs(Math.log(t.d / G.d0)) < 0.12) { G.k = 'twist'; rotBegin(); gestureLabel(`拧${M.J[MOB.sel].name}（绕自身转）`); rotTwist(ta); G.last = t; return; }
      if (!MOB.sel || M.tool === 'ik' || Math.abs(Math.log(t.d / G.d0)) > 0.06 || Math.hypot(t.cx - G.c0[0], t.cy - G.c0[1]) > 16) { G.k = 'cam'; gestureLabel(''); }
      else return;
    }
    if (G.k === 'twist') rotTwist(da);
    else { zoomBy(t.d / L.d); panBy(t.cx - L.cx, t.cy - L.cy); }
    G.last = t;
  }
}
function onUp(e, cancel) {
  if (!ptrs.has(e.pointerId)) return; e.stopPropagation(); e.preventDefault();
  const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!G) return;
  if (G.k === 'pend' && !ptrs.size) { if (!cancel && Math.hypot(p.x - G.x0, p.y - G.y0) < TAP_PX) tap(p.x, p.y); G = null; return; }
  if (G.k === 'rot' || G.k === 'twist') { rotEnd(); gestureLabel(''); G = ptrs.size ? { k: 'done' } : null; return; }
  if (G.k === 'ik') { ikEnd(); G = ptrs.size ? { k: 'done' } : null; return; }
  if (!ptrs.size) { G = null; gestureLabel(''); } else G = { k: 'done' };
}
function tap(x, y) {
  if (M.tool === 'ik') { const h = ikHit(x, y); if (h) { M.setIkEnd(h.e); selectM(h.e); return; } }
  const id = pickAt(x, y);
  if (id) selectM(id); else if (MOB.sel) deselect();
}

/* ---------- 每帧：选中高亮、放大镜 ---------- */
function frame() {
  if (MOB.sel && M.bones[MOB.sel] && !M.invOn) {
    const [a, b] = M.segOf(MOB.sel), d = b.clone().sub(a), L = Math.max(d.length(), .05), r = RAD[MOB.sel] * 0.9;
    selMesh.position.copy(a).addScaledVector(d, .5); selMesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); selMesh.scale.set(r, L, r); selMesh.visible = true;
  } else selMesh.visible = false;
  if (ik) drawLoupe();
}

/* ---------- v4r6 关节快捷选择浮层 ---------- */
// 尺寸按画面可用空间算：优先放在按钮上方；画面太矮（横屏）就放到按钮左边。节点命中框 44 px，点哪个按最近的节点中心算。
function layoutJointPop() {
  const pop = $('mJointPop'), S = $('stage').getBoundingClientRect(), AR = 236 / 272, HEAD = 40, PAD = 20, FAB = 52, M8 = 8, TOP = 66;   // TOP：顶上「正/侧/俯」条让出来
  const fit = (aw, ah) => Math.floor(Math.max(0, Math.min(320, aw - PAD, (ah - HEAD - PAD) / AR)));
  const wA = fit(S.width - 2 * M8, S.height - (M8 + FAB + M8) - TOP), wB = fit(S.width - (M8 + FAB + M8) - M8, S.height - 2 * M8);
  const side = wA < 250 && wB > wA;
  pop.classList.toggle('side', side);
  // 竖向放开到 1.15 倍（脊柱一串点、骨盆与髋之间更好点），不超过可用高度
  const w = side ? wB : wA, ah = side ? S.height - 2 * M8 : S.height - (M8 + FAB + M8) - TOP, bm = $('mMap3').querySelector('.bm');
  bm.style.width = w + 'px'; bm.style.height = Math.floor(Math.max(w * AR, Math.min(w * AR * 1.15, ah - HEAD - PAD))) + 'px';
}
function jointPop(open) {
  const pop = $('mJointPop'), fab = $('mJointFab');
  if (open) { closeSheets(); layoutJointPop(); syncMap(); }
  pop.hidden = !open; fab.classList.toggle('on', !!open); fab.setAttribute('aria-expanded', open ? 'true' : 'false');
}

/* ---------- 副页 ---------- */
function closeSheets() { app.classList.remove('m-lib', 'm-panel'); $('mMenu').hidden = true; $('mShare').hidden = true; }
function openSheet(k) {
  closeSheets(); if (!$('mJointPop').hidden) jointPop(false);
  if (k === 'lib') app.classList.add('m-lib');
  else if (k === 'anno' || k === 'asset') { app.classList.add('m-panel'); PS.showTab(k); $('mPanelTitle').textContent = k === 'anno' ? '标注' : '名称 · 标签 · 备注'; }
  else if (k === 'menu') $('mMenu').hidden = false;
  else if (k === 'share') { $('mShare').hidden = false; $('mShOut').value = M.exportCode(); }
}
async function copyCode() {
  const code = M.exportCode(); $('mShOut').value = code;
  try { await navigator.clipboard.writeText(code); M.toast(`分享码已复制（${code.length} 个字符），到电脑上粘贴即可`); return true; }
  catch (e) { openSheet('share'); const t = $('mShOut'); t.focus(); t.select(); try { if (document.execCommand('copy')) { M.toast('分享码已复制'); return true; } } catch (_) { } M.toast('请在框里长按「全选 → 拷贝」'); return false; }
}
async function loadText(text) {
  text = (text || '').trim(); if (!text) { M.toast('没有内容'); return false; }
  try {
    const r = await M.loadCode(text);
    if (r.kind === 'asset') { PS.lib?.adoptImported(r.meta); M.toast(`已载入「${r.meta.name || '未命名'}」，点保存即可存进姿势库`); }
    else if (r.kind === 'project') M.toast(r.msg); else M.toast('姿势已载入');
    closeSheets(); deselect(); return true;
  } catch (e) { M.toast('载入失败：' + (e.message || e)); return false; }
}
async function pasteCode() {
  try { const t = await navigator.clipboard.readText(); if (t && /PS[AK]?1\.|#p=/.test(t)) return loadText(t); if (t) $('mShIn').value = t; } catch (e) { }
  openSheet('share'); $('mShIn').focus(); M.toast('剪贴板读不到：请把分享码粘贴到框里，再点「载入」'); return false;
}
function mobileHelp() {
  const d = document.createElement('div'); d.className = 'help m-help';
  d.innerHTML = `<ul>
<li><b>选部位</b>：点身体任意一段（前臂、大腿、躯干…，命中范围比看到的粗），或点抽屉里的小人图；也可以点画面右下角的<b>小人按钮</b>，弹出关节图点一下就选中。选中会变橙色并轻震。</li>
<li><b>转它</b>：选中后，单指在画面<b>任何地方</b>拖——末端跟着手指在画面里摆；顺着肢体往外推 = 往屏幕里压，往回拉 = 朝你抬。</li>
<li><b>自转</b>：两根手指像拧瓶盖一样拧 = 绕肢体自身转（前臂旋前/旋后等）。</li>
<li><b>细调</b>：按住右下角「细」再拖，灵敏度变 1/4；轻点一下「细」锁定，再点解锁。抽屉里 X/Y/Z 滑条做最后微调：按住滑条横拖，手指往上移开越远越细（×1/4、×1/10），手指上方放大显示数值；也可以点数值直接输入。</li>
<li><b>转上身 / 转下身</b>：抽屉顶上的开关，和电脑版一样（黄色 = 会动的一侧）。</li>
<li><b>拖手脚</b>：画面左下切到「拖手脚」，按住手/脚下方一点拖；真正的拖点在手指上方约 2 cm（十字），左上角放大镜看手指下面。</li>
<li><b>看</b>：点空白处取消选中；没选中时单指拖 = 转视角，双指捏 = 缩放，双指一起移 = 平移；顶上 正/侧/俯/3/4 一键视角。</li>
<li><b>存、传</b>：顶栏「保存」存进姿势库；分享码按钮复制/粘贴，手机和电脑之间互传。</li></ul>`;
  M.dialog({ title: '手机操作', body: d, buttons: [{ label: '好', primary: true }] });
}

/* ---------- 开关 ---------- */
function apply(on) {
  root.classList.toggle('m-on', on);
  if (!M) return;
  if (on === MOB.on) { sync(); return; }
  MOB.on = on; M.MOBH.on = on; M.gizmo.enabled = !on;
  ptrs.clear(); G = null; rot = null; ik = null;
  if (on) { MOB.sel = null; M.unmark(); if (M.tool !== 'rotate' && M.tool !== 'ik') M.setTool('rotate'); closeSheets(); sync(); setTimeout(refit, 60); }
  else {
    closeSheets(); if ($('mJointPop')) jointPop(false); selMesh.visible = false; $('mCursor').hidden = true; $('mLoupe').hidden = true; if ($('mBubble')) $('mBubble').hidden = true;
    const s = M.selected; if (s) for (const j of M.JOINTS) j.marker.material = j.id === s ? M.markerSelMat : M.markerMat;
    M.gizmo.getHelper().visible = !!M.gizmo.object;
  }
  setTimeout(() => dispatchEvent(new Event('resize')), 0);
}
window.__psMobile = {
  get on() { return MOB.on; }, set(v) { LS.set('ps4-mobile', v ? '1' : '0'); apply(!!v); if (M) M.toast(v ? '已切到手机操作模式' : '已切到电脑版界面'); }, auto() { LS.set('ps4-mobile', null); apply(want()); },
  state: () => ({ on: MOB.on, sel: MOB.sel, fine: MOB.fine || MOB.fineLatch, gesture: G?.k || null, tool: M?.tool, drawer: MOB.drawer }),
  pickAt: (x, y) => pickAt(x, y), select: id => selectM(id, { buzz: false }), deselect, setFine: v => { MOB.fineLatch = !!v; sync(); }, copyCode, loadText, openSheet, closeSheets, IK_OFF,
  ikCursor: () => ik?.cur || null,
  jointPop: v => jointPop(!!v), get jointPopOpen() { return !!$('mJointPop') && !$('mJointPop').hidden; },
};

/* ---------- 启动 ---------- */
apply(want());
let rz = 0, lastOri = null; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (forced() == null) apply(autoWant()); const o = innerWidth > innerHeight; if (MOB.on && M && lastOri !== null && o !== lastOri) refit(); lastOri = o; if (MOB.on && M && $('mJointPop') && !$('mJointPop').hidden) layoutJointPop(); }, 200); });
function refit() { if (!MOB.on || !M || !M.bones.pelvis) return; dispatchEvent(new Event('resize')); requestAnimationFrame(() => { M.fitCurrent(); }); }
// iOS：禁止双指缩放整页、双击缩放
document.addEventListener('gesturestart', e => { if (MOB.on) e.preventDefault(); });
document.addEventListener('touchmove', e => { if (MOB.on && e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0; document.addEventListener('touchend', e => { if (!MOB.on) return; const n = Date.now(); if (n - lastTouchEnd < 320 && !e.target.closest('input,textarea,select')) e.preventDefault(); lastTouchEnd = n; }, { passive: false });

(function wait() {
  const S = window.__poseStudio; if (!S?.ready || !S.mob) { setTimeout(wait, 80); return; }
  M = S.mob; PS = S.PS; buildDom(); wire(); MOB.ready = true;
  { const bb = $('bodyBtn'), it = $('mBodyItem'); if (bb && it && !bb.hidden) { it.hidden = false; $('mBodyName').textContent = '人体' + $('bodyName').textContent; } }   // model-joint-r1：人体模型切换（同电脑端按钮）
  M.helpers.add(selMesh); M.MOBH.frame = frame;
  const on = want(); MOB.on = !on; apply(on);
  // 手机上第一次打开：电脑版「新版说明」（讲快捷键）换成手机手势说明
  if (on && !$('modal').hidden && /新版说明/.test($('modalTitle').textContent)) { M.closeModal(true); mobileHelp(); }
})();

function wire() {
  const stage = $('stage');
  stage.addEventListener('pointerdown', onDown, true);
  stage.addEventListener('pointermove', e => { if (MOB.on && e.target === M.cvs && ptrs.size) onMove(e); }, true);
  stage.addEventListener('pointerup', e => { if (MOB.on) onUp(e); }, true);
  stage.addEventListener('pointercancel', e => { if (MOB.on) onUp(e, true); }, true);
  stage.addEventListener('pointerleave', e => { if (MOB.on && e.target === M.cvs && ptrs.size) e.stopPropagation(); }, true);
  // 顶栏
  mirrorAttr($('undo'), $('mUndo'), 'disabled'); mirrorAttr($('redo'), $('mRedo'), 'disabled');
  mirrorAttr($('docName'), $('mDocName'), 'text'); mirrorAttr($('docDirty'), $('mDirty'), 'hidden');
  $('mUndo').onclick = () => { $('undo').click(); deselectIfGone(); }; $('mRedo').onclick = () => { $('redo').click(); deselectIfGone(); };
  $('mSave').onclick = () => $('saveBtn').click();
  $('mMenuBtn').onclick = () => openSheet('menu'); $('mShareBtn').onclick = () => openSheet('share'); $('mDoc').onclick = () => openSheet('asset');
  // 视角
  document.querySelectorAll('#mViews [data-mv]').forEach(b => b.onclick = () => { M.fitView(b.dataset.mv); clearViewOn(); b.classList.add('on'); });
  $('mFit').onclick = () => M.fitCurrent();
  // 模式
  document.querySelectorAll('#mMode [data-mm]').forEach(b => b.onclick = () => {
    if (b.dataset.mm === 'ik') { M.setTool('ik'); MOB.sel = M.selected; M.toast('拖手脚：按住手/脚下方一点拖，十字是真正的拖点'); }
    else { M.setTool('rotate'); if (MOB.sel) M.select(MOB.sel); }
    sync();
  });
  // 细
  const fine = $('mFine'); let fT = 0, fUsed = false;
  fine.addEventListener('pointerdown', e => { e.preventDefault(); fT = performance.now(); fUsed = !!G; MOB.fine = true; sync(); if (G?.k === 'rot') gestureLabel(`转${M.J[MOB.sel].name} · 细`); });
  const fineUp = () => { if (!MOB.fine) return; MOB.fine = false; if (performance.now() - fT < 260 && !fUsed && !G) MOB.fineLatch = !MOB.fineLatch; sync(); };
  fine.addEventListener('pointerup', fineUp); fine.addEventListener('pointercancel', fineUp); fine.addEventListener('pointerleave', fineUp);
  fine.addEventListener('contextmenu', e => e.preventDefault());
  // 抽屉
  $('mSide').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { document.querySelector(`#sideTg [data-side=${b.dataset.s}]`).click(); sync(); });
  const setDrawer = v => { MOB.drawer = v; app.classList.toggle('m-collapsed', !v); setTimeout(() => dispatchEvent(new Event('resize')), 0); setTimeout(refit, 240); };   // 抽屉开合后画面高度变了：保持视角方向，重新取景
  $('mCollapse').onclick = () => setDrawer(!MOB.drawer);
  const h = $('mHandle'); let hy = null;
  h.addEventListener('pointerdown', e => { hy = e.clientY; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointerup', e => { if (hy == null) return; const d = e.clientY - hy; hy = null; if (d > 24) setDrawer(false); else if (d < -24) setDrawer(true); else setDrawer(!MOB.drawer); });
  h.addEventListener('pointercancel', () => { hy = null; });
  $('mReset').onclick = () => $('resetOne').click(); $('mOther').onclick = () => $('copySide').click(); $('mGround').onclick = () => $('groundBtn').click();
  $('mMirror').onclick = () => M.dialog({ title: '镜像', desc: '整个姿势的左右两侧。', buttons: [{ label: '左 → 右', fn: () => $('mirrorLR').click() }, { label: '右 → 左', fn: () => $('mirrorRL').click() }, { label: '左右互换', primary: true, fn: () => $('mirrorAll').click() }] });
  $('mPin').onchange = e => { $('pinSel').value = e.target.value; $('pinSel').dispatchEvent(new Event('change')); };
  $('mLimit').onchange = e => { $('limitToggle').checked = e.target.checked; $('limitToggle').dispatchEvent(new Event('change')); };
  $('mCopyCode').onclick = copyCode; $('mPasteCode').onclick = pasteCode;
  // 小人图（复制电脑版人体图）
  // 点小人图：取离手指最近的关节点（30 px 内），点不准也能选中
  // v4r6：同一个小人图组件挂三处——抽屉未选中时、抽屉「选部位」、右下角快捷浮层（浮层点中后自动收起）
  for (const [id, R, after] of [['mMap', 30], ['mMap2', 30], ['mMap3', 34, () => jointPop(false)]]) {
    const bm = document.querySelector('#jointList .bm').cloneNode(true); bm.querySelectorAll('.jp').forEach(b => { b.removeAttribute('title'); b.tabIndex = -1; });
    // 按下点的坐标为准（Chrome 安卓会把 click 的坐标「触摸校正」到别处）
    let pd = null; bm.addEventListener('pointerdown', e => { pd = [e.clientX, e.clientY, performance.now()]; });
    bm.addEventListener('click', e => { const [px, py] = pd && performance.now() - pd[2] < 1500 && Math.hypot(pd[0] - e.clientX, pd[1] - e.clientY) < 40 ? pd : [e.clientX, e.clientY]; pd = null;
      let best = null, bd = R; for (const b of bm.querySelectorAll('.jp')) { const r = b.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - px, r.top + r.height / 2 - py); if (d < bd) { bd = d; best = b; } } if (best) { if (M.tool === 'ik') M.setTool('rotate'); selectM(best.dataset.id); after?.(); } });
    $(id).appendChild(bm);
  }
  // 快捷浮层：点按钮开/关；点浮层外任意处只收起（这一下不传给画面/抽屉）；Esc 收起
  $('mJointFab').onclick = () => jointPop($('mJointPop').hidden);
  // 被吞掉的那一下按下，随后的 click 也吞掉（不按时间算：慢机器上 click 可能晚到很久）；下一次按下时清掉
  let swallow = false;
  document.addEventListener('pointerdown', e => {
    swallow = false;
    if (!MOB.on || $('mJointPop').hidden) return;
    if (e.target.closest('#mJointPop, #mJointFab')) return;
    e.stopPropagation(); e.preventDefault(); jointPop(false); swallow = true;
  }, true);
  document.addEventListener('click', e => { if (swallow && !e.target.closest('#mJointPop, #mJointFab')) { e.stopPropagation(); e.preventDefault(); } swallow = false; }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && MOB.on && !$('mJointPop').hidden) jointPop(false); });
  // 副页
  document.querySelectorAll('.m-close').forEach(b => b.onclick = closeSheets);
  $('mMenu').querySelectorAll('[data-mm2]').forEach(b => b.onclick = () => {
    const k = b.dataset.mm2;
    if (['lib', 'anno', 'asset', 'share'].includes(k)) openSheet(k);
    else if (k === 'png' || k === 'pngbg' || k === 'hark') { closeSheets(); M.doExport(k); }
    else if (k === 'theme') { $('themeBtn').click(); }
    else if (k === 'body') { closeSheets(); $('bodyBtn').click(); }
    else if (k === 'help') { closeSheets(); mobileHelp(); }
    else if (k === 'desktop') { closeSheets(); window.__psMobile.set(false); }
  });
  const nl = $('mNewList'); for (const b of $('newMenu').querySelectorAll('button')) { const c = b.cloneNode(true); c.onclick = () => { closeSheets(); b.click(); }; nl.appendChild(c); }
  for (const id of ['addNoteBtn', 'addArrowBtn']) $(id).addEventListener('click', () => { if (MOB.on) { closeSheets(); deselect(); } });   // 加标注：收起副页，点身上（触摸直接交给原来的标注逻辑）
  $('mShCopy').onclick = copyCode; $('mShPaste').onclick = pasteCode; $('mShLoad').onclick = () => loadText($('mShIn').value);
  $('mShOut').addEventListener('focus', e => setTimeout(() => e.target.select(), 0));
  // 姿势库：点卡片打开后回到画面
  $('libGrid').addEventListener('click', e => { if (MOB.on && e.target.closest('.card') && !e.target.closest('.more, .cardmenu') && !document.getElementById('lib').classList.contains('trash')) setTimeout(() => { if ($('modal').hidden) { closeSheets(); deselect(); } }, 60); });
  PS.on('change', sync); PS.on('base', () => { deselect(); });
  new MutationObserver(sync).observe($('pinSel'), { attributes: true }); $('limitToggle').addEventListener('change', sync);
  new MutationObserver(() => { $('mMenu').querySelector('[data-mm2=theme] b').textContent = root.dataset.theme === 'dark' ? '切到浅色界面' : '切到深色界面'; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  $('mMenu').querySelector('[data-mm2=theme] b').textContent = root.dataset.theme === 'dark' ? '切到浅色界面' : '切到深色界面';
}
function deselectIfGone() { /* 撤销后保持选中（部位还在），只刷新 */ sync(); }
