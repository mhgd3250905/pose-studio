const requested = new URLSearchParams(location.search).get('wardrobe') === '1';
const views = [];
const pending = new Map();
const slotLabels = { top: '上装', bottom: '下装', footwear: '鞋' };
let failed = false;

export function hasWardrobeEntry(studio) {
  return requested && studio?.body === 'v6j';
}

function render() {
  const wardrobe = window.__poseStudio?.wardrobe;
  const catalog = wardrobe?.catalog;
  const selection = wardrobe?.selection;
  const loading = !failed && (!wardrobe || wardrobe.busy || pending.size > 0);
  const message = failed
    ? (wardrobe ? '服装加载失败，已保留原选择。' : '换装加载失败，已保留原服装。')
    : (loading ? '正在加载服装…' : '');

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
      if (view.catalog !== catalog && catalog) {
        select.replaceChildren(...catalog.slots[slot].map(garment =>
          new Option(garment.id === 'none' ? `不穿${slotLabels[slot]}` : garment.name, garment.id)));
      }
      if (selection) select.value = pending.get(slot)?.id ?? selection[slot];
    }
    view.catalog = catalog;
  }
}

async function changeGarment(event) {
  const { dataset: { slot }, value: id } = event.target;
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

export function mountWardrobe(panel) {
  panel.innerHTML = `
    <h2 class="wardrobe-title">换装</h2>
    <div class="wardrobe-fields" hidden>
      <label><span>${slotLabels.top}</span><select data-slot="top"></select></label>
      <label><span>${slotLabels.bottom}</span><select data-slot="bottom"></select></label>
      <label><span>${slotLabels.footwear}</span><select data-slot="footwear"></select></label>
    </div>
    <label class="arm-contact-option" title="允许衣袖与手臂贴近，仅在骨骼中心过近时微调姿势" hidden><input type="checkbox"> 手臂防穿（允许贴合）</label>
    <p class="wardrobe-status" role="status"></p>`;
  const fields = panel.querySelector('.wardrobe-fields');
  fields.addEventListener('change', changeGarment);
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
