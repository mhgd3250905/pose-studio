import messages from '../site/online-errors-en.js';

// Language is a display preference only. URLs and cookie values never select a region.
export function preferredLanguage(req,secure=false) {
  return req.headers.cookie?.split(/;\s*/).includes((secure?'__Host-':'')+'studio_lang=en') ? 'en' : 'zh';
}

export function pageLanguage(query, preference, res, secure=false) {
  const choice = query.get('lang');
  if (choice !== 'zh' && choice !== 'en') return preference;
  res.setHeader('Set-Cookie', (secure?'__Host-':'')+'studio_lang='+choice+'; Path=/; Max-Age=31536000; SameSite=Lax'+(secure?'; Secure':''));
  return choice;
}

// Only fixed service messages are translatable. Do not expose internal exceptions.
export function errorMessage(error,language) {
  const message=error.status ? error.message : '服务暂时不可用';
  if (language!=='en') return message;
  return messages[message] || 'Unable to complete the request. Try again.';
}
