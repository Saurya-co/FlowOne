// What the study window may reach (M1, revised).
// A deny-by-default allowlist for every request broke pw.live's video (new CDN and
// Google hosts kept showing up). So: sub-resources load freely, and only two things
// are stopped and counted:
//   1. requests to known distraction sites (social, streaming, shopping, games);
//   2. leaving pw.live: new windows and top-level navigation to any other site.

// Study portals. One is picked on first launch and kept until reset in Settings.
// hosts = top-level navigation and new windows stay inside these.
const PORTALS = [
  { id: 'pw', name: 'Physics Wallah', home: 'https://www.pw.live/', hosts: ['pw.live', 'penpencil.co'] },
  { id: 'unacademy', name: 'Unacademy', home: 'https://unacademy.com/', hosts: ['unacademy.com'] },
  { id: 'vedantu', name: 'Vedantu', home: 'https://www.vedantu.com/', hosts: ['vedantu.com'] },
  { id: 'byjus', name: "BYJU'S", home: 'https://byjus.com/', hosts: ['byjus.com'] },
  { id: 'khanacademy', name: 'Khan Academy', home: 'https://www.khanacademy.org/', hosts: ['khanacademy.org'] },
];

// The default portal (pw.live). Top-level navigation and new windows stay inside these.
const STUDY = PORTALS[0].hosts;
const portalById = (id) => PORTALS.find((p) => p.id === id) || null;

// Distraction sites. Do NOT add youtube.com / googlevideo.com / google.com here:
// pw.live plays recorded lectures through YouTube embeds.
const DISTRACTIONS = [
  'instagram.com', 'cdninstagram.com', 'facebook.com', 'fb.com', 'fbcdn.net', 'threads.net',
  'x.com', 'twitter.com', 'twimg.com', 'tiktok.com', 'tiktokcdn.com', 'snapchat.com',
  'reddit.com', 'redd.it',
  'discord.com', 'discord.gg', 'telegram.org', 't.me', 'whatsapp.com', 'wa.me',
  'netflix.com', 'primevideo.com', 'hotstar.com', 'jiocinema.com', 'sonyliv.com',
  'zee5.com', 'spotify.com', 'scdn.co', 'soundcloud.com', 'twitch.tv', 'pinterest.com',
  'linkedin.com', 'quora.com',
  'flipkart.com', 'amazon.in', 'amazon.com', 'myntra.com', 'ajio.com', 'meesho.com',
  'roblox.com', 'chess.com', 'lichess.org', 'steampowered.com', 'epicgames.com',
];

// Trackers, ads and analytics beacons (from the M0 host log). Blocked on every
// request, including the site view. Do NOT add www.google.com here: pw.live
// loads its scripts and login check from it. www.google.co.in is ads/pings only.
const TRACKERS = [
  'analytics.google.com', 'www.google.co.in', 'www.googletagmanager.com',
  'googleads.g.doubleclick.net', 'ad.doubleclick.net', 'static.doubleclick.net', 'stats.g.doubleclick.net',
  'bat.bing.com', 'c.bing.com',
  'j.clarity.ms', 'www.clarity.ms', 'scripts.clarity.ms', 'c.clarity.ms',
  'connect.facebook.net',
  'tr.snapchat.com', 'tr6.snapchat.com', 'sc-static.net', 'pixel.tapad.com',
  'wa.appsflyersdk.com', 'websdk.appsflyer.com', 'wa.onelink.me',
  'sdk-03.moengage.com', 'cdn.moengage.com', 'sdk-02.moengage.com',
  'bzr.openai.com', 'bzrcdn.openai.com',
  // First-party telemetry: performance and analytics beacons from the portal.
  'faro-platform.penpencil.co', 'analytics-api.penpencil.co',
  'd27kene9g2gviy.cloudfront.net', 'mpc2-prod-21-is5qnl632q-uc.a.run.app',
];

const host = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

const under = (h, list) => !!h && list.some((d) => h === d || h.endsWith('.' + d));

const isStudy = (url, hosts = STUDY) => under(host(url), hosts);
const isDistraction = (url) => under(host(url), DISTRACTIONS);
const isTracker = (url) => under(host(url), TRACKERS);

module.exports = { isStudy, isDistraction, isTracker, hostIn: under, PORTALS, portalById, STUDY, DISTRACTIONS };
