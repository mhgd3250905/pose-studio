// Pose Studio v4：姿势库（长期资产）、当前文档状态、工作草稿自动保存、备份。
// 资产记录：{ id, name, tags[], note, base, code(PS1), thumb, vthumb, ref?, created, updated, versions[{t, code, vthumb}], deleted? }
import { store, uid } from './store.js';
import { isNextStudio, localStorage } from './studio-state.js';

const $ = id => document.getElementById(id);
const ICO = n => `<svg class="i"><use href="#i-${n}"/></svg>`;   // v4r3 内联图标（index.html 里的 symbol）
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => { if (!t) return '—'; const d = new Date(t), p = n => String(n).padStart(2, '0'), now = new Date(); const day = d.toDateString() === now.toDateString() ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`; return `${day} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const fmtFull = t => t ? new Date(t).toLocaleString(document.documentElement.lang || 'zh-CN', { hour12: false }) : '—';
const parseTags = s => [...new Set(String(s || '').split(/[,，、;；\n]+/).map(x => x.trim()).filter(Boolean))];
const MAX_VERSIONS = 30;
const STATIC_ONLY = !!window.__STUDIO_ONLINE__?.staticOnly;
let englishLabel = label => label;
const useEnglish = () => STATIC_ONLY && document.documentElement.lang === 'en';
const copyName = name => name + (useEnglish() ? ' Copy' : ' 副本');
const supportedAsset = a => !STATIC_ONLY || ((!a.base || PS.STATIC_IDS.includes(a.base)) && PS.canRender(a.code));

let PS, assets = [], trashMode = false, tagFilter = '', lastList = [];
const doc = { id: null, name: '', tags: [], note: '', created: null, savedSig: null, savedMeta: null };
let dbOk = true;

const refSig = () => { const r = PS.ref; return r ? [r.src.length, r.src.slice(-24), r.op, r.s, r.x.toFixed(3), r.y.toFixed(3), r.flip ? 1 : 0, r.behind ? 1 : 0].join('|') : ''; };
const curSig = () => PS.sig() + '#' + refSig();
const metaSig = () => JSON.stringify([doc.name, doc.tags, doc.note]);
const isDirty = () => doc.savedSig !== curSig() || doc.savedMeta !== metaSig();
function markSaved() { doc.savedSig = curSig(); doc.savedMeta = metaSig(); updateDocUI(); }
export function meta() { return { name: doc.name, tags: doc.tags.slice(), note: doc.note, created: doc.created, updated: Date.now() }; }

/* ---------- 顶栏 + 资产页 ---------- */
function updateDocUI() {
  $('docName').textContent = doc.name || '未命名姿势';
  $('docName').classList.toggle('muted', !doc.name);
  const d = isDirty(); $('docDirty').hidden = !d;
  document.title = (d ? '● ' : '') + (doc.name || (document.documentElement.lang==='en' ? 'Untitled pose' : '未命名姿势')) + ' · Pose Studio';
  if (document.activeElement !== $('metaName')) $('metaName').value = doc.name;
  if (document.activeElement !== $('metaTags')) $('metaTags').value = doc.tags.join(', ');
  if (document.activeElement !== $('metaNote')) $('metaNote').value = doc.note;
  const a = doc.id && assets.find(x => x.id === doc.id);
  $('metaInfo').innerHTML = a ? `底版：${esc(PS.BASE_NAME[a.base] || a.base)} · 创建 ${fmtFull(a.created)} · 最后保存 ${fmtFull(a.updated)} · 共 ${(a.versions?.length || 0) + 1} 版${d ? ' · <b class="warn">有未保存改动</b>' : ''}` : `还没存进姿势库${d ? '（有改动）' : ''}。按 <kbd>Ctrl</kbd>+<kbd>S</kbd> 保存。`;
  renderVersions(a);
  document.querySelectorAll('#libGrid .card').forEach(c => c.classList.toggle('cur', c.dataset.id === doc.id));
}
let draftTimer = 0, restoringDraft = isNextStudio;
function onChange() {
  if (restoringDraft || (isNextStudio && PS.lookRestoring)) return;
  updateDocUI(); clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 700);
}
function saveDraft() {
  if (restoringDraft || (isNextStudio && PS.lookRestoring)) return;
  try { localStorage.setItem('ps4-draft', JSON.stringify({
    code: PS.exportCode(), base: PS.base, docId: doc.id,
    meta: { name: doc.name, tags: doc.tags, note: doc.note, created: doc.created },
    savedSig: doc.savedSig, savedMeta: doc.savedMeta, refSig: refSig(), t: Date.now(),
    ...(isNextStudio ? { dirty: isDirty() } : {}),
  })); } catch (e) { }
  const rs = refSig(); if (rs !== saveDraft._rs) { saveDraft._rs = rs; store.kvSet('draftRef', PS.ref || null).catch(() => { }); }
}
function setDoc(a, { keepSaved } = {}) {
  doc.id = a?.id || null; doc.name = a?.name || ''; doc.tags = (a?.tags || []).slice(); doc.note = a?.note || ''; doc.created = a?.created || null;
  if (!keepSaved) markSaved(); else updateDocUI();
}
$('metaName').addEventListener('input', e => { doc.name = e.target.value.trim(); onChange(); });
$('metaTags').addEventListener('change', e => { doc.tags = parseTags(e.target.value); e.target.value = doc.tags.join(', '); onChange(); });
$('metaTags').addEventListener('input', e => { doc.tags = parseTags(e.target.value); updateDocUI(); });
$('metaNote').addEventListener('input', e => { doc.note = e.target.value; onChange(); });
$('docTitle').onclick = () => { PS.showTab('asset'); $('metaName').focus(); };
$('saveBtn').onclick = () => save(); $('saveBtn2').onclick = () => save();
$('saveAsBtn').onclick = () => saveAs(); $('saveAsBtn2').onclick = () => saveAs();
$('rethumbBtn').onclick = async () => {
  if (!doc.id) { PS.toast('先保存，再重拍缩略图'); return; }
  const x = await store.get(doc.id); if (!x) return; Object.assign(x, await thumbs()); await store.put(x); await reload(); PS.toast('已用当前视角重拍缩略图');
};
$('harkBtn2').onclick = () => { const t = PS.harkText(meta()); PS.openModal('发给 Hark', '已复制到剪贴板，直接粘贴到和 Hark 的对话里。', t, '', null); PS.copy(t, '已复制，粘贴给 Hark 即可'); };
function renderTagSuggest() {
  const box = $('tagSuggest'); box.innerHTML = '';
  const all = allTags().filter(t => !doc.tags.includes(t)).slice(0, 14);
  for (const t of all) { const b = document.createElement('button'); b.className = 'chip'; b.textContent = '+ ' + t; b.title = '加上这个标签'; b.onclick = () => { doc.tags.push(t); $('metaTags').value = doc.tags.join(', '); onChange(); renderTagSuggest(); }; box.appendChild(b); }
}
$('metaTags').addEventListener('focus', renderTagSuggest);

