// Run: "$FREEBUFF_BUN" policy.check.js   (no test framework needed)
const assert = require('node:assert');
const { isStudy, isDistraction, isTracker, PORTALS, portalById } = require('./policy');

// Top-level navigation / new windows: only pw.live and its API domain stay in the app.
for (const u of [
  'https://www.pw.live/study-v2/batches',
  'https://pw.live/watch/?x=1',
  'https://api.penpencil.co/v3/oauth/token',
]) {
  assert.equal(isStudy(u), true, `should be study: ${u}`);
}
for (const u of [
  'https://www.instagram.com/',
  'https://www.youtube.com/watch?v=x', // a YouTube page is not study; the embed is a sub-frame
  'https://pw.live.evil.com/',
  'https://evilpw.live/',
  'not a url',
]) {
  assert.equal(isStudy(u), false, `should not be study: ${u}`);
}

// Sub-resources: blocked only when they belong to a distraction site.
for (const u of [
  'https://www.instagram.com/api/graphql',
  'https://scontent.cdninstagram.com/x.jpg',
  'https://x.com/i/api',
  'https://www.reddit.com/r/all',
  'https://www.netflix.com/browse',
  'https://www.flipkart.com/',
  'https://www.amazon.in/dp/x',
]) {
  assert.equal(isDistraction(u), true, `should block: ${u}`);
}
for (const u of [
  // pw.live and its video stack must never be blocked
  'https://www.pw.live/study-v2',
  'https://static.pw.live/x.mp4',
  'https://api.penpencil.co/v3/oauth/token',
  'https://d1d34p8vz63oiq.cloudfront.net/abc/master.mpd',
  'https://www.youtube.com/embed/BfBgmkd_0dg',
  'https://rr2---sn-ci5gup-a3vk.googlevideo.com/videoplayback?id=1',
  'https://www.google.com/js/th/x.js',
  'https://jnn-pa.googleapis.com/$rpc/x',
  'https://www.gstatic.com/youtube/x.js',
  // look-alike hosts must not match a blocklist suffix
  'https://notinstagram.com/',
  'https://instagram.com.evil.example/',
  'https://x.com.attacker.net/',
  'not a url',
]) {
  assert.equal(isDistraction(u), false, `should not block: ${u}`);
}

// Portals: each one allows only its own hosts.
for (const p of PORTALS) {
  assert.equal(portalById(p.id), p);
  assert.equal(isStudy(p.home, p.hosts), true, `portal home should be study: ${p.home}`);
  assert.equal(isStudy('https://www.pw.live/', p.hosts), p.id === 'pw', `pw.live only for pw: ${p.id}`);
}
assert.equal(portalById('nope'), null);
assert.equal(isStudy('https://www.khanacademy.org/math', portalById('khanacademy').hosts), true);
assert.equal(isStudy('https://www.khanacademy.org.evil.com/', portalById('khanacademy').hosts), false);

// Trackers and analytics beacons: blocked, but study and video hosts stay allowed.
for (const u of [
  'https://analytics.google.com/g/collect',
  'https://www.googletagmanager.com/gtm.js',
  'https://googleads.g.doubleclick.net/pagead/id',
  'https://j.clarity.ms/x',
  'https://connect.facebook.net/en_US/sdk.js',
  'https://www.google.co.in/pagead/x',
  'https://faro-platform.penpencil.co/faro/api',
  'https://analytics-api.penpencil.co/v1/events',
  'https://mpc2-prod-21-is5qnl632q-uc.a.run.app/events',
]) {
  assert.equal(isTracker(u), true, `should be tracker: ${u}`);
  assert.equal(isDistraction(u), false, `tracker is not a distraction: ${u}`);
}
for (const u of [
  'https://www.pw.live/study-v2',
  'https://www.google.com/js/th/x.js',
  'https://jnn-pa.googleapis.com/$rpc/x',
  'https://www.youtube.com/embed/x',
  'https://rr2---sn-ci5gup-a3vk.googlevideo.com/videoplayback?id=1',
  'https://api.penpencil.co/v3/oauth/token',
  'https://analytics.google.com.evil.example/',
  'https://notfacebook.com/',
  'not a url',
]) {
  assert.equal(isTracker(u), false, `should not be tracker: ${u}`);
}

console.log('policy check passed');
