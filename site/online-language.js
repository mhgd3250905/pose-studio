// The online editor reuses the offline controls. Keep the UI translations separate
// from the pose, camera, undo stack and local library, even when a panel is rebuilt.
export const english = () => document.documentElement.lang === 'en';
const originals = new WeakMap();
const attributes = ['title','aria-label','placeholder','label','alt','data-tip','data-kbd'];
const skip = 'script,style,code,[contenteditable],#language,#libTags,.note-label,.card .nm,[translate=no]';
let dictionary, observer;
export const word = key => dictionary && Object.hasOwn(dictionary,key) ? dictionary[key] : key;

function translate(text) {
  if (!/[\u3400-\u9fff]/.test(text)) return text;
  const key = text.trim();
  let translated = word(key);
  if (translated===key) {
    for (const [pattern,format] of patterns) {
      const found=key.match(pattern);
      if (found) { translated=format(...found.slice(1)); break; }
    }
  }
  return text.replace(key,()=>translated);
}

// romTxt uses a joint name followed by one or more motions and an angle.
function limitDetails(text) {
  return text.replace(/(骨盆|腰椎|胸椎|胸廓|颈|头|[左右](?:肩胛|前脚掌|[肩肘手髋膝脚]))([^ \n]+) (\d+°)/g,
    (_,joint,motions,angle)=>word(joint)+' · '+motions.match(/前伸\/后缩|上提\/下沉|[^/]+/g).map(word).join(' / ')+' '+angle);
}
const jointCount = n => n+(n==='1'?' joint':' joints');
const patterns = [
  [/^(.+)到生理极限，撑地朝向保持不住$/, joint=>word(joint)+' is at its limit. The support angle cannot be maintained.'],
  [/^(.+)已到生理极限：拖手脚够不到的地方停在最近点$/, joint=>word(joint)+' is at its limit. Stopped at the nearest reachable point.'],
  [/^(.+)：再转会让相邻关节超限（(.+)），已停在边界$/, (joint,motion)=>word(joint)+' stopped to keep the adjacent joint within range ('+word(motion)+').'],
  [/^(.+)：已到(.+?)极限( \d+°)?$/, (joint,motion,angle)=>word(joint)+' · '+word(motion)+' limit reached'+(angle||'')],
  [/^(\d+) · 未命名$/, n=>n+' · Untitled'],
  [/^限位已关 · (\d+) 个关节超出「(.+)」范围（红点）$/, (n,p)=>'Limits off · Outside '+word(p)+' range (red dots): '+jointCount(n)],
  [/^这个姿势有 (\d+) 个关节超出「(.+)」范围（红点），限位已对它临时关闭，数据保持原样$/, (n,p)=>'Outside '+word(p)+' range (red dots): '+jointCount(n)+'. Limits temporarily disabled to preserve this pose.'],
  [/^已按(.+?)限位收回 (\d+) 个关节：(.+?)(（扭转先挪到肩\/髋，手脚位置不变）)?$/, (p,n,details,repair)=>
    word(p)+' limits applied to '+jointCount(n)+': '+limitDetails(details).replaceAll('、',', ')+(repair?' (Twist shifted to shoulders or hips. Hands and feet stayed in place.)':'')],
  [/^生理限位：开（(.+)档）$/, p=>'Limits on · '+word(p)],
  [/^生理限位：「(.+)」档(，直腿屈髋不联动)?$/, (p,free)=>'Limits: '+word(p)+(free?' · Straight-leg hip flexion unlinked':'')],
  [/^换成「(.+)」档：已收回 (\d+) 个关节（可撤销）$/, (p,n)=>word(p)+' limits applied to '+jointCount(n)+' · Undo available'],
  [/^切到「(.+)」档后姿势合规，限位已自动打开$/, p=>'This pose fits the '+word(p)+' range. Limits re-enabled.'],
  [/^限位档位已切到「(.+)」$/, p=>'Limit profile: '+word(p)],
  [/^已载入底版「(.+)」：有关节超出生理范围（红点），限位对它临时关闭$/, pose=>'Loaded '+word(pose)+'. Limits temporarily disabled for out-of-range joints (red dots).'],
  [/^这个浏览器的本地数据库（(.+)）。现在有$/, host=>'This browser ('+host+'). Poses:'],
  [/^个姿势(?:、回收站 (\d+) 个)?(?:，约占 ([\d.]+) MB)?。$/, (trash,mb)=>(trash?' · Trash: '+trash:'')+(mb?' · About '+mb+' MB':'')],
  [/^(\d+) 处改动未备份$/, n=>'Unbacked changes: '+n],
  [/^上次导出备份：(.+?)(，之后又有)?$/, (date,changes)=>'Last export: '+word(date)+(changes?' · Changes since: ':'')],
  [/^自动备份文件：「(.+)」（已授权，(等待写入|上次写入 .+)）$/, (name,state)=>
    'Backup file: “'+name+'” (authorized, '+(state==='等待写入'?'waiting to write':'last written '+state.slice(5))+')'],
  [/^自动备份文件：「(.+)」（$/, name=>'Backup file: “'+name+'” ('],
  [/^自动备份文件：(.+)$/, name=>'Backup file: '+word(name)],
  [/^底版：(.+) · 创建 (.+) · 最后保存 (.+) · 共 (\d+) 版( ·)?$/, (pose,created,updated,n,dirty)=>
    'Base: '+word(pose)+' · Created '+created+' · Saved '+updated+' · Versions: '+n+(dirty?' ·':'')],
  [/^现在拖圆环\/滑块：动「(.+?)」，其余不动（.+）$/, part=>'Drag a ring or slider to move '+word(part)+' only. Tab switches sides. Hold Alt to reverse.'],
  [/^现在拖圆环\/滑块：动「(.+?)」，(.+?)及以上（.+）在空间里不动$/, (part,fixed)=>'Drag to move '+word(part)+'. '+word(fixed)+' and all parts above it stay fixed.'],
  [/^拖：(.+)$/, part=>'Drag: '+word(part)],
  [/^(.+) · 有备注$/, part=>word(part)+' · Note attached'],
  [/^换成底版「(.+)」原样（当前姿势可撤销找回）$/, name=>'Use '+word(name)+' as the base pose. Undo to restore the current pose.'],
  [/^姿势库存在这个浏览器里（(.+)）。(.+)点开看怎么备份。$/, (host,info)=>
    'Local library on '+host+'. '+(info.startsWith('上次导出备份：')?'Last export: '+info.slice(7)+'.':'No backup yet.')+' Open backup options.'],
  [/^已打开 v(\d+)$/, n=>'Opened v'+n],
  [/^已云保存 v(\d+)$/, n=>'Saved to cloud · v'+n],
  [/^有冲突，已另存副本 v(\d+)$/, n=>'Conflict saved as a copy · v'+n],
  [/^保存到 (中国区|海外区) · (.+)$/, (area,email)=>'Save to '+(area==='中国区'?'China':'Global')+' · '+email],
  [/^(未能打开|仅存本机|保存失败|账号已变更，返回工作室) · (.+)$/, (action,reason)=>word(action)+' · '+word(reason)],
  [/^(画风|场景|发型|表情|造型|穿搭|体型)：(.+)$/, (label,items)=>word(label)+': '+items.split(' · ').map(word).join(' · ')],
  [/^([\d.]+) 头$/, n=>n+' heads'],
  [/^已护航 (\d+) 件服装 · 推离 (\d+) 点（最大 ([\d.]+) mm）(?: · 接触阴影 (\d+) 点)?$/, (g,p,mm,ao)=>`Protected ${g} item(s) · pushed ${p} verts (max ${mm} mm)`+(ao?` · contact AO ${ao} verts`:'')],
  [/^(\d+) 个$/, n=>n],
  [/^显示 (\d+) \/ (\d+) 个$/, (a,b)=>a+' / '+b],
  [/^已筛选隐藏 (\d+) 个作品$/, n=>n+' hidden by filter'],
  [/^回收站 (\d+)$/, n=>'Trash '+n],
  [/^第 (\d+) 版$/, n=>'Version '+n],
  [/^(\d+) 版$/, n=>n+' versions'],
  [/^(删除于 )?(今天 )?(\d{1,2}\/\d{1,2} )?(\d+:\d+)$/, (del,today,day,time)=>(del?'Deleted ':'')+(today?'Today ':day||'')+time],
  [/^悬空：最低点离地 (.+)$/, n=>'Floating · '+n+' off the ground'],
  [/^重心在支撑面内 · 离边缘 (.+)$/, n=>'Balanced · '+n+' from edge'],
  [/^重心偏出支撑面 (.+)$/, n=>'Off balance by '+n],
  [/^180° = 伸直 · 躯干与竖直夹角 (.+)$/, n=>'180° = straight · Torso tilt '+n],
  [/^触地：([^·]+?)(?: · 固定：(.+))?$/, (feet,pin)=>'Contact: '+feet.split('、').map(word).join(', ')+(pin?' · Pinned: '+word(pin):'')],
  [/^相对底版改了：(.+)$/, items=>'Edited: '+items.split('、').map(word).join(', ')],
  [/^(夹背|展肩) (.+%)$/, (motion,value)=>(motion==='夹背'?'Retract ':'Protract ')+value],
  [/^(.+?) · (微调|指根|指中|指尖)(.*)$/, (part,control,n)=>word(part)+' · '+word(control)+n],
  [/^([XYZ]) (.+)（度，可直接输入）$/, (axis,name)=>axis+' '+word(name)+' (degrees, editable)'],
  [/^([XYZ]) 轴$/, axis=>axis+' axis'],
  [/^([XYZ]) (.+)$/, (axis,name)=>axis+' '+word(name)],
  [/^(.+)：$/, part=>word(part)+':'],
  [/^「(.+)」已复位$/, joint=>word(joint)+' reset'],
  [/^底版换成「(.+)」（可撤销）$/, pose=>'Base pose: '+word(pose)+' · Undo available'],
  [/^新姿势：从底版「(.+)」开始$/, pose=>'New pose from '+word(pose)],
  [/^已把「(.+)」镜像复制到「(.+)」$/, (from,to)=>'Mirrored '+word(from)+' to '+word(to)],
  [/^已复制(.+)的姿势；打开别的姿势后选同一肢体（或另一侧）点「粘贴肢体」$/, limb=>'Copied '+word(limb)+'. Select the same or opposite limb on another pose and paste.'],
  [/^剪贴板里是(.+)，请先选中.+或另一侧对应的关节$/, limb=>'Select the '+word(limb)+' or the matching joint on the other side.'],
  [/^分享码已复制（(\d+) 个字符），到电脑上粘贴即可$/, n=>'Share code copied ('+n+' characters). Paste it on your computer.'],
  [/^已载入「(.+)」，点(?:存本机|保存)即可存进姿势库$/, name=>'Opened “'+name+'”. Save locally to keep it in your library.'],
  [/^已存进姿势库：「(.+)」$/, name=>'Saved “'+name+'” to the local library'],
  [/^已保存「(.+)」（第 (\d+) 版）$/, (name,n)=>'Saved “'+name+'” · Version '+n],
  [/^已保存「(.+)」（信息）$/, name=>'Updated details for “'+name+'”'],
  [/^已导出 (\d+) 个姿势（含回收站 (\d+) 个）$/, (live,trash)=>'Exported '+live+' poses and '+trash+' items from Trash'],
  [/^导入完成：新增 (\d+) 个，更新 (\d+) 个，跳过 (\d+) 个（.+）$/, (added,changed,skipped)=>'Import complete. Added '+added+', updated '+changed+', skipped '+skipped+' (unsupported or newer version exists).'],
  [/^已绑定备份文件「(.+)」，以后每次保存都会自动写进去$/, name=>'Each save will now update the backup file “'+name+'”.'],
  [/^已载入第 (\d+) 版，保存后它就成为最新版$/, n=>'Opened version '+n+'. Save to make it the latest version.'],
  [/^「(.+)」已经打开$/, name=>'“'+name+'” is already open'],
  [/^.+之前，要先保存「(.+)」吗？$/, name=>'Save “'+name+'” before continuing?'],
  [/^(彻底删除|删除)「(.+)」？$/, (action,name)=>(action==='彻底删除'?'Permanently delete':'Delete')+' “'+name+'”?'],
  [/^(已打开|已复制为|已删除|已恢复)「(.+)」$/, (action,name)=>({已打开:'Opened',已复制为:'Copied as',已删除:'Deleted',已恢复:'Restored'})[action]+' “'+name+'”'],
  [/^(?:已保存|已存为)「(.+)」$/, name=>'Saved “'+name+'”'],
  [/^已另存为「(.+)」$/, name=>'Saved as “'+name+'”'],
  [/^已载入「(.+)」$/, name=>'Opened “'+name+'”']
];

