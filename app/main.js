// FlowOne: study portal window with distraction blocking (guard.js / policy.js),
// the lecture enhancer (enhancer.js), focus timer and daily stats (focus.js),
// and the shell UI (shell.html overlays + header.html floating header).

const { app, BrowserWindow, WebContentsView, ipcMain, Menu, session, screen, shell, dialog, powerMonitor, Notification } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createEnhancer } = require('./enhancer');
const { createGuard } = require('./guard');
const { createFocus } = require('./focus');
const { createJourney } = require('./journey');
const { createScreensaver, stillTimer, isRealMove } = require('./screensaver');
const { keyAction } = require('./keys');
const { siteZoom, stale, visibleBounds, friendlyError, stayQuiet } = require('./view');
const policy = require('./policy');
const { saveJson } = require('./statefile');

const BAR = 60; // header height, must match --bar in shell.css
const PART = 'persist:pw';
// Writable files live in userData; the app folder is read-only when packaged.
const DATA_DIR = app.getPath('userData');
fs.mkdirSync(DATA_DIR, { recursive: true });
const BLOCK_LOG = path.join(DATA_DIR, 'blocked.log');
const DIAG_STATE = path.join(DATA_DIR, 'diagnostics.json');
const ENV_DEBUG = process.env.PW_DEBUG === '1';
const readDebug = () => {
  if (ENV_DEBUG) return true;
  try { return !!JSON.parse(fs.readFileSync(DIAG_STATE, 'utf8')).debug; } catch { return false; }
};
let debug = readDebug();
const REQ_LOG = path.join(DATA_DIR, 'debug-requests.log');
const NAV_LOG = path.join(DATA_DIR, 'debug-nav.log');
const BANNERS_TEXT = fs.readFileSync(path.join(__dirname, 'hide-banners.css'), 'utf8');
const ENH_STATE = path.join(DATA_DIR, 'enhancer-state.json');
const FOCUS_STATE = path.join(DATA_DIR, 'focus-state.json');
const JOURNEY_STATE = path.join(DATA_DIR, 'journey.json');
const STILL_STATE = path.join(DATA_DIR, 'screensaver-state.json');
const PORTAL_STATE = path.join(DATA_DIR, 'portal.json');
const WIN_STATE = path.join(DATA_DIR, 'window-state.json');

// The chosen study portal. Null until the user picks one on first launch.
const readPortal = () => {
  try { return policy.portalById(JSON.parse(fs.readFileSync(PORTAL_STATE, 'utf8')).id); } catch { return null; }
};
let portal = readPortal();

if (ENV_DEBUG) {
  app.commandLine.appendSwitch('remote-debugging-port', '9222');
  fs.writeFileSync(REQ_LOG, '');
}

// Privacy: turn off Chromium background services that talk to Google or scan
// the local network (component updates, safe browsing pings, translate, cast,
// autofill, hyperlink pings, crash uploads). One call, read at Chromium init.
app.commandLine.appendSwitch('disable-features', [
  'Translate', 'MediaRouter', 'OptimizationHints', 'AutofillServerCommunication',
  'InterestFeedContentSuggestions', 'CertificateTransparencyComponentUpdater',
].join(','));
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('no-pings');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // soft end chime without a click in the shell page
if (process.platform === 'win32') app.setAppUserModelId('com.pwfocus.desktop'); // Windows notifications

