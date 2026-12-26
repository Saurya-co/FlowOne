// Preload for the enhancer settings popup and to-do dashboard windows
// (bundled Enhancer for Physics Wallah pages in app/enhancer/src/).
// Exposes the few chrome.* APIs those pages use, backed by enhancer.js.
const { contextBridge, ipcRenderer } = require('electron');

const BASE = ipcRenderer.sendSync('enh:win-sync');
const call = (op, arg) => ipcRenderer.invoke('enh:win', op, arg);
// Chrome's storage API takes a callback or returns a promise. Support both.
const reply = (p, cb) => (cb ? (p.then(cb), undefined) : p);
const listeners = [];
ipcRenderer.on('enh:changed', (_e, changes) => {
  for (const fn of listeners) { try { fn(changes, 'local'); } catch {} }
});

// Electron's window.chrome already exists, so expose the shim under a temp name.
// The page's index.html copies it onto window.chrome with an inline script
// before the module script runs, so there is no race.
contextBridge.exposeInMainWorld('pwEnhChrome', {
  runtime: {
    id: 'pw-enhancer',
    getURL: (p) => BASE + String(p).replace(/^\/+/, ''),
    lastError: undefined,
  },
  storage: {
    local: {
      get: (keys, cb) => reply(call('storageGet', keys), cb),
      set: (items, cb) => reply(call('storageSet', items), cb),
      remove: (keys, cb) => reply(call('storageRemove', keys), cb),
      clear: (cb) => reply(call('storageClear'), cb),
      getBytesInUse: (_keys, cb) => reply(call('storageBytes'), cb),
      QUOTA_BYTES: 5242880,
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  },
  tabs: {
    query: (_q, cb) => { call('tabsQuery').then((t) => cb(t)); },
    create: (opts, cb) => { call('tabsCreate', opts).then((t) => cb && cb(t)); },
    sendMessage: (_id, msg, cb) => { call('tabsSend', { msg }).then((r) => cb && cb(r)); },
  },
});