// Keep the exact source for a reversible switch. Never write input values,
// selected option IDs, authored labels, filenames, or a parent element's HTML.
function update(node,attribute='') {
  const old=originals.get(node);
  const value=attribute ? node.getAttribute(attribute) : node.data;
  if (!value) return;
  const previous=old?.[attribute];
  const source=previous?.rendered===value ? previous.source : value;
  let rendered=english() ? translate(source) : source;
  if (english()) {
    if (node.id==='romNote' && attribute==='title') rendered=limitDetails(source);
    if (source==='展开' && node.id==='mCollapse') rendered='Expand';
    if (source==='平移' && (node.nodeType===1?node:node.parentElement)?.closest('[data-tool=move]')) rendered='Move';
    if (source==='标签' && node.parentElement?.closest('label')?.querySelector('#metaTags')) rendered='Tags';
    if (source==='存本机' && node.parentElement?.closest('#mSave')) rendered='Local';
    if (source==='新工程 · 修改后自动保存' && node.parentElement?.closest('#mTop')) rendered='Autosave on';
  }
  if (value===rendered) return;
  if (english()) {
    const fields=old || {};
    fields[attribute]={source,rendered};
    if (!old) originals.set(node,fields);
  } else if (old) delete old[attribute];
  if (attribute) node.setAttribute(attribute,rendered);
  else node.data=rendered;
}
function visit(node) {
  if (node.nodeType===3) {
    const parent=node.parentElement;
    if (!parent || parent.matches('textarea,#docName:not(.muted),#mDocName,.alist .tx:not([data-empty]),#tagSuggest .chip,.form .chips .chip') ||
        (parent.tagName==='OPTION' && !parent.hasAttribute('value'))) return;
    update(node);
  } else if (node.nodeType===1 && !node.matches(skip)) {
    if (!node.matches('.card')) for (const key of attributes) if (node.hasAttribute(key)) update(node,key);
    for (const child of node.childNodes) visit(child);
  }
}
function apply(button) {
  observer?.disconnect();
  visit(document.body);
  if (document.getElementById('importPanel')) document.title=(english()?'Import a still pose':'导入静态作品')+' · Pose Studio';
  else if (document.querySelector('#docName.muted'))
    document.title=document.title.replace(/^(● )?(未命名姿势|Untitled pose) · /,(_,mark)=>(mark||'')+(english()?'Untitled pose':'未命名姿势')+' · ');
  if (english()) observer.observe(document.body,{childList:true,subtree:true,characterData:true,
    attributes:true,attributeFilter:attributes});
  button.textContent=english()?'中文':'EN';
  button.lang=english()?'zh-CN':'en';
  button.title=english()?'切换到中文':'Switch to English';
}
async function load() {
  if (dictionary) return;
  const [style,controls,project]=await Promise.all([
    import('./online-style-en.js'),import('./online-controls-en.js'),import('./online-project-en.js')
  ]);
  dictionary={...controls.default,...style.default,...project.default};
  observer=new MutationObserver(records=>{
    for (const {target,type,attributeName,addedNodes} of records) {
      const el=target.nodeType===1 ? target : target.parentElement;
      if (!el?.isConnected || el.closest(skip)) continue;
      if (type==='attributes') {
        if (!el.matches('.card')) update(target,attributeName);
      } else if (type==='characterData') visit(target);
      else for (const node of addedNodes) if (node.isConnected) visit(node);
    }
  });
}
export function languageButton() {
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang');
    history.replaceState(history.state,'',url);
  }
  const button=document.createElement('button');
  button.id='language';
  button.type='button';
  const switchTo=async en=>{
    button.disabled=true;
    try {
      if (en) await load();
      document.documentElement.lang=en?'en':'zh-CN';
      const secure=location.protocol==='https:';
      document.cookie=(secure?'__Host-':'')+'studio_lang='+(en?'en':'zh')+'; Path=/; Max-Age=31536000; SameSite=Lax'+(secure?'; Secure':'');
      apply(button);
      window.__studioLoad?.translate();
      dispatchEvent(new Event('resize'));
    } catch {
      button.textContent='Retry EN';
      button.title='Could not load English. Retry when online.';
    } finally { button.disabled=false; }
  };
  button.onclick=()=>{ button.ready=switchTo(!english() || !dictionary); };
  if (english()) button.ready=switchTo(true);
  else {
    button.textContent='EN';
    button.lang='en';
    button.title='Switch to English';
  }
  return button;
}
