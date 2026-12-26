// Run: node guard.check.js
const assert = require('node:assert');
const { createGuard } = require('./guard');

const lines = [];
let changes = 0;
const guard = createGuard({ writeLog: (l) => lines.push(l), onChange: () => changes++ });

// Sub-resources: study hosts pass, distraction hosts are counted and logged.
assert.equal(guard.decide('https://www.pw.live/study', 'mainFrame'), true);
assert.equal(guard.decide('https://www.instagram.com/x', 'image'), false);
assert.equal(guard.decide('https://www.instagram.com/x', 'image'), false);
assert.deepEqual(guard.snapshot(), { overlay: null });
assert.equal(lines.length, 2);
assert.match(lines[0], /^www\.instagram\.com\timage\thttps:\/\/www\.instagram\.com\/x/);
assert.equal(changes, 2);

// Trackers are blocked and logged, but do not raise the distraction count.
assert.equal(guard.decide('https://analytics.google.com/g/collect?tid=1', 'xhr'), false);
assert.match(lines[2], /^analytics\.google\.com\txhr\thttps:\/\/analytics\.google\.com\/g\/collect\n$/);
assert.equal(changes, 2);
assert.equal(guard.decide('https://www.google.com/js/th/x.js', 'script'), true);

// The log drops query strings and URL credentials.
assert.equal(guard.decide('https://user:secret@www.instagram.com/p?token=1', 'image'), false);
assert.equal(lines[3].includes('secret'), false);
assert.equal(lines[3].includes('token'), false);
assert.match(lines[3], /^www\.instagram\.com\timage\thttps:\/\/www\.instagram\.com\/p\n$/);
assert.equal(changes, 3);

// Leaving pw.live: new windows and top-level navigation show the blocked page.
assert.equal(guard.decide('https://www.youtube.com/watch?v=x', 'navigate'), false);
assert.equal(guard.snapshot().overlay, 'www.youtube.com');
assert.equal(guard.decide('https://pw.live.evil.com/', 'window'), false);
assert.equal(guard.snapshot().overlay, 'pw.live.evil.com');
assert.equal(guard.decide('https://www.pw.live/watch', 'navigate'), true);
assert.deepEqual(guard.snapshot(), { overlay: 'pw.live.evil.com' });
assert.equal(changes, 5);

// Closing the blocked page clears the overlay once.
guard.closeOverlay();
assert.deepEqual(guard.snapshot(), { overlay: null });
assert.equal(changes, 6);
guard.closeOverlay();
assert.equal(changes, 6);

// Switching portal changes which top-level hosts stay in the app.
guard.setStudy(['unacademy.com']);
assert.equal(guard.decide('https://www.pw.live/', 'navigate'), false);
assert.equal(guard.decide('https://unacademy.com/learn', 'navigate'), true);
assert.equal(guard.decide('https://www.instagram.com/x', 'image'), false);
assert.equal(changes, 8);

console.log('guard check passed');
