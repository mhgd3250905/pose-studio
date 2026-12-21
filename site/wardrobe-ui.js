import { matchOutfitLook, resolveSlotColor } from './wardrobe-palettes.js?v=next3';
import { isNextStudio } from './studio-state.js';

const optedOut = new URLSearchParams(location.search).get('wardrobe') === '0';
const views = [];
const pending = new Map();
let pendingLook = null;
const slotLabels = { top: '上装', bottom: '下装', footwear: '鞋' };
const shortNames = {
  tank: '背心', tee: '短袖T', 'box-tee': '宽松T', sweatshirt: '卫衣',
  jacket: '夹克', raglan: '插肩衫', 'puffer-jacket': '羽绒服', 'oversized-long': '宽松长袖', jumpsuit: '连体服',
  shorts: '短裤', joggers: '束脚裤', 'wide-pants': '阔腿裤', 'barrel-pants': '弯刀裤',
  'parachute-pants': '伞兵裤', 'baggy-denim': '宽松牛仔',
  'cargo-pants': '工装裤', 'track-pants': '条纹裤', 'denim-pants': '牛仔裤',
  'retro-runner': '阿甘跑鞋', 'court-af': '空军板鞋', 'shell-toe': '贝壳头',
  'low-sneakers': '板鞋', 'high-tops': '高帮鞋', 'chunky-runners': '老爹鞋', boots: '马丁靴', none: '无',
};
let failure = '';

export function hasWardrobeEntry(studio) {
  return (isNextStudio || !optedOut) && studio?.body === 'v6j';
}

function syncBarSummary(catalog, selection) {
  const el = document.getElementById('wardrobeCurName');
  if (!el || !selection) return;
  const topN = shortNames[selection.top] || catalog?.slots?.top?.find(g => g.id === selection.top)?.name;
  const botN = shortNames[selection.bottom] || catalog?.slots?.bottom?.find(g => g.id === selection.bottom)?.name;
  if (selection.top && selection.top !== 'none') el.textContent = topN;
  else if (selection.bottom && selection.bottom !== 'none') el.textContent = botN;
  else if (selection.footwear && selection.footwear !== 'none') el.textContent = '仅鞋';
  else el.textContent = '素模';
}

function swatchStyle(slot, item) {
  if (slot === 'footwear' && Array.isArray(item.swatch)) {
    const [u, t, s] = item.swatch;
    return `background:conic-gradient(${u} 0deg 160deg, ${t} 160deg 265deg, ${s} 265deg 360deg)`;
  }
  return `background:${item.base}`;
}

