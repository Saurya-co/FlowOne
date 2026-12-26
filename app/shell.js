// FlowOne shell: blocked page, session complete, error page, settings drawer.
// Timer and stats live in the main process; this page only paints state.
const $ = (id) => document.getElementById(id);

const fmtFocus = (sec) => {
  const m = Math.floor(sec / 60);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return m ? `${m}m` : `${sec}s`;
};

// Replay the staggered rise animation when a full-window card opens.
function replay(root) {
  for (const el of root.querySelectorAll('.bezel')) {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }
}

let overlayHost = null;
let drawerOpen = false;
let portalsBuilt = false;

// Quiet two-note chime when a session ends. The switch lives in Settings.
let soundOn = localStorage.getItem('pw.sound') !== '0';
let lastChime = 0;
let chimeCtx = null;
function playChime() {
  try {
    chimeCtx = chimeCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (chimeCtx.state === 'suspended') chimeCtx.resume();
    const t0 = chimeCtx.currentTime;
    [659.25, 987.77].forEach((hz, i) => {
      const o = chimeCtx.createOscillator();
      const g = chimeCtx.createGain();
      o.type = 'sine';
      o.frequency.value = hz;
      const at = t0 + i * 0.2;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.12, at + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
      o.connect(g).connect(chimeCtx.destination);
      o.start(at);
      o.stop(at + 1.2);
    });
  } catch {}
}
function say(msg) {
  const live = $('live');
  if (msg && live.textContent !== msg) live.textContent = msg;
}

pw.onState((s) => {
  // Buffering ring while the study site loads. Hidden attribute stops the animation.
  $('loading').hidden = !s.loading;

  // Portal picker (first launch, or after reset in Settings)
  const pick = $('pick');
  if (s.portal) {
    $('portalName').textContent = s.portal;
    pick.hidden = true;
  } else {
    if (!portalsBuilt) {
      portalsBuilt = true;
      for (const p of s.portals) {
        const b = document.createElement('button');
        b.className = 'portal-btn';
        const name = document.createElement('b');
        name.textContent = p.name;
        const host = document.createElement('span');
        host.textContent = p.home.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
        b.append(name, host);
        b.onclick = () => pw.selectPortal(p.id);
        $('portalList').append(b);
      }
    }
    if (pick.hidden) {
      pick.hidden = false;
      replay(pick);
      const first = $('portalList').querySelector('button');
      if (first) first.focus();
    }
  }

  // Blocked page
  overlayHost = s.overlay;
  const blocked = $('blocked');
  if (s.overlay) {
    $('ovHost').textContent = s.overlay;
    if (blocked.hidden) {
      blocked.hidden = false;
      replay(blocked);
      $('ovBack').focus();
      say(`${s.overlay} is blocked. Your lesson is still where you left it.`);
    }
  } else {
    blocked.hidden = true;
  }

  // Session complete
  const t = s.timer;
  const done = $('done');
  const j = s.journey || {};
  if (t.done && !s.doneQuiet) {
    $('doneMin').textContent = `${t.done.min} min`;
    $('doneStop').textContent = t.done.stopped;
    $('doneDay').hidden = !(j.showDay && j.dayNo);
    $('doneDay').textContent = `Day ${j.dayNo} of your journey`;
    $('doneMemory').hidden = !j.milestone;
    if (j.milestone) $('doneMemory').textContent = `${j.milestone.title} — ${j.milestone.line}`;
    done.querySelector('.done-card').dataset.stage = String(j.stage || 0);
    if (done.hidden) {
      done.hidden = false;
      replay(done);
      $('doneAgain').focus();
      say(`Focus session complete. ${t.done.min} minutes of calm focus. ${t.done.stopped} distractions stayed out.`);
    }
  } else {
    done.hidden = true;
  }

  // Journey sky
  const sky = $('journey');
  if (s.journeyOpen) {
    if (sky.hidden) {
      sky.hidden = false;
      replay(sky);
      loadSky();
      $('skyClose').focus();
    }
  } else {
    sky.hidden = true;
  }

  // Error page
  const err = $('err');
  if (s.error) {
    $('errDesc').textContent = s.error.msg || 'The page did not load.';
    $('errHint').textContent = s.error.hint || 'Try again in a moment.';
    const meta = [s.error.desc, s.error.code].filter((x) => x != null && x !== '').join(' · ');
    $('errCode').hidden = !meta;
    $('errCode').textContent = meta;
    if (err.hidden) {
      err.hidden = false;
      replay(err);
      $('errRetry').focus();
      say(`${s.error.msg || 'The page did not load.'} ${s.error.hint || ''}`.trim());
    }
  } else {
    err.hidden = true;
  }

  // Blocked page stats
  $('ovCount').textContent = s.count;
  $('ovClock').textContent = fmt(t.remaining);
  $('ovBar').style.setProperty('--p', String(t.total ? t.remaining / t.total : 1));
  $('ovNote').textContent = `${t.presetMin} min · ${t.running ? 'in progress' : t.remaining < t.total ? 'paused' : 'not started'}`;

  // Today card and session length chips
  todayText = fmtFocus(t.todaySec);
  paintTodayFocus();
  $('todayStopped').textContent = t.todayStopped;
  for (const c of document.querySelectorAll('.chip[data-min]')) {
    c.setAttribute('aria-pressed', String(Number(c.dataset.min) === t.presetMin));
  }

  setDrawerUI(!!s.drawerOpen);
  syncAutoHide(!!s.autoHide);
  syncDay(!!j.showDay);
  syncEnhancer(!!s.enhancer);
  syncDebug(!!s.debug);
  syncStill(Number(s.screensaver) || 0);
  syncStillFocus(!!s.stillFocus);

  // Play the end sound once for each new finished session.
  if (s.chime && s.chime !== lastChime) {
    lastChime = s.chime;
    if (soundOn) playChime();
  }
});

