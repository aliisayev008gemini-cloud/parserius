// Loads extension scripts (common.js, dash/util.js…) into one function scope with a small chrome.* fake.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./gas');

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * loadExt(files, storage?, { onMessage?, globals? }) → { g(name), storage, sent, chrome, listeners }
 * globals: extra names visible to the scripts (e.g. fetch, importScripts).
 * storage: initial chrome.storage.local contents. onMessage(msg) answers chrome.runtime.sendMessage.
 */
function loadExt(files, storage = {}, opts = {}) {
  const store = clone(storage);
  const sent = [];
  const listeners = [];
  const chrome = {
    storage: {
      local: {
        async get(keys) {
          if (keys == null) return clone(store);
          const out = {};
          (Array.isArray(keys) ? keys : [keys]).forEach(k => { if (k in store) out[k] = clone(store[k]); });
          return out;
        },
        async set(obj) { Object.assign(store, clone(obj)); },
        async clear() { Object.keys(store).forEach(k => delete store[k]); },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      onMessage: { addListener(fn) { listeners.push(fn); } },
      async sendMessage(msg) { sent.push(msg); return opts.onMessage ? opts.onMessage(msg) : undefined; },
      openOptionsPage() {},
      getManifest: () => JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')),
    },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
  };
  const src = files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  // eslint-disable-next-line no-new-func
  const extra = opts.globals || {};
  const names = ['chrome'].concat(Object.keys(extra));
  const g = new Function(...names, src + '\n;return function (__n) { return eval(__n); };')(chrome, ...Object.keys(extra).map(k => extra[k]));
  return { g, storage: store, sent, chrome, listeners };
}

module.exports = { loadExt };