/* ---------- 保存 ---------- */
function thumbs() {
  const cv = PS.renderView({ w: 256, h: 256, transparent: false, anno: false }).canvas;
  const small = document.createElement('canvas'); small.width = small.height = 112;
  const ctx = small.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cv, 0, 0, 112, 112);
  return { thumb: cv.toDataURL('image/webp', .86), vthumb: small.toDataURL('image/webp', .86) };
}
let saving = false;
export async function save() {
  if (saving) return; if (!dbOk) { noDb(); return; }
  if (!doc.id) return saveAs({ fromSave: true });
  saving = true;
  try {
    if (isNextStudio) await PS.whenLookReady();
    const a = await store.get(doc.id); if (!a || a.deleted) { doc.id = null; saving = false; return saveAs({ fromSave: true }); }
    const code = PS.exportCode(), now = Date.now(), sigAt = curSig(), metaAt = metaSig(), poseChanged = doc.savedSig !== sigAt;
    if (!poseChanged && doc.savedMeta === metaSig()) { PS.toast('没有改动，不用保存'); return; }
    if (poseChanged && a.code) { a.versions = [{ t: a.updated, code: a.code, vthumb: a.vthumb || null, ref: a.ref ? 1 : 0 }, ...(a.versions || [])].slice(0, MAX_VERSIONS); }
    Object.assign(a, { name: doc.name || a.name, tags: doc.tags, note: doc.note, base: PS.base, code, ref: PS.ref || null, updated: now }, poseChanged ? await thumbs() : {});
    await store.put(a); if (!doc.name) doc.name = a.name; doc.savedSig = sigAt; doc.savedMeta = metaAt; await reload(); bump();
    PS.toast(`已保存「${a.name}」${poseChanged ? `（第 ${(a.versions?.length || 0) + 1} 版）` : '（信息）'}`);
    askPersist();
  } catch (e) { PS.dialog({ title: '保存失败', desc: e.message }); }
  finally { saving = false; }
}
function metaForm(def) {
  const f = document.createElement('div'); f.className = 'form';
  f.innerHTML = `<label class="field">名称<input name="name" type="text" maxlength="80"></label><label class="field">标签（用逗号分开）<input name="tags" type="text"></label><div class="chips"></div><label class="field">备注<textarea name="note" rows="4"></textarea></label>`;
  const [n, t, no] = ['name', 'tags', 'note'].map(k => f.querySelector(`[name=${k}]`));
  n.value = def.name || ''; t.value = (def.tags || []).join(', '); no.value = def.note || '';
  const chips = f.querySelector('.chips'); for (const tg of allTags().slice(0, 16)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = '+ ' + tg; b.onclick = () => { const cur = parseTags(t.value); if (!cur.includes(tg)) cur.push(tg); t.value = cur.join(', '); }; chips.appendChild(b); }
  n.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('modalBtns').lastChild.click(); } });
  f.get = () => ({ name: n.value.trim(), tags: parseTags(t.value), note: no.value });
  return f;
}
const defName = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${useEnglish() ? englishLabel(PS.baseName) : PS.baseName} ${d.getMonth() + 1}-${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export function saveAs({ fromSave } = {}) {
  if (!dbOk) { noDb(); return; }
  return new Promise(res => {
    const f = metaForm({ name: doc.name ? (fromSave ? doc.name : copyName(doc.name)) : defName(), tags: doc.tags.length ? doc.tags : guessTags(), note: doc.note });
    PS.dialog({
      title: fromSave ? '保存到姿势库' : '另存为新姿势', desc: '保存后会出现在左边的姿势库里，以后随时打开继续改。', body: f, onClose: () => res(false),
      buttons: [{ label: '取消', fn: () => res(false) }, { label: '保存', primary: true, fn: async () => {
        const m = f.get(); if (!m.name) { $('modalMsg').textContent = '起个名字吧'; return false; }
        if (isNextStudio) await PS.whenLookReady();
        const now = Date.now(), code = PS.exportCode(), sigAt = curSig(), a = { id: uid(), name: m.name, tags: m.tags, note: m.note, base: PS.base, code, ref: PS.ref || null, created: now, updated: now, versions: [], ...(await thumbs()) };
        try { await store.put(a); } catch (e) { $('modalMsg').textContent = '保存失败：' + e.message; return false; }
        setDoc(a, { keepSaved: true }); doc.savedSig = sigAt; doc.savedMeta = metaSig(); await reload(); bump(); PS.toast(`已存进姿势库：「${a.name}」`); askPersist(); res(true);
      } }],
    });
  });
}
function guessTags() { return PS.base.startsWith('base-') || PS.base === 'bboy-stand' ? [useEnglish() ? 'Basic pose' : '基础姿态'] : PS.base.startsWith('bboy') ? ['breaking'] : PS.base.startsWith('flare') ? ['托马斯'] : []; }
async function confirmLeave(what) {
  if (!isDirty()) return true;
  return new Promise(res => PS.dialog({
    title: '当前姿势有没保存的改动', desc: `${what}之前，要先保存「${doc.name || '未命名姿势'}」吗？`, onClose: () => res(false),
    buttons: [{ label: '取消', fn: () => res(false) }, { label: '不保存', fn: () => res(true) }, { label: '保存', primary: true, fn: async () => { setTimeout(async () => { const ok = doc.id ? (await save(), true) : await saveAs({ fromSave: true }); res(!!ok && !isDirty()); }, 0); } }],
  }));
}
export async function newDoc(baseId) {
  if (STATIC_ONLY && !PS.STATIC_IDS.includes(baseId)) return PS.toast('在线版仅支持静态姿势');
  if (!await confirmLeave('新建')) return;
  doc.id = null; doc.name = ''; doc.tags = []; doc.note = ''; doc.created = null; PS.setRef(null, { silent: true });
  if (PS.STATIC_IDS.includes(baseId) && PS.isStatic) { PS.changeBase(baseId, { fresh: true, silent: true }); PS.fitView('video'); markSaved(); PS.toast(`新姿势：从底版「${PS.BASE_NAME[baseId]}」开始`); }
  else { localStorage.removeItem('ps4-draft'); PS.reloadWithBase(baseId, { fresh: true }); }
}
export async function openRel(d) {
  if (!lastList.length) return; let i = lastList.findIndex(a => a.id === doc.id);
  i = i < 0 ? (d > 0 ? 0 : lastList.length - 1) : i + d;
  if (i < 0 || i >= lastList.length) { PS.toast(d > 0 ? '已经是最后一个了' : '已经是第一个了'); return; }
  await openAsset(lastList[i]); document.querySelector(`#libGrid .card[data-id="${lastList[i].id}"]`)?.scrollIntoView({ block: 'nearest' });
}
export function adoptImported(m) { doc.id = null; doc.name = m.name || ''; doc.tags = m.tags || []; doc.note = m.note || ''; doc.created = null; doc.savedSig = null; doc.savedMeta = null; updateDocUI(); }

/* ---------- 姿势库列表 ---------- */
async function reload() { try { assets = await store.all(); } catch (e) { assets = []; } renderLib(); updateDocUI(); }
function allTags() { const c = {}; for (const a of assets) if (!a.deleted) for (const t of a.tags || []) c[t] = (c[t] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b)); }
function renderLib() {
  const visible = assets.filter(supportedAsset);
  const live = visible.filter(a => !a.deleted), dead = visible.filter(a => a.deleted);
  $('libCount').textContent = trashMode ? `${dead.length} 个` : `${live.length} 个`; const h = document.querySelector('#lib .ph-row h3'); if (h) h.textContent = trashMode ? '回收站' : '姿势库';
  $('libTrash').innerHTML = trashMode ? `${ICO('chevron-left')}<span>返回姿势库</span>` : `${ICO('trash')}<span>回收站${dead.length ? ' ' + dead.length : ''}</span>`; $('libTrash').classList.toggle('on', trashMode); $('libTrash').title = trashMode ? '回到姿势库' : '已删除的姿势，可以恢复'; delete $('libTrash').dataset.tip;
  document.getElementById('lib').classList.toggle('trash', trashMode);
  const bs = $('libBase'), bv = bs.value; bs.innerHTML = '<option value="">全部底版</option>' + [...new Set(live.map(a => a.base))].map(b => `<option value="${esc(b)}">${esc(PS.BASE_NAME[b] || b)}</option>`).join(''); bs.value = [...bs.options].some(o => o.value === bv) ? bv : '';
  const tb = $('libTags'); tb.innerHTML = '';
  if (!trashMode) for (const t of allTags().slice(0, 18)) { const b = document.createElement('button'); b.className = 'chip' + (t === tagFilter ? ' on' : ''); b.textContent = t; b.onclick = () => { tagFilter = tagFilter === t ? '' : t; renderLib(); }; tb.appendChild(b); }
  const q = $('libQ').value.trim().toLowerCase();
  let list = (trashMode ? dead : live).filter(a => (!q || [a.name, (a.tags || []).join(' '), a.note, PS.BASE_NAME[a.base], STATIC_ONLY ? englishLabel(PS.BASE_NAME[a.base]) : ''].join(' ').toLowerCase().includes(q)) && (!tagFilter || trashMode || (a.tags || []).includes(tagFilter)) && (!bs.value || a.base === bs.value));
  const s = $('libSort').value; list.sort(s === 'name' ? (a, b) => a.name.localeCompare(b.name, 'zh') : s === 'new' ? (a, b) => b.created - a.created : (a, b) => (trashMode ? b.deleted - a.deleted : b.updated - a.updated));
  lastList = list.slice(); const g = $('libGrid'); g.innerHTML = '';
  if (!list.length) { g.innerHTML = trashMode ? `<div class="empty"><span class="ei">${ICO('trash')}</span><b>回收站是空的</b>删除的姿势会先放在这里，<br>随时可以恢复。</div>` : live.length ? `<div class="empty"><span class="ei">${ICO('search')}</span><b>没有符合条件的姿势</b>换个关键词，或清掉标签/底版筛选。</div>` : `<div class="empty"><span class="ei">${ICO('folder')}</span><b>还没有保存的姿势</b>摆好后按 <kbd>Ctrl</kbd>+<kbd>S</kbd> 或点右上角「保存」。</div>`; }
  for (const a of list) {
    const c = document.createElement('div'); c.className = 'card' + (a.id === doc.id ? ' cur' : ''); c.dataset.id = a.id; c.title = `${a.name}\n${(a.tags || []).join('、')}\n${a.note || ''}`.trim();
    c.innerHTML = `<div class="th">${a.thumb ? `<img loading="lazy" decoding="async" src="${a.thumb}" alt="">` : `<span class="muted small">${PS.canRender(a.code) && !a.noThumb ? '生成缩略图…' : '打开后生成缩略图'}</span>`}${a.versions?.length ? `<em title="历史版本数">${a.versions.length + 1} 版</em>` : ''}${a.ref ? '<em class="ph" title="带参考照片"><svg viewBox="0 0 24 24" class="ico"><rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.5"/></svg></em>' : ''}</div>
      <div class="nm">${esc(a.name)}</div><div class="mt"${STATIC_ONLY && a.tags?.length ? ' translate="no"' : ''}>${esc((a.tags || []).join(' · ') || PS.BASE_NAME[a.base] || a.base)}</div><div class="mt">${trashMode ? '删除于 ' + fmt(a.deleted) : fmt(a.updated)}</div>
      <button class="more" title="更多操作" aria-label="更多操作">${ICO('more')}</button>`;
    c.onclick = e => { if (e.target.closest('.more')) return; if (trashMode) cardMenu(a, c.querySelector('.more')); else openAsset(a); };
    c.querySelector('.more').onclick = e => { e.stopPropagation(); cardMenu(a, e.currentTarget); };
    g.appendChild(c);
  }
  queueThumbs();
}
['libQ', 'libBase', 'libSort'].forEach(id => $(id).addEventListener('input', renderLib));
$('libTrash').onclick = () => { trashMode = !trashMode; tagFilter = ''; renderLib(); };
function cardMenu(a, anchor) {
  document.querySelectorAll('.cardmenu').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'cardmenu menu';
  const items = a.deleted ? [['恢复', () => restoreAsset(a)], ['彻底删除', () => purgeAsset(a), 'danger']]
    : [['打开', () => openAsset(a)], ['复制一份', () => duplicate(a)], ['改名称/标签/备注', () => editInfo(a)], ['发给 Hark', () => harkAsset(a)], ['删除', () => deleteAsset(a), 'danger']];
  for (const [l, f, cls] of items) { const b = document.createElement('button'); b.textContent = l; if (cls) b.className = cls; b.onclick = e => { e.stopPropagation(); m.remove(); f(); }; m.appendChild(b); }
  document.body.appendChild(m); const r = anchor.getBoundingClientRect(); m.style.left = Math.min(r.left, innerWidth - 190) + 'px'; m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  setTimeout(() => addEventListener('click', () => m.remove(), { once: true }), 0);
}
async function openAsset(a, { force } = {}) {
  if (a.id === doc.id && !isDirty() && !force) { PS.toast(`「${a.name}」已经打开`); return; }
  if (!await confirmLeave('打开别的姿势')) return;
  try {
    const r = await PS.loadCode(a.code, { pend: { assetId: a.id } });
    if (r.kind === 'reload') return;
    PS.setRef(a.ref || null, { silent: true }); setDoc(a); PS.toast(`已打开「${a.name}」`);
    if (innerWidth < 760) setLibOpen(false, false);
    if (!a.thumb) { const x = await store.get(a.id); if (x && !x.thumb) { Object.assign(x, await thumbs()); delete x.noThumb; await store.put(x); await reload(); } }
  } catch (e) { PS.dialog({ title: '打不开这个姿势', desc: e.message }); }
}
async function duplicate(a) {
  const now = Date.now(), b = { ...structuredClone(a), id: uid(), name: copyName(a.name), created: now, updated: now, versions: [] };
  await store.put(b); await reload(); bump(); PS.toast(`已复制为「${b.name}」`, { label: '打开', fn: () => openAsset(b) });
}
function editInfo(a) {
  const f = metaForm(a);
  PS.dialog({ title: '编辑姿势信息', body: f, buttons: [{ label: '取消' }, { label: '保存', primary: true, fn: async () => {
    const m = f.get(); if (!m.name) { $('modalMsg').textContent = '名称不能为空'; return false; }
    const x = await store.get(a.id); Object.assign(x, m, { updated: Date.now() }); await store.put(x);
    if (doc.id === a.id) { doc.name = x.name; doc.tags = x.tags; doc.note = x.note; doc.savedMeta = metaSig(); }
    await reload(); bump(); PS.toast('已更新信息');
  } }] });
}
function harkAsset(a) {
  if (a.id === doc.id) { $('harkBtn2').click(); return; }
  const P = PS.parseCode(a.code), code = 'PSA1.' + LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, kind: 'asset', name: a.name, tags: a.tags, note: a.note, base: a.base, created: a.created, updated: a.updated, pose: P.pose }));
  const t = [`【Pose Studio 姿势】${a.name}`, `底版：${PS.BASE_NAME[a.base] || a.base}`, a.tags?.length ? '标签：' + a.tags.join('、') : '', a.note ? '备注：' + a.note.replace(/\n+/g, ' / ') : '', '资产码：' + code].filter(Boolean).join('\n');
  PS.openModal('发给 Hark', '已复制到剪贴板，直接粘贴给 Hark。', t, '', null); PS.copy(t, '已复制，粘贴给 Hark 即可');
}
function deleteAsset(a) {
  PS.dialog({ title: `删除「${a.name}」？`, desc: '会先放进回收站，随时可以恢复。', buttons: [{ label: '取消' }, { label: '删除', danger: true, fn: async () => {
    const x = await store.get(a.id); x.deleted = Date.now(); await store.put(x);
    if (doc.id === a.id) { doc.id = null; doc.savedSig = null; }
    await reload(); bump(); PS.toast(`已删除「${a.name}」`, { label: '撤销', fn: () => restoreAsset(x) });
  } }] });
}
async function restoreAsset(a) { const x = await store.get(a.id); if (!x) return; delete x.deleted; await store.put(x); await reload(); bump(); PS.toast(`已恢复「${x.name}」`); }
function purgeAsset(a) {
  PS.dialog({ title: `彻底删除「${a.name}」？`, desc: '彻底删除后无法恢复（除非你的库文件备份里有它）。', buttons: [{ label: '取消' }, { label: '彻底删除', danger: true, fn: async () => { await store.del(a.id); await reload(); bump(); PS.toast('已彻底删除'); } }] });
}

