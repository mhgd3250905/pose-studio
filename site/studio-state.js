// The two workspaces share an origin, but never a draft, reload handoff or
// backup handle. Resolve the native storage lazily (blocked in some browsers).
export const isNextStudio = typeof document !== 'undefined' && document.documentElement.dataset.studio === 'next';
const onlinePrefix = isNextStudio && document.documentElement.dataset.onlinePrefix;
export const prefix = onlinePrefix || (isNextStudio ? 'next:' : '');
// Local Next 03 and the archived editor may run on the same origin. Keep
// their working documents separate without forking the saved pose library.
const nativeWorkspace = isNextStudio && !onlinePrefix &&
  ['127.0.0.1', 'localhost', '[::1]'].includes(globalThis.location?.hostname);
export const trial = nativeWorkspace && new URLSearchParams(location.search).get('trial') === '1';
export const feltTrial = trial && new URLSearchParams(location.search).get('felt04') === '1';
export const draftRefKey = nativeWorkspace ? 'next03DraftRef' : 'draftRef';
const documentKeys = new Set(['ps4-draft', 'ps4-pending', 'ps4-active-char']);
// Online documents have their own full-project recovery records. Never seed
// a new project from an unrelated pose, reload handoff or cached costume.
const transient = /^(?:ps4-(?:draft|pending|wardrobe(?:-colors)?|hair|art-style|live-scene)$|ps-keys-)/;
function scopedStorage(name) {
  const memory = new Map();
  const target = trial ? 'sessionStorage' : name;
  function keyFor(key) {
    if (trial) return prefix + (feltTrial ? 'felt04:trial:' : 'next03:trial:') + name + ':' + key;
    return prefix + (nativeWorkspace && documentKeys.has(key) ? 'next03:' : '') + key;
  }
  return {
    getItem(key) {
      if (onlinePrefix && transient.test(key)) return memory.get(key) ?? null;
      const value = globalThis[target].getItem(keyFor(key));
      if (nativeWorkspace && !trial && key === 'ps4-draft' && value === null) {
        // Adopt a native draft once, leaving the original and its image intact.
        const legacy = globalThis[target].getItem(prefix + key);
        if (legacy) try {
          const draft = JSON.parse(legacy);
          if (draft?.code && !draft.charRef) return legacy;
        } catch { /* malformed draft */ }
      }
      return value;
    },
    setItem(key, value) {
      if (onlinePrefix && transient.test(key)) memory.set(key, value);
      else globalThis[target].setItem(keyFor(key), value);
    },
    removeItem(key) {
      if (onlinePrefix && transient.test(key)) memory.delete(key);
      else if (nativeWorkspace && !trial && key === 'ps4-draft') globalThis[target].setItem(keyFor(key), 'null');
      else globalThis[target].removeItem(keyFor(key));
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
