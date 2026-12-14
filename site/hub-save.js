// One immutable revision per key, in a separate namespace from drafts and
// libraryJSON(). Nothing leaves this browser until the author explicitly asks.
import { store, uid } from './store.js';
import { isStillProject } from './static-project.js';

const kinds = {
  pose: ['当前姿势', 'apply', '当前帧的身体和双手，不含造型、场景和机位'],
  hand: ['双手手型', 'hand', '左右手预设及自定义指节角度'],
  look: ['人物造型', 'look', '服装、配色、发型、表情和画风'],
  object: ['所选物品', 'object', '包含所选物品的下级部件和上级变换'],
  world: ['场景与灯光', 'world', '场景、背景、灯光和全部物品'],
  camera: ['静态机位', 'camera', '位置、目标、视场角和投影方式'],
  'camera-track': ['运镜轨迹', 'camera', '已载入序列的机位和运镜'],
  animation: ['动画', 'animate', '已载入的动作序列，不含造型、场景和机位'],
  project: ['完整工程', 'project', '当前帧、造型、场景、灯光、机位和已载入序列'],
};
const prefix = 'hub:revision:';
const label = row => kinds[row.type]?.[0] || row.type;
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

function objectTree(objects, id) {
  const ids = new Set([id]);
  for (const key of ids) for (const item of objects) if (item.parent === key) ids.add(item.id);
  let parent = objects.find(o => o.id === id)?.parent;
  while (parent && !ids.has(parent)) {
    ids.add(parent);
    parent = objects.find(o => o.id === parent)?.parent;
  }
  return objects.filter(o => ids.has(o.id));
}

export function captureHubItem(type, snapshot, motion, objectId) {
  const { spec, hands, joints } = snapshot;
  const { base, pelvisOffset, scapula03, rom, look, world, camera, fingers } = spec;
  const pose = { base, pelvisOffset, scapula03, rom, pose:spec.pose, hands, fingers };
  if (snapshot.dynamic) Object.assign(pose,{base:'bboy-stand',pose:joints});
  switch (type) {
    case 'pose': return pose;
    case 'hand': return { hands, fingers };
    case 'look': {
      const { wardrobe, hair, face, art } = look;
      return { look:{wardrobe,hair,face,art} };
    }
    case 'camera': return { camera };
    case 'world': return { look:{scene:look.scene}, world:world ?? null };
    case 'object': {
      const objects = objectTree(world?.objects ?? [],objectId);
      if (!objects.length) throw new Error('请先在场景中添加物品');
      return {world:{...(world.origin ? {origin:world.origin} : {}),objects}};
    }
    case 'camera-track': {
      if (!motion?.cameraTrack) throw new Error('请先载入带运镜的动作序列');
      const { cameraTrack, duration, camera } = motion;
      return { cameraTrack, duration, camera, start:motion.keyframes[0].t };
    }
    case 'animation': {
      if (!motion) throw new Error('当前没有可保存的动画');
      const {fps,duration,holdStartFrames,holdEndFrames,keyframes,rom} = motion;
      return {fps,duration,holdStartFrames,holdEndFrames,keyframes,rom};
    }
    case 'project': return {...pose,look,world,camera,...(motion ? {sequence:motion} : {})};
    default: throw new Error('不支持该类型');
  }
}

export async function restoreProject(agent, payload) {
  if (window.__STUDIO_ONLINE__?.staticOnly && !isStillProject(payload)) throw new Error('在线版仅支持静态工程');
  const {sequence,...spec} = payload;
  if (sequence) {
    const seq = {look:spec.look,world:spec.world,camera:spec.camera,...sequence};
    await agent.loadSequence(seq,{restoreSnapshot:!!window.__STUDIO_ONLINE__});
    showTimeline(agent,seq);
  } else {
    agent.clearSequence?.();
    document.getElementById('hubTimeline')?.remove();
  }
  return agent.applySpec(spec);
}