function render() {
  const studio = window.__poseStudio;
  const wardrobe = studio?.wardrobe;
  const catalog = wardrobe?.catalog;
  const palettes = wardrobe?.palettes;
  const selection = wardrobe?.selection;
  const colors = wardrobe?.colors;
  const loading = !studio?.ready || wardrobe?.busy || pending.size > 0 || !!pendingLook;
  const bodyOnly = studio?.tissue?.version === 4;
  const missing = wardrobe?.failedGarments || [];
  const error = studio?.wardrobeError || (missing.length
    ? `${missing.map(e => '「' + e.name + '」').join('、')}加载失败，可重试或另选款式。`
    : failure);
  const notice = bodyOnly ? 'Next 04 仅供检查素体。'
    : error || (wardrobe?.incompleteCatalog ? '服装目录不完整，已显示可用款式。' : '');
  syncBarSummary(catalog, wardrobe?.inspecting ? {} : selection);

  for (const view of views) {
    const tissue = window.__poseStudio?.tissue;
    const contact = tissue || window.__poseStudio?.armContact;
    view.contact.hidden = !tissue && !contact?.applicable;
    if (tissue) {
      view.contact.title = '肌肉受压时调整表面形状，保持关节角度';
      view.contact.lastChild.textContent = ' 软组织贴合（保留姿势）';
    }
    view.contact.firstElementChild.checked = !!contact?.enabled;
    view.fields.hidden = bodyOnly || !catalog || !studio?.ready;
    view.fields.setAttribute('aria-busy', String(loading));
    view.status.classList.toggle('is-error', !!error);
    view.status.hidden = !notice;
    view.status.firstElementChild.textContent = notice;
    view.retry.hidden = !bodyOnly && !missing.length && !studio?.wardrobeError && !wardrobe?.incompleteCatalog;
    view.retry.disabled = !!loading;
    view.retry.textContent = bodyOnly ? '切到 Next 03 换装' : missing.length ? '重试' : '刷新重试';
    view.loading.hidden = !loading;
    if (bodyOnly) continue;

    const looksWrap = view.looksWrap;
    if (looksWrap && palettes?.looks) {
      if (view.palettes !== palettes) {
        looksWrap.replaceChildren(...palettes.looks.map(look => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wd-look';
          btn.dataset.look = look.id;
          btn.title = `${look.name}（${look.sub}）`;
          const topC = resolveSlotColor('top', look.colors.top).base;
          const botC = resolveSlotColor('bottom', look.colors.bottom).base;
          const shoeC = look.footwear === 'none' ? '#d9d3c7' : resolveSlotColor('footwear', look.colors.footwear).trim[0];
          btn.innerHTML = `<span class="wd-look-dots"><i style="background:${topC}"></i><i style="background:${botC}"></i><i style="background:${shoeC}"></i></span><b>${look.name}</b>`;
          return btn;
        }));
      }
      const activeLook = pendingLook?.id ?? matchOutfitLook(selection, colors, palettes.looks);
      looksWrap.querySelectorAll('.wd-look').forEach(btn => btn.classList.toggle('on', btn.dataset.look === activeLook));
    }

    for (const select of view.fields.querySelectorAll('select')) {
      const slot = select.dataset.slot;
      const chipWrap = view.fields.querySelector(`.wd-chips[data-slot="${slot}"]`);
      const swatchWrap = view.fields.querySelector(`.wd-swatches[data-color-slot="${slot}"]`);
      if (view.catalog !== catalog && catalog) {
        const list = catalog.slots[slot];
        select.replaceChildren(...list.map(garment =>
          new Option(garment.id === 'none' ? `不穿${slotLabels[slot]}` : garment.name, garment.id)));
        if (chipWrap) {
          chipWrap.replaceChildren(...list.map(garment => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'wd-chip';
            btn.dataset.slot = slot;
            btn.dataset.id = garment.id;
            btn.textContent = garment.id === 'none' ? '不穿' : (shortNames[garment.id] || garment.name);
            btn.title = garment.id === 'none' ? `不穿${slotLabels[slot]}` : garment.name;
            return btn;
          }));
        }
      }
      if (view.palettes !== palettes && palettes?.[slot] && swatchWrap) {
        swatchWrap.replaceChildren(...palettes[slot].map(item => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wd-swatch';
          btn.dataset.colorSlot = slot;
          btn.dataset.colorId = item.id;
          btn.title = item.name;
          btn.setAttribute('aria-label', `${slotLabels[slot]}配色：${item.name}`);
          btn.setAttribute('style', swatchStyle(slot, item));
          return btn;
        }));
      }
      if (selection) {
        const val = pending.get(slot)?.id ?? selection[slot];
        select.value = val;
        if (chipWrap) {
          chipWrap.querySelectorAll('.wd-chip').forEach(btn => btn.classList.toggle('on', btn.dataset.id === val));
        }
        if (swatchWrap) {
          swatchWrap.classList.toggle('is-dim', val === 'none');
        }
      }
      if (colors && swatchWrap) {
        const cval = colors[slot];
        swatchWrap.querySelectorAll('.wd-swatch').forEach(btn => btn.classList.toggle('on', btn.dataset.colorId === cval));
      }
    }
    view.catalog = catalog;
    view.palettes = palettes;
  }
}

async function applySlotChange(slot, id) {
  const wardrobe = window.__poseStudio.wardrobe;
  if (wardrobe?.inspecting) window.__poseStudio.inspectBody(false);
  if (!wardrobe || pending.get(slot)?.id === id) return;

  const change = { id };
  pending.set(slot, change);
  failure = '';
  render();
  try {
    await wardrobe.setGarment(slot, id);
  } catch {
    if (pending.get(slot) === change && !wardrobe.failedGarments?.length) failure = '无法切换这件服装，请重新选择。';
  } finally {
    if (pending.get(slot) === change) {
      pending.delete(slot);
      render();
    }
  }
}

