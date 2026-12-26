// Run: node enhancer.check.js
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createEnhancer } = require('./enhancer');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-enh-'));
  const stateFile = path.join(dir, 'state.json');
  const sent = [];
  let reloads = 0;
  let topUrl = 'https://www.pw.live/study';
  const site = {
    ready: () => true,
    send: (ch, ...args) => sent.push([ch, ...args]),
    url: () => topUrl,
    reload: () => reloads++,
  };

  const on = new Map();
  const handle = new Map();
  const ipc = {
    on: (ch, fn) => on.set(ch, fn),
    handle: (ch, fn) => handle.set(ch, fn),
    send(ch, ...args) {
      const e = { returnValue: undefined };
      on.get(ch)(e, ...args);
      return e.returnValue;
    },
    invoke: (ch, ...args) => handle.get(ch)(null, ...args),
  };

  const enhancer = createEnhancer({ stateFile, site });
  enhancer.wire(ipc);

  // Off by default; site config says no.
  assert.equal(enhancer.enabled(), false);
  assert.deepEqual(ipc.send('enh:site-cfg', 'www.pw.live'), { on: false });

  // Enabled flag: one owner, saved to the state file, site reloads once.
  ipc.send('enh:set', true);
  ipc.send('enh:set', true);
  assert.equal(enhancer.enabled(), true);
  assert.equal(reloads, 1);
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).on, true);
  assert.equal(createEnhancer({ stateFile, site }).enabled(), true);

  // Storage through both preload adapters (site sync + settings windows invoke).
  ipc.send('enh:store-set', { speed: 2 });
  await ipc.invoke('enh:win', 'storageSet', { speed: 3, theme: 'dark' });
  assert.deepEqual(ipc.send('enh:store-get', null), { speed: 3, theme: 'dark' });
  assert.deepEqual(ipc.send('enh:store-get', 'speed'), { speed: 3 });
  assert.deepEqual(ipc.send('enh:store-get', ['speed', 'missing']), { speed: 3, missing: undefined });
  assert.deepEqual(ipc.send('enh:store-get', { speed: 0, extra: 1 }), { speed: 3, extra: 1 });
  assert.deepEqual(await ipc.invoke('enh:win', 'storageGet', { theme: '' }), { theme: 'dark' });
  assert.ok(sent.some(([ch, changes]) => ch === 'enh:changed' && changes.speed.newValue === 3));

  await ipc.invoke('enh:win', 'storageRemove', 'theme');
  assert.deepEqual(ipc.send('enh:store-get', null), { speed: 3 });
  await ipc.invoke('enh:win', 'storageClear');
  assert.deepEqual(ipc.send('enh:store-get', null), {});
  assert.equal(await ipc.invoke('enh:win', 'storageBytes'), 2);

  // Site config: pw.live gets bridge + content; YouTube lecture iframe gets no bridge.
  assert.deepEqual(await ipc.invoke('enh:win', 'tabsQuery'), [{ id: 1, active: true, url: topUrl }]);
  const pw = ipc.send('enh:site-cfg', 'www.pw.live');
  assert.equal(pw.on, true);
  assert.ok(pw.content.length > 0 && pw.bridge.length > 0 && pw.css.includes('data:font/woff2'));
  topUrl = 'https://www.pw.live/study/batch';
  const yt = ipc.send('enh:site-cfg', 'www.youtube.com');
  assert.equal(yt.on, true);
  assert.equal(yt.bridge, '');
  assert.deepEqual(ipc.send('enh:site-cfg', 'example.com'), { on: false });

  // Message relay from the settings window to the site view and back.
  const reply = ipc.invoke('enh:win', 'tabsSend', { msg: { type: 'ping' } });
  const msg = sent.find(([ch]) => ch === 'enh:msg');
  assert.deepEqual(msg.slice(2), [{ type: 'ping' }]);
  ipc.send('enh:msg-reply', msg[1], { pong: true });
  assert.deepEqual(await reply, { pong: true });

  // Reset clears stored data and turns the enhancer off.
  ipc.send('enh:set', true);
  ipc.send('enh:store-set', { speed: 2 });
  const before = reloads;
  enhancer.reset();
  assert.equal(enhancer.enabled(), false);
  assert.deepEqual(ipc.send('enh:store-get', null), {});
  assert.equal(reloads, before + 1);
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).on, false);

  // The planner window's preload supports both callback and promise storage calls.
  let api = null;
  const fakeElectron = {
    contextBridge: { exposeInMainWorld: (_name, a) => { api = a; } },
    ipcRenderer: {
      sendSync: () => 'file:///enh/',
      invoke: (ch, op, arg) => Promise.resolve(ipc.invoke(ch, op, arg)),
      on: () => {},
    },
  };
  new Function('require', fs.readFileSync(path.join(__dirname, 'enhancer-window-preload.js'), 'utf8'))(
    (m) => (m === 'electron' ? fakeElectron : require(m))
  );
  await ipc.invoke('enh:win', 'storageSet', { plan: [1, 2] });
  assert.deepEqual(await api.storage.local.get('plan'), { plan: [1, 2] });
  let cbGot;
  api.storage.local.get('plan', (r) => { cbGot = r; });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(cbGot, { plan: [1, 2] });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('enhancer check passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
