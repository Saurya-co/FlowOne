// Run: node journey.check.js
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJourney } = require('./journey');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-journey-'));
const stateFile = path.join(dir, 'journey.json');
let t = new Date(2026, 11, 19, 10, 0, 0).getTime();
const now = () => t;

const j = createJourney({ stateFile, now });
let s = j.snapshot();
assert.deepEqual([s.total, s.days, s.dayNo, s.showDay, s.stars.length], [0, 0, 0, false, 0]);
assert.deepEqual([s.stage, s.milestone, s.memories.length], [0, null, 0]);

// Two sessions on day 1 make two stars, one day.
j.addStar(25);
t += 3_600_000;
j.addStar(50);
s = j.snapshot();
assert.deepEqual([s.total, s.days, s.dayNo, s.showDay], [2, 1, 1, false]);
assert.deepEqual([s.stars[0].m, s.stars[1].m], [25, 50]);
assert.deepEqual([s.stage, s.milestone], [0, null]); // no milestone on star 2
assert.deepEqual([s.memories.length, s.memories[0].n, s.memories[0].title], [1, 1, 'First light']);

// The sky stays the same after a reload.
const again = createJourney({ stateFile, now: () => t });
assert.deepEqual(again.snapshot().stars, s.stars);

// A later day adds a star and moves the day count, not the old stars.
t = new Date(2026, 11, 21, 9, 0, 0).getTime(); // day 3
again.addStar(25);
s = again.snapshot();
assert.deepEqual([s.total, s.days, s.dayNo], [3, 2, 3]);
assert.deepEqual(s.stars.slice(0, 2), again.snapshot().stars.slice(0, 2));
for (const st of s.stars) {
  assert.ok(Number.isInteger(st.x) && st.x >= 30 && st.x <= 970);
  assert.ok(Number.isInteger(st.y) && st.y >= 24 && st.y <= 536);
}

// The day count is an option and survives a reload.
again.setShowDay(true);
assert.equal(createJourney({ stateFile, now: () => t }).summary().showDay, true);

// Star 10 unlocks a second memory, and a note on it survives a reload.
for (let i = 0; i < 7; i++) { t += 1000; again.addStar(25); }
s = again.snapshot();
assert.equal(s.total, 10);
assert.deepEqual(s.milestone, { n: 10, title: 'Ten stars', line: 'A small constellation of your own.' });
assert.deepEqual(s.memories.map((m) => m.n), [1, 10]);
assert.equal(again.setNote(10, '  night study  '), true);
assert.equal(again.setNote(10, 'night study'), false); // unchanged
assert.equal(again.setNote(7, 'nope'), false); // not a milestone
const reloaded = createJourney({ stateFile, now: () => t });
assert.equal(reloaded.snapshot().memories[1].note, 'night study');
assert.equal(reloaded.snapshot().milestone.title, 'Ten stars'); // latest memory is the newest star

// Stages move with the star count: dusk < 20, teal night < 80, amber dawn 80+.
assert.equal(reloaded.summary().stage, 0);
for (let i = 0; i < 10; i++) { t += 1000; reloaded.addStar(25); }
assert.equal(reloaded.summary().stage, 1);
reloaded.setNote(10, 'still a note');
for (let i = 0; i < 60; i++) { t += 1000; reloaded.addStar(25); }
assert.equal(reloaded.summary().stage, 2);
assert.equal(reloaded.snapshot().memories.find((m) => m.n === 10).note, 'still a note');

// Export/import moves stars to a new device and merges without duplicates.
const src = reloaded.exportData();
t += 5000; // a different device makes stars at a different time
const dest = createJourney({ stateFile: path.join(dir, 'dest.json'), now: () => t });
dest.addStar(25);
dest.addStar(25);
assert.equal(dest.snapshot().total, 2);
const added = dest.importData(src);
assert.equal(added, reloaded.snapshot().total);
assert.equal(dest.importData(src), 0); // second import adds nothing
const ds = dest.snapshot();
assert.equal(ds.total, reloaded.snapshot().total + 2);
assert.equal(ds.memories.find((m) => m.n === 10).note, 'still a note');
assert.deepEqual(ds.stars.map((x) => x.t), [...ds.stars.map((x) => x.t)].sort((a, b) => a - b));
assert.equal(createJourney({ stateFile: path.join(dir, 'dest.json'), now: () => t }).snapshot().total, ds.total);

// Import skips null or empty entries and the same star listed twice in one file.
const bad = createJourney({ stateFile: path.join(dir, 'bad.json'), now: () => t });
assert.equal(bad.importData({ stars: [null, { t: 1000, m: 25 }, { t: 1000, m: 25 }, { t: '', m: 25 }] }), 1);
assert.deepEqual(bad.snapshot().stars.map((x) => x.t), [1000]);

// Reset removes the stars and memories but keeps the option.
reloaded.reset();
s = reloaded.snapshot();
assert.deepEqual([s.total, s.days, s.dayNo, s.showDay, s.stars.length, s.memories.length], [0, 0, 0, true, 0, 0]);

fs.rmSync(dir, { recursive: true, force: true });
console.log('journey check passed');