/* ---------- 历史版本 ---------- */
function renderVersions(a) {
  const box = $('verList'); if (!box) return;
  if (!a) { box.innerHTML = '<div class="muted small">保存进姿势库后，这里会列出历史版本。</div>'; return; }
  const vs = (a.versions || []).filter(supportedAsset);
  box.innerHTML = '';
  const row = (v, i) => { const d = document.createElement('div'); d.className = 'ver';
    d.innerHTML = `<div class="vt">${v.vthumb ? `<img src="${v.vthumb}" alt="">` : ''}</div><div class="vi"><b>${i < 0 ? '当前保存版' : '第 ' + (vs.length - i) + ' 版'}</b><span class="muted small">${fmtFull(v.t)}</span></div>`;
    if (i >= 0) { const b1 = document.createElement('button'); b1.className = 'small'; b1.textContent = '载入'; b1.title = '把这一版载入编辑区（当前改动可撤销找回；保存后成为最新版）'; b1.onclick = async () => { await PS.loadCode(v.code); PS.toast(`已载入第 ${vs.length - i} 版，保存后它就成为最新版`); };
      const b2 = document.createElement('button'); b2.className = 'small'; b2.textContent = '另存'; b2.title = '把这一版另存为一个新姿势'; b2.onclick = async () => { const now = Date.now(), n = { id: uid(), name: useEnglish() ? `${a.name} (Version ${vs.length - i})` : `${a.name}（第 ${vs.length - i} 版）`, tags: a.tags, note: a.note, base: a.base, code: v.code, created: now, updated: now, versions: [], thumb: null, vthumb: v.vthumb }; await store.put(n); await reload(); bump(); PS.toast(`已另存为「${n.name}」`); };
      const bx = document.createElement('div'); bx.className = 'row gap'; bx.append(b1, b2); d.append(bx); }
    box.appendChild(d); };
  row({ t: a.updated, vthumb: a.vthumb }, -1); vs.forEach(row);
}

