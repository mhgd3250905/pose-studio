'use strict';

const locale = document.documentElement.lang;
const english = locale === 'en';
const t = (zh, en) => english ? en : zh;
const $ = selector => document.querySelector(selector);
const account = $('#account'), content = $('#content'), modal = $('#modal'), panel = $('#panel');
const language = $('#language');
let ownerOnly = document.documentElement.hasAttribute('data-owner-only');
function languageLink() {
  language.href = '/?lang=' + t('en', 'zh') + location.hash;
}
const guestHint = $('#hint').textContent;
const sessionUpdates = 'BroadcastChannel' in window ? new BroadcastChannel('pose-studio-session') : null;
const securityUpdates = 'BroadcastChannel' in window ? new BroadcastChannel('pose-studio-security') : null;
let user, security, loading = 0, page = 1, busy = false, toastTimer;
const id = encodeURIComponent;
const date = stamp => new Date(stamp).toLocaleString(locale, {hour12:false, dateStyle:'medium', timeStyle:'short'});
const size = bytes => bytes < 1024 ? bytes + ' B' :
  (bytes < 1048576 ? bytes / 1024 : bytes / 1048576).toLocaleString(locale, {maximumFractionDigits:2}) +
  (bytes < 1048576 ? ' KiB' : ' MiB');

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function box(cls, ...children) {
  const el = node('div', null, cls);
  el.append(...children);
  return el;
}
function button(text, action, cls) {
  const el = node('button', text, cls);
  el.type = 'button';
  el.onclick = action;
  return el;
}
function link(text, path, cls = 'btn') {
  const el = node('a', text, cls);
  el.href = path;
  return el;
}
const actions = (...children) => box('actions', ...children);
const section = (heading, other = '') => box('row section', node('h2', heading), other);
const item = (title, info, ...controls) => box('row item',
  box('', node('h3', title), node('small', info)), actions(...controls));
const empty = (title, hint) => box('empty', node('h3', title), node('p', hint));

async function api(path, data, owner = user?.id, signal) {
  const config = {cache:'no-store', signal, headers:{'X-Studio-Language':t('zh','en')}};
  if (data) {
    config.method = 'POST';
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(data);
  }
  if (owner != null && (data || /^(projects|account|admin)\b/.test(path)))
    config.headers = {...config.headers, 'X-Studio-User':String(owner)};
  const response = await fetch('/api/' + path, config);
  const value = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(value.error || t('请求失败，请刷新后重试。', 'Request failed. Refresh the page and try again.'));
  return value;
}
function notice(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => $('#toast').hidden = true, 3800);
}
function show(title, ...children) {
  $('#toast').hidden = true;
  $('#title').textContent = title;
  $('#error').textContent = '';
  panel.replaceChildren(...children);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  panel.querySelector('input')?.focus();
}
$('.close').onclick = () => modal.close();
function clearPanel() {
  panel.replaceChildren();
  $('#error').textContent = '';
}
modal.onclose = () => { if (!modal.open) clearPanel(); };
modal.oncancel = event => { if (busy) event.preventDefault(); };
async function run(task) {
  if (busy) return;
  const ticket = loading;
  busy = true;
  $('#error').textContent = '';
  const buttons = [...document.querySelectorAll('button:enabled')];
  buttons.forEach(el => el.disabled = true);
  try {
    await task();
  } catch (error) {
    if (ticket !== loading) return;
    if (modal.open) $('#error').textContent = error.message;
    else notice(error.message);
  } finally {
    buttons.forEach(el => el.disabled = false);
    busy = false;
  }
}
function confirmAction(label, detail, path, body = {}, destructive = false) {
  const owner = user.id;
  show(label, node('p', detail), actions(
    button(t('取消', 'Cancel'), () => modal.close(), 'quiet'),
    button(english ? label : '确认' + label, () => run(async () => {
      await api(path, body, owner);
      modal.close();
      await render();
      notice(label === t('删除', 'Delete') ? t('已移至回收站', 'Moved to Trash') : english ? 'Done' : label + '成功');
    }), destructive ? 'danger' : 'primary')
  ));
}
function form(label, fields, submit) {
  const el = node('form');
  for (const [text, props] of fields) {
    const field = node('label', text);
    field.append(Object.assign(node('input'), {required:true}, props));
    el.append(field);
  }
  el.append(node('button', label, 'primary'));
  el.onsubmit = e => {
    e.preventDefault();
    run(() => submit(Object.fromEntries(new FormData(el))));
  };
  return el;
}
function credentialsForm(signup = false) {
  const fields = [
    [t('邮箱', 'Email'), {name:'email',type:'email',autocomplete:'username',placeholder:t('作为登录名', 'Used to sign in')}],
    [t('密码', 'Password'), {name:'password',type:'password',autocomplete:signup ? 'new-password' : 'current-password',
      minLength:12,maxLength:128,placeholder:t('12–128 位', '12–128 characters')}]
  ];
  if (signup) fields.push([t('邀请码', 'Invite code'), {name:'code',autocomplete:'off',placeholder:t('输入站主提供的一次性邀请码', 'One-time invite code')}]);
  return form(signup ? t('注册并进入工作室', 'Sign up and open My Studio') : t('登录', 'Sign in'), fields, async data => {
    data.email = data.email.trim();
    if (signup) data.code = data.code.trim();
    await api(signup ? 'register' : 'login', data);
    sessionUpdates?.postMessage('changed');
    modal.close();
    if (location.hash === '#studio') await render();
    else location.hash = 'studio';
  });
}
function auth(signup = false) {
  if (ownerOnly) {
    modal.close();
    content.querySelector('input')?.focus();
    return;
  }
  show(signup ? t('邀请码注册', 'Sign up with an invite') : t('创作者登录', 'Sign in'),
    node('p', signup ? t('邮箱仅作登录名，暂不验证归属，也不支持邮件找回密码。', 'Your email is only used to sign in. We don’t verify ownership or offer password resets by email.') : t('受邀创作者登录后可查看静态三维作品，也可创建和管理自己的工程。', 'Invited creators can sign in to view static 3D poses and manage their own projects.')),
    credentialsForm(signup),
    actions(button(signup ? t('已有账号，去登录', 'Already registered? Sign in') : t('有邀请码？注册账号', 'Have an invite? Sign up'), () => auth(!signup), 'quiet link'),
      ...(signup ? [] : [button(t('忘记密码', 'Forgot password'), () => securityForm('recover'), 'quiet')])));
}

