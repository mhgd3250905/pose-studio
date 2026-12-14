const el = id => document.getElementById(id);
const canvas = el('stage');
let english = document.documentElement.lang==='en';
const t = (zh,en) => english ? en : zh;
let message = ['正在载入作品…','Loading artwork…'];
let named = false;
function translate() {
  document.documentElement.lang=english?'en':'zh-CN';
  el('language').textContent=t('English','中文');
  document.querySelector('header a').textContent=t('‹　作品广场','‹ Gallery');
  if (!named) {
    el('name').textContent=t('作品预览','Preview');
    document.title=el('name').textContent+' · Pose Studio';
  }
  el('message').textContent=t(...message);
  window.__studioLoad?.translate();
  el('meta').textContent=el('view').hidden?'':t('静态姿势','Still pose');
  el('poster').alt=t('作品封面','Cover image');
  canvas.setAttribute('aria-label',t('三维作品，拖动旋转视角，滚轮或双指缩放','3D pose. Drag to rotate, scroll or pinch to zoom.'));
  el('retry').textContent=t('重新加载','Reload');
  el('reset').textContent=t('视角复位','Reset view');
  el('out').setAttribute('aria-label',t('缩小','Zoom out'));
  el('in').setAttribute('aria-label',t('放大','Zoom in'));
  document.querySelector('.legend span').textContent=t('左侧','Left');
  document.querySelector('.legend span+span').textContent=t('右侧','Right');
  document.querySelector('aside p').textContent=t('拖动旋转 · 双指或滚轮缩放','Drag to rotate · Pinch or scroll to zoom');
}
el('language').onclick = () => {
  english=!english;
  const secure=location.protocol==='https:';
  document.cookie=(secure?'__Host-':'')+'studio_lang='+(english?'en':'zh')+'; Path=/; Max-Age=31536000; SameSite=Lax'+(secure?'; Secure':'');
  translate();
};
translate();
// Drop an already-open viewer when the account changes in another tab.
const sessionUpdates = 'BroadcastChannel' in window ? new BroadcastChannel('pose-studio-session') : null;
sessionUpdates?.addEventListener('message',()=>location.replace('/'));
addEventListener('pageshow',event=>{ if (event.persisted) location.reload(); });
el('retry').onclick = () => location.reload();

function unavailable(zh,en) {
  window.__studioLoad?.finish();
  el('message').hidden=false;
  el('view').hidden = true;
  message=[zh,en];
  translate();
  el('notice').hidden = el('retry').hidden = false;
}

async function load() {
  if (location.search) history.replaceState(null,'',location.pathname);
  const id = location.pathname.split('/')[2];
  const response = await fetch('/api/works/' + encodeURIComponent(id));
  if (response.status === 404 || response.status === 410) return unavailable('作品不存在或已下架。','This work is unavailable or has been removed.');
  if (response.status===503) return unavailable('展示流量已达上限，请稍后重试。','The gallery data limit has been reached. Try again later.');
  if (!response.ok) throw new Error();
  const { name, preview, cover } = await response.json();
  named=true;
  document.title = name + ' · Pose Studio';
  el('name').textContent = name;
  if (/^data:image\/(png|jpeg|webp);base64,/.test(cover)) {
    el('poster').src = cover;
    el('poster').hidden = false;
  }
  const frames = preview?.frames;
  if (!Array.isArray(frames) || frames.length !== 1)
    return unavailable('仅支持查看单帧静态作品。','Only still poses are supported.');
  const original = preview.format === 'next3-v1';
  const [frame] = frames;
  if (!original && (!Array.isArray(frame) || frame.length !== 63 || !frame.every(Number.isFinite)))
    return unavailable('姿势数据不完整，暂时无法查看。','Pose data is incomplete.');
  try {
    document.querySelector('.legend').hidden=original;
    if (original) {
      message=['正在载入人物、服装和场景…','Loading the model, outfit and scene…'];
      translate();
    }
    if (original) {
      const [{ createStage },codec] = await Promise.all([import('/viewer/view-stage.js'),import('/viewer/body-transfer.js')]);
      el('studioBoot').hidden=false;
      el('message').hidden=true;
      codec.startLoading();
      const draw = await createStage(canvas, preview, {in:el('in'),out:el('out'),reset:el('reset')});
      draw(0);
      window.__studioLoad?.finish();
    } else {
      mannequin(await import('/three.module.min.js'), frame);
    }
    el('notice').hidden = true;
    el('view').hidden = false;
    translate();
  } catch (error) {
    console.error('作品渲染失败',error.message);
    unavailable('无法打开三维预览，请检查网络和浏览器的硬件加速设置。','Check your connection and browser hardware acceleration to open the 3D preview.');
  }
}

