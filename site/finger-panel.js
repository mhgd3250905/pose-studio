// 桌面关节栏和手机微调抽屉共用同一个二级菜单。角度由手部模型持有。
const digits = { thumb: '拇指', index: '食指', middle: '中指', ring: '无名指', pinky: '小指' };
const axes = ['指根', '中节', '末节', '侧摆', '对掌'];
const $ = id => document.getElementById(id);
const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const buttons = (items, key) => Object.entries(items).map(([id, label]) =>
  `<button type="button" data-${key}="${id}" aria-pressed="false">${label}</button>`).join('');

function slider(key, title, unit) {
  const step = unit === '°' ? '0.1' : '1';
  return `<div class="finger-slider" data-axis="${key}">
    <label for="finger-${key}">${title}</label>
    <input id="finger-${key}" type="range" step="${step}">
    <span><input type="number" step="${step}" aria-label="${title}数值">${unit}</span>
  </div>`;
}

export function createFingerPanel(api) {
  const panel = document.createElement('div');
  panel.id = 'fingerPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-labelledby', 'fingerTitle');
  panel.innerHTML = `
    <div class="finger-head">
      <button type="button" class="gb" id="fingerBack">${icon('chevron-left')}返回</button>
      <strong id="fingerTitle"></strong>
      <button type="button" class="gb" id="fingerMirror">${icon('flip')}<span></span></button>
    </div>
    <div class="finger-digits" role="group" aria-label="选择手指">${buttons(digits, 'digit')}</div>
    <div class="finger-angles">${axes.map((title, i) => slider(i, title, '°')).join('')}</div>
    <div class="finger-sub">
      <span>点手上的关节切换</span>
      <button type="button" class="gb" id="fingerReset">${icon('reset')}<span></span></button>
    </div>
    <div class="finger-sub finger-whole">
      <strong>整手</strong>
      <button type="button" class="gb" id="fingerResetAll">${icon('reset')}整手复位</button>
    </div>
    <div class="finger-presets" role="group" aria-label="手型预设">${buttons(api.presets, 'preset')}
      <button type="button" id="fingerProfile">侧看</button>
    </div>
    ${slider('grip', '握紧', '%')}${slider('spread', '展开', '%')}`;
  $('tab-joint').append(panel);
  const back = $('fingerBack'), mirror = $('fingerMirror'), reset = $('fingerReset');
  const digitButtons = panel.querySelectorAll('[data-digit]');
  const presetButtons = panel.querySelectorAll('[data-preset]');
  let active = null, side = null, digit = 'index', axis = 0, dragging = null;
  let opener = null, scrollBox = null, savedTop = 0;

  function addEntry(mobile) {
    const id = mobile ? 'mEditFingers' : 'editFingers';
    if ($(id)) return $(id);
    const picker = $(mobile ? 'mHandShape' : 'handShape');
    if (!picker) return null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = id;
    btn.className = 'finger-entry';
    btn.innerHTML = `${icon('hand')}编辑手指${icon('chevron-right')}`;
    btn.setAttribute('aria-controls', panel.id);
    btn.onclick = () => open(btn, mobile);
    if (mobile) $('mHandCard').append(btn);
    else {
      const label = picker.parentElement;
      const row = document.createElement('div');
      row.className = 'finger-entry-row';
      label.before(row);
      row.append(label, btn);
    }
    return btn;
  }

  function open(btn, mobile) {
    if (!side || active) return;
    opener = btn;
    active = side;
    const host = $(mobile ? 'mPaneTune' : 'tab-joint');
    scrollBox = mobile ? $('mBody') : host;
    savedTop = scrollBox.scrollTop;
    host.append(panel);
    host.classList.add('finger-open');
    panel.hidden = false;
    $('fingerTitle').textContent = active === 'left' ? '左手 · 手指' : '右手 · 手指';
    mirror.querySelector('span').textContent = active === 'left' ? '镜像到右手' : '镜像到左手';
    scrollBox.scrollTop = 0;
    back.focus({ preventScroll: true });
    api.enter(active);
    select('index', 0);
  }

  function close() {
    if (!active) return;
    active = null;
    dragging = null;
    panel.hidden = true;
    panel.parentElement.classList.remove('finger-open');
    scrollBox.scrollTop = savedTop;
    api.exit();
  }

  function goBack() {
    close();
    opener?.focus({ preventScroll: true });
  }

  function highlight(i) {
    axis = i;
    for (const row of rows) row.el.classList.toggle('is-active', row.i === axis);
    // 侧摆与对掌都由指根驱动。
    api.highlight(digit, axis < 3 ? axis : 0);
  }

  function select(name, i = 0) {
    if (!active || !Object.hasOwn(digits, name)) return;
    if (panel.contains(document.activeElement) && document.activeElement.type === 'number') document.activeElement.blur();
    digit = name;
    for (const btn of digitButtons) btn.setAttribute('aria-pressed', btn.dataset.digit === digit);
    reset.querySelector('span').textContent = `复位${digits[digit]}`;
    refresh();
    highlight(api.limits[digit][i] ? Number(i) : 0);
    scrollBox.scrollTop = 0;
  }

  function refresh() {
    if (!active) return;
    const angles = api.get(active)[digit], levels = api.levels(active), current = api.current(active);
    for (const btn of presetButtons) btn.setAttribute('aria-pressed', btn.dataset.preset === current);
    reset.disabled = angles.every(v => v === 0);
    for (const { el, i, key, range, num } of rows) {
      const whole = Number.isNaN(i);
      el.hidden = !whole && !api.limits[digit][i];
      if (el.hidden) continue;
      const [min, max] = whole ? [0, 100] : api.limits[digit][i];
      const value = whole ? Math.round(levels[key] * 100) : +angles[i].toFixed(1);
      range.min = num.min = min;
      range.max = num.max = max;
      range.value = value;
      if (document.activeElement !== num) num.value = value;
      range.setAttribute('aria-valuetext', value + (whole ? '%' : '°'));
    }
  }

  function sync(selectedSide) {
    side = selectedSide;
    if (active && side !== active) close();
    for (const mobile of [false, true]) {
      const btn = addEntry(mobile);
      if (btn) btn.hidden = !side;
    }
    refresh();
  }

  const rows = Array.from(panel.querySelectorAll('[data-axis]'), el => {
    const key = el.dataset.axis, i = Number(key);
    const range = el.querySelector('[type=range]'), num = el.querySelector('[type=number]');
    function edit(value) {
      if (!active) return;
      if (dragging !== range) {
        api.begin();
        dragging = range;
      }
      if (Number.isNaN(i)) api[key](active, value / 100);
      else {
        const angles = [...api.get(active)[digit]];
        angles[i] = value;
        api.update(active, { [digit]: angles });
      }
      refresh();
    }
    if (Number.isInteger(i)) {
      const point = () => { if (active && axis !== i) highlight(i); };
      el.addEventListener('focusin', point);
      el.addEventListener('pointerdown', point);
    }
    range.oninput = () => edit(range.valueAsNumber);
    for (const event of ['change', 'pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
      range.addEventListener(event, () => { if (dragging === range) dragging = null; });
    }
    num.onchange = () => {
      if (Number.isFinite(num.valueAsNumber)) {
        const decimals = num.step === '1' ? 0 : 1;
        const value = Math.min(+num.max, Math.max(+num.min, +num.valueAsNumber.toFixed(decimals)));
        if (value !== range.valueAsNumber) edit(value);
        dragging = null;
        num.value = range.value;
      } else num.value = range.value;
    };
    num.onkeydown = e => {
      if (e.key === 'Enter') num.blur();
      if (e.key === 'Escape') {
        e.stopPropagation();
        num.value = range.value;
        num.blur();
      }
    };
    return { el, key, i, range, num };
  });

  for (const btn of digitButtons) btn.onclick = () => select(btn.dataset.digit);
  for (const btn of presetButtons) btn.onclick = () => api.preset(active, btn.dataset.preset);
  $('fingerProfile').onclick = () => api.profile();
  back.onclick = goBack;
  mirror.onclick = () => api.mirror(active);
  reset.onclick = () => {
    api.begin();
    api.update(active, { [digit]: api.limits[digit].map(() => 0) });
  };
  $('fingerResetAll').onclick = () => api.preset(active, 'open');
  // 让原生范围控件、数字框和按钮先处理按键，避免同时转动身体或移动镜头。
  panel.onkeydown = e => {
    if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.code === 'Space') e.stopPropagation();
  };
  document.addEventListener('keydown', e => {
    if (active && e.key === 'Escape' && $('modal').hidden) goBack();
  });
  document.addEventListener('click', e => {
    if (active && e.target.closest('#nxRail [data-area]:not([data-area="pose"]), #tabs [data-tab]:not([data-tab="joint"])')) close();
  }, true);
  return { sync, close, select, get active() { return active; } };
}
