// The stage, undo stack, library and mobile drawer all use the same editor instance.
import { mountHubSave } from './hub-save.js';
const $ = id => document.getElementById(id);
const icon = name => {
  const paths = {
    palette: '<path d="M12 21a9 9 0 1 1 9-9c0 3-2.2 4.2-4.6 4.2H15c-2.5 0 .7 4.8-3 4.8Z"/><circle cx="7.3" cy="12" r=".65"/><circle cx="10" cy="7.7" r=".65"/><circle cx="15.2" cy="8" r=".65"/>',
    pants: '<path d="M6 3h12l2 18h-6l-2-12-2 12H4zM6 6h12"/>',
    shoe: '<path d="M3 10v7a2 2 0 0 0 2 2h15c1 0 2-3 0-5l-4-2-6-6c-1 3-4 4-7 2zm0 6h18M12 9l-2 2m5 0-2 2"/>',
    play: '<path fill="currentColor" d="M6 4 20 12 6 20z"/>',
    check: '<path d="m5 12 4 4 10-10"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 8h4M17 8h4M3 16h4M17 16h4M10 9.5l5 2.5-5 2.5z"/>',
  };
  return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || '<use href="#i-'+name+'"/>') + '</svg>';
};
const options = entries => entries.map(x => '<option value="'+x.id+'">'+x.name+'</option>').join('');
const thumb = (kind, id) => '<img loading="lazy" decoding="async" draggable="false" alt="" src="./studio-previews/'+kind+'-'+id+'.webp">';
const card = (kind,x) => `<button type="button" class="nx-card" data-kind="${kind}" data-id="${x.id}" title="${x.sub || x.name}" aria-pressed="false">
  <span>${thumb(kind,x.id)}<i>${icon('check')}</i></span><b>${x.name}</b></button>`;