function showTimeline(agent, seq) {
  document.getElementById('hubTimeline')?.remove();
  const bar = el('div',''), control = el('input',''), close = el('button','结束预览');
  bar.id = 'hubTimeline';
  control.type = 'range';
  control.min = seq.keyframes[0].t;
  control.max = seq.keyframes.length > 1 ? seq.keyframes.at(-1).t : +control.min + seq.duration;
  control.step = 'any';
  control.value = control.min;
  control.setAttribute('aria-label','浏览 Hub 动画');
  control.oninput = () => agent.sampleTime(+control.value);
  close.onclick = () => { bar.remove(); agent.clearSequence(); if (window.__STUDIO_ONLINE__) window.__poseStudio.PS.emit('change'); };
  bar.append(control,close);
  document.getElementById('stage').append(bar);
}

async function api(path, body) {
  const opts = { mode:'same-origin', redirect:'error', cache:'no-store' };
  const status = await fetch('/__hub/status', opts);
  const auth = status.ok && await status.json().catch(()=>null);
  if (!auth?.ok || !auth.nonce) throw new Error('此站点未连接受控发布服务，请在本机发布工作台操作');
  const headers = { 'X-Pose-Nonce':auth.nonce };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch('/__hub/'+path, { ...opts, headers,
    ...(body ? {method:'POST',body:JSON.stringify(body)} : {}) });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || '云端操作失败');
  return data;
}

