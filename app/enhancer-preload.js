// Site view preload. When the "Lecture enhancer" switch is on, this runs the
// content script and CSS from the bundled Enhancer for Physics Wallah
// (v1.1.1.0, MIT, see enhancer/LICENSE.txt). A small chrome.* shim keeps its
// settings in enhancer-state.json (owned by enhancer.js).
const { ipcRenderer, webFrame } = require('electron');

const cfg = ipcRenderer.sendSync('enh:site-cfg', location.host);
if (cfg && cfg.on) {
  const storageListeners = [];
  const msgListeners = [];
  const later = (fn) => setTimeout(fn, 0);

  // Content scripts expect chrome.storage.local / chrome.runtime / onMessage.
  globalThis.chrome = {
    runtime: {
      id: 'pw-enhancer',
      getURL: (p) => cfg.base + p,
      lastError: undefined,
      onMessage: { addListener: (fn) => msgListeners.push(fn) },
    },
    storage: {
      local: {
        get: (keys, cb) => later(() => cb(ipcRenderer.sendSync('enh:store-get', keys))),
        set: (items, cb) => later(() => { ipcRenderer.send('enh:store-set', items); if (cb) cb(); }),
      },
      onChanged: { addListener: (fn) => storageListeners.push(fn) },
    },
  };

  ipcRenderer.on('enh:changed', (_e, changes) => {
    for (const fn of storageListeners) { try { fn(changes, 'local'); } catch {} }
  });
  // Messages from the enhancer settings window (for example focus lock get/toggle).
  ipcRenderer.on('enh:msg', (_e, id, msg) => {
    let replied = false;
    const reply = (res) => { if (replied) return; replied = true; ipcRenderer.send('enh:msg-reply', id, res); };
    for (const fn of msgListeners) { try { fn(msg, {}, reply); } catch {} }
    later(() => reply(undefined));
  });

  // engine-bridge runs in the page's own world (PDF viewer, quick exit).
  // content.js runs here, isolated from the page, with the chrome shim above.
  // cfg.bridge is empty inside YouTube lecture iframes: only content.js runs there.
  window.addEventListener('error', (ev) => ipcRenderer.send('enh:log', `content error in ${location.host}: ${(ev.error && ev.error.stack) || ev.message}`));
  window.addEventListener('unhandledrejection', (ev) => ipcRenderer.send('enh:log', `content reject in ${location.host}: ${(ev.reason && ev.reason.stack) || ev.reason}`));
  const start = () => {
    ipcRenderer.send('enh:log', `start in ${location.host} ready=${document.readyState} hasRoot=${!!document.documentElement}`);
    if (!cfg.bridge) { document.documentElement.dataset.pwcBridgeLoaded = '1'; }
    Promise.resolve(cfg.bridge && webFrame.executeJavaScript(cfg.bridge)).catch(() => {}).then(() => {
      try { (0, eval)(cfg.content); }
      catch (err) { ipcRenderer.send('enh:log', `content eval error in ${location.host}: ${(err && err.stack) || err}`); }
      webFrame.insertCSS(cfg.css).catch(() => {});
      ipcRenderer.send('enh:log', `content started in ${location.host} ready=${document.readyState} hasRoot=${!!document.body}`);
    });
  };
  // engine-bridge marks <html data-pwc-bridge-loaded="1">, so wait for <html>.
  ipcRenderer.send('enh:log', `preload ${location.host} ready=${document.readyState} hasRoot=${!!document.documentElement}`);
  if (document.documentElement) start();
  else {
    const mo = new MutationObserver(() => {
      ipcRenderer.send('enh:log', `observer ${location.host} hasRoot=${!!document.documentElement}`);
      if (!document.documentElement) return;
      mo.disconnect();
      start();
    });
    mo.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => {
      ipcRenderer.send('enh:log', `DCL ${location.host} hasRoot=${!!document.documentElement} started=${window.__pwcStarted || false}`);
    });
  }
}