const colors = (kind, list, custom = false) => `<div class="nx-swatches">${list.map(c => {
  const fill = c.swatch ? 'linear-gradient(135deg,'+c.swatch[0]+' 48%,'+c.swatch[1]+' 49% 73%,'+c.swatch[2]+' 74%)' : c.base || c.hex;
  return `<button type="button" data-kind="${kind}" data-id="${c.id}" title="${c.name}" aria-label="${c.name}" aria-pressed="false" style="--fill:${fill}"></button>`;
}).join('')}${custom ? `<label class="nx-custom" title="自选颜色">${icon('plus')}<input type="color" data-color="${kind}" aria-label="自选颜色"></label>` : ''}</div>`;
const slots = [['top','上衣','shirt'],['bottom','下装','pants'],['footwear','鞋子','shoe']];
const looks = {wear:'穿搭', body:'体型', hair:'发型', face:'表情', art:'画风', scene:'场景'};
const isPortrait = key => key === 'hair' || key === 'face';
const preferred = ['vinyl-toy','wool-felt','court-ink','pop-noir','risograph','concept-paint','fashion-ink','ghibli','cel-anime','indie','pen','oil-classic','arcane'];
const preferredScenes = ['suede-dohyo','felt-stage','battle-stage','graffiti-cypher','neon-block','dancehall','rooftop','court','stage'];
const rail = [
  ['style','shirt','造型'],['art','palette','画风'],['scene','image','场景'],
  ['pose','rig','摆姿'],['anno','note','标注'],['library','folder','作品库'],
  ...(!window.__STUDIO_ONLINE__ ? [['mocap','film','动捕']] : []),
];
function garmentPanel(w) {
  if (!w) return '<p>服装资源加载失败。请检查连接后重试。</p><button data-reload>重新加载</button>';
  const presets = w.palettes.looks.filter(x => x.id.startsWith('flow-'));
  return `<div class="nx-subhead">推荐套装<button id="nxInspect" type="button">素体检查</button></div>
    <div class="nx-grid nx-outfits">${presets.map(x => card('wear',x)).join('')}</div>
    <div role="status" id="nxWearNotice" hidden></div>
    ${slots.map(([key,name,symbol])=>{
      const items=w.catalog.slots[key];
      return `<div class="nx-piece"><label>${icon(symbol)}${name}
        <select aria-label="${name}" data-garment="${key}">
          ${options(items.filter(x=>x.fit==='next3'||x.id==='none'))}
          <optgroup label="旧款 · 兼容穿搭">${options(items.filter(x=>!x.fit&&x.id!=='none'))}</optgroup>
        </select></label>
        ${colors(key,w.palettes[key],key!=='footwear')}</div>`;
    }).join('')}`;
}
function bodyPanel(bs, gf, lao) {
  if (!bs) return '<p>当前兼容模型不支持参数化体型调节，请切换至 Next 03。</p>';
  const head = bs.params.find(p => p.id === 'headSize');
  const frameParams = bs.params.filter(p => p.group === 'frame' && p !== head);
  const contourParams = bs.params.filter(p => p.group === 'contour');
  const sliderRow = p => `<div class="nx-body-row">
    <label for="nxBs_${p.id}"><span>${p.label}</span><output data-bs-out="${p.id}">0%</output></label>
    <input id="nxBs_${p.id}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="0" data-body-param="${p.id}">
  </div>`;
  return `<div class="nx-body-stats" id="nxBodyStats">
      <div><small>身高</small><b data-bm="stature">—</b></div>
      <div><small>肩宽</small><b data-bm="shoulder">—</b></div>
      <div><small>腿长</small><b data-bm="leg">—</b></div>
      <div><small>头身比</small><b data-bm="ratio">—</b></div>
    </div>
    <div class="nx-body-toolbar">
      <label class="nx-body-pin" title="调节头部大小、腿长或躯干长时保持总身高不变">
        <input type="checkbox" id="nxPinHeight" checked><span>锁定身高</span>
      </label>
      <button type="button" id="nxBodyReset" class="nx-link-btn">重置默认</button>
    </div>
    <div class="nx-head-size">
      ${sliderRow(head)}
      <div class="nx-head-steps">
        <button type="button" data-head-size="-15" aria-pressed="false">小头 −15%</button>
        <button type="button" data-head-size="-8" aria-pressed="false">稍小 −8%</button>
        <button type="button" data-head-size="0" aria-pressed="false">还原 0%</button>
      </div>
    </div>
    <div class="nx-subhead">体型预设</div>
    <div class="nx-body-presets">${bs.presets.map(p =>
      `<button type="button" class="nx-body-preset" data-body-preset="${p.id}" title="${p.sub}" aria-pressed="false"><b>${p.name}</b><small>${p.sub}</small></button>`
    ).join('')}</div>
    <div class="nx-piece">
      <div class="nx-subhead">骨架与比例</div>
      <div class="nx-body-sliders">${frameParams.map(sliderRow).join('')}</div>
    </div>
    <div class="nx-piece">
      <div class="nx-subhead">围度与肌群</div>
      <div class="nx-body-sliders">${contourParams.map(sliderRow).join('')}</div>
    </div>
    <div class="nx-piece nx-cloth-fit-box">
      <div class="nx-subhead">服装防穿模与贴合</div>
      <label class="nx-body-toggle"><input type="checkbox" id="nxClothFit" ${gf?.enabled !== false ? 'checked' : ''}><span>BVH 保褶防穿模</span></label>
      <label class="nx-body-toggle"><input type="checkbox" id="nxLayerAO" ${lao?.enabled !== false ? 'checked' : ''}><span>层间接触阴影 AO</span></label>
      <div class="nx-cloth-stats" id="nxClothStats">等待服装检测…</div>
    </div>`;
}
function buildLooks(s) {
  const pane=document.createElement('div');
  pane.id='studioLooks';
  const h=s.hair,f=s.face;
  const order = x => preferred.includes(x.id) ? preferred.indexOf(x.id) : preferred.length;
  const sceneOrder = x => preferredScenes.includes(x.id) ? preferredScenes.indexOf(x.id) : preferredScenes.length;
  const grid = (kind,items,cls='') => '<div class="nx-grid '+cls+'">'+items.map(x=>card(kind,x)).join('')+'</div>';
  pane.innerHTML = `${!window.__STUDIO_ONLINE__ ? `<div id="nxCharPanel" class="nx-char-panel">
      <div class="nx-subhead"><span>人物角色</span><button id="nxImportVrm" type="button" class="nx-vrm-btn" title="读取带内嵌资源的 VRM 1.0 (.vrm)；请另行保留可编辑的 .vroid 工程">${icon('upload')}导入 VRM</button></div>
      <div id="nxCharList" class="nx-char-list"></div>
      <div id="nx06" hidden>
        <div class="nx06-row" role="group" aria-label="运动展示角色">
          <button type="button" data-next06-id="yellow">运动黄人</button>
          <button type="button" data-next06-id="black">黑衣战神</button>
        </div>
        <div class="nx06-row nx06-play" role="group" aria-label="动作演示">
          <button type="button" data-next06-play="SixStep">六步</button>
          <button type="button" data-next06-play="Flare">托马斯</button>
        </div>
        <p id="nx06Fixed" class="nx-char-hint" hidden>黑衣战神的外观固定。可切换动作、摆姿和调整镜头。</p>
        <div id="nx06Look" hidden>
          <div class="nx-subhead"><span>渲染</span><button type="button" id="nx06Reset" title="恢复默认材质、配色和眼神">恢复默认</button></div>
          <div class="nx06-row" role="group" aria-label="运动黄人渲染">
            <button type="button" data-next06-style="original">原材质</button>
            <button type="button" data-next06-style="court-ink">日漫线影</button>
          </div>
          <div class="nx-subhead"><span>配色</span></div>
          <div class="nx06-row">
            ${[['body','肤色'],['shorts','短裤'],['accent','饰条'],['shoes','鞋子']].map(([key,title])=>
              `<label><input type="color" data-next06-look="${key}">${title}</label>`).join('')}
          </div>
          <div class="nx-subhead"><span>眼神</span></div>
          <div class="nx06-row" role="group" aria-label="眼神">
            ${[['focus','专注'],['calm','平静'],['sharp','锐利'],['closed','闭眼'],['none','隐藏']].map(([key,title])=>
              `<button type="button" data-next06-eyes="${key}">${title}</button>`).join('')}
          </div>
          <label class="nx06-range">倾角<input type="range" min="-15" max="15" step="1" data-next06-look="tilt"><output></output></label>
          <label class="nx06-range">开合<input type="range" min="0.35" max="1.45" step="0.01" data-next06-look="openness"><output></output></label>
        </div>
      </div>
      <div id="nxCharMissing" class="nx-char-missing" hidden><span></span><button type="button" id="nxCharRelink">重新选择 .vrm</button></div>
      <p class="nx-char-hint">支持选文件或拖入 VRM 1.0 (.vrm)，请保留可编辑的 .vroid 原工程；仅存于本机浏览器。</p>
      <a id="nxGlbPose" class="nx-vrm-btn" style="margin-top:8px;text-decoration:none" href="./glb-pose.html" target="_blank" rel="noopener">GLB 动画与摆姿 ↗</a>
    </div>
    <div id="nxVrmInfo" class="nx-vrm-info" hidden></div>` : ''}
    <section data-shelf="wear">${garmentPanel(s.wardrobe)}</section>
    <section data-shelf="body" hidden>${bodyPanel(s.bodyShape, s.garmentFit, s.layerAO)}</section>
    <section data-shelf="hair" hidden>
      <div class="nx-subhead">精选发型</div>${grid('hair',h.styles.filter(x=>x.featured),'nx-heads')}
      <div class="nx-piece" id="nxHairTint"><div class="nx-subhead">发色</div>${colors('color',h.colors)}</div>
      <div class="nx-piece" id="nxCapTint" hidden><div class="nx-subhead">配件颜色</div>${colors('cap',h.caps)}</div>
      <details><summary>更多发型与帽子</summary>${grid('hair',h.styles.filter(x=>!x.featured))}</details>
    </section>
    <section data-shelf="face" hidden>
      <div id="nxFeltFaceBar" class="nx-felt-facebar" hidden>
        <span>Next 04 表情五官</span>
        <button type="button" class="nx-felt-chip" data-felt-face="1">开启五官</button>
      </div>
      ${grid('face',f.presets)}
      <div class="nx-piece">${[['eye','眼睛',f.eyes],['brow','眉毛',f.brows],['mouth','嘴巴',f.mouths]].map(([key,label,items])=>
        `<label>${label}<select data-feature="${key}">${options(items)}</select></label>`).join('')}</div>
    </section>
    <section data-shelf="art" hidden><div id="nxVrmArtNote" class="nx-vrm-note" hidden>当前为 VRoid 角色（保留原 MToon 材质），画风滤镜仅作用于 Next 03，切回后自动恢复。</div>${grid('art',[...s.art.catalog].sort((a,b)=>order(a)-order(b)),'nx-tiles')}</section>
    <section data-shelf="scene" hidden>${grid('scene',[...s.scene.catalog].sort((a,b)=>sceneOrder(a)-sceneOrder(b)),'nx-tiles')}</section>
    ${!window.__STUDIO_ONLINE__ ? '<section data-shelf="mocap" hidden></section>' : ''}`;
  return pane;
}
function mountEditor(s) {
  if (!window.__STUDIO_ONLINE__) mountHubSave(s);
  const app=$('app'), main=app.querySelector('main'), stage=$('stage');
  const w=s.wardrobe, pane=buildLooks(s);
  const phone=()=>document.documentElement.classList.contains('m-on');
  const openBody = s.bodyShape && new URLSearchParams(location.search).get('part') === 'body';
  let area='style', part=openBody?'body':'wear', section=part, previousCamera=null;
  app.querySelector('.brand .ver').textContent='V4';
  main.insertAdjacentHTML('afterbegin',`<nav id="nxRail" aria-label="工作区">
    ${rail.map(([id,symbol,text])=>`<button type="button" data-area="${id}" aria-pressed="false">${icon(symbol)}${text}</button>`).join('')}
    <a href="?studio=classic" title="打开旧版工作台">${icon('history')}旧版</a></nav>
    <aside id="nxSide">
      <header><h2 id="nxTitle">角色造型</h2><span id="nxVersion">${w?.catalog.body==='body-next3.glb'?'Next 03':'兼容模式'}</span></header>
      <div id="nxTabs">${['wear','body','hair','face'].filter(k=>k!=='body'||!!s.bodyShape).map(k=>`<button data-part="${k}">${looks[k]}</button>`).join('')}</div>
      <div id="nxScroll"></div>
    </aside>`);
  stage.insertAdjacentHTML('beforeend',`<div id="nxMedia" class="ov">
      <button data-jump="art">${icon('palette')}<span></span></button><i></i>
      <button data-jump="scene">${icon('image')}<span></span></button></div>
    <div id="nxZoom" class="ov"><button id="nxIn" title="放大" aria-label="放大">${icon('plus')}</button>
      <button id="nxFrame" title="全身取景" aria-label="全身取景">${icon('focus')}</button>
      <button id="nxOut" title="缩小" aria-label="缩小">${icon('minus')}</button></div>`);
  const base=$('baseRow');
  $('baseBar').querySelector('.lab').textContent='动作';
  base.insertAdjacentHTML('beforebegin','<button id="nxPrev" aria-label="上一组动作">'+icon('chevron-left')+'</button>');
  base.insertAdjacentHTML('afterend','<button id="nxNext" aria-label="下一组动作">'+icon('chevron-right')+'</button>');
  for(const b of base.querySelectorAll('[data-base]')){
    const id=b.dataset.base;
    const label = b.textContent;
    b.innerHTML='<span>'+(s.PS.STATIC_IDS.includes(id)?thumb('pose',id):icon('play'))+'</span><b>'+label+'</b>';
  }
  const scrollBy = d => base.scrollBy({left:d*base.clientWidth*.75,behavior:'smooth'});
  $('nxPrev').onclick=()=>scrollBy(-1);
  $('nxNext').onclick=()=>scrollBy(1);
  function scrollButtons(){
    $('nxPrev').disabled = base.scrollLeft<2;
    $('nxNext').disabled = base.scrollLeft+base.clientWidth>=base.scrollWidth-2;
  }
  function revealPose(){
    if (phone()) return;
    const active=base.querySelector('button.on');
    if (active) active.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  requestAnimationFrame(revealPose);
  s.PS.on('base',()=>requestAnimationFrame(revealPose));
  base.addEventListener('scroll',scrollButtons,{passive:true});
  new ResizeObserver(scrollButtons).observe(base);
  base.addEventListener('wheel',e=>{
    if(!e.deltaX && e.deltaY && base.scrollWidth>base.clientWidth){e.preventDefault();base.scrollLeft+=e.deltaY;}
  },{passive:false});
  function frameHead(){
    const T=s.mob.THREE,head=s.bones.head;
    if(!head||!s.anim?.static) return;
    previousCamera ??= s.camState();
    head.updateWorldMatrix(true,false);
    const target=head.localToWorld(new T.Vector3(0,s.character?.isFelt04 ? .08 : .04,0));
    const dir=new T.Vector3(section==='face'?.14:.56,.08,1).normalize().applyQuaternion(head.getWorldQuaternion(new T.Quaternion()));
    const height=section==='face'?.46:.66;
    const p=target.clone().addScaledVector(dir,height/(2*Math.tan(11*Math.PI/180)));
    s.applyCamState({p:p.toArray(),t:target.toArray(),f:22});
  }
  function endPortrait(){
    if (!previousCamera) return;
    const camera=previousCamera; previousCamera=null;
    s.applyCamState(camera);
  }
  function edit(on){
    if(on)endPortrait();
    s.viewOverlay.setClean(!on,{silent:true});
    app.classList.toggle('nx-edit',on);
  }
  let mocapCtrl = null;
  let mocapInitPromise = null;
  function ensureMocap() {
    if (window.__STUDIO_ONLINE__) return Promise.resolve(null);
    if (mocapCtrl) return Promise.resolve(mocapCtrl);
    if (!mocapInitPromise) {
      mocapInitPromise = import('./mocap-panel.js').then(mod => {
        mocapCtrl = s.mocap || mod.createMocapController(s);
        s.mocap = mocapCtrl;
        const shelf = pane.querySelector('[data-shelf="mocap"]');
        if (shelf) mocapCtrl.mountPanel(shelf);
        return mocapCtrl;
      });
    }
    return mocapInitPromise;
  }
  function renderSection(key) {
    if (key === 'mocap' && !window.__STUDIO_ONLINE__) {
      section = 'mocap';
      $('nxTitle').textContent = '动捕工程';
      $('nxVersion').textContent = window.__STUDIO_LOCAL_FS__ ? '本机联调' : '序列播放';
      $('nxTabs').hidden = true;
      const charPanel = pane.querySelector('#nxCharPanel');
      const vrmInfo = pane.querySelector('#nxVrmInfo');
      if (charPanel) charPanel.hidden = true;
      if (vrmInfo) vrmInfo.hidden = true;
      for (const p of pane.querySelectorAll('[data-shelf]')) p.hidden = p.dataset.shelf !== 'mocap';
      pane.parentElement.scrollTop = 0;
      edit(false);
      endPortrait();
      ensureMocap().then(c => c?.refreshProjects?.()).catch(console.warn);
      return;
    }
    if(!Object.hasOwn(looks,key))return;
    const charKind=s.character?.current?.kind || 'native';
    const is06=charKind==='next06';
    if(is06 && key!=='scene')key='wear';
    section=key;
    if(!['art','scene'].includes(key))part=key;
    const tabbed=part===key;
    const isVrm=charKind==='vrm';
    const isFelt04=charKind==='felt04';
    if (isFelt04 && tabbed && key !== 'wear' && key !== 'face') { key = 'wear'; section = 'wear'; part = 'wear'; }
    const showFeltInfo = tabbed && isFelt04 && key === 'wear';
    const showVrmInfo = tabbed && isVrm;
    $('nxTitle').textContent=tabbed?'角色造型':key==='art'?'美术画风':'场景背景';
    $('nxVersion').textContent=tabbed?(is06?'Next 06':isVrm?'VRM 1.0':isFelt04?'Next 04 毛毡':w?.catalog.body==='body-next3.glb'?'Next 03':'兼容模式'):
      (key==='art'?s.art.catalog.length+' 种画风':s.scene.catalog.length+' 个场景');
    $('nxTabs').hidden=!tabbed || isVrm || is06;
    for(const b of $('nxTabs').children){
      b.hidden = isFelt04 && (b.dataset.part === 'body' || b.dataset.part === 'hair');
      b.setAttribute('aria-pressed',b.dataset.part===key);
    }
    const charPanel=pane.querySelector('#nxCharPanel');
    const vrmInfo=pane.querySelector('#nxVrmInfo');
    if(charPanel)charPanel.hidden=!tabbed || key==='body' || (isFelt04 && key==='face');
    if(vrmInfo)vrmInfo.hidden=!(showFeltInfo || showVrmInfo);
    for(const p of pane.querySelectorAll('[data-shelf]'))p.hidden=p.dataset.shelf!==key || showFeltInfo || showVrmInfo || (tabbed && is06);
    pane.parentElement.scrollTop=0;
    edit(false);
    if(isPortrait(key) && !isVrm)frameHead();else endPortrait();
    sync();
  }
  function navigate(next){
    if(phone())return;
    if(next==='art' && s.character?.current?.kind==='next06')next='style';
    area=next;
    app.dataset.area=next;
    if(next==='library')dispatchEvent(new Event('studio-library'));
    if(app.classList.contains('focus'))$('focusBtn').click();
    for(const b of $('nxRail').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.area===next);
    const design=next==='style'||next==='art'||next==='scene'||next==='mocap';
    $('nxSide').hidden=!design;
    if(design)renderSection(next==='style'?part:next);
    else {
      endPortrait();
      edit(next!=='library');
      if(next!=='library') s.PS.showTab(next==='pose'?'joint':next==='anno'?'anno':'asset');
    }
  }
  function mount(){
    const host=phone() ? $('mStudioMount') : $('nxScroll');
    if(!host){ $('nxScroll').append(pane); return; }
    host.append(pane);
    if(phone()) {
      endPortrait();
      dispatchEvent(new CustomEvent('studio-section',{detail:part}));
    } else navigate('style');
  }
  function syncBodyReadouts(bs) {
    const m = bs.measurements();
    const setBm = (k, txt) => { pane.querySelector(`[data-bm="${k}"]`).textContent = txt; };
    setBm('stature', m.statureCm + ' cm');
    setBm('shoulder', m.shoulderCm + ' cm');
    setBm('leg', m.legCm + ' cm');
    setBm('ratio', m.headRatio + ' 头');
    const { headSize } = bs.state;
    for (const b of pane.querySelectorAll('[data-head-size]')) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.headSize) === headSize));
    }
  }
  function sync(){
    if(!pane.isConnected)return;
    const hair=s.hair.state;
    const outfit=w?.selection, palette=w?.colors;
    const look=w?.palettes.looks.find(x=>slots.every(([k])=>x[k]===outfit[k] && x.colors[k]===palette[k]));
    const active={
      art:s.art.style,scene:s.scene.id,hair:hair.style,face:s.face.matchPreset(),
      color:hair.color,cap:hair.cap,wear:w?.inspecting?null:look?.id,...palette,
    };
    for(const b of pane.querySelectorAll('[data-kind]')){
      const pressed=String(active[b.dataset.kind]===b.dataset.id);
      if (b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
    }
    for(const el of pane.querySelectorAll('[data-feature]'))el.value=s.face.expr[el.dataset.feature];
    $('nxCapTint').hidden=!s.hair.hasCapColor(hair.style);
    $('nxHairTint').hidden=hair.style==='none';
    if(!s.hair.styles.find(x=>x.id===hair.style)?.featured)pane.querySelector('details').open=true;
    if(w){
      for(const el of pane.querySelectorAll('[data-garment]'))el.value=outfit[el.dataset.garment];
      for(const el of pane.querySelectorAll('[data-color]')){
        const key=el.dataset.color, color=palette[key];
        el.value=w.palettes[key].find(x=>x.id===color)?.base || color;
        el.parentElement.classList.toggle('chosen',color.startsWith('#'));
        el.parentElement.style.setProperty('--custom',el.value);
      }
      $('nxInspect').textContent=w.inspecting?'恢复穿搭':'素体检查';
      const notice=$('nxWearNotice');
      notice.hidden=!(w.failedGarments.length||w.busy||w.inspecting);
      notice.textContent=w.busy?'正在换装…':w.failedGarments.length?'部分衣物加载失败，点击对应款式重试。':w.inspecting?'正在检查素体，选款即可恢复穿搭。':'';
    }
    const hudCk = s.character?.current?.kind || 'native';
    const hudFeltMat = hudCk === 'felt04'
      ? (s.character?.feltMaterials || []).find(m => m.id === (s.character?.feltMaterial || 'wool-felt'))
      : null;
    const hudFeltSuit = hudCk === 'felt04' && s.character?.feltSuit && s.character.feltSuit !== 'bare'
      ? (s.character?.feltSuits || []).find(u => u.id === s.character.feltSuit)
      : null;
    const hudFeltCombo = hudCk === 'felt04' && !hudFeltSuit
      ? [
          s.character?.feltTop && s.character.feltTop !== 'none'
            ? (s.character.feltTops || []).find(x => x.id === s.character.feltTop)?.short
            : null,
          s.character?.feltBottom && s.character.feltBottom !== 'none'
            ? (s.character.feltBottoms || []).find(x => x.id === s.character.feltBottom)?.short
            : null,
        ].filter(Boolean).join('+')
      : '';
    const hudFeltTag = hudFeltSuit?.short || hudFeltCombo;
    $('nxMedia').querySelector('[data-jump="art"] span').textContent = hudCk === 'felt04'
      ? `Next 04 · ${hudFeltMat?.name || '手工毛毡'}${hudFeltTag ? ' · ' + hudFeltTag : ''}`
      : hudCk === 'vrm'
        ? `VRM · ${s.character.current.name}`
        : hudCk === 'next06' ? `Next 06 · ${s.character.current.name}` : s.art.names[s.art.style];
    $('nxMedia').querySelector('[data-jump="scene"] span').textContent=s.scene.names[s.scene.id];
    const bs = s.bodyShape;
    if (bs) {
      const st = bs.state, activePreset = bs.matchPreset();
      syncBodyReadouts(bs);
      const pinEl = pane.querySelector('#nxPinHeight');
      if (pinEl) pinEl.checked = !!st.pinHeight;
      for (const b of pane.querySelectorAll('[data-body-preset]')) {
        b.setAttribute('aria-pressed', String(b.dataset.bodyPreset === activePreset));
      }
      for (const inp of pane.querySelectorAll('[data-body-param]')) {
        const id = inp.dataset.bodyParam, val = st[id] ?? 0;
        if (shapeFrame && document.activeElement === inp) continue;
        if (inp.value !== String(val)) inp.value = String(val);
        const out = pane.querySelector(`[data-bs-out="${id}"]`);
        if (out) out.textContent = (val > 0 ? '+' : '') + val + '%';
      }
      const cfEl = pane.querySelector('#nxClothFit');
      if (cfEl && s.garmentFit) cfEl.checked = !!s.garmentFit.enabled;
      const aoEl = pane.querySelector('#nxLayerAO');
      if (aoEl && s.layerAO) aoEl.checked = !!s.layerAO.enabled;
      const csEl = pane.querySelector('#nxClothStats');
      if (csEl) {
        const gs = s.garmentFit?.stats, as = s.layerAO?.stats;
        if (!gs?.enabled) csEl.textContent = 'BVH 防穿模已关闭';
        else if (!gs.activeGarments) csEl.textContent = '当前为素体（无服装）';
        else csEl.textContent = `已护航 ${gs.activeGarments} 件服装 · 推离 ${gs.pushedVerts} 点（最大 ${gs.maxPushMm} mm）` + (as?.enabled ? ` · 接触阴影 ${as.shadedVerts} 点` : '');
      }
    }
    const vrmArtNote=pane.querySelector('#nxVrmArtNote');
    if(vrmArtNote){
      const ck=s.character?.current?.kind || 'native';
      vrmArtNote.hidden=ck==='native';
      if(ck==='felt04')vrmArtNote.textContent='当前为独立人体 Next 04 融接素体（画风滤镜仅作用于 Next 03）；可在「人物」面板实时切换 4 种专属零接缝融接材质（手工毛毡 / 麂皮植绒 / 素烧陶泥 / 柔雾软蜡），场景、动捕与运镜均可直接使用。';
      else if(ck==='vrm')vrmArtNote.textContent='当前为 VRoid 角色（保留原 MToon 材质），画风滤镜仅作用于 Next 03，切回后自动恢复。';
    }
    syncCharacterUI();
  }
  const escHtml = str => String(str ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  let charSyncSeq = 0;
  function syncNext06(info) {
    const panel = pane.querySelector('#nx06');
    const active = info.kind === 'next06';
    panel.hidden = !active;
    if (!active) return;
    pane.querySelector('#nxGlbPose').href=info.id==='yellow'?'./glb-pose.html?model=next06-yellow':'./glb-pose.html';
    for (const b of panel.querySelectorAll('[data-next06-id]')) b.setAttribute('aria-pressed', b.dataset.next06Id === info.id);
    const look = info.next06Look;
    const controls = panel.querySelector('#nx06Look');
    panel.querySelector('#nx06Fixed').hidden = info.id !== 'black';
    controls.hidden = info.id !== 'yellow' || !look;
    if (controls.hidden) return;
    for (const b of controls.querySelectorAll('[data-next06-style]')) b.setAttribute('aria-pressed', b.dataset.next06Style === look.style);
    for (const b of controls.querySelectorAll('[data-next06-eyes]')) b.setAttribute('aria-pressed', b.dataset.next06Eyes === look.eyes);
    for (const input of controls.querySelectorAll('[data-next06-look]')) {
      const key = input.dataset.next06Look;
      if (input.value !== String(look[key])) input.value = look[key];
      if (input.type !== 'range') continue;
      input.parentElement.hidden = look.eyes === 'none' || (key === 'openness' && look.eyes === 'closed');
      input.nextElementSibling.value = key === 'tilt' ? input.value + '°' : Math.round(input.valueAsNumber * 100) + '%';
    }
  }
  async function syncCharacterUI() {
    const listBox = pane.querySelector('#nxCharList');
    if (!listBox || !s.character || window.__STUDIO_ONLINE__) return;
    const seq = ++charSyncSeq;
    const info = s.character.current;
    const isVrm = info.kind === 'vrm';
    const isFelt04 = info.kind === 'felt04';
    const is06 = info.kind === 'next06';
    const isCustom = isVrm || isFelt04 || is06;
    app.classList.toggle('nx-next06', is06);
    const mobileWear = $('mStudioSections')?.querySelector('[data-studio-section="wear"]');
    if (mobileWear && is06 && !mobileWear.dataset.before06) {
      mobileWear.dataset.before06 = mobileWear.textContent;
      mobileWear.textContent = '人物';
    } else if (mobileWear && !is06 && mobileWear.dataset.before06) {
      mobileWear.textContent = mobileWear.dataset.before06;
      delete mobileWear.dataset.before06;
    }
    if (is06 && !['wear','scene','mocap'].includes(section)) {
      part = 'wear';
      if (phone()) dispatchEvent(new CustomEvent('studio-section', { detail: 'wear' }));
      else if (area === 'art') navigate('style');
      else renderSection('wear');
      return;
    }
    syncNext06(info);
    const tabbed = !['art', 'scene', 'mocap'].includes(section);
    if (tabbed) {
      if (isFelt04 && section !== 'wear' && section !== 'face') { section = 'wear'; part = 'wear'; }
      const showFeltInfo = isFelt04 && section === 'wear';
      const showVrmInfo = isVrm;
      $('nxVersion').textContent = is06 ? 'Next 06' : isVrm ? 'VRM 1.0' : isFelt04 ? 'Next 04 毛毡' : (w?.catalog.body === 'body-next3.glb' ? 'Next 03' : '兼容模式');
      $('nxTabs').hidden = isVrm || is06;
      for (const b of $('nxTabs').children) {
        b.hidden = isFelt04 && (b.dataset.part === 'body' || b.dataset.part === 'hair');
        b.setAttribute('aria-pressed', b.dataset.part === section);
      }
      const charPanel = pane.querySelector('#nxCharPanel');
      if (charPanel) charPanel.hidden = section === 'body' || (isFelt04 && section === 'face');
      const vrmInfo = pane.querySelector('#nxVrmInfo');
      if (vrmInfo) vrmInfo.hidden = !(showFeltInfo || showVrmInfo);
      for (const p of pane.querySelectorAll('[data-shelf]')) p.hidden = p.dataset.shelf !== section || showFeltInfo || showVrmInfo || is06;
    }
    const faceBar = pane.querySelector('#nxFeltFaceBar');
    if (faceBar) {
      faceBar.hidden = !isFelt04;
      if (isFelt04) {
        const faceOn = (info.feltFace || s.character?.feltFace || 'none') === 'bead';
        const btn = faceBar.querySelector('[data-felt-face]');
        if (btn) {
          btn.classList.toggle('on', faceOn);
          btn.setAttribute('aria-pressed', String(faceOn));
          btn.textContent = faceOn ? '五官已开启（点此切素面）' : '当前素面（点此开启五官）';
        }
      }
    }
    const missEl = pane.querySelector('#nxCharMissing');
    if (missEl) {
      missEl.hidden = !info.pendingCharRef;
      if (info.pendingCharRef) {
        missEl.querySelector('span').textContent = `当前作品引用的 VRM「${info.pendingCharRef.name || info.pendingCharRef.id}」不在本机库中`;
      }
    }
    const vrmInfo = pane.querySelector('#nxVrmInfo');
    if (vrmInfo && isFelt04) {
      const bs = info.boneSummary || {};
      const activeMat = info.feltMaterial || s.character?.feltMaterial || 'wool-felt';
      const mats = info.feltMaterials || s.character?.feltMaterials || [];
      const activeSuit = info.feltSuit || s.character?.feltSuit || 'bare';
      const activeTop = activeSuit === 'bare' ? (info.feltTop || s.character?.feltTop || 'none') : 'none';
      const activeBottom = activeSuit === 'bare' ? (info.feltBottom || s.character?.feltBottom || 'none') : 'none';
      const topColor = info.feltTopColor || s.character?.feltTopColor || '#355c87';
      const bottomColor = info.feltBottomColor || s.character?.feltBottomColor || '#282e38';
      const tops = info.feltTops || s.character?.feltTops || [];
      const bottoms = info.feltBottoms || s.character?.feltBottoms || [];
      const topSwatches = info.feltTopSwatches || s.character?.feltTopSwatches || [];
      const bottomSwatches = info.feltBottomSwatches || s.character?.feltBottomSwatches || [];
      const shoesOn = !!(info.feltShoes ?? s.character?.feltShoes);
      const activeShoeStyle = info.feltShoeStyle || s.character?.feltShoeStyle || 'retro-runner';
      const activeShoeColor = info.feltShoeColor || s.character?.feltShoeColor || 'bruce-yellow';
      const shoeStyles = info.feltShoeStyles || s.character?.feltShoeStyles || [];
      const shoeColorwaysMap = info.feltShoeColorways || s.character?.feltShoeColorways || {};
      const shoeColors = shoeColorwaysMap[activeShoeStyle] || [];
      const activeShoePreset = shoeColors.find(c => c.id === activeShoeColor);
      const shoePickerHex = activeShoePreset?.primary || (/^#[0-9a-f]{6}$/i.test(activeShoeColor) ? activeShoeColor : '#c8242b');
      const faceOn = (info.feltFace || s.character?.feltFace || 'none') === 'bead';
      const activeHair = info.feltHair || s.character?.feltHair || 'none';
      const hairColor = info.feltHairColor || s.character?.feltHairColor || '#2b2833';
      const hairs = info.feltHairs || s.character?.feltHairs || [];
      const hairSwatches = info.feltHairSwatches || s.character?.feltHairSwatches || [];
      const triTxt = bs.triangleCount ? ` · ${(bs.triangleCount / 1000).toFixed(0)}k 面` : '';
      const matBtns = mats.map(m => `<button type="button" class="nx-felt-mat${activeMat === m.id ? ' on' : ''}" data-felt-mat="${escHtml(m.id)}" aria-pressed="${activeMat === m.id}" title="${escHtml(m.sub)}">
          <span class="nx-felt-sw" style="background:${m.sw}"></span>
          <span class="nx-felt-tx"><b>${escHtml(m.name)}</b><small>${m.usesPile ? '真实微绒' : '平滑表面'}</small></span>
        </button>`).join('');
      const isBare = activeSuit === 'bare' && activeTop === 'none' && activeBottom === 'none';
      const isShortSet = activeSuit === 'bare' && activeTop === 'short-sleeve' && activeBottom === 'shorts';
      const isLongSet = activeSuit === 'bare' && activeTop === 'long-sleeve' && activeBottom === 'long-pants';
      const isBruce = activeSuit === 'bruce-lee';
      const coordinated = (info.feltLooks || []).map(l => {
        const on = activeTop === l.top && activeBottom === l.bottom && topColor === l.topColor &&
          bottomColor === l.bottomColor && activeHair === l.hair && hairColor === l.hairColor &&
          shoesOn && activeShoeStyle === l.shoeStyle && activeShoeColor === l.shoeColor && activeMat === l.material;
        return `<button type="button" class="nx-felt-chip${on ? ' on' : ''}" data-felt-preset="${l.id}" aria-pressed="${on}"
          title="套用服装、配色、发型、鞋和材质"><i style="background:linear-gradient(135deg,${l.topColor} 50%,${l.bottomColor} 50%)"></i>${escHtml(l.name)}</button>`;
      }).join('');
      const topSegs = tops.map(t => `<button type="button" class="nx-felt-seg${activeTop === t.id ? ' on' : ''}" data-felt-top="${escHtml(t.id)}" title="${escHtml(t.name)}" aria-pressed="${activeTop === t.id}">${escHtml(t.short)}</button>`).join('');
      const botSegs = bottoms.map(b => `<button type="button" class="nx-felt-seg${activeBottom === b.id ? ' on' : ''}" data-felt-bottom="${escHtml(b.id)}" title="${escHtml(b.name)}" aria-pressed="${activeBottom === b.id}">${escHtml(b.short)}</button>`).join('');
      const topDots = topSwatches.map(sw => `<button type="button" class="nx-felt-dot${topColor.toLowerCase() === sw.hex.toLowerCase() && activeTop !== 'none' ? ' on' : ''}" data-felt-top-color="${escHtml(sw.hex)}" style="--c:${escHtml(sw.hex)}" title="上装 · ${escHtml(sw.name)}" aria-label="上装颜色 ${escHtml(sw.name)}"></button>`).join('');
      const botDots = bottomSwatches.map(sw => `<button type="button" class="nx-felt-dot${bottomColor.toLowerCase() === sw.hex.toLowerCase() && activeBottom !== 'none' ? ' on' : ''}" data-felt-bottom-color="${escHtml(sw.hex)}" style="--c:${escHtml(sw.hex)}" title="下装 · ${escHtml(sw.name)}" aria-label="下装颜色 ${escHtml(sw.name)}"></button>`).join('');
      const hairSegs = hairs.map(h => `<button type="button" class="nx-felt-seg${activeHair === h.id ? ' on' : ''}" data-felt-hair="${escHtml(h.id)}" title="${escHtml(h.name)}" aria-pressed="${activeHair === h.id}">${escHtml(h.short)}</button>`).join('');
      const hairDots = hairSwatches.map(sw => `<button type="button" class="nx-felt-dot${hairColor.toLowerCase() === sw.hex.toLowerCase() && activeHair !== 'none' ? ' on' : ''}" data-felt-hair-color="${escHtml(sw.hex)}" style="--c:${escHtml(sw.hex)}" title="发色 · ${escHtml(sw.name)}" aria-label="发色 ${escHtml(sw.name)}"></button>`).join('');
      const shoeStyleBtns = shoeStyles.map(sh => {
        const on = shoesOn && activeShoeStyle === sh.id;
        return `<button type="button" class="nx-felt-seg${on ? ' on' : ''}" data-felt-shoe-style="${escHtml(sh.id)}" aria-pressed="${on}" title="${escHtml(sh.sub)}">${escHtml(sh.short)}</button>`;
      }).join('');
      const shoeColorDots = shoeColors.map(cw => {
        const on = shoesOn && activeShoeColor === cw.id;
        const bg = `linear-gradient(135deg,${cw.sw[0]} 0% 48%,${cw.sw[1]} 48% 76%,${cw.sw[2]} 76% 100%)`;
        return `<button type="button" class="nx-felt-dot nx-felt-sdot${on ? ' on' : ''}" data-felt-shoe-color="${escHtml(cw.id)}" style="background:${bg}" title="鞋配色 · ${escHtml(cw.name)}" aria-label="球鞋配色 ${escHtml(cw.name)}"></button>`;
      }).join('');
      vrmInfo.innerHTML = `<div class="nx-vrm-head">
          ${info.thumb ? `<img src="${escHtml(info.thumb)}" alt="">` : `<div class="nx-vrm-ph">${icon('person')}</div>`}
          <div><b>${escHtml(info.name)}</b><small>独立融接素体 · ${bs.partCount ?? 39} 闭合部件 · ${bs.feltJoints ?? 51} 骨点${triTxt}</small></div>
        </div>
        <div class="nx-vrm-meta">支持动作库、动捕管线、运镜、9 个 3D 实景、2 前脚掌与 30 重叠指节</div>
        ${mats.length ? `<div class="nx-vrm-sub">人体材质 · 发型保持毛毡质感</div><div class="nx-felt-mats">${matBtns}</div>` : ''}
        <div class="nx-vrm-sub">服装与发型 · 自由混搭</div>
        <div class="nx-felt-presets">
          <button type="button" class="nx-felt-chip${isBare ? ' on' : ''}" data-felt-suit="bare" aria-pressed="${isBare}">素体</button>
          <button type="button" class="nx-felt-chip${isShortSet ? ' on' : ''}" data-felt-preset="short-set" aria-pressed="${isShortSet}">短袖短裤</button>
          <button type="button" class="nx-felt-chip${isLongSet ? ' on' : ''}" data-felt-preset="long-set" aria-pressed="${isLongSet}">长袖长裤</button>
          <button type="button" class="nx-felt-chip${isBruce ? ' on' : ''}" data-felt-suit="bruce-lee" aria-pressed="${isBruce}">李小龙</button>
        </div>
        <div class="nx-felt-presets nx-felt-looks">${coordinated}</div>
        <div class="nx-felt-garment">
          <div class="nx-felt-grow">
            <span class="nx-felt-glab">上装</span>
            <div class="nx-felt-segs">${topSegs}</div>
            <label class="nx-felt-colpick" style="--c:${escHtml(topColor)}" title="自定义上装主色"><input type="color" data-felt-color="top" value="${escHtml(topColor)}" aria-label="自定义上装主色"></label>
          </div>
          <div class="nx-felt-dots">${topDots}</div>
          <div class="nx-felt-grow">
            <span class="nx-felt-glab">下装</span>
            <div class="nx-felt-segs">${botSegs}</div>
            <label class="nx-felt-colpick" style="--c:${escHtml(bottomColor)}" title="自定义下装主色"><input type="color" data-felt-color="bottom" value="${escHtml(bottomColor)}" aria-label="自定义下装主色"></label>
          </div>
          <div class="nx-felt-dots">${botDots}</div>
          <div class="nx-felt-grow">
            <span class="nx-felt-glab">发型</span>
            <div class="nx-felt-segs">${hairSegs}</div>
            <label class="nx-felt-colpick" style="--c:${escHtml(hairColor)}" title="自定义发色"><input type="color" data-felt-color="hair" value="${escHtml(hairColor)}" aria-label="自定义发色"></label>
          </div>
          <div class="nx-felt-dots">${hairDots}</div>
        </div>
        <div class="nx-vrm-sub">经典球鞋（材质随本体自动同步 · 前掌弯折）：</div>
        <div class="nx-felt-garment">
          <div class="nx-felt-shoes-row">
            <button type="button" class="nx-felt-seg${!shoesOn ? ' on' : ''}" data-felt-shoes="off" aria-pressed="${!shoesOn}">赤脚</button>
            ${shoeStyleBtns}
          </div>
          <div class="nx-felt-grow">
            <span class="nx-felt-glab">配色</span>
            <div class="nx-felt-dots nx-felt-sdots">${shoeColorDots}</div>
            <label class="nx-felt-colpick" style="--c:${escHtml(shoePickerHex)}" title="自定义球鞋主色"><input type="color" data-felt-color="shoe" value="${escHtml(shoePickerHex)}" aria-label="自定义球鞋主色"></label>
          </div>
        </div>
        <div class="nx-felt-acc">
          <button type="button" class="nx-felt-chip${faceOn ? ' on' : ''}" data-felt-face="1" aria-pressed="${faceOn}">表情五官（${faceOn ? '开' : '素面'}）</button>
          <button type="button" class="nx-felt-chip" data-char-action="face">选 03 表情</button>
        </div>
        <div class="nx-vrm-actions">
          <button type="button" data-char-action="pose" class="primary">去摆姿</button>
          <button type="button" data-char-action="mocap">动捕</button>
          <button type="button" data-char-action="native">切回 03</button>
        </div>`;
    } else if (vrmInfo && isVrm) {
      const bs = info.boneSummary || {};
      const toeTxt = bs.forefoot?.length ? `${bs.forefoot.length}/2 前脚掌已启用` : '无独立前脚掌（已保留原通道）';
      const mergeTxt = bs.merged?.length
        ? `已合并缺省骨：${bs.merged.map(m => `${m.id}→${m.target}`).join('、')}`
        : '20/20 核心主关节完整';
      vrmInfo.innerHTML = `<div class="nx-vrm-head">
          ${info.thumb ? `<img src="${escHtml(info.thumb)}" alt="">` : `<div class="nx-vrm-ph">${icon('person')}</div>`}
          <div><b>${escHtml(info.name)}</b><small>VRM 1.0 · ${bs.materialCount ?? '—'} 材质 · 髋高 ${bs.hipHeightCm ?? '—'} cm</small></div>
        </div>
        <div class="nx-vrm-meta">${escHtml(mergeTxt)} · ${escHtml(toeTxt)}</div>
        <div class="nx-vrm-sub">仅限 Next 03（切回时自动恢复原数据）：</div>
        <ul class="nx-vrm-caps">${(info.unsupportedCapabilities || []).map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>
        <div class="nx-vrm-actions">
          <button type="button" data-char-action="pose" class="primary">去摆姿编辑</button>
          <button type="button" data-char-action="native">切回 Next 03</button>
        </div>`;
    }
    const items = await s.character.list();
    if (seq !== charSyncSeq) return;
    const feltThumb = isFelt04 && info.thumb ? `<img src="${escHtml(info.thumb)}" alt="">` : `<span style="display:grid;place-items:center;width:100%;height:100%;background:radial-gradient(circle at 38% 30%,#f7e6c9,#d8b688 72%,#8a6c4b);color:#42301e;font:700 12px system-ui">04</span>`;
    const cards = [`<div class="nx-char-item${!isCustom ? ' on' : ''}">
      <button type="button" class="nx-char-sel" data-char-id="native" aria-pressed="${!isCustom}">
        <span class="nx-char-av"><img src="./studio-previews/wear-flow-03.webp" alt=""></span>
        <span class="nx-char-tx"><b>Next 03</b><small>默认人物</small></span>
      </button></div>`,
      `<div class="nx-char-item${isFelt04 ? ' on' : ''}">
      <button type="button" class="nx-char-sel" data-char-id="felt04" aria-pressed="${isFelt04}">
        <span class="nx-char-av">${feltThumb}</span>
        <span class="nx-char-tx"><b>Next 04 毛毡</b><small>独立融接素体</small></span>
      </button></div>`,
      `<div class="nx-char-item${is06 ? ' on' : ''}">
      <button type="button" class="nx-char-sel" data-char-id="next06" aria-pressed="${is06}">
        <span class="nx-char-av nx06-avatar">06</span>
        <span class="nx-char-tx"><b>Next 06</b><small>运动展示</small></span>
      </button></div>`];
    for (const item of items) {
      const active = isVrm && info.id === item.id;
      const total = (item.boneSummary?.corePresent ?? 20) + (item.boneSummary?.forefoot?.length ?? 0);
      cards.push(`<div class="nx-char-item${active ? ' on' : ''}">
        <button type="button" class="nx-char-sel" data-char-id="${escHtml(item.id)}" aria-pressed="${active}">
          <span class="nx-char-av">${item.thumb ? `<img src="${escHtml(item.thumb)}" alt="">` : icon('person')}</span>
          <span class="nx-char-tx"><b>${escHtml(item.name)}</b><small>VRM · ${total} 控点</small></span>
        </button>
        <button type="button" class="nx-char-del" data-char-del="${escHtml(item.id)}" title="从本机角色库删除" aria-label="删除角色">${icon('x')}</button>
      </div>`);
    }
    listBox.innerHTML = cards.join('');
  }
  let scheduled=false;
  function queueSync(){
    if(scheduled)return;
    scheduled=true;requestAnimationFrame(()=>{scheduled=false;sync();});
  }
  async function wear(fn){
    try{
      if (s.PS.restoringOutfit)await s.PS.whenLookReady();
      if(w.inspecting && await s.inspectBody(false)===false)return;
      await fn();
    }catch(err){s.PS.toast('换装未完成，已保留可用的衣物。');console.warn(err);}
    finally{sync();}
  }
  pane.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.id==='nxImportVrm'){s.character?.pickFile();return;}
    if (b.dataset.charId === 'next06' || b.dataset.next06Id) {
      const current = s.character.current;
      const id = b.dataset.next06Id || 'yellow';
      if (current.kind !== 'next06' || (b.dataset.next06Id && current.id !== id)) {
        s.character.activateNext06(id).catch(err => s.PS.dialog({title:'加载 Next 06 失败',desc:err.message}));
      }
      return;
    }
    if (b.dataset.next06Play) {
      Promise.resolve().then(() => s.character.playNext06(b.dataset.next06Play))
        .catch(err => s.PS.dialog({title:'播放动作失败',desc:err.message}));
      return;
    }
    if (b.dataset.next06Eyes || b.dataset.next06Style || b.id === 'nx06Reset') {
      if (b.id === 'nx06Reset') s.character.resetNext06Look();
      else if (b.dataset.next06Style) s.character.setNext06Look({style:b.dataset.next06Style});
      else s.character.setNext06Look({eyes:b.dataset.next06Eyes});
      syncNext06(s.character.current);
      return;
    }
    if(b.id==='nxCharRelink'){const ref=s.character?.pendingRef;if(ref)s.character.showMissingDialog(ref);return;}
    if(b.dataset.charAction==='face'){if(s.character?.isFelt04 && s.character.feltFace==='none')s.character.setFeltFace('bead');part='face';navigate('style');return;}
    if(b.dataset.charAction==='pose'){navigate('pose');return;}
    if(b.dataset.charAction==='mocap'){navigate('mocap');return;}
    if(b.dataset.charAction==='native'){s.character?.switchToNative().catch(err=>s.PS.dialog({title:'切换失败',desc:err.message}));return;}
    if(b.dataset.feltMat){s.character?.setFeltMaterial(b.dataset.feltMat);sync();return;}
    if(b.dataset.feltSuit){s.character?.setFeltSuit(b.dataset.feltSuit,{syncDefaults:true});sync();return;}
    if(b.dataset.feltPreset){s.character?.setFeltOutfitPreset(b.dataset.feltPreset);sync();return;}
    if(b.dataset.feltTop){s.character?.setFeltTop(b.dataset.feltTop);sync();return;}
    if(b.dataset.feltBottom){s.character?.setFeltBottom(b.dataset.feltBottom);sync();return;}
    if(b.dataset.feltTopColor){s.character?.setFeltTopColor(b.dataset.feltTopColor,{autoEnable:true});sync();return;}
    if(b.dataset.feltBottomColor){s.character?.setFeltBottomColor(b.dataset.feltBottomColor,{autoEnable:true});sync();return;}
    if(b.dataset.feltHair){s.character?.setFeltHair(b.dataset.feltHair);sync();return;}
    if(b.dataset.feltHairColor){s.character?.setFeltHairColor(b.dataset.feltHairColor,{autoEnable:true});sync();return;}
    if(b.dataset.feltShoes){s.character?.setFeltShoes(b.dataset.feltShoes==='off'?false:!s.character.feltShoes);sync();return;}
    if(b.dataset.feltShoeStyle){s.character?.setFeltShoeStyle(b.dataset.feltShoeStyle,{autoEnable:true});sync();return;}
    if(b.dataset.feltShoeColor){s.character?.setFeltShoeColor(b.dataset.feltShoeColor,{autoEnable:true});sync();return;}
    if(b.dataset.feltFace){s.character?.setFeltFace(s.character.feltFace==='bead'?'none':'bead');sync();return;}
    if(b.dataset.charDel){
      const id=b.dataset.charDel;
      s.PS.dialog({title:'从本机角色库删除该 VRM？',desc:'删除后可随时重新导入原 .vrm 文件；已保存作品中的动作与角色引用会保留。',buttons:[
        {label:'取消'},
        {label:'删除',danger:true,fn:()=>{s.character?.delete(id);}},
      ]});
      return;
    }
    if(b.dataset.charId){
      const id=b.dataset.charId;
      if(id==='native')s.character?.switchToNative().catch(err=>s.PS.dialog({title:'切换失败',desc:err.message}));
      else if(id==='felt04')s.character?.activateFelt04().catch(err=>s.PS.dialog({title:'加载 Next 04 毛毡失败',desc:err.message}));
      else s.character?.activate(id).catch(err=>s.PS.dialog({title:'加载 VRM 失败',desc:err.message}));
      return;
    }
    if(b.id==='nxInspect'){s.inspectBody(!w.inspecting).then(sync);return;}
    if (b.hasAttribute('data-head-size')) {
      const headSize = Number(b.dataset.headSize);
      if (headSize !== s.bodyShape.state.headSize) s.bodyShape.set({ headSize });
      sync();
      return;
    }
    if(b.id==='nxBodyReset'){s.bodyShape?.reset();sync();return;}
    if(b.dataset.bodyPreset){s.bodyShape?.setPreset(b.dataset.bodyPreset);sync();return;}
    if(b.hasAttribute('data-reload')){location.reload();return;}
    const {kind,id}=b.dataset;
    if(kind==='wear')wear(()=>w.applyLook(id));
    else if(kind==='art')s.art.set(id,{silent:true,interactive:true});
    else if(kind==='scene')s.scene.set(id,{silent:true});
    else if(kind==='face')s.face.setPreset(id,{silent:true,autoShow:true});
    else if(kind==='hair'||kind==='color'||kind==='cap')s.hair.set({[kind==='hair'?'style':kind]:id},{silent:true});
    else if(kind)wear(()=>w.setColor(kind,id));
  });
  let shapeFrame = 0;
  pane.addEventListener('input',e=>{
    const next06Key = e.target.dataset?.next06Look;
    if (next06Key) {
      s.character.setNext06Look({[next06Key]:e.target.type === 'color' ? e.target.value : e.target.valueAsNumber});
      syncNext06(s.character.current);
      return;
    }
    const feltCol = e.target.dataset?.feltColor;
    if (feltCol && s.character) {
      const hex = e.target.value;
      if (e.target.parentElement) e.target.parentElement.style.setProperty('--c', hex);
      if (feltCol === 'top') s.character.setFeltTopColor(hex, { silent: true, live: true, autoEnable: true });
      else if (feltCol === 'bottom') s.character.setFeltBottomColor(hex, { silent: true, live: true, autoEnable: true });
      else if (feltCol === 'hair') s.character.setFeltHairColor(hex, { silent: true, live: true, autoEnable: true });
      else if (feltCol === 'shoe') s.character.setFeltShoeColor(hex, { silent: true, live: true, autoEnable: true });
      return;
    }
    const pid = e.target.dataset?.bodyParam;
    if (pid && s.bodyShape) {
      const v = Number(e.target.value);
      const out = pane.querySelector(`[data-bs-out="${pid}"]`);
      if (out) out.textContent = (v > 0 ? '+' : '') + v + '%';
      // A shape update also refits all garments. Preview at most once per
      // frame, and only commit the final value to the undo stack.
      cancelAnimationFrame(shapeFrame);
      shapeFrame = requestAnimationFrame(() => {
        shapeFrame = 0;
        s.bodyShape.set({ [pid]: v }, { silent: true });
        syncBodyReadouts(s.bodyShape);
      });
    }
  });
  pane.addEventListener('change',e=>{
    const {garment,feature,color,bodyParam,feltColor}=e.target.dataset,value=e.target.value;
    if(feltColor && s.character){
      if(feltColor==='top')s.character.setFeltTopColor(value,{autoEnable:true});
      else if(feltColor==='bottom')s.character.setFeltBottomColor(value,{autoEnable:true});
      else if(feltColor==='hair')s.character.setFeltHairColor(value,{autoEnable:true});
      else if(feltColor==='shoe')s.character.setFeltShoeColor(value,{autoEnable:true});
      sync();
      return;
    }
    if(garment)wear(()=>w.setGarment(garment,value));
    else if(color)wear(()=>w.setColor(color,value));
    else if(feature)s.face.set({[feature]:value},{silent:true,autoShow:true});
    else if (bodyParam && s.bodyShape) {
      cancelAnimationFrame(shapeFrame);
      shapeFrame = 0;
      if (s.bodyShape.state[bodyParam] === Number(value)) {
        window.dispatchEvent(new CustomEvent('ps-body-shape', { detail: s.bodyShape.state }));
      } else s.bodyShape.set({ [bodyParam]:Number(value) });
      sync();
    }
    else if(e.target.id==='nxPinHeight' && s.bodyShape){s.bodyShape.set({pinHeight:e.target.checked});sync();}
    else if(e.target.id==='nxClothFit' && s.garmentFit){s.garmentFit.setEnabled(e.target.checked);s.layerAO?.update({force:true});sync();}
    else if(e.target.id==='nxLayerAO' && s.layerAO){s.layerAO.setEnabled(e.target.checked);sync();}
  });
  $('nxRail').onclick=e=>{const b=e.target.closest('button');if(b)navigate(b.dataset.area);};
  $('nxTabs').onclick=e=>{const b=e.target.closest('button');if(b)renderSection(b.dataset.part);};
  $('nxMedia').onclick=e=>{const b=e.target.closest('button');if(b)navigate(b.dataset.jump);};
  $('nxIn').onclick=()=>s.cameraCtrl.zoom(1.18);
  $('nxOut').onclick=()=>s.cameraCtrl.zoom(1/1.18);
  $('nxFrame').onclick=()=>{previousCamera=null;s.fitView('q34');};
  $('viewbar').addEventListener('click',e=>{if(e.target.closest('[data-view],#fitBtn'))previousCamera=null;});
  base.addEventListener('click',e=>{if(e.target.closest('[data-base]'))endPortrait();},true);
  $('docTitle').addEventListener('click',()=>navigate('asset'),true);
  if($('faceBoxMore')) $('faceBoxMore').onclick=()=>{
    if(phone()) {
      window.__psMobile.setTab('wardrobe');
      dispatchEvent(new CustomEvent('studio-section',{detail:'face'}));
    } else {part='face';navigate('style');}
  };
  $('panelToggle').addEventListener('click',()=>navigate(area==='pose'?'style':'pose'));
  $('libToggle').addEventListener('click',()=>navigate(area==='library'?'style':'library'));
  addEventListener('studio-open-library',()=>{ if(phone()) document.querySelector('[data-mm2="lib"]')?.click(); else navigate('library'); });
  addEventListener('studio-open-mocap',()=>{
    if (window.__STUDIO_ONLINE__) return;
    if (phone()) ensureMocap().then(c => c?.player?.pickSequenceFile?.());
    else navigate('mocap');
  });
  $('tabs').addEventListener('click',e=>{
    const t=e.target.closest('[data-tab]')?.dataset.tab;
    if(t) navigate(t==='joint'?'pose':t);
  });
  for(const type of ['ps-art','ps-hair','ps-scene','ps-face','pose-wardrobe','ps-character','ps-body-shape'])addEventListener(type,queueSync);
  addEventListener('studio-section',e=>renderSection(e.detail));
  addEventListener('studio-edit',e=>edit(e.detail));
  addEventListener('studio-mobile-ready',mount);
  s.viewOverlay.setRig(false,{silent:true,persist:false});
  s.cameraCtrl.setPadOpen(false,{silent:true,persist:false});
  mount();
  app.classList.add('nx-ready');
  if (window.__STUDIO_ONLINE__) {
    app.inert = true;
    app.addEventListener('click',event=>{
      if (event.target.closest('#mViews button,#mCamFit')) endPortrait();
    },true);
    const projectCamera = () => previousCamera ?? s.handShapes.savedCamera ?? s.camState();
    window.__studioLoad?.stage('editor');
    import('./online-project.js').then(m => m.mountOnlineProject(s,projectCamera)).catch(err => {
      window.__studioLoad?.fail(err);
      const link = document.createElement('a');
      link.href = '/#studio';
      link.textContent = document.documentElement.lang==='en' ? 'Unable to open the project. Return to My Studio.' : '在线工程加载失败，返回工作室 · ' + err.message;
      document.body.prepend(link);
    });
  }
}
if (window.__poseStudio?.ready) mountEditor(window.__poseStudio);
else addEventListener('studio-ready',()=>mountEditor(window.__poseStudio),{once:true});
