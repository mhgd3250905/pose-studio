// Exercise the same-origin recovery boundary without opening personal profiles.
import assert from 'node:assert/strict';

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}
const local = storage(), session = storage();
for (const [key, value] of Object.entries({localStorage:local, sessionStorage:session})) {
  Object.defineProperty(globalThis, key, {value, configurable:true});
}
globalThis.document = {documentElement:{dataset:{studio:'next'}}};
globalThis.location = {hostname:'127.0.0.1', search:'', hash:''};
const native = JSON.stringify({code:'PS1.example', base:'bboy-stand'});
const external = JSON.stringify({code:'PS1.example', base:'bboy-airchair-a', charRef:{id:'vrm_preset_test'}});
local.setItem('next:ps4-draft', external);
local.setItem('next:ps4-active-char', 'previous');
session.setItem('next:ps4-pending', 'previous');
local.setItem('next:ps4-theme', 'light');
const main = await import('../site/studio-state.js?main');
assert.equal(main.prefix, 'next:');
assert.notEqual(main.draftRefKey, 'draftRef');
assert.equal(main.savedStudioBase(), null);
assert.equal(main.localStorage.getItem('ps4-active-char'), null);
assert.equal(main.sessionStorage.getItem('ps4-pending'), null);
assert.equal(main.localStorage.getItem('ps4-theme'), 'light');
main.localStorage.setItem('ps4-draft', native);
main.localStorage.setItem('ps4-active-char','current');
main.sessionStorage.removeItem('ps4-pending');
assert.equal(main.savedStudioBase(), 'bboy-stand');
assert.equal(local.getItem('next:ps4-draft'), external);
assert.equal(local.getItem('next:ps4-active-char'), 'previous');
assert.equal(session.getItem('next:ps4-pending'), 'previous');
location.search = '?trial=1';
const trial = await import('../site/studio-state.js?trial');
assert.equal(trial.trial, true);
assert.equal(trial.savedStudioBase(), null);
trial.localStorage.setItem('ps4-draft', 'temporary');
trial.localStorage.setItem('ps4-active-char','temporary');
assert.equal(main.localStorage.getItem('ps4-draft'), native);
assert.equal(main.localStorage.getItem('ps4-active-char'), 'current');
location.search = '';
local.removeItem('next:next03:ps4-draft');
local.setItem('next:ps4-draft',native);
assert.equal(main.savedStudioBase(), 'bboy-stand');
main.localStorage.removeItem('ps4-draft');
assert.equal(main.savedStudioBase(), null, 'cleared local draft must not resurrect a legacy draft');
assert.equal(local.getItem('next:ps4-draft'), native);
document.documentElement.dataset.studio = 'classic';
const classic = await import('../site/studio-state.js?classic');
classic.localStorage.setItem('ps4-draft','classic');
assert.equal(local.getItem('ps4-draft'),'classic');
document.documentElement.dataset = {studio:'next',onlinePrefix:'online:test:'};
const online = await import('../site/studio-state.js?online');
online.localStorage.setItem('ps4-draft','online');
assert.equal(local.getItem('online:test:ps4-draft'),null);
assert.equal(online.localStorage.getItem('ps4-draft'),'online');
console.log('PASS local Next 03, legacy drafts, trial tabs, classic and online isolation');
