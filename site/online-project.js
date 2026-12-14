import { captureHubItem, restoreProject } from './hub-save.js';
import { playbackSnapshot } from './online-preview.js';
import { store, uid } from './store.js';
import { isStillProject } from './static-project.js';
import { languageButton, english } from './online-language.js';

const { userId, staticOnly } = window.__STUDIO_ONLINE__;
const drafts = 'online:draft:';

async function request(path, body) {
  // Keep a stable source for live translation, including errors received mid-switch.
  const headers = { 'X-Studio-User':userId, 'X-Studio-Language':'zh' };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/projects' + path, {
    mode:'same-origin', cache:'no-store', redirect:'error', headers,
    signal:AbortSignal.timeout(30000),
    ...(body ? {method:'POST', body:JSON.stringify(body)} : {}),
  }).catch(()=>{ throw new Error('连接失败，请检查网络后重试'); });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || '工程请求失败'), {status:response.status});
  if (!data.id || !data.name || !Number.isSafeInteger(data.version) || data.version < 1)
    throw new Error('未收到有效工程版本');
  return data;
}

function validate(payload, local = false) {
  if (staticOnly && !isStillProject(payload)) throw new Error('在线版仅支持静态工程');
  if (!payload?.base || !payload.look || !payload.camera || !payload.pose)
    throw new Error('工程数据不完整');
  if (!local && payload.world?.objects?.some(obj => obj.type === 'glb'))
    throw new Error('外部 GLB 尚未打包，请移除后再保存');
}

