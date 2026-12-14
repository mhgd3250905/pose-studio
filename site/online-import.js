import { captureHubItem } from './hub-save.js';
import { playbackSnapshot } from './online-preview.js';
import { isStillProject } from './static-project.js';
import { english } from './online-language.js';

function readSource(text) {
  text = text.trim();
  if (!text.startsWith('{') && !text.startsWith('[')) return [{code:text}];
  const data = JSON.parse(text);
  const items = data.format === 'pose-studio-library@1' ? data.assets : data;
  if (Array.isArray(items)) {
    const rows = items.filter(row => !row?.deleted && typeof row?.code === 'string');
    if (!rows.length) throw new Error('姿势库中没有可选的作品');
    return rows.map(({name,code}) => ({name,code}));
  }
  const {type,format,name,payload} = data;
  if (!((type === 'pose' && format === 'apply') || (type === 'project' && format === 'project')) ||
      !isStillProject(payload) || !payload.pose || payload.code != null)
    throw new Error('请选择静态姿势或静态工程文件');
  return [{name,payload,type}];
}

function checkResources(spec) {
  if (/"(?:data:|blob:|file:|https?:|\/\/)/i.test(JSON.stringify(spec)) ||
      spec.world?.objects?.some(o => o?.type === 'glb'))
    throw new Error('含外部资源，请先在本机移除后重新导出');
}

async function applyItem({PS,agent,bones}, item, validate) {
  if (item.payload) {
    checkResources(item.payload);
    if (item.type === 'project') validate(item.payload);
    const result = await agent.applySpec(item.payload);
    if (result.warnings?.length) throw new Error(result.warnings.join('，'));
    return item.name;
  }
  const {pose,meta} = PS.parseCode(item.code);
  if (!pose?.q || Array.isArray(pose.q) || typeof pose.q !== 'object' || pose.frames != null)
    throw new Error('请选择有效的静态姿势码');
  if (pose.n?.length || pose.ar?.length || Object.keys(pose.jc || {}).length)
    throw new Error('含私人标注，请先在本机另存无标注的副本');
  for (const [id,q] of Object.entries(pose.q)) {
    if (!Object.hasOwn(bones,id) || !Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite))
      throw new Error('姿势关节不兼容');
  }
  checkResources(pose);
  // A pose code may omit the base, camera or look. Never borrow them from
  // another preview. loadCode also waits for the selected scene to load.
  await agent.applySpec({base:pose.b || 'bboy-stand'});
  await PS.loadCode(item.code,{undoable:false});
  return item.name || meta?.name;
}

export async function mountImport(s,{bar,ready,request,lock,validate,language}) {
  const {userId,region} = window.__STUDIO_ONLINE__;
  const me = await fetch('/api/me',{cache:'no-store',mode:'same-origin'}).then(r=>r.json());
  if (me.user?.id !== userId || me.region !== region) return lock();
  document.title = (english()?'Import a still pose':'导入静态作品')+' · Pose Studio';
  bar.id = 'importPanel';
  bar.innerHTML = `<section>
    <header><strong>导入静态作品</strong><a href="/#studio">取消</a></header>
    <p id="importOwner"></p>
    <div class="importColumns">
      <div>
        <label>姿势库、Hub 静态文件或分享码
          <input id="importFile" type="file" accept=".json,.txt">
        </label>
        <input id="importCode" type="text" aria-label="分享码" placeholder="或粘贴 PS1. / PSA1. 分享码" autocomplete="off">
        <select id="importRow" aria-label="选择一件作品" hidden></select>
        <button id="importPreview" disabled>在本机预览</button>
      </div>
      <figure><img hidden alt="选中作品的实际封面"><figcaption>预览区</figcaption></figure>
    </div>
    <p id="importStatus" role="status">预览不上传文件。另存时只上传选中的静态作品，不含旧版本、参考图和备注。</p>
    <footer><input id="importName" type="text" aria-label="新工程名称" maxlength="120" placeholder="新工程名称" disabled>
      <button class="primary" id="importSave" disabled>另存为私有工程</button></footer>
  </section>`;
  bar.querySelector('header').append(language);
  const get = id => bar.querySelector('#import'+id);
  get('Owner').textContent = '保存到 '+(region === 'cn' ? '中国区' : '海外区')+' · '+me.user.email;
  const file = get('File'), code = get('Code'), select = get('Row'), name = get('Name');
  const preview = get('Preview'), save = get('Save'), image = bar.querySelector('img');
  const status = text => { get('Status').textContent = text; };
  let rows = [], snapshot;
  bar.onkeydown = e => e.stopPropagation();
  function reset() {
    snapshot = null;
    save.disabled = name.disabled = image.hidden = true;
    name.value = '';
    preview.disabled = !rows.length;
    status(rows.length ? '请预览选中的作品，核对画面与账号后再另存。' : '请选择文件或粘贴分享码。');
  }
  function source(items) {
    rows = items;
    select.replaceChildren(...items.map((item,i) => {
      const option = new Option((i+1)+' · '+(item.name || '未命名'),String(i));
      if (item.name) option.translate=false;
      return option;
    }));
    select.hidden = items.length < 2;
    reset();
  }
  select.onchange = reset;
  code.oninput = () => { file.value = ''; source(code.value.trim() ? [{code:code.value.trim()}] : []); };
  async function run(action) {
    bar.querySelector('section').inert = true;
    try { await action(); }
    catch (error) {
      if ([401,403].includes(error.status)) return lock();
      status(error instanceof SyntaxError ? '文件内容无法解析，请检查导出格式。' : error.message);
    } finally { bar.querySelector('section').inert = false; }
  }
  file.onchange = () => run(async()=>{
    code.value = '';
    source([]);
    const selected = file.files[0];
    if (!selected) return;
    if (selected.size > 64*1024**2) throw new Error('文件超过 64 MB，请改用单个姿势分享码');
    source(readSource(await selected.text()));
  });
  preview.onclick = () => run(async()=>{
    reset();
    status('正在本机还原画面…');
    const title = await applyItem(s,rows[select.selectedIndex],validate);
    await ready();
    const payload = captureHubItem('project',s.agent.inspect(),null);
    validate(payload);
    const cover = s.agent.galleryCover();
    snapshot = {payload,cover,preview:playbackSnapshot()};
    image.src = cover;
    image.hidden = name.disabled = save.disabled = false;
    name.value = [...String(title || (english()?'Imported pose':'导入的静态作品')).trim()].slice(0,60).join('');
    status('已在本机预览。另存将创建新工程，同名作品和原文件都会保留。');
  });
  save.onclick = () => run(async()=>{
    if (!snapshot || !name.value.trim()) throw new Error('请预览并填写新工程名称');
    if ([...name.value.trim()].length>60) throw new Error('工程名称不能超过 60 个字符');
    status('正在另存…');
    const row = await request('',{id:null,baseVersion:0,name:name.value.trim(),...snapshot});
    save.disabled = true;
    if (bar.isConnected) location.replace('/edit/?project='+encodeURIComponent(row.id));
  });
}