let win, view, head, ses, wc;
const ICON_SIZE = 72; // floating icon window size
let calcIcon = null; // floating draggable calculator icon
let calcWin = null; // the GATE calculator site in its own always-on-top window
let iconDrag = null; // icon drag in progress
let still = null; // screensaver overlay window, created on first use
let stillTick = 0; // 1 s repaint timer while the screensaver shows
let stillDim = false; // dimmed after 10 min without input
let stillAwake = true; // false after a wake, until the OS idle count restarts
let stillCursor = null; // cursor point when the overlay opened, to ignore fake moves
let onKey = () => {}; // set once the main window wires its input handlers
const CALC_URL = 'https://semgate.web.app/gate-calc/';
// Lock a session down: deny every permission unless allow(permission, url)
// says yes, and turn off the spellchecker. The url is the requesting frame,
// not the top page (Electron advisory GHSA-r5p7-gp4j-qhrx).
function lockDown(ses, allow = () => false) {
  ses.setPermissionRequestHandler((_wc, p, cb, details) => cb(!!allow(p, details && details.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, p, origin, details) => !!allow(p, (details && details.requestingUrl) || origin));
  ses.setSpellCheckerEnabled(false);
}
// In-memory session for the calculator: no cookies or cache on disk. Created
// lazily because session API is only valid after app is ready.
let calcSes = null;
function getCalcSession() {
  if (calcSes) return calcSes;
  calcSes = session.fromPartition('calc');
  lockDown(calcSes);
  calcSes.webRequest.onBeforeRequest((d, cb) => cb(policy.isTracker(d.url) || policy.isDistraction(d.url) ? { cancel: true } : {}));
  return calcSes;
}
// Drop the page's white margins and credit box, and use its title bar as the
// window handle, so the floating window is exactly the calculator.
const CALC_CSS = `
  html, body { background: #fff; overflow: hidden; }
  #page-wrap { padding: 0 !important; min-height: 0 !important; display: block !important; }
  #tcs-credit { display: none !important; }
  #helptopDiv { -webkit-app-region: drag; }
  #helptopDiv button, #helptopDiv .help_back { -webkit-app-region: no-drag; }
`;

function toggleCalc() {
  if (calcWin && !calcWin.isDestroyed()) {
    if (calcWin.isVisible()) calcWin.hide();
    else { calcWin.show(); calcWin.focus(); }
    return;
  }
  calcWin = new BrowserWindow({
    width: 520, height: 600, useContentSize: true, frame: false, resizable: false, show: false,
    title: 'Calculator', backgroundColor: '#ffffff',
    webPreferences: { session: getCalcSession(), contextIsolation: true, sandbox: true },
  });
  calcWin.setAlwaysOnTop(true, 'floating');
  calcWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Stay on the calculator site; no other page opens in this window.
  const stay = (e, url) => { if (!url.startsWith('https://semgate.web.app/')) e.preventDefault(); };
  calcWin.webContents.on('will-navigate', stay);
  calcWin.webContents.on('will-redirect', stay);
  calcWin.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') calcWin.hide();
    else onKey(e, input);
  });
  // Fit the window to the calculator widget. One setBounds for size and place:
  // at 125% scaling a separate setPosition resizes the window by a few pixels.
  const fit = async () => {
    if (!calcWin || calcWin.isDestroyed()) return;
    const m = await calcWin.webContents.executeJavaScript(
      "(()=>{const r=document.getElementById('keyPad').getBoundingClientRect();return {w:Math.ceil(r.width),h:Math.ceil(r.height)}})()"
    );
    if (!calcWin || calcWin.isDestroyed() || !m || m.w < 100 || m.h < 100) return;
    const a = screen.getPrimaryDisplay().workArea;
    const b = calcIcon && !calcIcon.isDestroyed()
      ? calcIcon.getBounds()
      : { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) };
    calcWin.setBounds({
      x: Math.round(Math.min(a.x + a.width - m.w, Math.max(a.x, b.x + ICON_SIZE - m.w))),
      y: Math.round(Math.min(a.y + a.height - m.h, Math.max(a.y, b.y - m.h - 8))),
      width: m.w,
      height: m.h,
    });
  };
  // Hidden until measured, so there is no white flash; measure again once the
  // page has settled. ponytail: two passes, not a resize observer.
  calcWin.webContents.once('did-finish-load', async () => {
    try {
      await calcWin.webContents.insertCSS(CALC_CSS);
      await fit();
      calcWin.show();
      setTimeout(() => fit().catch(() => {}), 300);
    } catch (e) {
      console.error('calc fit:', e.message);
    }
  });
  calcWin.loadURL(CALC_URL);
  calcWin.on('closed', () => { calcWin = null; });
}
let drawerOpen = false; // settings drawer; hides the site view while open
let journeyOpen = false; // the sky overlay; hides the site view while open
let hideBanners = true; // matches the shell default; synced on boot
let bannerKey = null; // insertCSS key, null when not injected
let autoHide = true; // header hides until the cursor reaches the top edge
let headerShown = true;
let showUntil = Date.now() + 2500; // show the header for a moment on boot
let hideAt = 0;
let error = null; // failed main-frame load { code, desc }
let pushTimer = 0; // debounce timer for guard updates
let doneQuiet = false; // session ended while a lecture plays: keep the video, cue in the header
let chime = 0; // bumps when a session ends, so the shell plays the sound once

const journey = createJourney({ stateFile: JOURNEY_STATE });
const focus = createFocus({ stateFile: FOCUS_STATE, onFinish: (d) => journey.addStar(d.min) });
const screensaver = createScreensaver({ stateFile: STILL_STATE });

// Block log size is kept in memory so each blocked request avoids a stat call.
let logSize = 0;
let logBuf = '';
let logTimer = 0;
let pendingBlocks = 0;
try { logSize = fs.statSync(BLOCK_LOG).size; } catch {}
const flushLog = () => {
  clearTimeout(logTimer);
  logTimer = 0;
  if (!logBuf) return;
  const chunk = logBuf;
  logBuf = '';
  try {
    if (logSize > 1_000_000) { fs.renameSync(BLOCK_LOG, BLOCK_LOG + '.1'); logSize = 0; }
    fs.appendFileSync(BLOCK_LOG, chunk);
    logSize += Buffer.byteLength(chunk);
  } catch {}
};
const guard = createGuard({
  writeLog: (line) => {
    logBuf += line;
    if (logBuf.length >= 16384) { flushLog(); return; }
    if (!logTimer) logTimer = setTimeout(flushLog, 1000);
  },
  onChange: (blocked) => {
    if (!blocked) { layout(); push(); return; }
    pendingBlocks += 1;
    // A page load can block many requests at once; count and save once per burst.
    if (pushTimer) return;
    pushTimer = setTimeout(() => {
      pushTimer = 0;
      focus.recordBlocked(pendingBlocks);
      pendingBlocks = 0;
      layout(); push();
    }, 100);
  },
});
if (portal) guard.setStudy(portal.hosts);