async function applyLookChange(lookId) {
  const wardrobe = window.__poseStudio.wardrobe;
  if (wardrobe?.inspecting) window.__poseStudio.inspectBody(false);
  if (!wardrobe || !lookId) return;
  const req = { id: lookId };
  pendingLook = req;
  pending.clear();
  failure = '';
  render();
  try {
    await wardrobe.applyLook(lookId);
  } catch {
    if (pendingLook === req && !wardrobe.failedGarments?.length) failure = '这套搭配暂时不可用，请重新选择。';
  } finally {
    if (pendingLook === req) {
      pendingLook = null;
      render();
    }
  }
}

function changeGarment(event) {
  const { dataset: { slot }, value: id } = event.target;
  if (slot && id) applySlotChange(slot, id);
}

function retryWardrobe() {
  const studio = window.__poseStudio;
  if (studio.tissue?.version === 4) return studio.switchBody('next3', { outfit: true });
  const missing = studio.wardrobe?.failedGarments;
  if (missing?.length) {
    for (const { slot, id } of missing) applySlotChange(slot, id);
  } else {
    studio.PS.emit('beforeReload');
    location.reload();
  }
}

export function mountWardrobe(panel) {
  if (!panel) return;
  panel.innerHTML = `
    <div class="wardrobe-head">
      <h2 class="wardrobe-title">服装搭配</h2>
      <small class="wardrobe-sub">按需加载 · 分区配色 · 姿势保留</small>
    </div>
    <p class="wardrobe-status" role="status" hidden><span></span> <button type="button" class="small" hidden></button></p>
    <div class="wardrobe-fields" hidden>
      <div class="wd-looks-sec">
        <span class="wd-looks-lbl">一键穿搭预设</span>
        <div class="wd-looks"></div>
      </div>
      ${(['top', 'bottom', 'footwear']).map(slot => `
        <div class="wd-slot">
          <div class="wd-slot-h">
            <span>${slotLabels[slot]}</span>
            <select data-slot="${slot}" aria-label="${slotLabels[slot]}"></select>
          </div>
          <div class="wd-chips" data-slot="${slot}"></div>
          <div class="wd-swatches" data-color-slot="${slot}"></div>
        </div>
      `).join('')}
    </div>
    <label class="arm-contact-option" title="允许衣袖与手臂贴近，仅在骨骼中心过近时微调姿势" hidden><input type="checkbox"> 手臂防穿（允许贴合）</label>
    <p class="wardrobe-loading small" role="status" hidden>正在加载服装…</p>`;
  const fields = panel.querySelector('.wardrobe-fields');
  fields.addEventListener('change', changeGarment);
  fields.addEventListener('click', e => {
    const lookBtn = e.target.closest('.wd-look');
    if (lookBtn) { applyLookChange(lookBtn.dataset.look); return; }
    const swBtn = e.target.closest('.wd-swatch');
    if (swBtn) {
      try {
        failure = '';
        const studio = window.__poseStudio;
        if (studio.wardrobe?.inspecting) studio.inspectBody(false);
        studio.wardrobe?.setColor(swBtn.dataset.colorSlot, swBtn.dataset.colorId);
        render();
      } catch { failure = '配色未能应用，请重新选择。'; render(); }
      return;
    }
    const chipBtn = e.target.closest('.wd-chip');
    if (chipBtn) applySlotChange(chipBtn.dataset.slot, chipBtn.dataset.id);
  });
  const contact = panel.querySelector('.arm-contact-option');
  contact.addEventListener('change', e => {
    const api = window.__poseStudio;
    (api?.tissue || api?.armContact)?.setEnabled(e.target.checked);
  });
  const retry = panel.querySelector('.wardrobe-status button');
  retry.addEventListener('click', retryWardrobe);
  views.push({
    fields,
    looksWrap: panel.querySelector('.wd-looks'),
    contact,
    status: panel.querySelector('.wardrobe-status'),
    loading: panel.querySelector('.wardrobe-loading'),
    retry,
  });
  panel.hidden = false;
  render();
}

if (!isNextStudio && hasWardrobeEntry(window.__poseStudio)) {
  addEventListener('pose-wardrobe', render);
  mountWardrobe(document.getElementById('wardrobePanel'));
}
