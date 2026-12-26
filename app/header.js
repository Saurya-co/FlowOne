// FlowOne header view: the floating island over the lesson.
// Navigation, focus controls, window buttons and the settings drawer toggle.
const $ = (id) => document.getElementById(id);

let lastCount = -1;
let drawerOpen = false;
let loading = false;
let dueShown = false;

// One-time tip on the first focus session. Main holds the header open so it can be read.
const tip = $('tip');
let wasRunning = false;
let tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  tipTimer = 0;
  tip.hidden = true;
  document.body.classList.remove('tip-on');
}
function maybeTip(t) {
  if (!t.running) { wasRunning = false; return; }
  if (wasRunning) return;
  wasRunning = true;
  if (localStorage.getItem('pw.tip')) return;
  localStorage.setItem('pw.tip', '1');
  tip.hidden = false;
  document.body.classList.add('tip-on');
  pw.holdHeader(9000);
  tipTimer = setTimeout(hideTip, 9000);
}

function paintTimer(t) {
  $('clock').textContent = fmt(t.remaining);
  $('session').classList.toggle('running', t.running);
  $('focus').classList.toggle('running', t.running);
  $('focus').setAttribute('aria-pressed', String(t.running));
  $('icoPlay').hidden = t.running;
  $('icoPause').hidden = !t.running;
  $('focusLabel').textContent = t.running
    ? 'Pause focus'
    : t.remaining < t.total
      ? 'Resume focus'
      : 'Start focus';
}

pw.onState((s) => {
  $('back').disabled = !s.canBack;
  loading = !!s.loading;
  const reload = $('reload');
  reload.classList.toggle('loading', s.loading);
  reload.setAttribute('aria-label', s.loading ? 'Stop loading' : 'Reload');
  reload.title = s.loading ? 'Stop loading' : 'Reload';

  if (s.count !== lastCount) {
    const first = lastCount < 0;
    lastCount = s.count;
    $('n').textContent = s.count;
    if (!first) {
      const stat = $('stat');
      stat.classList.remove('pulse');
      void stat.offsetWidth;
      stat.classList.add('pulse');
    }
  }

  drawerOpen = !!s.drawerOpen;
  $('settingsBtn').setAttribute('aria-expanded', String(drawerOpen));

  const max = $('maxBtn');
  max.setAttribute('aria-label', s.maximized ? 'Restore' : 'Maximize');
  max.title = s.maximized ? 'Restore' : 'Maximize';
  $('icoMax').hidden = !!s.maximized;
  $('icoRestore').hidden = !s.maximized;

  if (s.timer) { paintTimer(s.timer); maybeTip(s.timer); }

  // Quiet end cue: the lesson keeps playing, and the summary waits behind this pill.
  const quiet = !!(s.timer && s.timer.done && s.doneQuiet);
  if (quiet !== dueShown) {
    dueShown = quiet;
    $('due').hidden = !quiet;
    $('live').textContent = quiet ? 'Time is up. Open the summary when you are ready.' : '';
  }
});

$('back').onclick = () => pw.back();
$('reload').onclick = () => (loading ? pw.stop() : pw.reload());
$('home').onclick = () => pw.home();
$('fullscreen').onclick = () => pw.fullscreen();
$('focus').onclick = () => pw.focusToggle();
$('breakBtn').onclick = () => pw.startBreak();
$('journeyBtn').onclick = () => pw.journeyOpen();
$('settingsBtn').onclick = () => pw.drawer(!drawerOpen);
$('minBtn').onclick = () => pw.minimize();
$('maxBtn').onclick = () => pw.maximize();
$('closeBtn').onclick = () => pw.close();
$('due').onclick = () => { dueShown = false; $('due').hidden = true; pw.focusSummary(); };
$('tipClose').onclick = hideTip;

// Replay the island entrance every time the header comes back.
function reveal() {
  const b = document.body;
  b.classList.remove('reveal');
  void b.offsetWidth;
  b.classList.add('reveal');
}
pw.onHeaderShow(reveal);
reveal();