function accountSettings() {
  const ticket = loading;
  const owner = user.id;
  run(async () => {
    const me = await api('me');
    if (ticket !== loading) return;
    if (me.user?.id !== owner) return render();
    security = me.security;
    showSettings();
  });
}
function showSettings() {
  const issued = security.recoveryIssuedAt;
  show(t('账号设置', 'Account settings'), node('p', user.email + ' · ' + $('#region').textContent),
    node('small', issued ? t('恢复码生成于 ', 'Recovery code created on ') + date(issued) + t('，遗失后可更换。', '. You can replace it if lost.') :
      ownerOnly ? t('可提前保存恢复码，试用期间暂不开放自助找回。', 'You can save a recovery code now. Self-service recovery is unavailable during this trial.') :
      t('尚未生成恢复码，忘记密码时将无法自助找回。', 'You haven’t created a recovery code. Without one, you can’t reset a forgotten password.')),
    button(issued ? t('更换恢复码', 'Replace recovery code') : t('生成恢复码', 'Create recovery code'), () => securityForm('recovery'), issued ? '' : 'primary'),
    button(t('修改密码', 'Change password'), () => securityForm('password')),
    node('small', security.otherSessions ? t('还有 ', 'Other active sessions: ') + security.otherSessions + t(' 处登录。', '') : t('目前只有这里登录了账号。', 'You’re only signed in here.')),
    button(t('退出其他设备', 'Sign out other devices'), () => securityForm('signout-others')),
    ...(user.admin ? [] : [button(t('注销账号', 'Close account'), () => run(checkClosure), 'danger')]));
}
async function checkClosure() {
  const ticket = loading, owner = user;
  const [{showClosure}, counts] = await Promise.all([import('./closure.js'), api('account/closure')]);
  if (ticket !== loading || !modal.open || user?.id !== owner.id) return;
  showClosure({show, node, button, form, link}, owner.email, $('#region').textContent, counts,
    () => modal.close(), async data => {
      await api('account/close', data, owner.id);
      sessionUpdates?.postMessage('changed');
      if (ticket !== loading) return;
      window.history.replaceState(null, '', '#gallery');
      await render();
      if (!user) notice(t('本区账号已注销，所有设备已退出', 'Account closed in this region. All devices signed out.'));
    });
}
function securityForm(action) {
  const recovering = action === 'recover';
  const reset = recovering || action === 'password';
  const owner = user?.id ?? null;
  const accountName = user?.email;
  const region = $('#region').textContent;
  const [title, hint] = {
    recover:[t('忘记密码', 'Forgot password'), t('请输入登录邮箱和本区的一次性恢复码。没有预存恢复码时，无法通过邮箱或邀请码找回。', 'Enter your sign-in email and the one-time recovery code for this region. Without a saved code, you cannot recover your account by email or invite code.')],
    recovery:[security?.recoveryIssuedAt ? t('更换恢复码', 'Replace recovery code') : t('生成恢复码', 'Create recovery code'), t('恢复码仅显示一次，可用于重置密码。生成后旧码立即失效。', 'Use this code to reset your password. It appears only once. Creating a new code invalidates the previous one immediately.')],
    password:[t('修改密码', 'Change password'), t('新密码不能与当前密码相同。', 'Choose a password different from your current one.')],
    'signout-others':[t('退出其他设备', 'Sign out other devices'), t('保留当前登录，其他浏览器和设备都需要重新登录。', 'You’ll stay signed in here. All other browsers and devices will need to sign in again.')]
  }[action];
  const fields = recovering ? [
    [t('登录邮箱', 'Sign-in email'), {name:'email', type:'email', autocomplete:'username'}],
    [t('一次性恢复码', 'One-time recovery code'), {name:'code', type:'password', autocomplete:'off', placeholder:t('粘贴本区恢复码', 'Paste recovery code')}]
  ] : [[t('当前密码', 'Current password'), {name:'password', type:'password', autocomplete:'current-password', maxLength:128}]];
  if (reset) {
    const password = {type:'password', autocomplete:'new-password', minLength:12, maxLength:128};
    fields.push([t('新密码', 'New password'), {...password, name:'newPassword', placeholder:t('12–128 位', '12–128 characters')}],
      [t('确认新密码', 'Confirm new password'), {...password, name:'confirmPassword'}]);
  }
  const el = form(recovering ? t('重置密码', 'Reset password') : english ? title : '确认' + title, fields, async ({email, code, password, newPassword, confirmPassword}) => {
    if (reset && newPassword !== confirmPassword) throw new Error(t('两次输入的新密码不一致。', 'The new passwords don’t match.'));
    if (action === 'password' && password === newPassword) throw new Error(t('新密码不能与当前密码相同。', 'Choose a password different from your current one.'));
    const body = recovering ? {email:email.trim(), code:code.trim(), newPassword} : {password};
    if (action === 'password') body.newPassword = newPassword;
    const result = await api(recovering ? 'recover' : 'account/' + action, body, owner);
    if (reset) sessionUpdates?.postMessage('changed');
    else securityUpdates?.postMessage('changed');
    if (!modal.open || !el.isConnected) return;
    if (action === 'signout-others') {
      await render();
      notice(t('已退出其他设备', 'Other devices signed out'));
      return;
    }
    if (reset) window.history.replaceState(null, '', '#gallery');
    // Recheck the session before revealing a secret, even without BroadcastChannel.
    const ticket = loading + 1;
    await render();
    if (ticket !== loading || modal.open) return;
    if (user === undefined) {
      notice(t('账号操作已完成。网络恢复后请重新登录并更换恢复码。', 'Account updated. When you’re back online, sign in again and replace your recovery code.'));
      return;
    }
    if (reset ? user !== null : user?.id !== owner) return;
    showRecoveryCode(result.code, region, recovering ? email.trim() : accountName, reset);
  });
  show(title, node('small', region), node('p', hint + (reset ? t('设置成功后，所有设备会退出登录，并换发恢复码。', ' Changing your password signs you out on all devices and gives you a new recovery code.') : '')),
    el, button(recovering ? t('返回登录', 'Back to sign in') : t('返回账号设置', 'Back to account settings'), recovering ? () => auth() : accountSettings, 'quiet'));
}
function showRecoveryCode(code, region, email, reset) {
  const field = node('code', code);
  field.id = 'recovery-code';
  field.tabIndex = 0;
  show(reset ? t('密码已更新', 'Password updated') : t('恢复码已生成', 'Recovery code created'),
    node('p', region + ' · ' + email),
    node('p', t('新恢复码仅显示一次，旧码已失效。请按区域和账号保存在密码管理器中，切勿分享。', 'This new code appears only once. Your old code no longer works. Save it with the region and account in your password manager. Never share it.') +
      (reset ? t('所有设备均已退出，请用新密码登录。', ' All devices are signed out. Sign in with your new password.') : '')),
    field, button(t('复制恢复码', 'Copy recovery code'), async event => {
      const target = event.currentTarget;
      try {
        await navigator.clipboard.writeText(field.textContent);
        target.textContent = t('已复制', 'Copied');
      } catch {
        target.textContent = t('请手动选中上方恢复码复制', 'Select and copy the code above');
      }
    }), button(t('我已保存', 'I’ve saved it'), () => reset ? auth() : modal.close(), 'primary'));
  field.focus();
}

