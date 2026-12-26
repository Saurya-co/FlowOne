// Run: node keys.check.js
const assert = require('node:assert');
const { keyAction } = require('./keys');

const down = (key, mods = {}) => ({ type: 'keyDown', key, ...mods });
assert.equal(keyAction(down('H', { control: true, shift: true })), 'autohide');
assert.equal(keyAction(down('h', { control: true, shift: true })), 'autohide');
assert.equal(keyAction(down('H', { control: true })), null);
assert.equal(keyAction(down('B', { control: true, shift: true })), 'still');
assert.equal(keyAction(down('b', { control: true })), null);
assert.equal(keyAction(down('F11')), 'fullscreen');
assert.equal(keyAction(down('Escape')), 'escape');
assert.equal(keyAction({ type: 'keyUp', key: 'H', control: true, shift: true }), null);
assert.equal(keyAction(down('a')), null);
assert.equal(keyAction(null), null);
console.log('keys check passed');
