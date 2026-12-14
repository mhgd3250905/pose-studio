const t = (zh, en) => document.documentElement.lang === 'en' ? en : zh;

// Loaded only when a signed-in creator opens the account closure check.
export function showClosure({show, node, button, form, link}, email, region, counts, cancel, submit) {
  const {active, trashed, published} = counts;
  const account = node('small', region + ' · ' + email);
  const back = button(t('取消', 'Cancel'), cancel, 'quiet');
  if (active || trashed || published) {
    const go = (text, hash) => {
      const target = link(text, hash);
      target.onclick = cancel;
      return target;
    };
    show(t('还有工程，暂不能注销', 'Remove your projects before closing your account'), account,
      node('p', t('工作室 ', 'In My Studio: ') + active + t(' 件，回收站 ', '. In Trash: ') + trashed + t(' 件。已发布 ', '. Published: ') + published + t(' 件。', '.')),
      node('small', t('请先保存需要的副本，再逐件处理工程。回收站里的工程也会阻止注销。已发布作品包含在工程总数内。', 'Keep a copy of anything you need before removing projects. Projects in Trash also prevent closure. Published works are already included in the project count.')),
      ...(active ? [go(t('前往工作室', 'Go to My Studio'), '#studio')] : []),
      ...(trashed ? [go(t('查看回收站', 'View Trash'), '#trash')] : []), back);
    return;
  }
  const fields = form(t('确认注销', 'Confirm account closure'), [
    [t('输入登录邮箱确认', 'Enter your sign-in email to confirm'), {name:'email', type:'email', maxLength:254, autocomplete:'off'}],
    [t('当前密码', 'Current password'), {name:'password', type:'password', maxLength:128, autocomplete:'current-password'}]
  ], async data => {
    if (data.email.trim().toLowerCase() !== email) throw Error(t('请输入当前账号的登录邮箱', 'Enter the email for your current account.'));
    try {
      await submit(data);
    } catch (error) {
      if (error instanceof TypeError || error instanceof SyntaxError)
        throw Error(t('未收到注销结果，请恢复网络后重新登录核实。', 'Couldn’t confirm account closure. Sign in again when you’re back online to check.'));
      throw error;
    } finally {
      fields.elements.password.value = '';
    }
  });
  fields.querySelector('button').className = 'danger';
  show(t('注销账号', 'Close account'), account,
    node('p', t('本区已无工程。确认后立即注销，无法撤销。所有设备将退出，恢复码失效，再次注册需新邀请码。', 'You have no projects in this region. Closing your account is immediate and permanent. All devices will be signed out and your recovery code will stop working. You’ll need a new invite to register again.')),
    node('small', t('其他区账号、本机副本和已有备份不受影响。', 'Accounts in other regions, local copies and existing backups won’t change.')), fields, back);
}