export function mountHubSave(s) {
  const { PS,agent } = s;
  const entry = el('button','保存到 Pose Hub','primary');
  entry.id = 'hubSave';
  document.querySelector('#lib .lib-head').prepend(entry);
  const dialog = document.createElement('dialog');
  dialog.id = 'hubDialog';
  dialog.setAttribute('aria-labelledby','hubTitle');
  dialog.innerHTML = `
    <header><strong id="hubTitle">保存到 Pose Hub</strong><button id="hubClose">关闭</button></header>
    <div id="hubStatus" role="status"></div>
    <div class="hub-columns">
      <section>
        <div class="hub-preview"><img alt="当前画面预览"><div><b id="hubBase"></b><p id="hubScope"></p></div></div>
        <label>分类与保存范围<select id="hubType"></select></label>
        <label hidden>物品<select id="hubObject"></select></label>
        <label>版本<select id="hubTarget"></select></label>
        <label>名称<input id="hubName" maxlength="80" autocomplete="off"></label>
        <label>标签<input id="hubTags" placeholder="用空格或逗号分隔" maxlength="240"></label>
        <small>预览仅供本机查看。保存不含参考图、标注或私人备注。本机记录独立于姿势库备份，仅保留在此浏览器和网址。</small>
        <div class="hub-actions"><button id="hubLocal" class="primary">保存到本机</button><button id="hubPublish">保存并公开发布</button></div>
      </section>
      <section>
        <header><strong>我的版本</strong><button id="hubFetch">读取云端</button></header>
        <div id="hubList"></div>
      </section>
    </div>`;
  document.body.append(dialog);
  const $ = id => dialog.querySelector('#hub'+id);
  const status = msg => { $('Status').textContent = msg; };
  let rows = [], remote = [], targets = [], snapshot, motion, busy = false, active;
  const type = () => $('Type').value;
  const selected = () => targets[$('Target').value];
  const run = async task => {
    if (busy) return;
    busy = true;
    dialog.querySelector('.hub-columns').inert = true;
    $('Close').disabled = true;
    status('处理中…');
    try { await task(); }
    catch (err) { if (dialog.open) status(err.message); else PS.toast(err.message); }
    finally {
      busy = false;
      dialog.querySelector('.hub-columns').inert = false;
      $('Close').disabled = false;
    }
  };
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onkeydown = e => e.stopPropagation();
  $('Close').onclick = () => dialog.close();
  for (const [key,[name]] of Object.entries(kinds)) $('Type').add(new Option(name,key));

  function scope(preferred) {
    const key = type(), objects = snapshot.spec.world?.objects || [];
    $('Object').parentElement.hidden = key !== 'object';
    const glb = objects.some(o => o.type === 'glb') && ['world','object','project'].includes(key);
    $('Scope').textContent = kinds[key][2] + (glb ? '。外部 GLB 请先用 import-glb 导入，或使用同源已导入模型。' : '');
    targets = [...rows,...remote].filter(r => r.type === key);
    $('Target').replaceChildren(new Option('新建作品',''));
    targets.forEach((r,i) => {
      const opt = new Option('存新版本 · '+r.name+' · '+(r.version || '本机 '+r.local.slice(-6)),String(i));
      $('Target').add(opt);
      if (r === preferred) opt.selected = true;
    });
  }
  $('Type').onchange = () => scope();
  $('Target').onchange = () => {
    const row = selected();
    if (!row) return;
    $('Name').value = row.name;
    $('Tags').value = row.tags.join(' ');
  };

  async function refresh(preferred) {
    rows = (await store.kvPrefix(prefix)).sort((a,b) => b.created-a.created);
    const list = $('List');
    list.replaceChildren();
    const items = [...rows,...remote.filter(r => !rows.some(x => x.id === r.id && x.version === r.version))];
    if (!items.length) list.append(el('p','暂无本机记录。可以读取你已发布的云端版本。'));
    for (const row of items) {
      const card = el('article','');
      if (row.thumb) {
        const img = el('img','');
        img.src = row.thumb;
        img.loading = 'lazy';
        img.alt = '';
        card.append(img);
      }
      const info = el('div','');
      info.append(el('b',row.name),el('small',label(row)+' · '+(row.local ? new Date(row.created).toLocaleString() : '云端')),
        el('small',row.version ? row.id+' · '+row.version : '仅本机 · '+row.local.slice(-6)));
      const open = el('button','打开');
      open.onclick = () => run(()=>restore(row));
      info.append(open);
      if (['pose','project'].includes(row.type) && (!row.local || isStillProject(row.payload))) {
        const download = el('button','下载静态文件');
        download.onclick = () => run(async()=>{
          const {type,format,name,payload} = await readItem(row);
          if (!isStillProject(payload)) throw new Error('该版本包含动画，不能作为静态工程下载');
          PS.downloadText('pose-studio-'+PS.safeName(name)+'.json',JSON.stringify({type,format,name,payload}));
          status('已下载静态文件，可在在线工作室中导入');
        });
        info.append(download);
      }
      if (!row.version) {
        const retry = el('button','公开发布');
        retry.onclick = () => run(()=>publish(row));
        info.append(retry);
      }
      card.append(info);
      list.append(card);
    }
    scope(targetsMatch(items,preferred));
  }
  function targetsMatch(items, preferred) {
    return preferred && items.find(r => preferred.local ? preferred.local === r.local :
      preferred.id === r.id && preferred.version === r.version);
  }

  async function publish(row) {
    const {id,name,tags,type,format,payload,baseVersion} = row;
    if (!confirm('公开发布「'+name+'」（'+label(row)+'）到 Pose Hub 测试库？\n任何人均可读取名称、标签、作品及关联模型。取消会保留本机副本。')) {
      status('已取消公开发布，本机副本已保留');
      return;
    }
    status('已保存在本机，正在发布…');
    try {
      const receipt = await api('publish',{id,name,tags,type,format,payload,baseVersion});
      if (receipt.id !== id || !/^v[0-9a-f]{16}$/.test(receipt.version) || !/^[0-9a-f]{64}$/.test(receipt.sha256))
        throw new Error('发布回执不完整');
      const saved = {...row,version:receipt.version,sha256:receipt.sha256};
      await store.kvSet(prefix+row.local,saved);
      await refresh(saved);
      status('已同步 · '+id+' · '+saved.version);
    } catch (err) { status('本机副本已保留，未确认同步。'+err.message); }
  }
  async function save(send) {
    const name = $('Name').value.trim();
    if (!name) throw new Error('请填写名称');
    const parent = selected(), local = uid();
    const id = parent?.id || 'studio-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
    const row = {id,local,created:Date.now(),name,thumb:dialog.querySelector('img').src,
      tags:[...new Set($('Tags').value.split(/[\s,，]+/).filter(Boolean))],
      type:type(),format:kinds[type()][1],baseVersion:parent?.version ?? parent?.baseVersion,
      // Use identical JSON locally and on the wire. IndexedDB alone preserves
      // undefined object properties, which changes patch semantics.
      parent:parent?.local,payload:JSON.parse(JSON.stringify(captureHubItem(type(),snapshot,motion,$('Object').value)))};
    await store.kvSet(prefix+local,row);
    await refresh(row);
    if (send) await publish(row);
    else status('已保存到本机 · '+name);
  }
  $('Local').onclick = () => run(()=>save(false));
  $('Publish').onclick = () => run(()=>save(true));
  $('Fetch').onclick = () => run(async()=>{
    const preferred = selected();
    remote = (await api('assets')).items;
    await refresh(preferred);
    status('已读取云端 · '+remote.length+' 个版本');
  });

  const readItem = item => item.local ? item : api('assets/'+encodeURIComponent(item.id)+'/'+encodeURIComponent(item.version));
  async function restore(item) {
    const row = await readItem(item);
    const { type,payload } = row;
    if (!Object.hasOwn(kinds,type) || kinds[type][1] !== row.format) throw new Error('版本格式不兼容');
    if (!PS.isStatic && ['pose','animation','project','camera-track'].includes(type))
      throw new Error('请先切换至静态底版再打开此版本');
    if (PS.lib.isDirty() && ['pose','animation','project','camera-track'].includes(type) &&
        !confirm('当前有未保存的修改。仍要打开「'+row.name+'」吗？')) {
      status('已取消打开');
      return;
    }
    if (!item.local) {
      const local = uid();
      await store.kvSet(prefix+local,{id:row.id,name:row.name,type,tags:row.tags,format:row.format,
        version:row.version,payload,local,created:Date.now()});
    }
    PS.pushUndo();
    const {sequence,...spec} = payload;
    if (type === 'project') {
      await restoreProject(agent, payload);
    } else if (type === 'animation' || type === 'camera-track') {
      const current = agent.inspect().spec;
      const {look,world,camera,rom,...pose} = current;
      const seq = type === 'camera-track' ?
        {look,world,rom,...payload,keyframes:[{...pose,t:payload.start || 0}]} :
          {look,world,camera,...payload};
      await agent.loadSequence(seq);
      showTimeline(agent,seq);
    } else if (type === 'pose') {
      // A pose replaces the body and hands alone. Reset the base so old
      // joint edits cannot leak into it, preserving the user's set and camera.
      const {look,world,camera} = agent.inspect().spec;
      await agent.applySpec({...spec,look,world,camera});
      agent.clearSequence();
      document.getElementById('hubTimeline')?.remove();
    } else if (type === 'world') {
      await agent.replaceWorld(payload.world);
      await agent.patchSpec({look:payload.look});
    } else {
      await agent.patchSpec(payload);
    }
    if (['pose','animation','project'].includes(type)) {
      PS.setRef(null,{silent:true});
      PS.lib.adoptImported(row);
    }
    active = row;
    PS.emit('change');
    dialog.close();
    if (document.documentElement.classList.contains('m-on')) document.querySelector('#lib .m-close')?.click();
    PS.toast('已打开「'+row.name+'」');
  }

  entry.onclick = () => run(async()=>{
    agent.pause();
    await PS.whenLookReady();
    snapshot = {...agent.inspect(),dynamic:!PS.isStatic};
    motion = agent.hubMotion();
    dialog.querySelector('img').src = PS.snapThumb(224);
    $('Base').textContent = snapshot.baseName + (motion ? ' · '+motion.keyframes.length+' 帧' : '');
    $('Object').replaceChildren(...(snapshot.spec.world?.objects || []).map(o=>new Option(o.id,o.id)));
    $('Type').value = active?.type || 'pose';
    $('Name').value = active?.name || PS.lib.meta().name || snapshot.baseName;
    $('Tags').value = (active?.tags || PS.lib.meta().tags).join(' ');
    dialog.showModal();
    await refresh(active);
    status('');
  });
}