function gallery({works, more}) {
  const grid = box('grid');
  for (const work of works) {
    const article = node('article');
    const watch = link('', '/watch/' + id(work.id), 'work');
    const cover = box('cover');
    if (work.cover?.startsWith('data:image/jpeg;base64,')) {
      const img = node('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = work.cover;
      cover.append(img);
    }
    watch.append(cover, node('h3', work.name), node('small', english ? 'Published ' + date(work.publishedAt) : date(work.publishedAt) + ' 发布'));
    article.append(watch);
    if (user?.admin) article.append(button(t('下架', 'Take down'), () => confirmAction(t('下架', 'Take down'),
      t('下架《', 'Taking down “') + work.name + (ownerOnly ? t('》后，作品将从广场移除。', '” will remove it from the gallery.') : t('》后，公开链接将无法访问。', '” will disable its public link.')), 'works/' + id(work.id) + '/remove', {}, true), 'danger'));
    grid.append(article);
  }
  content.replaceChildren(section(user ? t('最新发布', 'Latest releases') : t('静态作品', 'Static poses'), node('small', t('按发布时间排序', 'Sorted by publication date'))),
    works.length ? grid : empty(page === 1 ? (user ? t('还没有已发布的作品', 'Nothing published yet') : t('暂无已发布的静态作品', 'No static poses published yet')) : t('本页暂无作品', 'No works on this page'),
      page === 1 ? (user ? t('发布后，作品就会出现在这里。', 'Published works will appear here.') : t('创作者发布带有公开图片的作品后，就会显示在这里。', 'Works will appear here when creators publish them with public images.')) : t('请回到上一页查看。', 'Go back to the previous page.')));
  if (more || page > 1) {
    const pager = box('actions pager');
    const move = delta => { page += delta; render(); window.scrollTo(0,0); };
    if (page > 1) pager.append(button(t('上一页', 'Previous'), () => move(-1)));
    pager.append(node('small', t('第 ', 'Page ') + page + t(' 页', '')));
    if (more) pager.append(button(t('下一页', 'Next'), () => move(1)));
    content.append(pager);
  }
}

const edit = (project, version) => '/edit/?project=' + id(project.id) + '&version=' + id(version);
function historyDialog(project, path) {
  show(t('历史版本', 'Version history'), node('p', t('正在读取…', 'Loading…')));
  const request = new AbortController();
  modal.addEventListener('close', () => request.abort(), {once:true});
  api(path + '/versions', undefined, user.id, request.signal).then(({versions}) => {
    if (!modal.open || request.signal.aborted) return;
    panel.replaceChildren(node('p', t('《', '“') + project.name + t('》', '”')),
      ...versions.map(v => item(t('版本 ', 'Version ') + v.version, date(v.updatedAt), link(t('打开', 'Open'), edit(project, v.version)))));
    if (!versions.length) panel.append(node('p', t('暂无历史版本', 'No previous versions')));
  }).catch(error => { if (!request.signal.aborted) $('#error').textContent = error.message; });
}
function purgeDialog({id:projectId, name, version, trashId, bytes, versionCount}) {
  const owner = user.id;
  const el = form(t('确认彻底删除', 'Confirm permanent deletion'), [
    [t('当前密码', 'Current password'), {name:'password', type:'password', autocomplete:'current-password', maxLength:128}]
  ], async ({password}) => {
    const result = await api('projects/' + id(projectId) + '/purge', {password, version, trashId}, owner);
    if (!modal.open || !el.isConnected) return;
    await render();
    if (user?.id === owner) notice(t('已彻底删除，释放 ', 'Permanently deleted. Space freed: ') + size(result.freedBytes));
  });
  el.querySelector('button').className = 'danger';
  show(t('彻底删除', 'Delete permanently'), node('p', t('将从本区账号中删除《', 'Permanently delete “') + name + t('》的全部 ', '” from this region, including all saved versions (') + versionCount +
    t(' 个版本，释放 ', '), and free ') + size(bytes) + t('。删除后无法从回收站恢复。', '? You won’t be able to restore it from Trash.')),
    node('small', t('已有备份和设备上的本机副本仍会保留。', 'Existing backups and local copies on your devices will remain.')), el,
    button(t('取消', 'Cancel'), () => modal.close(), 'quiet'));
}
function studio({projects, bytes, limit, hiddenCount = 0, publishedOnly = []}) {
  const usage = t('已用 ', 'Used ') + size(bytes) + ' / ' + size(limit);
  if (location.hash === '#trash') {
    $('#tools').append(link(t('返回工作室', 'Back to My Studio'), '#studio'));
    content.replaceChildren(section(t('回收站 · ', 'Trash · ') + projects.length, node('small', usage)));
    if (projects.length) content.append(node('p', t('回收站仍占用存储空间，不会自动清空。恢复后工程仅自己可见。', 'Projects in Trash still use storage and stay here until you delete them permanently or restore them. Restored projects are private.')));
    if (hiddenCount) content.append(node('p', t('另有 ', 'Other non-static projects retained: ') + hiddenCount + t(' 个非静态工程已保留，仍占用存储空间。', '. These still use storage.')));
    else if (!projects.length) content.append(empty(t('回收站为空', 'Trash is empty'), t('删除的工程会保留在这里。', 'Deleted projects will appear here.')));
    for (const project of projects) {
      const {name, version, updatedAt, versionCount, canPurge} = project;
      const controls = [button(t('恢复', 'Restore'), () => confirmAction(t('恢复', 'Restore'), t('将《', 'Restore “') + name + t('》恢复为私有工程？', '” as a private project?'),
        'projects/' + id(project.id) + '/restore', {version}))];
      if (canPurge) controls.push(button(t('彻底删除', 'Delete permanently'), () => purgeDialog(project), 'danger'));
      content.append(item(name, date(updatedAt) + ' · ' + versionCount + (english && versionCount === 1 ? ' version · ' : t(' 个版本 · ', ' versions · ')) + size(project.bytes) +
        (canPurge ? '' : t(' · 受保护，仅可恢复', ' · Protected, restore only')), ...controls));
    }
    return;
  }
  $('#tools').append(link(t('回收站', 'Trash'), '#trash'), link(t('导入静态作品', 'Import static pose'), '/edit/?import=1'), link(t('＋ 新建工程', 'New project'), '/edit/', 'btn primary'));
  content.replaceChildren(section(t('我的工程 · ', 'My projects · ') + projects.length, node('small', usage)));
  if (!ownerOnly && security?.recoveryIssuedAt === null) content.prepend(box('row recovery-reminder',
    node('p', t('尚未生成恢复码。提前保存，忘记密码时可用它找回本区账号。', 'Save a recovery code now so you can recover your account in this region if you forget your password.')),
    button(t('生成恢复码', 'Create recovery code'), () => securityForm('recovery'), 'quiet link')));
  if (hiddenCount > 0) content.append(node('p', t('另有 ', 'Other non-static projects retained: ') + hiddenCount + t(' 个非静态工程已保留，当前仅显示静态版本。', '. Only static versions are shown.')));
  const unpublishText = name => ownerOnly ?
    t('从广场撤回《', 'Remove “') + name + t('》？私有工程会保留。', '” from the gallery? Your private project will remain.') :
    t('撤回《', 'Unpublishing “') + name + t('》后公开链接将无法访问。私有工程会保留。', '” will disable its public link. Your private project will remain.');
  for (const {name,id:projectId,version,publicId,publishedVersion} of publishedOnly) {
    content.append(item(name, t('已发布静态版本 ', 'Published static version ') + publishedVersion + t(' · 最新草稿已隐藏', ' · Latest draft hidden'),
      link(t('查看作品', 'View work'), '/watch/' + id(publicId)),
      button(t('撤回', 'Unpublish'), () => confirmAction(t('撤回', 'Unpublish'), unpublishText(name),
        'projects/' + id(projectId) + '/unpublish', {version}, true), 'quiet')));
  }
  if (!projects.length && !publishedOnly.length && !hiddenCount) content.append(empty(
    t('还没有静态工程', 'No static projects yet'),
    t('点「新建工程」开始创作。「云保存」会把工程存入当前账号，默认仅自己可见。已有本机作品？点「导入静态作品」选择文件或粘贴分享码。',
      'Choose New project to start. Save to cloud keeps your project private in this account. To bring in a local pose, choose Import static pose and select a file or paste a share code.')));
  for (const project of projects) {
    const {name, version, publicId} = project;
    const path = 'projects/' + id(project.id);
    const controls = [link(t('继续编辑', 'Continue editing'), '/edit/?project=' + id(project.id)),
      button(t('历史版本', 'Version history'), () => historyDialog(project, path))];
    if (publicId) controls.push(link(t('查看作品', 'View work'), '/watch/' + id(publicId)),
      button(t('撤回', 'Unpublish'), () => confirmAction(t('撤回', 'Unpublish'), unpublishText(name),
        path + '/unpublish', {version}, true), 'quiet'));
    const publish = publicId ? t('更新发布', 'Update publication') : t('发布', 'Publish');
    const audience = ownerOnly ? t('试用期间只有站主能查看已发布作品。以后开放站点时，已发布作品可能对其他人可见。', 'Only the site owner can view published works during the trial. Others may see them if the site opens later.') :
      (project.guestVisible ? t('游客只能看到标题和静态图片。', 'Guests can see only the title and a still image. ') : t('仅受邀创作者可见，游客看不到标题、封面和内容。', 'Only invited creators can view this work. Guests cannot see its title, cover or content. ')) +
      t('受邀创作者登录后可旋转、缩放静态三维作品，也能提取模型和姿势数据。之后编辑草稿不会自动更新已发布版本。', 'Signed-in creators can rotate and zoom the static 3D pose and extract model and pose data. Later draft edits won’t update the published version automatically.');
    controls.push(button(publish, () => confirmAction(publish, t('发布《', 'Publish “') + name + t('》的版本 ', '” version ') + version +
      t('？', '? ') + audience, path + '/publish', {version}), 'quiet link'),
      button(t('删除', 'Delete'), () => confirmAction(t('删除', 'Delete'), t('将《', 'Move “') + name + t('》和历史版本移至回收站？公开作品也将撤回。工程可从回收站恢复。', '” and all its versions to Trash? This also unpublishes the work. You can restore the project from Trash.'),
        path + '/delete', {version}, true), 'danger'));
    const visibility = ownerOnly ? t('仅站主可见', 'Owner only') : project.guestVisible ? t('游客可看图片', 'Guests can view image') : t('仅创作者可见', 'Creators only');
    const state = publicId ? (project.publishedVersion === version ? t('已发布 · ', 'Published · ') + visibility : t('已发布版本 ', 'Published version ') + project.publishedVersion + t(' · 有新草稿', ' · New draft')) : t('私有', 'Private');
    content.append(item(name, state + t(' · 版本 ', ' · Version ') + version + ' · ' + date(project.updatedAt), ...controls));
  }
}

function createInvite() {
  show(t('生成邀请码', 'Create invite code'), form(t('生成', 'Generate'), [[t('有效天数（1–30）', 'Valid for (1–30 days)'),
    {name:'days', type:'number', min:1, max:30, value:7}]], async ({days}) => {
    const {code, id} = await api('invites', {days:Number(days)});
    const field = Object.assign(node('input'), {value:code,readOnly:true});
    field.setAttribute('aria-label', t('一次性邀请码', 'One-time invite code'));
    field.onclick = () => field.select();
    show(t('邀请码已生成', 'Invite code created'), node('p', t('仅显示一次，请立即复制。每个邀请码只能注册一个账号。', 'Copy this code now. It appears only once and can be used to register one account.')),
      field, node('small', t('编号 ', 'ID ') + id), button(t('复制邀请码', 'Copy invite code'), async event => {
        const target = event.currentTarget;
        field.select();
        try {
          await navigator.clipboard.writeText(code);
          target.textContent = t('已复制', 'Copied');
        } catch {
          target.textContent = t('请手动复制上方邀请码', 'Copy the invite code above manually');
        }
      }, 'primary'));
    modal.addEventListener('close', () => { panel.replaceChildren(); render(); }, {once:true});
  }));
}
async function auditDialog() {
  const ticket = loading, owner = user.id;
  const status = node('p', t('正在读取…', 'Loading…'));
  status.setAttribute('role', 'status');
  show(t('管理记录', 'Audit log'), status);
  const request = new AbortController();
  const active = () => ticket === loading && user?.id === owner && modal.open && status.isConnected;
  modal.addEventListener('close', () => { if (!active()) request.abort(); }, {once:true});
  try {
    const {showAudit} = await import('./audit.js');
    if (active()) showAudit({node, box, button, actions, date, modal, panel, status, active},
      path => api(path, undefined, owner, request.signal));
  } catch {
    if (active()) status.textContent = t('管理记录加载失败，请刷新页面后重试。', 'Couldn’t load the audit log. Refresh the page and try again.');
  }
}
function admin({users, invites, usage}) {
  $('#tools').append(button(t('管理记录', 'Audit log'), auditDialog));
  if (!ownerOnly) $('#tools').append(button(t('生成邀请码', 'Create invite code'), createInvite, 'primary'));
  content.replaceChildren(section(t('本月响应流量', 'Monthly data served'), node('small', usage.month+' · UTC')),
    item((ownerOnly ? t('作品预览已用 ', 'Previews: ') : t('公开展示已用 ', 'Public views: '))+size(usage.public)+' / '+size(usage.publicBytes),
      t('达到上限后暂停广场、作品图片和三维预览。', 'Gallery listings, artwork images and 3D previews pause at this limit.')),
    item(t('未登录入口已用 ', 'Signed-out visits: ')+size(usage.entry)+' / '+size(usage.entryBytes),
      ownerOnly ? t('达到上限后将无法加载登录页。', 'The sign-in page pauses at this limit.') :
        t('达到上限后，未登录的访客无法重新加载首页。已登录的创作者仍可保存，直至本区总额用完。', 'At this limit, signed-out visitors cannot reload the home page. Signed-in creators can still save until the regional limit is reached.')),
    item(t('本区合计 ', 'Regional total: ')+size(usage.public+usage.private)+' / '+size(usage.totalBytes),
      t('包含工作台和登录等页面。仅统计成功响应正文，达到总限额将暂停服务。实际计费以服务商为准。', 'Includes the editor and sign-in pages. Only successful response bodies count. Service pauses at the total limit. Your provider determines actual charges.')));
  if (ownerOnly) return;
  content.append(section(t('创作者账号', 'Creator accounts'), link(t('管理公开作品 ↗', 'Manage public works ↗'), '#gallery', 'link')));
  for (const person of users) {
    const label = person.enabled ? t('禁用', 'Disable') : t('启用', 'Enable');
    const control = person.admin ? '' : button(label, () => confirmAction(label,
      t('确定', '') + label + t('账号 ', ' account ') + person.email + t('？', '? ') + (person.enabled ? t('该账号的登录会话和恢复码将立即失效。', 'Active sessions and recovery codes will stop working immediately.') : ''),
      'access', {id:person.id, enabled:!person.enabled}, person.enabled), person.enabled ? 'danger' : '');
    content.append(item(person.email, person.admin ? t('站主', 'Site owner') : person.enabled ? t('已启用', 'Enabled') : t('已禁用', 'Disabled'), control));
  }
  content.append(section(t('邀请码记录', 'Invite history')));
  if (!invites.length) content.append(empty(t('暂无邀请码', 'No invites yet'), t('生成一次性邀请码，邀请创作者加入本区。', 'Create a one-time invite code to invite a creator to this region.')));
  for (const invite of invites) {
    const state = invite.usedBy ? t('已使用 · ', 'Used by ') + invite.usedBy : invite.revoked ? t('已撤销', 'Revoked') :
      invite.expiresAt <= Date.now() ? t('已过期', 'Expired') : '';
    content.append(item(state || t('待使用', 'Unused'), t('编号 ', 'ID ') + invite.id + t(' · ', ' · Expires ') + date(invite.expiresAt) + t(' 到期', ''),
      state ? '' : button(t('撤销', 'Revoke'), () => confirmAction(t('撤销', 'Revoke'), t('撤销编号为 ', 'Revoke invite code ') + invite.id + t(' 的邀请码？', '?'),
        'invites/revoke', {id:invite.id}, true), 'danger')));
  }
}

function heading(view) {
  const [name, label, hint] = {
    login:[t('站主登录', 'Owner sign-in'),'PRIVATE STUDIO',t('当前仅限站主试用。', 'Only the site owner can sign in during the trial.')],
    gallery:[t('作品广场', 'Gallery'),'POSE GALLERY',user ? t('点开静态三维作品，拖动旋转视角，双指或滚轮缩放。', 'Open a static 3D pose. Drag to rotate, then pinch or scroll to zoom.') : guestHint],
    studio:[t('我的工作室', 'My Studio'),'PRIVATE STUDIO',ownerOnly ? t('试用期间只支持静态姿势，工程和已发布作品仅站主可见。', 'Static poses only. During the trial, only you can view projects and published works.') :
      t('仅支持静态姿势。草稿默认私有，发布后受邀创作者可查看三维作品，游客只能浏览公开图片。', 'Static poses only. Drafts are private by default. After publication, invited creators can view the 3D pose. Guests can only see public images.')],
    admin:[t('站主管理', 'Admin'),'STUDIO ADMIN',ownerOnly ? t('查看试用流量和管理记录。', 'Review data usage and the audit log.') : t('邀请码和账号仅在当前区域生效。', 'Invite codes and accounts work only in this region.')]
  }[view];
  document.title = name + ' · Pose Studio';
  $('h1').textContent = name;
  $('#label').textContent = label;
  $('#hint').textContent = hint;
  $('.art').toggleAttribute('hidden', view !== 'gallery');
  for (const a of document.querySelectorAll('nav a:not(#language)')) {
    if (a.hash === '#' + view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
async function render() {
  const ticket = ++loading;
  languageLink();
  if (modal.open) modal.close();
  clearPanel();
  user = undefined;
  security = null;
  account.replaceChildren();
  $('#manage').hidden = true;
  $('#tools').replaceChildren();
  content.textContent = t('正在加载…', 'Loading…');
  try {
    const me = await api('me');
    if (ticket !== loading) return;
    $('#region').textContent = me.region === 'cn' ? t('中国区 · CN', 'China · CN') : t('海外区 · Global', 'Global');
    ownerOnly = ownerOnly || me.ownerOnly === true;
    if (ownerOnly) {
      document.documentElement.setAttribute('data-owner-only', '');
      document.documentElement.toggleAttribute('data-owner-signed-in', !!me.user?.admin);
      $('.brand').href = '#studio';
      if (!me.user?.admin) {
        user = null;
        heading('login');
        content.replaceChildren(credentialsForm());
        return;
      }
    }
    user = me.user;
    security = me.security;
    $('#manage').hidden = !user?.admin;
    if (user) {
      const email = node('span', user.email, 'email');
      email.title = user.email;
      account.append(email, button(t('账号设置', 'Account settings'), accountSettings), button(t('退出', 'Sign out'), () => run(async () => {
        await api('logout', {});
        sessionUpdates?.postMessage('changed');
        if (ownerOnly || location.hash === '#gallery') await render();
        else location.hash = 'gallery';
      }), 'quiet'));
    } else account.append(button(t('创作者登录', 'Sign in'), () => auth(), 'primary'));
    const inStudio = ownerOnly ? location.hash !== '#gallery' : user && ['#studio', '#trash'].includes(location.hash);
    const view = location.hash === '#admin' && user?.admin ? 'admin' : inStudio ? 'studio' : 'gallery';
    heading(view);
    if (!user && ['#studio', '#trash'].includes(location.hash)) {
      window.history.replaceState(null, '', '#gallery');
      languageLink();
      auth();
    }
    const path = view === 'studio' ? (location.hash === '#trash' ? 'projects?trash=1' : 'projects') :
      view === 'admin' ? 'admin' : 'gallery?page=' + page;
    const data = await api(path);
    if (ticket === loading) ({gallery, studio, admin})[view](data);
  } catch (error) {
    if (ticket === loading) content.replaceChildren(box('empty', node('p', error.message), button(t('重新加载', 'Reload'), render)));
  }
}
window.addEventListener('hashchange', () => { page = 1; render(); });
sessionUpdates?.addEventListener('message', render);
securityUpdates?.addEventListener('message', render);
window.addEventListener('pagehide', () => {
  ++loading;
  modal.close();
  clearPanel();
});
window.addEventListener('pageshow', event => { if (event.persisted) render(); });
heading(ownerOnly ? 'login' : 'gallery');
render();
