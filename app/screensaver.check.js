// Run: node screensaver.check.js
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createScreensaver, stillTimer, isRealMove } = require('./screensaver');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-still-'));
const stateFile = path.join(dir, 'screensaver.json');
const sv = createScreensaver({ stateFile });
assert.equal(sv.minutes(), 5);
assert.equal(sv.shouldShow(299), false);
assert.equal(sv.shouldShow(300), true);
assert.equal(sv.shouldShow(300, { busy: true }), false);
assert.equal(sv.shouldShow(300, { awake: false }), false);

sv.setMinutes(0);
assert.equal(sv.minutes(), 0);
assert.equal(sv.shouldShow(9999), false);
sv.setMinutes(10);
assert.equal(sv.minutes(), 10);
assert.equal(sv.shouldShow(599), false);
assert.equal(sv.shouldShow(600), true);
sv.setMinutes(0.1); // under 30 s clamps to 30 s
assert.equal(sv.minutes(), 0.5);
sv.setMinutes(999); // over 60 min clamps to 60 min
assert.equal(sv.minutes(), 60);
sv.setMinutes('abc'); // ignored
assert.equal(sv.minutes(), 60);
sv.setMinutes(3);

// Saved value survives a restart.
const again = createScreensaver({ stateFile });
assert.equal(again.minutes(), 3);

// "Off" (0) stays off after a restart.
sv.setMinutes(0);
assert.equal(createScreensaver({ stateFile }).minutes(), 0);
sv.setMinutes(3);

// The focus pill on the screensaver is off by default and its choice survives a restart.
assert.equal(sv.showFocus(), false);
sv.setShowFocus(true);
assert.equal(createScreensaver({ stateFile }).showFocus(), true);
assert.equal(createScreensaver({ stateFile }).minutes(), 3);
sv.setShowFocus(false);
assert.equal(createScreensaver({ stateFile }).showFocus(), false);

// Focus pill only while running; paused shows no clock.
assert.equal(stillTimer({ running: false, remaining: 100, total: 1500 }), null);
assert.equal(stillTimer(null), null);
assert.deepEqual(stillTimer({ running: true, remaining: 750, total: 1500 }), { remaining: 750, total: 1500, p: 0.5 });

// Fake pointer moves (inside the 8 px box) do not wake; real moves do.
const o = { x: 500, y: 400 };
const mv = (x, y) => ({ ev: 'pointermove', x, y });
assert.equal(isRealMove(mv(502, 403), o), false);
assert.equal(isRealMove(mv(508, 400), o), false);
assert.equal(isRealMove(mv(509, 400), o), true);
assert.equal(isRealMove(mv(400, 900), o), true);
assert.equal(isRealMove({ ev: 'pointerdown' }, o), true); // clicks and keys always wake
assert.equal(isRealMove(undefined, o), true);

fs.rmSync(dir, { recursive: true, force: true });
console.log('screensaver check passed');