export async function mountOnlineProject(s,projectCamera) {
  const { PS, agent } = s;
  const app = document.getElementById('app');
  const bar = document.createElement('header');
  bar.id = 'cloudBar';
  bar.innerHTML = `<a href="/#studio">‹ 工作室</a>
    <input id="cloudName" type="text" aria-label="工程名称" maxlength="120" autocomplete="off" value="未命名工程" disabled>
    <button id="cloudSave" class="primary" disabled>云保存</button>
    <span id="cloudStatus" role="status">载入中…</span>
    <small>私有工程 · 参考图、标注和备注不上传</small>`;
  app.before(bar);
  document.querySelector('#saveBtn span').textContent = '存本机';
  document.querySelector('#saveAsBtn span').textContent = '本机另存';
  document.getElementById('saveBtn').title = '仅存此浏览器的姿势库';
  dispatchEvent(new Event('resize'));
  const name = bar.querySelector('input'), save = bar.querySelector('#cloudSave');
  if (english()) name.value = 'Untitled project';
  const language = languageButton();
  bar.append(language);
  const notice = bar.querySelector('#cloudStatus');
  const status = message => { notice.textContent = message; };
  const params = new URLSearchParams(location.search);
  params.delete('lang');
  function placeStatus() {
    const mobile = window.__psMobile?.on && document.getElementById('mUndo');
    if (mobile) mobile.before(notice);
    else save.after(notice);
  }
  if (!params.has('import')) {
    placeStatus();
    addEventListener('studio-mobile-ready',placeStatus);
  }
  let id = params.get('project'), version = 0;
  let key = drafts + uid(), baseline, dirty = false, revision = 0, busy = false, timer, locked = false;
  let processing=false, mounted=false;
  PS.on('sequenceProgress',(done,count,loaded)=>{
    if (locked) return;
    processing=done!==null;
    if (processing) {
      clearTimeout(timer);
      app.inert=name.disabled=save.disabled=true;
      status('正在处理动作 · '+done+' / '+count+' 帧');
    } else if (mounted) {
      app.inert=name.disabled=false;
      save.disabled=busy;
      if (loaded || dirty) changed();
      else status('动作载入失败 · 已返回原工程');
    }
  });
  const capture = () => {
    if (staticOnly) {
      if (!PS.isStatic) throw new Error('在线版仅支持静态工程');
      const payload = captureHubItem('project',agent.inspect(),null);
      payload.camera = {state:projectCamera()};
      return payload;
    }
    const payload=captureHubItem('project',agent.inspect(),PS.isStatic ? agent.hubMotion({snapshot:true}) : null);
    if (!PS.isStatic) payload.timeline=agent.captureTimeline();
    return payload;
  };
  // A close-up used to edit the head or fingers is not the author's framing.
  // Capture both views synchronously and restore the live camera before paint.
  function presentation(payload) {
    const current = s.camState();
    const target = payload.camera.state;
    const temporary = target && JSON.stringify(current) !== JSON.stringify(target);
    try {
      if (temporary) s.applyCamState(target);
      return {cover:agent.galleryCover(),preview:playbackSnapshot()};
    } finally {
      if (temporary) s.applyCamState(current);
    }
  }
  const signature = payload => JSON.stringify([name.value.trim(),payload]);
  function localDraft(payload) {
    const {n,ar,jc} = PS.getState();
    return {id,version,name:name.value.trim(),key,payload,time:Date.now(),
      privateNotes:n.length || ar.length || Object.keys(jc).length ? {n,ar,jc} : null, ref:PS.ref};
  }
  async function lock() {
    if (locked) return;
    locked = true;
    clearTimeout(timer);
    document.title = english() ? 'Sign in again' : '请重新登录';
    document.body.inert = true;
    document.body.style.setProperty('display','none','important');
    let message = '账号已变更，返回工作室';
    if (!processing && (dirty || busy)) {
      try {
        await store.kvSet(key,localDraft(capture()));
        message += ' · 修改已留在原账号的本机草稿';
      } catch { message += ' · 本机草稿保存失败'; }
    }
    const link = document.createElement('a');
    link.href = '/#studio';
    link.textContent = message;
    document.body.replaceChildren(link);
    document.body.style.removeProperty('display');
    document.body.inert = false;
  }
  const channel = window.__studioSessionChannel;
  if (channel) channel.onmessage = event => { if (event.data === 'changed') lock(); };
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  async function ready() {
    await PS.whenLookReady();
    await s.art.whenReady();
    if (!s.wardrobe || s.wardrobe.failedGarments.length)
      throw new Error('服装资源未完整载入，请刷新重试');
  }
  try {
    if (!staticOnly) await ready();
    if (params.has('import')) {
      window.__studioLoad?.stage('import');
      const { mountImport } = await import('./online-import.js');
      if (!locked) await mountImport(s,{bar,ready,request,lock,validate,language});
      await language.ready;
      window.__studioLoad?.finish();
      return;
    }
    const historyVersion = params.get('version');
    let row;
    if (id !== null) {
      window.__studioLoad?.stage('project');
      if (!id) throw new Error('工程地址不完整');
      row = await request('/' + encodeURIComponent(id) +
        (historyVersion === null ? '' : '?version=' + encodeURIComponent(historyVersion)));
      if (row.id !== id || (historyVersion !== null && row.version !== Number(historyVersion)))
        throw new Error('工程或版本不匹配');
    }
    // A draft belongs to a particular editor tab. Only offer a deliberate
    // recovery. Never attach the latest cloud version to an older local edit.
    const pending = historyVersion === null ? await store.kvPrefix(drafts).catch(() => []) : [];
    if (locked) return;
    for (const draft of pending.filter(d => d.id === id && (!staticOnly || isStillProject(d.payload))).sort((a,b) => b.time-a.time)) {
      const time=new Date(draft.time).toLocaleString(document.documentElement.lang);
      if (!confirm(english() ? 'Restore the unsynced draft “'+draft.name+'” ('+time+')? Cancel to keep it and open the original project.' :
        '发现未同步的本机草稿「' + draft.name + '」(' + time + ')。恢复这份草稿？取消会保留草稿并继续打开原工程。')) continue;
      row = draft;
      key = draft.key;
      dirty = true;
      break;
    }
    if (!row && staticOnly) await ready();
    if (!row && !location.hash && document.documentElement.classList.contains('m-on')) {
      if (!document.getElementById('mTop'))
        await new Promise(resolve=>addEventListener('studio-mobile-ready',resolve,{once:true}));
      // ResizeObserver updates the stage aspect after the mobile chrome mounts.
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if (window.__psMobile?.on) window.__psMobile.fitMobile();
    }
    if (row) {
      window.__studioLoad?.stage('project');
      validate(row.payload,dirty);
      const result = row.payload.timeline ? await agent.restoreTimeline(row.payload) :
        await restoreProject(agent,row.payload);
      if (result.warnings?.length) throw new Error(result.warnings.join('，'));
      if (dirty && row.privateNotes) PS.setState({...PS.getState(),...row.privateNotes});
      if (dirty && row.ref) PS.setRef(row.ref,{silent:true});
      await ready();
      name.value = row.name;
      version = row.version;
      PS.emit('change');
    }
    if (locked) return;
    baseline = dirty ? null : signature(capture());
    status(dirty ? '已恢复本机草稿，请云保存' : version ? '已打开 v' + version : '新工程 · 修改后自动保存');
  } catch (error) {
    if (error.status === 401 || error.status === 403) return lock();
    status('未能打开 · ' + error.message);
    window.__studioLoad?.finish();
    return;
  }
  await language.ready;
  if (locked) return;
  mounted=true;
  app.inert = name.disabled = save.disabled = false;
  window.__studioLoad?.finish();
  function changed() {
    if (locked || processing) return;
    dirty = true;
    revision++;
    status('有修改 · 待保存');
    clearTimeout(timer);
    timer = setTimeout(() => sync(false), 1600);
  }
  async function sync(manual) {
    if (busy || locked || processing) return;
    clearTimeout(timer);
    busy = save.disabled = true;
    let stored = false;
    const start = revision;
    try {
      await ready();
      if (locked || processing) return;
      const payload = capture(), sig = signature(payload);
      const local = localDraft(payload);
      if (!manual && sig === baseline && !local.privateNotes && !local.ref) {
        await store.kvDel(key).catch(() => {});
        dirty = false;
        status(version ? '已打开 v' + version : '新工程');
        return;
      }
      const title = local.name;
      const backup = store.kvSet(key,local).then(() => true, () => false);
      status('保存中…');
      stored = await backup;
      if (!title) throw new Error('请填写工程名称');
      if ([...title].length>60) throw new Error('工程名称不能超过 60 个字符');
      validate(payload);
      if (local.ref || local.privateNotes)
        throw new Error('参考图、标注和备注仅支持本机，请先保存到本机库并移除');
      if (start !== revision || locked || processing) return;
      const body = {id,name:title,baseVersion:version,payload,...presentation(payload)};
      let receipt, copy = false;
      try {
        receipt = await request('',body);
      } catch (error) {
        if (error.status !== 409 || !id || locked) throw error;
        copy = true;
        const suffix=english()?' · Conflict':' · 冲突副本';
        receipt = await request('',{...body,id:null,baseVersion:0,name:[...title].slice(0,60-suffix.length).join('')+suffix});
      }
      if (locked) return;
      id = receipt.id;
      version = receipt.version;
      if (name.value.trim() === title) name.value = receipt.name;
      baseline = JSON.stringify([receipt.name,payload]);
      params.set('project',id);
      params.delete('version');
      params.delete('anim');
      history.replaceState(null,'',location.pathname + '?' + params);
      await store.kvDel(key).catch(() => {});
      dirty = start !== revision;
      status(copy ? '有冲突，已另存副本 v' + version : '已云保存 v' + version);
      if (copy) PS.toast('原工程有新版本，已另存为冲突副本');
    } catch (error) {
      dirty = true;
      if (error.status === 401 || error.status === 403) return lock();
      status((stored ? '仅存本机 · ' : '保存失败 · ') + (navigator.onLine ? error.message : '断网，联网后重试'));
    } finally {
      busy = false;
      save.disabled = processing;
      if (start !== revision) changed();
    }
  }
  save.onclick = () => sync(true);
  name.oninput = changed;
  name.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'Enter' && !event.isComposing) sync(true);
  };
  PS.on('change',changed);
  PS.on('base',changed);
  // Orbit, zoom and mobile camera controls do not emit pose changes.
  let camera = JSON.stringify(projectCamera());
  setInterval(() => {
    if (processing) return;
    const next = JSON.stringify(projectCamera());
    if (next !== camera) { camera = next; changed(); }
  }, 500);
  addEventListener('online',() => { if (dirty) sync(true); });
  // Best effort if a mobile tab is suspended before the debounce expires.
  addEventListener('visibilitychange',() => {
    if (document.hidden && dirty && !busy && !locked && !processing && !PS.lookRestoring) {
      store.kvSet(key,localDraft(capture())).catch(() => {});
    }
  });
  addEventListener('beforeunload',event => {
    if (!locked && (dirty || busy || processing)) { event.preventDefault(); event.returnValue = ''; }
  });
}
