// v4r3 界面层：提示气泡、深色主题、右侧面板 / 专注模式开关。只管外框，不碰 3D。
import { localStorage } from './studio-state.js';
const $ = id => document.getElementById(id);
const app = $('app'), root = document.documentElement;
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
const kick = () => setTimeout(() => dispatchEvent(new Event('resize')), 0);

/* 主题 */
function setTheme(t, persist = true) {
  root.dataset.theme = t; if (persist) LS.set('ps4-theme', t);
  $('themeBtn').title = t === 'dark' ? '切换到浅色界面' : '切换到深色界面';
  dispatchEvent(new Event('ps-theme'));
}
$('themeBtn').onclick = () => { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); hideTip(); };
setTheme(root.dataset.theme === 'dark' ? 'dark' : 'light', false);

/* 右侧面板、专注模式 */
function setPanel(on, persist = true) { app.classList.toggle('panel-closed', !on); if (persist) LS.set('ps4-panel', on ? '1' : '0'); kick(); }
$('panelToggle').onclick = () => { if (app.classList.contains('focus')) setFocus(false); setPanel(app.classList.contains('panel-closed')); };
setPanel(LS.get('ps4-panel') !== '0', false);
function setFocus(on) { app.classList.toggle('focus', on); $('focusBtn').classList.toggle('on', on); kick(); }
$('focusBtn').onclick = () => { setFocus(!app.classList.contains('focus')); hideTip(); };
// 专注模式下点「姿势库」按钮：退出专注并打开库
$('libToggle').addEventListener('click', e => { if (app.classList.contains('focus')) { e.stopImmediatePropagation(); setFocus(false); app.classList.remove('lib-closed'); LS.set('ps4-lib', '1'); } }, true);
function syncBtns() { const f = app.classList.contains('focus'); $('libToggle').classList.toggle('on', !app.classList.contains('lib-closed') && !f); $('panelToggle').classList.toggle('on', !app.classList.contains('panel-closed') && !f); }
new MutationObserver(syncBtns).observe(app, { attributes: true, attributeFilter: ['class'] }); syncBtns();
// 画面不够宽时，「转上身/转下身」移到第二行，避免和视角条挤在一起
const stage = $('stage'); new ResizeObserver(() => stage.classList.toggle('cramped', stage.clientWidth < 790)).observe(stage);

/* 提示气泡：读元素的 title（读完先藏起来，避免和系统提示重复），加上 data-kbd 快捷键 */
const tip = $('tip'); let tipEl = null, tipT = 0;
const ZONES = '#top, #toolbar, #dispbar, #viewbar, #sideTg, .je-act, .lib-foot, #refPanel, #toolsSec .btn-grid, #tab-anno .btn-grid, #tab-asset .btn-grid, #jointList, .limbrow';
function hideTip() { clearTimeout(tipT); tip.classList.remove('show'); if (tipEl && tipEl.dataset.tip != null && !tipEl.title) tipEl.title = tipEl.dataset.tip; tipEl = null; }
function showTip(el) {
  const txt = el.dataset.tip, kbd = el.dataset.kbd; if (!txt && !kbd) return;
  tip.innerHTML = ''; const s = document.createElement('span'); s.textContent = txt || ''; tip.append(s);
  if (kbd) for (const k of kbd.split(' · ')) { const b = document.createElement('kbd'); b.textContent = k; tip.append(b); }
  const r = el.getBoundingClientRect(); tip.style.left = '0px'; tip.style.top = '0px'; tip.classList.add('show');
  const tw = tip.offsetWidth, th = tip.offsetHeight; let x, y;
  const vertRail = el.closest('#toolbar, #dispbar') && innerWidth > 760;
  if (vertRail) { const right = !!el.closest('#toolbar'); x = right ? r.right + 8 : r.left - tw - 8; y = r.top + r.height / 2 - th / 2; }
  else { x = r.left + r.width / 2 - tw / 2; y = r.bottom + 8; if (y + th > innerHeight - 4) y = r.top - th - 8; }
  tip.style.left = Math.max(6, Math.min(innerWidth - tw - 6, x)) + 'px'; tip.style.top = Math.max(6, y) + 'px';
}
addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const el = e.target.closest?.('[title],[data-tip]'); if (!el || !el.closest(ZONES)) { if (tipEl && !tipEl.contains(e.target)) hideTip(); return; }
  if (el === tipEl) return; hideTip();
  if (el.title) { el.dataset.tip = el.title; el.removeAttribute('title'); }
  tipEl = el; tipT = setTimeout(() => { if (tipEl === el && el.isConnected) showTip(el); }, el.closest('#toolbar, #dispbar, #jointList') ? 200 : 450);
});
addEventListener('pointerdown', hideTip, true); addEventListener('keydown', hideTip, true); addEventListener('scroll', hideTip, true); addEventListener('blur', hideTip);
// 有的按钮之后又被代码改了 title（例如备份状态），悬停时取最新的
new MutationObserver(ms => { for (const m of ms) { const el = m.target; if (el.title && el !== tipEl) { el.dataset.tip = el.title; } } }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['title'] });
