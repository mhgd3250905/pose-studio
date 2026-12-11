const optedOut = new URLSearchParams(location.search).get('wardrobe') === '0';
const views = [];
const pending = new Map();
const slotLabels = { top: '上装', bottom: '下装', footwear: '鞋' };
const shortNames = {
  tank: '背心', tee: '短袖T', 'box-tee': '宽松T', sweatshirt: '卫衣',
  shorts: '短裤', joggers: '束脚裤', 'wide-pants': '阔腿裤', 'barrel-pants': '弯刀裤',
  'low-sneakers': '板鞋', none: '无',
};
let failed = false;

export function hasWardrobeEntry(studio) {
  return !optedOut && studio?.body === 'v6j';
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

function render() {
  const wardrobe = window.__poseStudio?.wardrobe;
  const catalog = wardrobe?.catalog;
  const selection = wardrobe?.selection;
  const loading = !failed && (!wardrobe || wardrobe.busy || pending.size > 0);
  const message = failed
    ? (wardrobe ? '服装加载失败，已保留原选择。' : '换装加载失败，已保留原服装。')
    : (loading ? '正在加载服装…' : '');
  syncBarSummary(catalog, selection);

  for (const view of views) {
    const contact = window.__poseStudio?.armContact;
    view.contact.hidden = !contact?.applicable;
    view.contact.firstElementChild.checked = !!contact?.enabled;
    view.fields.hidden = !catalog;
    view.fields.setAttribute('aria-busy', String(loading));
    view.status.classList.toggle('is-error', failed);
    if (view.status.textContent !== message) view.status.textContent = message;
    for (const select of view.fields.querySelectorAll('select')) {
      const slot = select.dataset.slot;
      const chipWrap = view.fields.querySelector(`.wd-chips[data-slot="${slot}"]`);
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
      if (selection) {
        const val = pending.get(slot)?.id ?? selection[slot];
        select.value = val;
        if (chipWrap) {
          chipWrap.querySelectorAll('.wd-chip').forEach(btn => btn.classList.toggle('on', btn.dataset.id === val));
        }
      }
    }
    view.catalog = catalog;
  }
}

async function applySlotChange(slot, id) {
  const wardrobe = window.__poseStudio.wardrobe;
  if (!wardrobe || (pending.get(slot)?.id ?? wardrobe.selection[slot]) === id) return;

  const change = { id };
  pending.set(slot, change);
  failed = false;
  render();
  try {
    await wardrobe.setGarment(slot, id);
  } catch {
    if (pending.get(slot) === change) failed = true;
  } finally {
    if (pending.get(slot) === change) {
      pending.delete(slot);
      render();
    }
  }
}

function changeGarment(event) {
  const { dataset: { slot }, value: id } = event.target;
  if (slot && id) applySlotChange(slot, id);
}

export function mountWardrobe(panel) {
  if (!panel) return;
  panel.innerHTML = `
    <div class="wardrobe-head">
      <h2 class="wardrobe-title">服装搭配</h2>
      <small class="wardrobe-sub">独立换装 · 姿势保留</small>
    </div>
    <div class="wardrobe-fields" hidden>
      ${(['top', 'bottom', 'footwear']).map(slot => `
        <div class="wd-slot">
          <div class="wd-slot-h">
            <span>${slotLabels[slot]}</span>
            <select data-slot="${slot}" aria-label="${slotLabels[slot]}"></select>
          </div>
          <div class="wd-chips" data-slot="${slot}"></div>
        </div>
      `).join('')}
    </div>
    <label class="arm-contact-option" title="允许衣袖与手臂贴近，仅在骨骼中心过近时微调姿势" hidden><input type="checkbox"> 手臂防穿（允许贴合）</label>
    <p class="wardrobe-status" role="status"></p>`;
  const fields = panel.querySelector('.wardrobe-fields');
  fields.addEventListener('change', changeGarment);
  fields.addEventListener('click', e => {
    const btn = e.target.closest('.wd-chip');
    if (btn) applySlotChange(btn.dataset.slot, btn.dataset.id);
  });
  const contact = panel.querySelector('.arm-contact-option');
  contact.addEventListener('change', e => window.__poseStudio?.armContact?.setEnabled(e.target.checked));
  views.push({ fields, contact, status: panel.querySelector('.wardrobe-status') });
  panel.hidden = false;
  render();
}

if (hasWardrobeEntry(window.__poseStudio)) {
  addEventListener('pose-wardrobe', event => {
    // Individual selection failures are handled by the corresponding request.
    if (!window.__poseStudio.wardrobe && event.detail?.error) failed = true;
    render();
  });
  mountWardrobe(document.getElementById('wardrobePanel'));
}
