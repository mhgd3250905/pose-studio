// The two workspaces share an origin, but never a draft, reload handoff or
// backup handle. Resolve the native storage lazily (blocked in some browsers).
export const isNextStudio = typeof document !== 'undefined' && document.documentElement.dataset.studio === 'next';
const onlinePrefix = isNextStudio && document.documentElement.dataset.onlinePrefix;
export const prefix = onlinePrefix || (isNextStudio ? 'next:' : '');
// Online documents have their own full-project recovery records. Never seed
// a new project from an unrelated pose, reload handoff or cached costume.
const transient = /^(?:ps4-(?:draft|pending|wardrobe(?:-colors)?|hair|art-style|live-scene)$|ps-keys-)/;
function scopedStorage(name) {
  const memory = new Map();
  return {
    getItem(key) {
      if (onlinePrefix && transient.test(key)) return memory.get(key) ?? null;
      return globalThis[name].getItem(prefix + key);
    },
    setItem(key, value) {
      if (onlinePrefix && transient.test(key)) memory.set(key, value);
      else globalThis[name].setItem(prefix + key, value);
    },
    removeItem(key) {
      if (onlinePrefix && transient.test(key)) memory.delete(key);
      else globalThis[name].removeItem(prefix + key);
    },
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