/* ---------- 缩略图补生成（种子资产、导入的资产） ---------- */
let thumbBusy = false;
if (isNextStudio) addEventListener('studio-library', queueThumbs);
function queueThumbs() {
  if (isNextStudio && $('app').dataset.area !== 'library' && !$('app').classList.contains('m-lib')) return;
  if (thumbBusy) return; const a = assets.find(x => !x.thumb && !x.noThumb && !x.deleted && PS.canRender(x.code)); if (!a) return;
  thumbBusy = true;
  setTimeout(async () => {
    try { const t = PS.withCode(a.code, thumbs); const x = await store.get(a.id); if (x) { if (t) Object.assign(x, t); else x.noThumb = true; await store.put(x); } }
    catch (e) { console.error(e); const x = await store.get(a.id); if (x) { x.noThumb = true; await store.put(x); } }
    thumbBusy = false; await reload();
  }, 120);
}

/* ---------- 备份 / 存储 ---------- */
let backup = { t: 0, n: 0, file: null, fileT: 0 }, fileHandle = null, filePerm = 'none';
async function bump() { backup.n++; await store.kvSet('backup', backup).catch(() => { }); updateChip(); scheduleFileWrite(); }
function updateChip() {
  const c = $('backupChip'), i = c.querySelector('i'), s = c.querySelector('span'), live = assets.filter(a => !a.deleted).length;
  let cls = 'grey', txt = '本浏览器';
  if (!dbOk) { cls = 'red'; txt = '无法存储'; }
  else if (fileHandle && filePerm === 'granted' && !backup.n) { cls = 'green'; txt = '已自动备份'; }
  else if (fileHandle && filePerm !== 'granted') { cls = 'amber'; txt = '备份文件待授权'; }
  else if (backup.n && live) { cls = 'amber'; txt = `${backup.n} 处改动未备份`; }
  else if (backup.t) { cls = 'green'; txt = '已备份'; }
  else if (live) { cls = 'amber'; txt = '还没备份过'; }
  i.className = cls; s.textContent = txt;
  c.title = `姿势库存在这个浏览器里（${location.host}）。${backup.t ? '上次导出备份：' + fmtFull(backup.t) : '还没导出过备份。'}点开看怎么备份。`;
}
function libraryJSON() { return JSON.stringify({ format: 'pose-studio-library@1', app: 'Pose Studio v4', exported: new Date().toISOString(), origin: location.origin, count: assets.length, assets }, null, 0); }
async function exportLibrary() {
  await reload(); PS.downloadText(`pose-studio-姿势库-${PS.stamp()}.json`, libraryJSON());
  backup.t = Date.now(); backup.n = 0; await store.kvSet('backup', backup).catch(() => { }); updateChip(); PS.toast(`已导出 ${assets.filter(a => !a.deleted).length} 个姿势（含回收站 ${assets.filter(a => a.deleted).length} 个）`);
}
async function importLibraryText(text) {
  let o; try { o = JSON.parse(text); } catch (e) { throw new Error('不是有效的 JSON 文件'); }
  const list = o.format === 'pose-studio-library@1' ? o.assets : Array.isArray(o) ? o : null;
  if (!list) throw new Error('不是 Pose Studio 姿势库文件（format 应为 pose-studio-library@1）');
  let add = 0, upd = 0, skip = 0; const out = [];
  for (const x of list) {
    if (!x || !x.code || !/^PS1\./.test(x.code) || !supportedAsset(x)) { skip++; continue; }
    const id = x.id || uid(), cur = assets.find(a => a.id === id);
    if (!cur) { out.push({ versions: [], tags: [], note: '', ...x, id, created: x.created || Date.now(), updated: x.updated || Date.now() }); add++; }
    else if ((x.updated || 0) > (cur.updated || 0)) { const seen = new Set((x.versions || []).map(v => v.t + v.code)); const vs = [...(x.versions || []), ...(cur.versions || []).filter(v => !seen.has(v.t + v.code))].sort((a, b) => b.t - a.t).slice(0, MAX_VERSIONS); out.push({ ...x, id, versions: vs }); upd++; }
    else skip++;
  }
  if (out.length) await store.putMany(out);
  await reload(); if (out.length) bump();
  return `导入完成：新增 ${add} 个，更新 ${upd} 个，跳过 ${skip} 个${STATIC_ONLY ? '（不支持或已有更新版本）' : '（已有且不比现在新）'}`;
}
$('libExport').onclick = exportLibrary;
$('libImport').onclick = () => $('libFile').click();
$('libFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { PS.dialog({ title: '导入姿势库', desc: await importLibraryText(await f.text()) }); } catch (err) { PS.dialog({ title: '导入失败', desc: err.message }); } };
async function askPersist() { try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (e) { } }
let fileTimer = 0;
function scheduleFileWrite() { if (!fileHandle) return; clearTimeout(fileTimer); fileTimer = setTimeout(writeFile, 1500); }
async function writeFile(interactive) {
  if (!fileHandle) return false;
  try {
    filePerm = await fileHandle.queryPermission({ mode: 'readwrite' });
    if (filePerm !== 'granted' && interactive) filePerm = await fileHandle.requestPermission({ mode: 'readwrite' });
    if (filePerm !== 'granted') { updateChip(); return false; }
    await reload(); const w = await fileHandle.createWritable(); await w.write(libraryJSON()); await w.close();
    backup.n = 0; backup.fileT = Date.now(); backup.file = fileHandle.name; await store.kvSet('backup', backup); updateChip(); return true;
  } catch (e) { console.error(e); filePerm = 'error'; updateChip(); return false; }
}
async function bindFile() {
  try {
    const h = await window.showSaveFilePicker({ suggestedName: 'pose-studio-姿势库-自动备份.json', types: [{ description: '姿势库 JSON', accept: { 'application/json': ['.json'] } }] });
    fileHandle = h; await store.kvSet('fileHandle', h); filePerm = 'granted';
    if (await writeFile(true)) PS.toast(`已绑定备份文件「${h.name}」，以后每次保存都会自动写进去`);
  } catch (e) { if (e.name !== 'AbortError') PS.dialog({ title: '绑定失败', desc: e.message }); }
}
async function backupDialog() {
  await reload();
  let persisted = false, est = null; try { persisted = await navigator.storage?.persisted?.(); est = await navigator.storage?.estimate?.(); } catch (e) { }
  const live = assets.filter(a => !a.deleted).length, canFile = 'showSaveFilePicker' in window;
  const d = document.createElement('div'); d.className = 'backup';
  d.innerHTML = `<p><b>姿势库存在哪：</b>这个浏览器的本地数据库（${esc(location.host)}）。现在有 <b>${live}</b> 个姿势${assets.length - live ? `、回收站 ${assets.length - live} 个` : ''}${est?.usage ? `，约占 ${(est.usage / 1048576).toFixed(1)} MB` : ''}。</p>
<p class="muted small">${STATIC_ONLY ? '本机姿势库只保存在当前浏览器，请定期导出。要在其他设备继续编辑，请用顶部「云保存」将工程保存到当前账号。' : '它不在云端：换电脑、换浏览器、清浏览器数据，或换网址（比如预览网址换成正式网址 pose.uuugk.win）都看不到。所以请定期导出备份，或者绑定一个备份文件让它自动写。目前 Cloudflare 令牌没有 KV/D1/R2 权限，做不了云同步（详见版本说明）。'}</p>
<ul class="small"><li>浏览器持久保存：${persisted ? '<b class="ok">已开启</b>（浏览器空间紧张时也不会自动清掉）' : '<b class="warn">未开启</b>（第一次保存时会申请）'}</li>
<li>上次导出备份：${backup.t ? fmtFull(backup.t) : '从没导出过'}${backup.n ? `，之后又有 <b class="warn">${backup.n}</b> 处改动` : ''}</li>
<li>自动备份文件：${fileHandle ? `「${esc(fileHandle.name)}」${filePerm === 'granted' ? '（已授权，' + (backup.fileT ? '上次写入 ' + fmtFull(backup.fileT) : '等待写入') + '）' : '（<b class="warn">需要重新授权</b>，点下面「立即写入备份文件」）'}` : canFile ? '未绑定' : '此浏览器不支持（请用 Chrome / Edge 桌面版），用「导出库文件」代替'}</li></ul>`;
  const btns = [{ label: '导入库文件', fn: () => { $('libFile').click(); } }];
  if (canFile) btns.push(fileHandle ? { label: '立即写入备份文件', fn: async () => { PS.toast(await writeFile(true) ? '已写入备份文件' : '没写成功：需要授权'); return false; } } : { label: '绑定自动备份文件', fn: () => { bindFile(); } });
  btns.push({ label: '导出库文件', primary: true, fn: exportLibrary });
  PS.dialog({ title: '姿势库 · 存储与备份', body: d, buttons: btns, wide: true });
}
$('backupChip').onclick = backupDialog;
function noDb() { PS.dialog({ title: '这个浏览器不能保存', desc: '浏览器禁止了本地数据库（可能是无痕模式或隐私设置）。姿势可以用「导出 → 分享码/发给 Hark」带走。' }); }

/* ---------- 姿势库开关 ---------- */
function setLibOpen(on, persist = true) { document.getElementById('app').classList.toggle('lib-closed', !on); if (persist) localStorage.setItem('ps4-lib', on ? '1' : '0'); setTimeout(() => dispatchEvent(new Event('resize')), 0); }
$('libToggle').onclick = () => setLibOpen(document.getElementById('app').classList.contains('lib-closed'));
matchMedia('(max-width: 760px)').addEventListener('change', e => { if (e.matches) setLibOpen(false, false); });

/* ---------- 初始化 ---------- */
export async function initLibrary(api, restored) {
  if (STATIC_ONLY) englishLabel = (await import('./online-language.js')).word;
  PS = api; PS.lib = { save, saveAs, newDoc, meta, adoptImported, openRel, open: openAsset, reload, isDirty, get doc() { return { ...doc }; }, exportLibrary, importLibraryText, libraryJSON, bindFile, writeFile };
  const pref = localStorage.getItem('ps4-lib'); setLibOpen(innerWidth < 760 ? false : pref ? pref === '1' : innerWidth >= 1200);
  dbOk = await store.ok();
  if (dbOk) {
    try { backup = { ...backup, ...(await store.kvGet('backup') || {}) }; } catch (e) { }
    try { fileHandle = await store.kvGet('fileHandle') || null; if (fileHandle) filePerm = await fileHandle.queryPermission({ mode: 'readwrite' }); } catch (e) { fileHandle = null; }
    if (!STATIC_ONLY) {
      try { if (!(await store.kvGet('seeded-v1'))) { const r = await fetch('./seed-assets.json'); if (r.ok) { const s = await r.json(); const have = new Set((await store.all()).map(a => a.id)); await store.putMany(s.assets.filter(a => !have.has(a.id))); } await store.kvSet('seeded-v1', Date.now()); } } catch (e) { console.error('seed failed', e); }
    }
  }
  await reload();
  addEventListener('focus', () => { if (dbOk) reload(); });   // 另一个标签页存过东西时，回到这里刷新列表
  PS.on('change', onChange); PS.on('base', () => { onChange(); }); PS.on('beforeReload', saveDraft);
  addEventListener('beforeunload', e => { saveDraft(); if (isDirty() && doc.id) { e.preventDefault(); e.returnValue = ''; } });
  // 恢复：链接 > 刷新前待载入 > 草稿
  if (restored === 'link') { setDoc(null); if (!isNextStudio) { doc.savedSig = null; updateDocUI(); } }
  else if (restored && typeof restored === 'object') {
    if (restored.assetId) { const a = assets.find(x => x.id === restored.assetId); if (a) { PS.setRef(a.ref || null, { silent: true }); setDoc(a); } else setDoc(null); }
    else if (restored.code && /^PSA1\./.test(restored.code)) { try { adoptImported(PS.parseCode(restored.code).meta); } catch (e) { setDoc(null); } }
    else if (restored.fresh) { setDoc(null); localStorage.removeItem('ps4-draft'); }
    else setDoc(null);
  } else {
    let dr = null; try { dr = JSON.parse(localStorage.getItem('ps4-draft') || 'null'); } catch (e) { }
    if (dr?.code && PS.canRender(dr.code)) {
      try {
        await PS.loadCode(dr.code, { undoable: false });
        if (dr.refSig) { try { const r = await store.kvGet('draftRef'); if (r) PS.setRef(r, { silent: true }); } catch (e) { } }
        const a = dr.docId && assets.find(x => x.id === dr.docId && !x.deleted);
        doc.id = a ? a.id : null; Object.assign(doc, { name: dr.meta?.name || '', tags: dr.meta?.tags || [], note: dr.meta?.note || '', created: dr.meta?.created || null });
        // A clean pose can round differently after quaternion normalization on reload.
        if (isNextStudio && dr.dirty === false && dr.refSig === refSig()) markSaved();
        else { doc.savedSig = dr.savedSig ?? null; doc.savedMeta = dr.savedMeta ?? null; updateDocUI(); }
        if (isDirty()) PS.toast(`已恢复上次的工作${doc.name ? '「' + doc.name + '」' : ''}（有未保存改动）`); else if (doc.name) PS.toast(`已恢复上次打开的「${doc.name}」`);
      } catch (e) { console.error('draft restore failed', e); setDoc(null); }
    } else setDoc(null);
  }
  saveDraft._rs = isNextStudio && restored ? undefined : refSig();
  restoringDraft = false;
  if (isNextStudio && restored) saveDraft();
  updateChip(); updateDocUI();
}