const enhancer = createEnhancer({
  stateFile: ENH_STATE,
  site: {
    ready: () => !!wc && !wc.isDestroyed(),
    send: (channel, ...args) => wc.send(channel, ...args),
    url: () => (wc && wc.getURL()) || '',
    reload: () => { if (wc) wc.reload(); },
  },
  log: (line) => { if (debug) fs.appendFileSync(NAV_LOG, line + '\n'); },
});

const pad = (n) => String(n).padStart(2, '0');
const fmt = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;

function state() {
  const t = focus.snapshot();
  return {
    canBack: !!wc && wc.navigationHistory.canGoBack(),
    loading: siteLoading(),
    count: t.todayStopped,
    overlay: guard.snapshot().overlay,
    drawerOpen,
    journeyOpen,
    doneQuiet,
    chime,
    journey: journey.summary(),
    portal: portal ? portal.name : null,
    portals: policy.PORTALS.map(({ id, name, home }) => ({ id, name, home })),
    enhancer: enhancer.enabled(),
    maximized: !!win && !win.isDestroyed() && win.isMaximized(),
    autoHide,
    debug,
    error,
    timer: t,
    screensaver: screensaver.minutes(),
    stillFocus: screensaver.showFocus(),
  };
}

let lastTitle = '';
let lastProgress = -2;
let lastShellShown = false;
function push() {
  if (!win || win.isDestroyed()) return;
  const s = state();
  const showShell = chromeShowing();
  if (showShell && !lastShellShown) win.webContents.focus(); // keyboard goes to the card, not the collapsed site view
  if (showShell || lastShellShown) win.webContents.send('state', s);
  lastShellShown = showShell;
  if (headerShown && head && !head.webContents.isDestroyed()) head.webContents.send('state', s);
  const title = s.timer.running ? `${fmt(s.timer.remaining)} · Focus` : 'FlowOne';
  if (title !== lastTitle) { lastTitle = title; win.setTitle(title); }
  const progress = s.timer.running ? s.timer.remaining / s.timer.total : -1;
  if (progress !== lastProgress) { lastProgress = progress; win.setProgressBar(progress); }
}

// Skip polling and pushes while the window is hidden or minimized.
const idle = () => !win || win.isDestroyed() || win.isMinimized() || !win.isVisible();

// The screensaver overlay, once created, is reused and only hidden.
const stillShown = () => !!still && !still.isDestroyed() && still.isVisible();

// The done card is the full-window card. While doneQuiet is set, the session
// summary waits behind the header pill instead.
const doneCard = () => !!focus.snapshot().done && !doneQuiet;

// True while the study site is loading and no card needs the window.
const siteLoading = () => !!portal && !!wc && !wc.isDestroyed() && wc.isLoading()
  && !error && !guard.snapshot().overlay && !doneCard();

// Things that need the full window for our own UI.
function chromeShowing() {
  return !portal || drawerOpen || journeyOpen || !!guard.snapshot().overlay || doneCard() || !!error || siteLoading();
}

function closeJourney() {
  if (!journeyOpen) return;
  journeyOpen = false;
  layout();
  push();
}

