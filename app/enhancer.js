// Lecture enhancer module: owns the bundled Enhancer for Physics Wallah state
// file, chrome.storage data, enabled flag, site config, message relay and
// settings windows. One seam: wire(ipc), where ipc is ipcMain (or a fake).
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const policy = require('./policy');
const { saveJson } = require('./statefile');

const ENH_DIR = path.join(__dirname, 'enhancer');
const ENH_BASE = pathToFileURL(ENH_DIR + path.sep).href;

function createEnhancer({ stateFile, site, log = () => {} }) {
  let state = { on: false, data: {} };
  try { state = { ...state, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch {}
  if (!state.data) state.data = {};
  const save = () => saveJson(stateFile, state);
  const wins = new Set();
  const waits = new Map();
  let msgId = 0;
  let assets = null;
  const open = new Map();

  function get(keys) {
    const d = state.data;
    if (keys == null) return { ...d };
    if (typeof keys === 'string') return { [keys]: d[keys] };
    if (Array.isArray(keys)) { const r = {}; for (const k of keys) r[k] = d[k]; return r; }
    const r = { ...keys };
    for (const k of Object.keys(keys)) if (k in d) r[k] = d[k];
    return r;
  }
  function changed(changes) {
    if (site.ready()) site.send('enh:changed', changes);
    for (const w of wins) if (!w.isDestroyed()) w.webContents.send('enh:changed', changes);
  }
  function set(items) {
    const changes = {};
    for (const [k, v] of Object.entries(items || {})) { state.data[k] = v; changes[k] = { newValue: v }; }
    save();
    changed(changes);
  }
  function remove(keys) {
    const changes = {};
    for (const k of [].concat(keys)) { delete state.data[k]; changes[k] = {}; }
    save();
    changed(changes);
  }
  function clear() {
    const changes = {};
    for (const k of Object.keys(state.data)) changes[k] = {};
    state.data = {};
    save();
    changed(changes);
  }
  function reset() {
    if (Object.keys(state.data).length) clear();
    setEnabled(false);
  }
  function setEnabled(on) {
    on = !!on;
    if (state.on === on) return;
    state.on = on;
    save();
    site.reload();
  }
  function sendMsg(msg) {
    return new Promise((resolve) => {
      if (!site.ready()) return resolve(undefined);
      const id = ++msgId;
      waits.set(id, resolve);
      site.send('enh:msg', id, msg);
      setTimeout(() => { if (waits.delete(id)) resolve(undefined); }, 2000).unref?.();
    });
  }
  function openPage(rel) {
    const existing = open.get(rel);
    if (existing && !existing.isDestroyed()) { existing.focus(); return; }
    const popup = rel.startsWith('popup');
    const { BrowserWindow } = require('electron');
    const w = new BrowserWindow({
      width: popup ? 375 : 1180,
      height: popup ? 500 : 780,
      useContentSize: true,
      ...(popup ? { resizable: false, title: 'Enhancer settings' } : { title: 'Padhle - Study Planner & Tasks' }),
      show: false,
      backgroundColor: '#000000',
      webPreferences: { preload: path.join(__dirname, 'enhancer-window-preload.js'), contextIsolation: true, sandbox: true },
    });
    wins.add(w);
    open.set(rel, w);
    w.on('closed', () => { wins.delete(w); if (open.get(rel) === w) open.delete(rel); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const stay = (e, url) => { if (!url.startsWith(ENH_BASE)) e.preventDefault(); };
    w.webContents.on('will-navigate', stay);
    w.webContents.on('will-redirect', stay);
    w.once('ready-to-show', () => w.show());
    w.loadFile(path.join(ENH_DIR, 'src', rel));
  }
  // Site view preload asks for the scripts at document start (sync). Runs in pw.live
  // frames and in YouTube lecture iframes (recorded lectures embed YouTube).
  function siteConfig(frameHost) {
    if (!state.on) return { on: false };
    const fh = String(frameHost || '');
    let topHost = '';
    try { topHost = new URL(site.url()).hostname; } catch {}
    const onPw = policy.hostIn(fh, policy.STUDY);
    const onYtEmbed = /(^|\.)youtube(-nocookie)?\.com$/.test(fh) && policy.hostIn(topHost, policy.STUDY);
    log(`enh:site-cfg frame=${fh} top=${topHost} pw=${onPw} yt=${onYtEmbed}`);
    if (!onPw && !onYtEmbed) return { on: false };
    if (!assets) {
      const font = fs.readFileSync(path.join(ENH_DIR, 'assets', 'InterVariable.woff2')).toString('base64');
      assets = {
        css: fs.readFileSync(path.join(ENH_DIR, 'content.css'), 'utf8')
          .replace(/url\(chrome-extension:[^)]+\)/, `url(data:font/woff2;base64,${font})`),
        bridge: fs.readFileSync(path.join(ENH_DIR, 'engine-bridge.js'), 'utf8'),
        content: fs.readFileSync(path.join(ENH_DIR, 'content.js'), 'utf8'),
      };
    }
    return {
      on: true,
      base: ENH_BASE,
      css: assets.css,
      bridge: onPw ? assets.bridge : '',
      content: assets.content,
    };
  }

  function wire(ipc) {
    ipc.on('enh:site-cfg', (e, frameHost) => { e.returnValue = siteConfig(frameHost); });
    ipc.on('enh:log', (_e, msg) => log(`enh:log ${String(msg).slice(0, 500)}`));
    ipc.on('enh:store-get', (e, keys) => { e.returnValue = get(keys); });
    ipc.on('enh:store-set', (e, items) => { set(items); e.returnValue = true; });
    ipc.on('enh:msg-reply', (_e, id, res) => {
      const r = waits.get(id);
      if (r) { waits.delete(id); r(res); }
    });
    ipc.on('enh:set', (_e, on) => setEnabled(on));
    ipc.on('enh:open', () => openPage('popup/index.html'));
    ipc.on('enh:win-sync', (e) => { e.returnValue = ENH_BASE; });
    // Calls from the enhancer settings popup / dashboard windows.
    ipc.handle('enh:win', async (_e, op, arg) => {
      switch (op) {
        case 'storageGet': return get(arg);
        case 'storageSet': set(arg); return true;
        case 'storageRemove': remove(arg); return true;
        case 'storageClear': clear(); return true;
        case 'storageBytes': return Buffer.byteLength(JSON.stringify(state.data));
        case 'tabsQuery': return [{ id: 1, active: true, url: site.url() }];
        case 'tabsSend': return sendMsg(arg && arg.msg);
        case 'tabsCreate': {
          const u = String((arg && arg.url) || '');
          if (u.startsWith(ENH_BASE)) {
            if (u.slice(ENH_BASE.length).split(/[?#]/)[0].startsWith('src/dashboard/')) openPage('dashboard/index.html');
          } else if (/^https?:/i.test(u)) {
            require('electron').shell.openExternal(u);
          }
          return {};
        }
      }
      return undefined;
    });
  }

  function closeWindows() {
    for (const w of wins) if (!w.isDestroyed()) w.close();
  }

  return { wire, enabled: () => state.on, reset, closeWindows };
}

module.exports = { createEnhancer };