function mannequin(T, frame) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 100);
  const sun = new T.DirectionalLight(0xfff2db, 2.2);
  sun.position.set(3, 6, 4);
  const rim = new T.DirectionalLight(0xc2dfff, 2.8);
  rim.position.set(-4, 4, -5);
  scene.add(sun, rim, new T.HemisphereLight(0xf3f6ff, 0x656882, 1.7));

  const point = () => new T.Vector3();
  const joints = Array.from({ length: 21 }, (_, i) => point().fromArray(frame, 3*i).multiplyScalar(.001));
  const bounds = new T.Box3();
  const direction = point();
  for (const joint of joints) bounds.expandByPoint(joint);
  const focus = bounds.getCenter(point());
  const size = bounds.getSize(point());
  const floor = bounds.min.y - .052;
  const grid = new T.GridHelper(12, 48, 0x97a4bd, 0x8591a9);
  grid.material.transparent = true;
  grid.material.opacity = .13;
  grid.position.set(focus.x, floor, focus.z);
  scene.add(grid);
  const texture = document.createElement('canvas');
  texture.width = texture.height = 96;
  const ctx = texture.getContext('2d');
  const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, '#080917d0');
  gradient.addColorStop(1, '#08091700');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  const shadow = new T.Mesh(new T.PlaneGeometry(1.65, 1.1),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(texture), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  const ball = new T.SphereGeometry(1, 24, 16);
  const shaft = new T.CylinderGeometry(.77, 1, 1, 20);
  const material = color => new T.MeshStandardMaterial({ color, roughness: .56 });
  const porcelain = material(0xe4e8f0), core = material(0x78859e);
  const left = material(0xff996e), right = material(0x507cc4);
  const up = new T.Vector3(0, 1, 0);
  // Local Y follows a bone. Rounded joint caps keep the silhouette continuous.
  function segment(a, b, radius, color, geometry = ball, padding = 0, depth = radius) {
    const mesh = new T.Mesh(geometry, color);
    scene.add(mesh);
    direction.subVectors(joints[b], joints[a]);
    const length = direction.length();
    mesh.position.lerpVectors(joints[a], joints[b], .5);
    mesh.scale.set(radius, geometry === shaft ? length : length / 2 + padding, depth);
    if (length) mesh.quaternion.setFromUnitVectors(up, direction.normalize());
  }
  function joint(i, radius, color) {
    segment(i, i, radius, color, ball, radius);
  }
  segment(12, 15, .112, core, ball, .075, .113);
  segment(0, 2, .123, core, ball, .068);
  segment(1, 4, .153, porcelain, ball, .012, .114);
  segment(6, 9, .098, porcelain, ball, .042, .106);
  segment(4, 5, .054, core, shaft);
  segment(5, 18, .093, porcelain, ball, .009, .104);
  for (const [arm, leg, toe, color] of [[6, 12, 19, left], [9, 15, 20, right]]) {
    for (const [i, r] of [[arm, .063], [arm+1, .048], [leg, .088], [leg+1, .064]]) {
      segment(i, i+1, r, color, shaft);
      joint(i, r, color);
    }
    joint(arm+2, .048, color);
    joint(leg+2, .046, color);
    segment(leg+2, toe, .058, color, ball, .047, .053);
  }

  shadow.position.set(joints[0].x, floor + .002, joints[0].z);
  function render() { renderer.render(scene, camera); }

  let yaw, pitch, zoom;
  function view() {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const x = Math.abs(Math.cos(yaw)), z = Math.abs(Math.sin(yaw));
    const width = size.x*x + size.z*z;
    const height = size.y*Math.cos(pitch) + (size.z*x + size.x*z)*Math.abs(Math.sin(pitch));
    const extent = Math.max(height+.4, (width+.42)/aspect) * .56 / zoom;
    camera.left = -(camera.right = extent*aspect);
    camera.bottom = -(camera.top = extent);
    camera.position.setFromSphericalCoords(10, Math.PI/2 - pitch, yaw).add(focus);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    render();
  }
  function reset() {
    yaw = .29;
    pitch = .14;
    zoom = 1;
    view();
  }
  function scale(factor) {
    zoom = Math.min(4, Math.max(.5, zoom*factor));
    view();
  }
  el('reset').onclick = reset;
  el('in').onclick = () => scale(1.2);
  el('out').onclick = () => scale(1/1.2);
  const pointers = new Map();
  function separation() {
    const [a,b] = pointers.values();
    return Math.max(1, Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY));
  }
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  };
  canvas.onlostpointercapture = e => pointers.delete(e.pointerId);
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const distance = pointers.size > 1 && separation();
    pointers.set(e.pointerId, e);
    if (distance) return scale(separation()/distance);
    yaw -= (e.clientX-prev.clientX)*.009;
    pitch = Math.max(-1.45, Math.min(1.45, pitch+(e.clientY-prev.clientY)*.008));
    view();
  };
  canvas.onwheel = e => {
    e.preventDefault();
    scale(Math.exp(-e.deltaY*.001));
  };
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    view();
  }).observe(canvas);
  reset();
}

canvas.addEventListener('webglcontextlost', () => unavailable('三维显示已中断，请重新加载。','3D rendering stopped. Reload to retry.'));
load().catch(() => unavailable('暂时无法加载作品，请稍后再试。','Could not load this work. Try again later.'));
