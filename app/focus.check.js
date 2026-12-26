// Run: node focus.check.js
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFocus } = require('./focus');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-focus-'));
const stateFile = path.join(dir, 'focus.json');
let t = new Date(2026, 11, 19, 10, 0, 0).getTime(); // local time, so the day key matches
const now = () => t;

const f = createFocus({ stateFile, now });
let s = f.snapshot();
assert.equal(s.remaining, 1500);
assert.equal(s.running, false);
assert.equal(s.todayStopped, 0);

// Run 60 s; two blocked distractions count for today and for this session.
f.start();
assert.equal(f.snapshot().running, true);
t += 60_000;
assert.equal(f.tick(), true);
f.recordBlocked();
f.recordBlocked();
s = f.snapshot();
assert.equal(s.remaining, 1440);
assert.equal(s.todaySec, 60);
assert.equal(s.todayStopped, 2);

// Pause keeps the remaining time; paused time is not counted.
t += 30_000;
f.toggle();
s = f.snapshot();
assert.equal(s.running, false);
assert.equal(s.remaining, 1410);
assert.equal(s.todaySec, 90);
t += 999_000;
assert.equal(f.tick(), false);
assert.equal(f.snapshot().remaining, 1410);

// Resume, then the machine sleeps through the rest: the session completes on wall clock.
f.toggle();
assert.equal(f.snapshot().running, true);
t += 2_000_000;
assert.equal(f.tick(), true);
s = f.snapshot();
assert.equal(s.running, false);
assert.deepEqual(s.done, { min: 25, stopped: 2 });
assert.equal(s.remaining, 1500);
assert.equal(s.todaySec, 1500);

// Done card, presets, reset.
f.dismissDone();
assert.equal(f.snapshot().done, null);
f.setPreset(50);
assert.equal(f.snapshot().total, 3000);
assert.equal(f.snapshot().remaining, 3000);
f.start();
t += 10_000;
f.reset();
assert.deepEqual([f.snapshot().running, f.snapshot().remaining], [false, 3000]);

// A closed app that reopens after the end time shows the done card.
f.start();
t += 3_100_000;
const again = createFocus({ stateFile, now });
s = again.snapshot();
assert.equal(s.running, false);
assert.deepEqual(s.done, { min: 50, stopped: 0 });
assert.equal(s.todaySec, 4500);
again.dismissDone();

// A new day starts at zero.
t = new Date(2026, 11, 20, 9, 0, 0).getTime();
again.tick();
s = again.snapshot();
assert.equal(s.todaySec, 0);
assert.equal(s.todayStopped, 0);

// A session that crosses midnight puts only the new day's part on the new day.
again.setPreset(25);
t = new Date(2026, 11, 20, 23, 50, 0).getTime();
again.start();
t = new Date(2026, 11, 20, 23, 59, 0).getTime();
again.tick();
assert.equal(again.snapshot().todaySec, 540);
t = new Date(2026, 11, 21, 0, 16, 0).getTime();
again.tick();
s = again.snapshot();
assert.equal(s.todaySec, 900); // 15 min after midnight, not 26
assert.equal(s.running, false);

// A session that ends while the app is closed credits nothing to the day it reopens.
t = new Date(2026, 11, 21, 9, 0, 0).getTime();
again.dismissDone();
again.start();
t = new Date(2026, 11, 21, 9, 10, 0).getTime();
const later = createFocus({ stateFile, now: () => new Date(2026, 11, 22, 9, 0, 0).getTime() });
s = later.snapshot();
assert.equal(s.todaySec, 0);
assert.deepEqual(s.done, { min: 25, stopped: 0 });

// Reset clears today's stats and stops the timer.
later.start();
later.recordBlocked();
later.resetData();
s = later.snapshot();
assert.deepEqual([s.todaySec, s.todayStopped, s.running, s.remaining, s.done], [0, 0, false, 1500, null]);

// Pausing at the end moment completes the session instead of leaving it at 0:00.
let pt = new Date(2026, 11, 21, 12, 0, 0).getTime();
const p = createFocus({ stateFile: path.join(dir, 'pause.json'), now: () => pt });
p.start();
pt += 1_500_000;
p.toggle();
s = p.snapshot();
assert.deepEqual([s.running, s.remaining, s.done], [false, 1500, { min: 25, stopped: 0 }]);

// onFinish fires once for each completed session.
const fins = [];
let ft = new Date(2026, 11, 21, 12, 0, 0).getTime();
const fo = createFocus({ stateFile: path.join(dir, 'finish.json'), now: () => ft, onFinish: (d) => fins.push(d.min) });
fo.start();
ft += 1_500_000;
fo.tick();
assert.deepEqual(fins, [25]);
fo.dismissDone();
fo.start();
ft += 1_500_000;
fo.toggle();
assert.deepEqual(fins, [25, 25]);

fs.rmSync(dir, { recursive: true, force: true });
console.log('focus check passed');
