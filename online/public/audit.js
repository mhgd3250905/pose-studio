const t = (zh, en) => document.documentElement.lang === 'en' ? en : zh;

const labels = {
  inviteCreated:t('生成邀请码', 'Create invite code'), inviteRevoked:t('撤销邀请码', 'Revoke invite code'),
  accountCreated:t('创建账号', 'Create account'), passwordChanged:t('修改密码', 'Change password'), passwordReset:t('重置密码', 'Reset password'),
  accountDisabled:t('禁用账号', 'Disable account'), accountEnabled:t('启用账号', 'Enable account'), accountClosed:t('注销账号', 'Close account'),
  workPublished:t('发布作品', 'Publish work'), workWithdrawn:t('撤回作品', 'Unpublish work'), workRemoved:t('下架作品', 'Take down work'),
  projectTrashed:t('工程移入回收站', 'Move project to Trash'), projectRestored:t('恢复工程', 'Restore project'), projectPurged:t('彻底删除工程', 'Delete project permanently')
};

export function showAudit({node, box, button, actions, date, modal, panel, status, active}, read) {
  const list = box('');
  const newer = button(t('上一页', 'Previous'), () => load(page - 1));
  const older = button(t('下一页', 'Next'), () => load(page + 1));
  const number = node('small');
  const retry = button(t('重试', 'Retry'), () => load(failedPage));
  retry.hidden = true;
  panel.replaceChildren(node('small', t('本区近 90 天，最多 1 万条。账号、工程和邀请码仅显示短编号。', 'Up to 10,000 events from the past 90 days in this region. Accounts, projects and invites use short IDs.')),
    actions(newer, number, older), status, retry, list);

  function row({action, at, actor, target}) {
    const kind = action.startsWith('invite') ? t('邀请', 'Invite') : /^(work|project)/.test(action) ? t('工程', 'Project') : t('账号', 'Account');
    return box('item', actions(node('h3', labels[action] || t('其他操作', 'Other action')), node('small', date(at))),
      node('small', t('操作账号 ', 'Actor ID ') + actor), node('small', kind + t('编号 ', ' ID ') + target));
  }

  // Keep only page boundaries. Re-read each page under the current session.
  const cursors = [null];
  let page = 0, failedPage, hasMore = false;
  async function load(index) {
    newer.disabled = older.disabled = true;
    retry.hidden = true;
    status.hidden = false;
    status.textContent = t('正在读取…', 'Loading…');
    modal.scrollTop = 0;
    try {
      const path = index ? 'admin/audit?before=' + cursors[index] : 'admin/audit';
      const {events, more} = await read(path);
      if (!active()) return;
      list.replaceChildren(...events.map(row));
      page = index;
      number.textContent = t('第 ', 'Page ') + (page + 1) + t(' 页', '');
      hasMore = more && events.length > 0;
      if (hasMore) cursors[page + 1] = events.at(-1).id;
      status.textContent = events.length ? '' : t('暂无管理记录', 'No audit events yet');
    } catch {
      if (!active()) return;
      list.replaceChildren();
      number.textContent = '';
      failedPage = index;
      status.textContent = t('读取失败，请重试。', 'Couldn’t load events. Try again.');
      retry.hidden = false;
    } finally {
      newer.disabled = page === 0;
      older.disabled = !hasMore;
      status.hidden = !status.textContent;
    }
  }
  load(0);
}