// The site view is a native layer above the shell page, and the header is its
// own transparent view above the site. Drawer, blocked page, done card and
// error page show when the site view is collapsed to zero.
// Only touch native views when a size or zoom actually changes; layout() runs
// on every navigation event and every timer tick.
let lastZoom = -1;
function setBounds(v, b) {
  const p = v.getBounds();
  if (p.x === b.x && p.y === b.y && p.width === b.width && p.height === b.height) return;
  v.setBounds(b);
}
function layout() {
  if (!win || !view || win.isMinimized()) return;
  const [w, h] = win.getContentSize();
  if (w <= 0 || h <= 0) return; // hidden or minimized window has no size
  // Zoom the site out in narrow windows so pw.live's 1440px layout fits whole
  // instead of clipping its left and right sides.
  const site = wc || view.webContents;
  const zoom = siteZoom(w);
  if (zoom !== lastZoom) {
    lastZoom = zoom;
    if (!site.isDestroyed()) site.setZoomFactor(zoom);
  }
  if (head) setBounds(head, { x: 0, y: 0, width: w, height: headerShown ? BAR : 0 });
  if (chromeShowing()) setBounds(view, { x: 0, y: 0, width: 0, height: 0 });
  else if (autoHide || win.isFullScreen()) setBounds(view, { x: 0, y: 0, width: w, height: h });
  else setBounds(view, { x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
}

function setHeader(show) {
  if (headerShown === show) return;
  headerShown = show;
  layout();
  if (show && head && !head.webContents.isDestroyed()) { head.webContents.send('header:show'); push(); }
}

// Auto-hide: show the header when the cursor reaches the top edge, hide it
// when the cursor moves down into the lesson. Skip when the window is unfocused.
setInterval(() => {
  if (idle() || !head) return;
  if (chromeShowing()) { showUntil = 0; hideAt = 0; setHeader(true); return; }
  if (!autoHide) { setHeader(true); hideAt = 0; return; }
  const now = Date.now();
  if (now < showUntil) { setHeader(true); return; }
  if (!win.isFocused()) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const inside = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
  const relY = p.y - b.y;
  if (inside && relY <= 4) { setHeader(true); hideAt = 0; return; }
  if (inside && relY <= BAR + 8) { hideAt = 0; return; } // cursor is on the header
  if (headerShown && !hideAt) hideAt = now + 700;
  if (hideAt && now >= hideAt) { setHeader(false); hideAt = 0; }
}, 250);

// One injection at a time: several page events fire together on load, and two
// overlapping insertCSS calls would leave an extra copy of the CSS behind.
let bannerBusy = false;
let navGen = 0;
async function applyBanners() {
  if (!wc || bannerBusy) return;
  bannerBusy = true;
  try {
    while (hideBanners !== !!bannerKey && !wc.isDestroyed()) {
      if (hideBanners) {
        const gen = navGen;
        const key = await wc.insertCSS(BANNERS_TEXT);
        // Page changed while inserting: drop the old key and inject again.
        if (stale(gen, navGen)) { bannerKey = null; continue; }
        bannerKey = key;
      } else { const key = bannerKey; bannerKey = null; await wc.removeInsertedCSS(key); }
    }
  } catch (e) {
    bannerKey = null;
    console.error('banners css:', e.message);
  }
  bannerBusy = false;
}

function wire(s) {
  s.webRequest.onBeforeRequest((d, cb) => {
    const allow = guard.decide(d.url, d.resourceType);
    if (debug) fs.appendFileSync(REQ_LOG, `${allow ? 'ALLOW' : 'BLOCK'}\t${d.resourceType}\t${d.url}\n`);
    cb(allow ? {} : { cancel: true });
  });
  // Lectures need sound and fullscreen; nothing else is granted, and only to
  // the study portal (plus YouTube, which hosts pw.live's lecture videos).
  const MEDIA_HOSTS = ['youtube.com', 'youtube-nocookie.com'];
  const mediaOk = (p, url) => (p === 'media' || p === 'fullscreen')
    && policy.isStudy(url, (portal ? portal.hosts : []).concat(MEDIA_HOSTS));
  lockDown(s, mediaOk);
  // The shell, header and icon windows get no permissions at all.
  lockDown(session.defaultSession);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

if (gotLock) app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  enhancer.wire(ipcMain);

  ses = session.fromPartition(PART);
  wire(ses);

  // Restore the last window size and place, if that spot is still on a screen.
  let ws = {};
  try { ws = JSON.parse(fs.readFileSync(WIN_STATE, 'utf8')) || {}; } catch {}
  const wb = visibleBounds(ws.bounds, screen.getAllDisplays().map((d) => d.workArea));
  win = new BrowserWindow({
    width: wb ? wb.width : 1280,
    height: wb ? wb.height : 820,
    ...(wb ? { x: wb.x, y: wb.y } : {}),
    minWidth: 1000,
    minHeight: 640,
    frame: false,
    show: false,
    title: 'FlowOne',
    backgroundColor: '#050505',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  if (ws.maximized) win.maximize();
  win.on('close', () => {
    flushLog();
    const maximized = win.isMaximized();
    const b = maximized || win.isFullScreen() ? win.getNormalBounds() : win.getBounds();
    saveJson(WIN_STATE, { bounds: b, maximized });
  });
  win.loadFile(path.join(__dirname, 'shell.html'));

  // Header: transparent view stacked above the site so the island floats over
  // the lesson and can hide without resizing the page.
  head = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  head.setBackgroundColor('#00000000');
  head.webContents.loadFile(path.join(__dirname, 'header.html'));

  view = new WebContentsView({
    webPreferences: {
      session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true,
      nodeIntegrationInSubFrames: true, // preload runs in YouTube lecture iframes too
      preload: path.join(__dirname, 'enhancer-preload.js'),
    },
  });
  win.contentView.addChildView(view);
  win.contentView.addChildView(head);
  layout();

  win.once('ready-to-show', () => win.show());
  win.on('minimize', () => calcIcon && calcIcon.hide());
  win.on('restore', () => { if (calcIcon) calcIcon.show(); layout(); push(); });
  // The icon belongs to the app: hide both floating windows when the learner
  // switches to another app, show the icon again with FlowOne. The small delay
  // lets a click on the icon or calculator count as still ours.
  win.on('blur', () => setTimeout(() => {
    const f = BrowserWindow.getFocusedWindow();
    if (f === win || f === calcIcon || f === calcWin) return;
    if (calcIcon) calcIcon.hide();
    if (calcWin) calcWin.hide();
  }, 200));
  win.on('focus', () => calcIcon && calcIcon.show());
  win.on('resize', layout);
  win.on('closed', () => {
    enhancer.closeWindows();
    if (calcIcon) calcIcon.close(); // app window gone: the floating icon goes too
    if (still) { still.close(); still = null; }
  });
  win.on('maximize', () => { layout(); push(); });
  win.on('unmaximize', () => { layout(); push(); });
  win.on('enter-full-screen', layout);
  win.on('leave-full-screen', layout);

  wc = view.webContents;
  // After a card or the drawer closes, keys go back to the lesson.
  const backToLesson = () => { if (portal && wc && !wc.isDestroyed()) wc.focus(); };
  // New windows: pw.live links open in the same view; anything else is blocked.
  wc.setWindowOpenHandler(({ url }) => {
    if (guard.decide(url, 'window')) wc.loadURL(url);
    return { action: 'deny' };
  });
  // Same-tab links that leave pw.live are blocked too, including server redirects.
  wc.on('will-navigate', (e, url) => {
    if (guard.decide(url, 'navigate')) return;
    e.preventDefault();
  });
  wc.on('will-redirect', (e, url) => {
    if (guard.decide(url, 'navigate')) return;
    e.preventDefault();
  });
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading', 'page-title-updated']) {
    wc.on(ev, push);
  }
  // Show the buffering screen (site view collapsed) only while the page loads.
  for (const ev of ['did-start-loading', 'did-stop-loading']) wc.on(ev, layout);
  // A new document drops injected CSS, and did-finish-load is not always fired
  // (SPA navigations, cache). Reset the key on commit and apply it again.
  wc.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    bannerKey = null;
    navGen += 1;
    lastZoom = -1; // zoom is per site; re-apply it on the new page
    if (error) { error = null; layout(); push(); }
  });
  for (const ev of ['dom-ready', 'did-navigate', 'did-navigate-in-page', 'did-finish-load']) {
    wc.on(ev, () => { layout(); applyBanners(); });
  }
  wc.on('did-fail-load', (_e, code, desc, url, main) => {
    if (!main || code === -3) return; // -3 is an aborted navigation
    if (error) return;
    console.error('load failed', code, desc, url);
    error = { code, desc, ...friendlyError(code) };
    layout();
    push();
  });

  if (debug) fs.writeFileSync(NAV_LOG, '');
  const navLog = (s) => { if (debug) fs.appendFileSync(NAV_LOG, `${new Date().toISOString().slice(11, 23)} ${s}\n`); };
  wc.on('will-navigate', (_e, url) => navLog(`will-navigate ${url}`));
  wc.on('did-start-navigation', (e) => navLog(`did-start-navigation main=${e.isMainFrame} sameDoc=${e.isSameDocument} ${e.url}`));
  wc.on('did-navigate', (_e, url) => navLog(`did-navigate ${url}`));
  wc.on('did-navigate-in-page', (_e, url) => navLog(`did-navigate-in-page ${url}`));
  wc.on('did-fail-load', (_e, code, desc, url, main) => navLog(`did-fail-load ${code} ${desc} main=${main} ${url}`));
  wc.on('did-finish-load', () => navLog(`did-finish-load ${wc.getURL()}`));
  wc.on('will-prevent-unload', (e) => {
    navLog('will-prevent-unload -> allowed');
    e.preventDefault();
  });

  if (portal) wc.loadURL(portal.home);

  ipcMain.on('nav:back', () => {
    if (debug) fs.appendFileSync(NAV_LOG, `${new Date().toISOString().slice(11, 23)} nav:back canGoBack=${wc.navigationHistory.canGoBack()}\n`);
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  });
  ipcMain.on('nav:reload', () => wc.reload());
  ipcMain.on('nav:stop', () => wc.stop());
  ipcMain.on('nav:home', () => { if (portal) wc.loadURL(portal.home); });
  const closeOverlay = () => { guard.closeOverlay(); backToLesson(); };
  // Open the summary that waits behind the header pill (from the pill or a notification click).
  const revealDone = () => {
    if (!focus.snapshot().done) return;
    doneQuiet = false;
    layout();
    win.webContents.focus();
    push();
  };
  const toggleFullScreen = () => win.setFullScreen(!win.isFullScreen());
  ipcMain.on('overlay:close', closeOverlay);
  ipcMain.on('window:fullscreen', toggleFullScreen);
  ipcMain.on('win:min', () => win.minimize());
  ipcMain.on('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  ipcMain.on('win:close', () => win.close());

  // Focus timer
  ipcMain.on('focus:toggle', () => { doneQuiet = false; focus.toggle(); layout(); push(); });
  ipcMain.on('focus:start', () => { doneQuiet = false; focus.start(); layout(); push(); });
  ipcMain.on('focus:reset', () => { doneQuiet = false; focus.reset(); layout(); push(); });
  ipcMain.on('focus:preset', (_e, min) => { doneQuiet = false; focus.setPreset(Number(min) || 25); layout(); push(); });
  ipcMain.on('focus:dismiss', () => { doneQuiet = false; focus.dismissDone(); layout(); push(); backToLesson(); });
  ipcMain.on('focus:summary', revealDone);

  // Journey: the sky of finished sessions and its day-count option.
  ipcMain.handle('journey:get', () => journey.snapshot());
  ipcMain.on('journey:open', () => {
    if (!portal || doneCard() || stillShown() || drawerOpen || guard.snapshot().overlay || error) return;
    journeyOpen = true; layout(); push();
  });
  ipcMain.on('journey:close', () => { closeJourney(); backToLesson(); });
  ipcMain.on('journey:day', (_e, on) => { journey.setShowDay(!!on); push(); });
  ipcMain.on('journey:note', (_e, n, text) => { journey.setNote(n, text); });
  ipcMain.handle('journey:export', async () => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Export stars', defaultPath: 'flowone-stars.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return { ok: saveJson(r.filePath, journey.exportData()), path: r.filePath };
  });
  ipcMain.handle('journey:import', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Import stars', properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    try {
      const added = journey.importData(JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')));
      push();
      return { ok: true, added };
    } catch { return { ok: false }; }
  });

  // Screensaver "Still": a frameless overlay on the display that holds the app
  // window, shown when the OS idle time reaches the setting, or from the moon button.
  const stillBusy = () => !portal || !win || win.isDestroyed() || !win.isVisible() || win.isMinimized() || drawerOpen || journeyOpen
    || !!guard.snapshot().overlay || doneCard() || !!error
    || (!!calcWin && !calcWin.isDestroyed() && calcWin.isVisible());
  const stillBounds = () => screen.getDisplayMatching(win.getBounds()).bounds;
  let stillMinute = '', stillKey = '';
  const paintStill = () => {
    if (!stillShown()) return;
    setBounds(still, stillBounds());
    const now = new Date();
    const minute = now.toISOString().slice(0, 16);
    if (minute !== stillMinute) {
      stillMinute = minute;
      still.webContents.send('still:clock', now.toISOString());
    }
    const t = screensaver.showFocus() ? stillTimer(focus.snapshot()) : null;
    const key = `${stillDim}|${t ? t.remaining : ''}`;
    if (key !== stillKey) {
      stillKey = key;
      still.webContents.send('still', { dim: stillDim, timer: t });
    }
  };
  const hideStill = (focus = true) => {
    clearInterval(stillTick);
    stillTick = 0;
    if (!stillShown()) return;
    still.hide();
    layout();
    push();
    if (focus && !win.isDestroyed()) win.focus();
  };
  const showStill = () => {
    if (stillShown() || stillBusy()) return;
    if (!still || still.isDestroyed()) {
      still = new BrowserWindow({
        frame: false, show: false, skipTaskbar: true, resizable: false, movable: false,
        minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false,
        backgroundColor: '#050505', title: 'FlowOne',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
      });
      still.setAlwaysOnTop(true, 'screen-saver');
      still.loadFile(path.join(__dirname, 'still.html'));
      still.webContents.on('before-input-event', onKey);
      still.on('blur', () => hideStill(false));
      still.on('closed', () => { still = null; clearInterval(stillTick); stillTick = 0; });
    }
    stillAwake = false;
    stillDim = false;
    stillMinute = '';
    stillKey = '';
    stillCursor = screen.getCursorScreenPoint();
    setBounds(still, stillBounds());
    still.show();
    still.focus(); // keyboard wake and the blur-to-close rule need focus
    still.webContents.send('still:show');
    layout();
    paintStill();
    clearInterval(stillTick);
    stillTick = setInterval(() => {
      if (!stillShown()) { clearInterval(stillTick); stillTick = 0; return; }
      if (win.isMinimized() || !win.isVisible() || stillBusy()) { hideStill(); return; }
      if (!stillDim && powerMonitor.getSystemIdleTime() >= 600) stillDim = true;
      paintStill();
    }, 1000);
  };
  ipcMain.on('still:break', () => showStill());
  // Fake pointer moves do not wake (see isRealMove); clicks and keys always do.
  const wakeStill = (p) => {
    if (!stillShown() || !isRealMove(p, stillCursor)) return;
    if (stillDim) { stillDim = false; paintStill(); } else hideStill();
  };
  ipcMain.on('still:wake', (_e, p) => wakeStill(p));
  ipcMain.on('still:set', (_e, min) => { screensaver.setMinutes(min); push(); });
  ipcMain.on('still:focus', (_e, on) => { screensaver.setShowFocus(on); push(); });
  powerMonitor.on('lock-screen', () => hideStill(false));
  powerMonitor.on('suspend', () => hideStill(false));
  screen.on('display-metrics-changed', paintStill);
  screen.on('display-removed', paintStill);
  // Idle check: show when the OS has seen no input for the set time. Skip
  // while a lecture video plays, so the student does not miss it.
  // Check every frame: recorded lectures play in a YouTube iframe.
  const VIDEO_CHECK = "[...document.querySelectorAll('video')].some(v => !v.paused && !v.ended)";
  const videoPlaying = () => (wc && !wc.isDestroyed()
    ? Promise.all(wc.mainFrame.framesInSubtree.map((f) => f.executeJavaScript(VIDEO_CHECK).catch(() => false)))
      .then((r) => r.some(Boolean))
    : Promise.resolve(false));
  let videoProbe = false;
  setInterval(() => {
    if (stillShown() || !screensaver.minutes()) return;
    const idleSec = powerMonitor.getSystemIdleTime();
    if (idleSec > 0 && idleSec < 5) stillAwake = true;
    if (videoProbe || !screensaver.shouldShow(idleSec, { busy: stillBusy(), awake: stillAwake })) return;
    videoProbe = true;
    videoPlaying().then((playing) => {
      videoProbe = false;
      if (playing || stillShown()) return;
      if (screensaver.shouldShow(powerMonitor.getSystemIdleTime(), { busy: stillBusy(), awake: stillAwake })) showStill();
    });
  }, 1000);

  // Floating calculator: a small always-on-top icon the learner can drag
  // anywhere over the lesson, plus the calculator site in its own window.
  const area = screen.getPrimaryDisplay().workArea;
  calcIcon = new BrowserWindow({
    width: ICON_SIZE, height: ICON_SIZE, frame: false, transparent: true, resizable: false, hasShadow: false,
    focusable: false, alwaysOnTop: true, skipTaskbar: true,
    x: area.x + area.width - 96, y: area.y + area.height - 96,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  calcIcon.setAlwaysOnTop(true, 'floating');
  calcIcon.loadFile(path.join(__dirname, 'pip.html'));
  calcIcon.on('closed', () => {
    calcIcon = null;
    if (calcWin) { calcWin.close(); calcWin = null; }
  });

  // Drag the icon with the cursor in the main process. The window follows the
  // pointer, so it stays under it and the page still gets the mouseup.
  // ponytail: 16 ms poll; use a native drag region if it ever feels laggy.
  ipcMain.on('icon:drag-start', () => {
    if (!calcIcon || iconDrag) return;
    const p = screen.getCursorScreenPoint();
    const b = calcIcon.getBounds();
    iconDrag = { sx: p.x, sy: p.y, ox: b.x, oy: b.y };
    iconDrag.timer = setInterval(() => {
      if (!iconDrag) return;
      if (!calcIcon || calcIcon.isDestroyed()) {
        clearInterval(iconDrag.timer);
        iconDrag = null;
        return;
      }
      const c = screen.getCursorScreenPoint();
      // setBounds, not setPosition: pin the size so the window cannot grow.
      calcIcon.setBounds({
        x: Math.round(iconDrag.ox + c.x - iconDrag.sx),
        y: Math.round(iconDrag.oy + c.y - iconDrag.sy),
        width: ICON_SIZE,
        height: ICON_SIZE,
      });
    }, 16);
  });
  ipcMain.on('icon:drag-end', () => {
    if (!iconDrag) return;
    clearInterval(iconDrag.timer);
    const c = screen.getCursorScreenPoint();
    const moved = Math.abs(c.x - iconDrag.sx) + Math.abs(c.y - iconDrag.sy) > 4;
    iconDrag = null;
    if (!moved) toggleCalc();
  });
  ipcMain.on('header:autohide', (_e, on) => { autoHide = !!on; showUntil = Date.now() + 1200; hideAt = 0; layout(); push(); });
  ipcMain.on('header:hold', (_e, ms) => { showUntil = Date.now() + Math.max(0, Number(ms) || 0); });
  // Session end: chime once, and send a system notification when this window is
  // not in front. If a lecture video is playing, keep it on screen and show a
  // quiet "Time is up" pill in the header; otherwise show the done card at once.
  const notifyDone = (d) => {
    chime += 1;
    if (win.isFocused() || !Notification.isSupported()) return;
    const n = new Notification({
      title: 'Focus session complete',
      body: `${d.min} min of calm focus. ${d.stopped} distractions stayed out.`,
    });
    n.on('click', () => {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      revealDone();
    });
    n.show();
  };
  // Layout only changes when the done card opens or closes; pushing state every
  // tick is enough for the countdown.
  let lastDone = !!focus.snapshot().done;
  setInterval(() => {
    const hidden = idle();
    const changed = focus.tick(); // tick even while hidden, so the session ends on time
    const done = !!focus.snapshot().done;
    if (done !== lastDone) {
      lastDone = done;
      if (done) {
        journeyOpen = false;
        doneQuiet = true; // default to quiet until the video check says the lesson is free
        notifyDone(focus.snapshot().done);
        push();
        videoPlaying().then((playing) => {
          if (!focus.snapshot().done || !doneQuiet) return; // already opened or dismissed
          if (!stayQuiet(playing, win.isMinimized(), !win.isVisible())) revealDone();
          else layout();
        });
      } else {
        doneQuiet = false;
        layout();
      }
    } else if (!changed || hidden) return;
    if (!stillShown()) push(); // hidden shell and header do not need updates behind Still
  }, 1000);

  // Keys work in every view: the lesson, the header and the shell page.
  onKey = (_e, input) => {
    if (debug) fs.appendFileSync(NAV_LOG, `KEY ${JSON.stringify(input)}\n`);
    const action = keyAction(input);
    // Any key but Escape wakes the screensaver, before its shortcut runs.
    if (action !== 'escape' && stillShown() && input.type === 'keyDown') { wakeStill(); return; }
    if (action === 'fullscreen') { toggleFullScreen(); return; }
    if (action === 'still') { showStill(); return; }
    // Ctrl+Shift+H toggles the same switch as Settings: header on demand, or
    // always. It used to only peek, so it looked dead when the header showed.
    if (action === 'autohide') {
      autoHide = !autoHide;
      if (debug) fs.appendFileSync(NAV_LOG, `AH ${autoHide}\n`);
      showUntil = Date.now() + 1200;
      hideAt = 0;
      layout();
      push();
      return;
    }
    if (action !== 'escape') return;
    if (stillShown()) { hideStill(); return; }
    if (win.isFullScreen()) { win.setFullScreen(false); return; }
    if (drawerOpen) {
      ipcMain.emit('drawer:set', null, false);
    } else if (journeyOpen) {
      closeJourney(); backToLesson();
    } else if (guard.snapshot().overlay) {
      closeOverlay();
    } else if (focus.snapshot().done) {
      if (doneQuiet) revealDone();
      else { focus.dismissDone(); layout(); push(); backToLesson(); }
    }
  };
  for (const w of [wc, head.webContents, win.webContents, calcIcon.webContents]) w.on('before-input-event', onKey);

  ipcMain.on('drawer:set', async (_e, open) => {
    drawerOpen = !!open;
    if (drawerOpen) {
      // Snapshot the lesson as a blurred backdrop while the drawer is open.
      const siteUp = portal && !guard.snapshot().overlay && !doneCard() && !error;
      let url = null;
      if (siteUp) {
        try { url = (await wc.capturePage()).toDataURL(); } catch {}
      }
      if (!drawerOpen) return; // closed while the snapshot was taken
      win.webContents.send('snapshot', url);
    } else {
      win.webContents.send('snapshot', null);
      backToLesson();
    }
    layout();
    push();
  });
  ipcMain.handle('policy:list', () => policy.DISTRACTIONS);
  ipcMain.on('data:reset', () => {
    clearTimeout(pushTimer);
    pushTimer = 0;
    pendingBlocks = 0;
    focus.resetData();
    journey.reset();
    enhancer.reset();
    layout();
    push();
  });
  ipcMain.on('diag:folder', () => { shell.openPath(DATA_DIR); });
  ipcMain.on('diag:log', () => { shell.openPath(fs.existsSync(BLOCK_LOG) ? BLOCK_LOG : DATA_DIR); });
  ipcMain.on('diag:debug', (_e, on) => {
    debug = !!on;
    try { fs.writeFileSync(DIAG_STATE, JSON.stringify({ debug })); } catch {}
    push();
  });
  ipcMain.on('banners:set', (_e, on) => {
    hideBanners = !!on;
    applyBanners();
  });
  ipcMain.on('session:clear', async () => {
    await ses.clearStorageData();
    await ses.clearCache();
    guard.closeOverlay();
    if (portal) wc.loadURL(portal.home);
    push();
  });
  ipcMain.on('portal:select', (_e, id) => {
    const p = policy.portalById(id);
    if (!p) return;
    portal = p;
    try { fs.writeFileSync(PORTAL_STATE, JSON.stringify({ id: p.id })); } catch {}
    guard.setStudy(p.hosts);
    guard.closeOverlay();
    error = null;
    drawerOpen = false;
    wc.loadURL(p.home);
    layout();
    push();
  });
  ipcMain.on('portal:reset', () => {
    portal = null;
    try { fs.unlinkSync(PORTAL_STATE); } catch {}
    guard.closeOverlay();
    error = null;
    drawerOpen = false;
    wc.stop();
    wc.loadURL('about:blank');
    layout();
    push();
  });
  win.webContents.on('did-finish-load', push);
  head.webContents.on('did-finish-load', push);
});

app.on('window-all-closed', () => app.quit());
