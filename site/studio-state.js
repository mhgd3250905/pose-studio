// The two workspaces share an origin, but never a draft, reload handoff or
// backup handle. Resolve the native storage lazily (blocked in some browsers).
export const isNextStudio = typeof document !== 'undefined' && document.documentElement.dataset.studio === 'next';
const prefix = isNextStudio ? 'next:' : '';
function scopedStorage(name) {
  return {
    getItem(key) { return globalThis[name].getItem(prefix + key); },
    setItem(key, value) { globalThis[name].setItem(prefix + key, value); },
    removeItem(key) { globalThis[name].removeItem(prefix + key); },
  };
}
export const localStorage = scopedStorage('localStorage');
export const sessionStorage = scopedStorage('sessionStorage');

// Pick the right animation before the first fetch, so its draft is renderable
// when returning via the plain studio entry point.
export function savedStudioBase() {
  if (!isNextStudio || location.hash.startsWith('#p=')) return null;
  try {
    const draft = JSON.parse(localStorage.getItem('ps4-draft'));
    if (draft?.code && typeof draft.base === 'string' && /^(?:base-|bboy-|flare)[a-z0-9-]*$/.test(draft.base)) return draft.base;
  } catch { /* A damaged or inaccessible draft should not block startup. */ }
  return null;
}
