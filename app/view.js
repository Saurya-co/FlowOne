// Small site-view rules that tests can run without Electron.
// Zoom to fit the site's fixed 1440px layout in a narrow window.
const siteZoom = (width) => Math.min(1, width / 1440);
// True when the page changed while insertCSS/removeInsertedCSS was in flight.
const stale = (gen, navGen) => gen !== navGen;

// Restore saved window bounds only when a usable part is still on a screen.
function visibleBounds(b, areas) {
  if (!b || !(b.width > 0) || !(b.height > 0) || !Array.isArray(areas)) return null;
  const r = {
    x: Number.isFinite(b.x) ? Math.round(b.x) : 0,
    y: Number.isFinite(b.y) ? Math.round(b.y) : 0,
    width: Math.round(b.width),
    height: Math.round(b.height),
  };
  const ok = areas.some((a) => {
    const ix = Math.min(r.x + r.width, a.x + a.width) - Math.max(r.x, a.x);
    const iy = Math.min(r.y + r.height, a.y + a.height) - Math.max(r.y, a.y);
    return ix >= 120 && iy >= 60;
  });
  return ok ? r : null;
}

// Keep the lesson on screen when a session ends while a video plays.
const stayQuiet = (playing, minimized, hidden) => !!playing && !minimized && !hidden;

// Plain text and a hint for a Chromium load error code.
const NETWORK_HINT = 'Check your connection, then try again.';
const ERROR_TEXT = {
  '-106': ['No internet connection.', NETWORK_HINT],
  '-105': ['This site could not be found.', 'Check the address, or try again later.'],
  '-102': ['The site refused the connection.', 'Try again in a moment.'],
  '-101': ['The connection was closed.', 'Try again in a moment.'],
  '-118': ['The site took too long to answer.', 'Try again in a moment.'],
  '-7': ['The site took too long to answer.', 'Try again in a moment.'],
  '-324': ['The site sent an empty answer.', 'Try again in a moment.'],
  '-21': ['The network changed.', NETWORK_HINT],
  '-20': ['The site blocked this window.', 'Use the study portal to open it.'],
  '-27': ['The site blocked this window.', 'Use the study portal to open it.'],
};
const friendlyError = (code) => {
  const e = ERROR_TEXT[String(code)];
  return e ? { msg: e[0], hint: e[1] } : { msg: 'The page did not load.', hint: 'Try again in a moment.' };
};

module.exports = { siteZoom, stale, visibleBounds, friendlyError, stayQuiet };
