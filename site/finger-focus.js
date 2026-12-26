import { Vector3 } from 'three';

const names = { thumb: '拇指', index: '食指', middle: '中指', ring: '无名指', pinky: '小指' };
const axes = ['指根', '中节', '末节', '侧摆', '对掌'];
const world = bone => bone.getWorldPosition(new Vector3());

// Prefer the back of the hand. With crossed arms or a supporting hand the
// body can hide it. Test a few sightlines against the nearby skeleton once,
// without raycasting the whole skinned mesh during interaction.
function handView(wrist, side, center) {
  wrist.updateMatrixWorld(true);
  const forward = new Vector3(side === 'left' ? 1 : -1, 0, 0).transformDirection(wrist.matrixWorld);
  const back = new Vector3(0, 1, 0).transformDirection(wrist.matrixWorld);
  const thumb = new Vector3(0, 0, 1).transformDirection(wrist.matrixWorld);
  let root = wrist;
  while (root.parent && root.parent.type !== 'Scene') root = root.parent;
  const blockers = [];
  root.traverse(bone => {
    if (bone === wrist || !bone.name) return;
    const r = /^(pelvis|spineLower|spineUpper|torso)$/.test(bone.name) ? .14 :
      bone.name === 'head' ? .11 : /Thigh$/.test(bone.name) ? .08 :
      /(Shin|Forearm|UpperArm|Hand|Foot)$/.test(bone.name) ? .05 : 0;
    if (r) blockers.push({ delta: world(bone).sub(center), r });
  });
  let best, score = Infinity;
  for (const [b, f, t] of [[1,.38,.17],[1,.8,-.2],[1,.3,.8],[1,.3,-.8],[1,-.5,.15],[-1,.3,.2]]) {
    const dir = back.clone().multiplyScalar(b).addScaledVector(forward, f).addScaledVector(thumb, t).normalize();
    let cost = 0;
    for (const { delta, r } of blockers) {
      const z = delta.dot(dir);
      if (z > 0) cost += Math.max(0, 1 - (delta.lengthSq() - z * z) / (r * r));
    }
    if (cost < score) { best = dir; score = cost; }
    if (score === 0) break;
  }
  return best;
}