/* ---------- drawer ---------- */
function setDrawerUI(open) {
  if (drawerOpen === open) return;
  drawerOpen = open;
  $('drawer').classList.toggle('open', open);
  $('scrim').classList.toggle('open', open);
  $('snap').classList.toggle('show', open && !!$('snap').style.backgroundImage);
  if (open) $('drawerClose').focus();
  else { disarmClear(); disarmReset(); disarmResetData(); todayHidden = true; paintTodayFocus(); }
}

/* ---------- today focus time: hidden until revealed ---------- */
let todayText = '0m';
let todayHidden = true;
function paintTodayFocus() {
  $('todayFocus').hidden = todayHidden;
  $('todayReveal').hidden = !todayHidden;
  $('todayFocus').textContent = todayText;
}
$('todayReveal').onclick = () => { todayHidden = false; paintTodayFocus(); };

pw.onSnapshot((url) => {
  const snap = $('snap');
  if (url) {
    snap.style.backgroundImage = `url("${url}")`;
    snap.classList.toggle('show', drawerOpen);
  } else {
    snap.style.backgroundImage = '';
    snap.classList.remove('show');
  }
});

$('drawerClose').onclick = () => pw.drawer(false);
$('scrim').onclick = () => drawerOpen && pw.drawer(false);

/* ---------- full-window cards ---------- */
$('ovBack').onclick = () => pw.closeOverlay();
$('doneAgain').onclick = () => pw.focusStart();
$('skyClose').onclick = () => pw.journeyClose();
$('openSky').onclick = () => { pw.drawer(false); pw.journeyOpen(); };
$('errRetry').onclick = () => pw.reload();

/* ---------- session length ---------- */
for (const c of document.querySelectorAll('.chip[data-min]')) {
  c.onclick = () => pw.focusPreset(Number(c.dataset.min));
}
$('resetTimer').onclick = () => pw.focusReset();

/* ---------- keyboard ---------- */
// The card or drawer that owns the screen now. Tab stays inside it.
function openCard() {
  if (drawerOpen) return $('drawer');
  for (const id of ['blocked', 'done', 'journey', 'err', 'pick']) {
    if (!$(id).hidden) return $(id);
  }
  return null;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (drawerOpen) pw.drawer(false);
    else if (overlayHost) pw.closeOverlay();
    else if (!$('journey').hidden) pw.journeyClose();
    else if (!$('done').hidden) pw.focusDismiss();
    return;
  }
  if (e.key !== 'Tab') return;
  const root = openCard();
  if (!root) return;
  const items = [...root.querySelectorAll('button:not([disabled]), input:not([disabled])')]
    .filter((el) => el.getClientRects().length > 0);
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
  else if (!e.shiftKey && (i === -1 || i === items.length - 1)) { e.preventDefault(); items[0].focus(); }
});

