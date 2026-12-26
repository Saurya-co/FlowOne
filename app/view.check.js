// Run: node view.check.js
const assert = require('node:assert');
const { siteZoom, stale, visibleBounds, friendlyError, stayQuiet } = require('./view');

// The default 1280px window is narrower than pw.live's 1440px layout, so it zooms out.
assert.equal(siteZoom(1280), 1280 / 1440);
assert.equal(siteZoom(1000), 1000 / 1440);
assert.equal(siteZoom(1440), 1);
assert.equal(siteZoom(1920), 1);

// A navigation during an in-flight banner insert makes the result stale.
assert.equal(stale(3, 3), false);
assert.equal(stale(3, 4), true);

// Saved window bounds are used only when enough of the window is still on a screen.
const desk = [{ x: 0, y: 0, width: 1920, height: 1080 }];
assert.deepEqual(visibleBounds({ x: 100, y: 80, width: 1280, height: 820 }, desk), { x: 100, y: 80, width: 1280, height: 820 });
assert.equal(visibleBounds({ x: 5000, y: 5000, width: 1280, height: 820 }, desk), null); // unplugged monitor
assert.equal(visibleBounds({ x: 1850, y: 80, width: 1280, height: 820 }, desk), null); // too little showing
assert.deepEqual(visibleBounds({ x: 800, y: 500, width: 1280, height: 820 }, desk), { x: 800, y: 500, width: 1280, height: 820 });
assert.equal(visibleBounds(null, desk), null);
assert.equal(visibleBounds({ x: 0, y: 0, width: 0, height: 0 }, desk), null);

// Load errors become short, plain messages with a matching hint; unknown codes get a generic pair.
assert.deepEqual(friendlyError(-106), { msg: 'No internet connection.', hint: 'Check your connection, then try again.' });
assert.equal(friendlyError('-105').msg, 'This site could not be found.');
assert.equal(friendlyError(-20).hint, 'Use the study portal to open it.');
assert.deepEqual(friendlyError(-2), { msg: 'The page did not load.', hint: 'Try again in a moment.' });

// The done card waits only when a video plays in a visible, non-minimized window.
assert.equal(stayQuiet(true, false, false), true);
assert.equal(stayQuiet(false, false, false), false);
assert.equal(stayQuiet(true, true, false), false);
assert.equal(stayQuiet(true, false, true), false);

console.log('view check passed');