export function createFingerFocus({ stage, cvs, getCamera, camState, applyCamState, rig, api, select, redraw }) {
  const layer = document.createElement('div');
  layer.className = 'finger-focus';
  layer.hidden = true;
  layer.innerHTML = `
    <style>
      #stage.finger-editing :is(#mMode,#mFine,#rigFloat,#camPad,#hud) { display:none!important }
      .finger-focus { position:absolute;inset:0;z-index:5;pointer-events:none;user-select:none }
      .finger-focus button { touch-action:none;pointer-events:auto }
      .finger-focus button[data-finger] {
        position:absolute;left:0;top:0;padding:0;margin:-15px;width:30px;height:30px;border-radius:50%;
        box-shadow:none;background:transparent;border:0;cursor:ns-resize;transition:none;
        -webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;
      }
      .finger-focus [data-finger]::before {
        content:"";width:7px;height:7px;border-radius:50%;background:#345e83;border:2px solid white;
        box-shadow:0 0 0 1px #17233166,0 1px 3px #17233155;
      }
      .finger-focus [data-finger].chosen::before { background:var(--nx-accent,var(--accent)) }
      .finger-focus [data-finger]:is(:hover,:focus-visible,[aria-pressed=true])::before {
        width:10px;height:10px;background:var(--nx-accent,var(--accent));
        box-shadow:0 0 0 1px #47250077,0 0 0 4px #ff794345;
      }
      .finger-focus [aria-pressed=true] { z-index:1 }
      .finger-focus .finger-tools {
        position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;align-items:center;
        background:var(--overlay);border:1px solid var(--overlay-b);border-radius:12px;box-shadow:var(--sh-2);
        backdrop-filter:blur(12px);padding:3px;white-space:nowrap;z-index:2;
      }
      .finger-tools span { padding:0 10px;font-size:12px;color:var(--text-2);font-variant-numeric:tabular-nums }
      .finger-tools button { height:34px;padding:0 8px;font-size:12px;border:0;background:transparent;box-shadow:none }
      .finger-tools button:hover { background:var(--surface-2) }
      .finger-tools .i { width:16px;height:16px }
      .finger-focus.no-points [data-finger] { display:none }
      html.m-on .finger-tools button { height:38px }
    </style>
    <div class="finger-tools">
      <span></span>
      <button type="button" data-finger-toggle></button>
      <button type="button" data-finger-refit title="重新对准手部" aria-label="重新对准手部">
        <svg class="i" aria-hidden="true"><use href="#i-focus"/></svg>对准
      </button>
    </div>`;
  stage.append(layer);
  const toggle = layer.querySelector('[data-finger-toggle]');
  const caption = layer.querySelector('span');
  const dots = [];
  let active = null, savedCamera = null, savedViews = [], drag = null;
  let digit = 'index', index = 0, width = 0, height = 0;

  const activeRig = () => (typeof rig === 'function' ? rig() : rig);
  let sideView = false;

  function refit() {
    const curRig = activeRig();
    const hand = active ? curRig?.chains?.[active] : null;
    if (!active || !hand || !cvs.clientWidth || !cvs.clientHeight) return;
    width = cvs.clientWidth;
    height = cvs.clientHeight;
    const chainWrist = hand.middle[0].parent;
    chainWrist.updateMatrixWorld(true);
    const frameWrist = curRig.wrists?.[active] || chainWrist;
    const center = world(hand.middle[0]);
    let dir;
    if (sideView) {
      // Sight along the thumb side, almost level with the contact plane.
      const sign = active === 'left' ? 1 : -1;
      const fwd = center.clone().sub(world(frameWrist)).setY(0);
      if (fwd.lengthSq() < 1e-6) fwd.set(sign,0,0);
      fwd.normalize();
      dir = new Vector3(-sign*fwd.z,.066,sign*fwd.x).addScaledVector(fwd,.72).normalize();
    } else dir = handView(frameWrist, active, center);
    const right = new Vector3().crossVectors(getCamera().up, dir).normalize();
    const up = new Vector3().crossVectors(dir, right);
    // Include the open fingertips even for a fist, so unfolding a finger
    // never requires a moving camera. Fit around the side rails and footer.
    const points = [world(chainWrist)];
    for (const [a,b,c] of Object.values(hand)) {
      const base = world(a);
      points.push(base, world(b), world(c));
      if (sideView) points.push(world(c).multiplyScalar(2).sub(world(b)));
      else points.push(b.position.clone().addScaledVector(c.position, 2).transformDirection(chainWrist.matrixWorld)
        .multiplyScalar(b.position.length() + 2 * c.position.length()).add(base));
    }
    const xs = [], ys = [];
    for (const point of points) {
      point.sub(center);
      xs.push(point.dot(right));
      ys.push(point.dot(up));
    }
    const mobile = document.documentElement.classList.contains('m-on');
    const top = mobile ? 8 : 58, bottom = 60;
    const margin = sideView ? .085 : .036;
    const spanX = Math.max(...xs) - Math.min(...xs) + margin;
    const spanY = Math.max(...ys) - Math.min(...ys) + margin;
    const scale = Math.max(spanX / Math.max(100, width - 120), spanY / Math.max(90, height - top - bottom));
    center.addScaledVector(right, (Math.min(...xs) + Math.max(...xs)) / 2);
    center.addScaledVector(up, (Math.min(...ys) + Math.max(...ys) + (top - bottom) * scale) / 2);
    const f = 19;
    const dist = height * scale / (2 * Math.tan(f * Math.PI / 360));
    const p = center.clone().addScaledVector(dir, dist);
    applyCamState({ p: p.toArray(), t: center.toArray(), f, o: getCamera().isOrthographicCamera ? 1 : 0 });
    for (const el of stage.querySelectorAll('[data-mv].on')) el.classList.remove('on');
    redraw();
  }

  function highlight(name, axis) {
    digit = name;
    index = axis;
    for (const dot of dots) {
      dot.el.classList.toggle('chosen', dot.name === digit);
      dot.el.setAttribute('aria-pressed', String(dot.name === digit && dot.axis === index));
    }
    redraw();
  }

  function frame() {
    if (!active) return;
    if (!drag && (width !== cvs.clientWidth || height !== cvs.clientHeight)) {
      refit();
      return;
    }
    if (layer.classList.contains('no-points')) return;
    const hand = activeRig()?.chains?.[active];
    if (!hand) return;
    const camera = getCamera();
    for (const dot of dots) {
      const p = dot.p.setFromMatrixPosition(hand[dot.name][dot.axis].matrixWorld).project(camera);
      dot.el.hidden = Math.abs(p.z) > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
      if (dot.el.hidden) continue;
      dot.x = (1 + p.x) * width / 2;
      dot.y = (1 - p.y) * height / 2;
      dot.el.style.transform = 'translate(' + dot.x + 'px,' + dot.y + 'px)';
    }
    const label = drag ? names[digit] + ' · ' + axes[index] + ' ' + Math.round(api.get(active)[digit][index]) + '°' : '上拖弯曲 · 下拖伸直';
    if (caption.textContent !== label) caption.textContent = label;
  }

  for (const [name, label] of Object.entries(names)) {
    for (let axis = 0; axis < 3; axis++) {
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.finger = name;
      el.dataset.joint = axis;
      el.title = label + ' · ' + axes[axis] + '（上下拖动）';
      el.setAttribute('aria-label', label + axes[axis]);
      el.onclick = e => { if (!e.detail) select(name, axis); };
      layer.append(el);
      dots.push({ name, axis, el, p: new Vector3() });
    }
  }

  layer.onpointerdown = e => {
    if (!e.target.hasAttribute('data-finger') || e.button !== 0 || drag) return;
    e.preventDefault();
    e.stopPropagation();
    // Hit areas overlap on small screens. Resolve by the closest center,
    // not by DOM order, before capturing the pointer on the stable layer.
    const rect = layer.getBoundingClientRect();
    const distance = d => Math.hypot(e.clientX - rect.left - d.x, e.clientY - rect.top - d.y);
    const dot = dots.filter(d => !d.el.hidden).reduce((a,b) => distance(a) < distance(b) ? a : b);
    layer.setPointerCapture(e.pointerId);
    select(dot.name, dot.axis);
    drag = { id: e.pointerId, dot, y: e.clientY, start: api.get(active)[dot.name][dot.axis], changed: false };
    redraw();
  };
  layer.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const { name, axis } = drag.dot;
    const dy = drag.y - e.clientY;
    if (!drag.changed && Math.abs(dy) < 3) return;
    const [lo,hi] = api.limits[name][axis];
    const value = Math.min(hi, Math.max(lo, Math.round(drag.start + dy * .75)));
    const angles = [...api.get(active)[name]];
    if (angles[axis] === value) return;
    if (!drag.changed) { api.begin(); drag.changed = true; }
    angles[axis] = value;
    api.update(active, { [name]: angles });
  };
  function finish(e) {
    if (!drag || (e && drag.id !== e.pointerId)) return;
    const id = drag.id;
    drag = null;
    if (layer.hasPointerCapture(id)) layer.releasePointerCapture(id);
    redraw();
  }
  layer.onpointerup = layer.onpointercancel = layer.onlostpointercapture = finish;
  layer.oncontextmenu = e => e.preventDefault();
  function showPoints(show) {
    layer.classList.toggle('no-points', !show);
    caption.hidden = !show;
    toggle.textContent = show ? '隐藏点位' : '显示点位';
    redraw();
  }
  toggle.onclick = () => showPoints(layer.classList.contains('no-points'));
  layer.querySelector('[data-finger-refit]').onclick = () => {
    if (sideView) showPoints(true);
    sideView = false;
    refit();
  };
  function profile() {
    sideView = true;
    showPoints(false);
    refit();
  }

  function enter(side) {
    if (!active) {
      savedCamera = camState();
      savedViews = [...stage.querySelectorAll('[data-view].on,[data-mv].on')];
    }
    finish();
    active = side;
    sideView = false;
    stage.classList.add('finger-editing');
    layer.hidden = false;
    showPoints(true);
    refit();
  }
  function exit({ restoreCamera = true } = {}) {
    if (!active) return;
    finish();
    active = null;
    layer.hidden = true;
    stage.classList.remove('finger-editing');
    if (restoreCamera && savedCamera) applyCamState(savedCamera);
    for (const el of stage.querySelectorAll('[data-mv].on')) el.classList.remove('on');
    for (const el of savedViews) el.classList.add('on');
    savedCamera = null;
    savedViews = [];
    redraw();
  }
  return { enter, exit, profile, highlight, frame, get active() { return active; }, get savedCamera() { return savedCamera; } };
}