/* ---------- two-click buttons: first click arms, second within 3 s runs ---------- */
function armConfirm(btn, label, action, armed = 'Click again to confirm') {
  let timer = null;
  const disarm = () => {
    timer = clearTimeout(timer);
    btn.classList.remove('armed');
    btn.textContent = label;
  };
  btn.onclick = () => {
    if (!timer) {
      btn.classList.add('armed');
      btn.textContent = armed;
      timer = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    action();
  };
  return disarm;
}

const disarmClear = armConfirm($('clearLogin'), 'Clear login data', () => {
  pw.clearLogin();
  pw.drawer(false);
});
const disarmReset = armConfirm($('resetPortal'), 'Change study portal', () => {
  pw.resetPortal();
  pw.drawer(false);
});
const disarmResetData = armConfirm($('resetData'), 'Reset study data', () => {
  pw.resetData();
}, 'Click again to clear your sky and data');
$('openData').onclick = () => pw.openDataFolder();
$('openLog').onclick = () => pw.openBlockLog();

/* ---------- switches ---------- */
function switchRow(btn, get, set) {
  btn.onclick = () => {
    const next = !get();
    set(next);
    btn.setAttribute('aria-checked', String(next));
  };
}

const bannersBtn = $('bannersToggle');
let hideBanners = localStorage.getItem('pw.hideBanners') !== '0'; // default on
switchRow(bannersBtn, () => hideBanners, (on) => {
  hideBanners = on;
  localStorage.setItem('pw.hideBanners', on ? '1' : '0');
  pw.setBanners(on);
});

const autoBtn = $('autoHideToggle');
let autoHideOn = localStorage.getItem('pw.autoHide') !== '0'; // default on
// The Ctrl+Shift+H shortcut changes this in the main process; keep the switch
// and the saved value in step with it.
function syncSwitch(btn, current, set, on) {
  if (current === on) return;
  set(on);
  btn.setAttribute('aria-checked', String(on));
}
function syncAutoHide(on) {
  syncSwitch(autoBtn, autoHideOn, (v) => {
    autoHideOn = v;
    localStorage.setItem('pw.autoHide', v ? '1' : '0');
  }, on);
}
switchRow(autoBtn, () => autoHideOn, (on) => {
  autoHideOn = on;
  localStorage.setItem('pw.autoHide', on ? '1' : '0');
  pw.autoHide(on);
});

const soundSw = $('soundToggle');
switchRow(soundSw, () => soundOn, (on) => {
  soundOn = on;
  localStorage.setItem('pw.sound', on ? '1' : '0');
});

const enhBtn = $('enhToggle');
let enhancerOn = false; // owned by enhancer-state.json; pushed in state
function syncEnhancer(on) {
  syncSwitch(enhBtn, enhancerOn, (v) => { enhancerOn = v; }, on);
}
switchRow(enhBtn, () => enhancerOn, (on) => {
  enhancerOn = on;
  pw.setEnhancer(on);
});
$('enhOpen').onclick = () => pw.openEnhancer();

/* ---------- journey: sky overlay and the day-count option ---------- */
function renderMemories(list) {
  const box = $('memories');
  box.textContent = '';
  box.hidden = !list.length;
  for (const m of [...list].reverse()) {
    const row = document.createElement('div');
    row.className = 'memory';
    const head = document.createElement('div');
    head.className = 'memory-head';
    const title = document.createElement('b');
    title.textContent = m.title;
    const meta = document.createElement('span');
    const d = new Date(m.t);
    meta.textContent = `Star ${m.n} · ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    head.append(title, meta);
    const note = document.createElement('input');
    note.className = 'memory-note';
    note.type = 'text';
    note.maxLength = 140;
    note.placeholder = 'Add a note about this day';
    note.value = m.note || '';
    note.setAttribute('aria-label', `Note for ${m.title}`);
    note.onchange = () => pw.journeyNote(m.n, note.value);
    row.append(head, note);
    box.append(row);
  }
}

async function loadSky() {
  const j = await pw.journey();
  $('skyWrap').dataset.stage = String(j.stage || 0);
  $('skyDay').hidden = !(j.showDay && j.total);
  $('skyDay').textContent = `Day ${j.dayNo} of your journey`;
  $('skyCount').textContent = j.total
    ? `${j.total} ${j.total === 1 ? 'star' : 'stars'} · ${j.days} ${j.days === 1 ? 'day' : 'days'}`
    : '';
  $('skyEmpty').hidden = !!j.total;
  $('sky').innerHTML = starCircles(j.stars, 'sky-new');
  renderMemories(j.memories || []);
}

const dayBtn = $('dayToggle');
let dayOn = false;
function syncDay(on) {
  syncSwitch(dayBtn, dayOn, (v) => { dayOn = v; }, on);
}
switchRow(dayBtn, () => dayOn, (on) => {
  dayOn = on;
  pw.journeyDay(on);
});
$('exportStars').onclick = async () => {
  const r = await pw.journeyExport();
  $('starTransferNote').textContent = r.canceled ? ''
    : r.ok ? `Stars saved to ${r.path}.` : 'Could not save the file.';
};
$('importStars').onclick = async () => {
  const r = await pw.journeyImport();
  $('starTransferNote').textContent = r.canceled ? ''
    : r.ok ? (r.added ? `Added ${r.added} ${r.added === 1 ? 'star' : 'stars'}.` : 'No new stars to add.')
    : 'Could not read the file.';
  if (r.ok) loadSky();
};

const debugBtn = $('debugToggle');
let debugOn = false;
function syncDebug(on) {
  syncSwitch(debugBtn, debugOn, (v) => { debugOn = v; }, on);
}
switchRow(debugBtn, () => debugOn, (on) => {
  debugOn = on;
  pw.setDebug(on);
});

/* ---------- screensaver: presets plus a custom time ---------- */
const stillChips = [...document.querySelectorAll('.chip[data-still]')];
const stillCustom = $('stillCustom');
let stillMin = 5;
let stillReady = false;
for (const c of stillChips) c.onclick = () => pw.stillSet(Number(c.dataset.still));
// Main clamps the value; the field shows the clamped result after blur.
stillCustom.oninput = () => {
  const v = Number(stillCustom.value);
  if (stillCustom.value && Number.isFinite(v) && v > 0) pw.stillSet(v);
};
stillCustom.onchange = () => { stillCustom.value = String(stillMin); };
const stillFocusBtn = $('stillFocusToggle');
let stillFocusOn = false;
function syncStillFocus(on) {
  syncSwitch(stillFocusBtn, stillFocusOn, (v) => { stillFocusOn = v; }, on);
}
switchRow(stillFocusBtn, () => stillFocusOn, (on) => {
  stillFocusOn = on;
  pw.stillFocus(on);
});
function syncStill(min) {
  if (stillReady && min === stillMin) return;
  stillReady = true;
  stillMin = min;
  for (const c of stillChips) c.setAttribute('aria-pressed', String(Number(c.dataset.still) === min));
  if (document.activeElement !== stillCustom) stillCustom.value = String(min);
  $('stillNote').textContent = min
    ? `Shows a black screen with a big clock when you are away for ${min} min.`
    : 'Screensaver is off. Use the moon button in the header to take a break any time.';
}

/* ---------- blocked sites list ---------- */
async function loadSites() {
  const sites = await pw.sites();
  $('siteCount').textContent = `· ${sites.length}`;
  const box = $('siteList');
  for (const host of sites) {
    const s = document.createElement('span');
    s.textContent = host;
    box.append(s);
  }
}

/* ---------- boot ---------- */
bannersBtn.setAttribute('aria-checked', String(hideBanners));
autoBtn.setAttribute('aria-checked', String(autoHideOn));
soundSw.setAttribute('aria-checked', String(soundOn));
enhBtn.setAttribute('aria-checked', String(enhancerOn));
debugBtn.setAttribute('aria-checked', String(debugOn));
stillFocusBtn.setAttribute('aria-checked', String(stillFocusOn));
pw.setBanners(hideBanners);
pw.autoHide(autoHideOn);
loadSites();
