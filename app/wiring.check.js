// Run: bun wiring.check.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Every channel preload.js sends or invokes must have a listener in main.js.
const channels = [];
const fakeElectron = {
  contextBridge: { exposeInMainWorld: (_name, api) => { global.api = api; } },
  ipcRenderer: {
    send: (ch) => channels.push(ch),
    invoke: (ch) => { channels.push(ch); return Promise.resolve(); },
    on: () => {},
  },
};
new Function('require', fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8'))(
  (m) => (m === 'electron' ? fakeElectron : require(m))
);
for (const fn of Object.values(global.api)) if (typeof fn === 'function') fn();
const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const enh = fs.readFileSync(path.join(__dirname, 'enhancer.js'), 'utf8');
const handled = new Set([
  ...main.matchAll(/ipcMain\.(?:on|handle)\('([^']+)'/g),
  ...enh.matchAll(/\bipc\.(?:on|handle)\('([^']+)'/g),
].map((m) => m[1]));
assert.ok(channels.length > 20, 'preload sent no channels');
for (const ch of channels) assert.ok(handled.has(ch), `no main.js listener for channel: ${ch}`);

// The focus interval must tick the timer even when the window is hidden.
const block = main.slice(main.indexOf('let lastDone'), main.indexOf('// Keys work in every view'));
assert.ok(/const hidden = idle\(\);\s*const changed = focus\.tick\(\);/.test(block), 'focus.tick() must run regardless of idle()');

console.log('wiring check passed');
