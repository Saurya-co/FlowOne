// FlowOne screensaver "Still": a big clock and an optional focus pill.
// The preload sends the state; this file only paints it.
const $ = (id) => document.getElementById(id);
function paint(clock) {
  const d = new Date(clock || Date.now());
  $('clock').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

pw.onStill((s) => {
  document.body.classList.toggle('dim', !!s.dim);
  const t = s.timer;
  const pill = $('pill');
  if (t) {
    pill.hidden = false;
    $('remain').textContent = fmt(t.remaining);
    $('ring').style.setProperty('--p', String(t.p));
  } else {
    pill.hidden = true;
  }
});
pw.onClock(paint);
paint();

// The sky sits behind the clock. Load it on open, not on the 1 s clock tick.
async function loadSky() {
  let j;
  try { j = await pw.journey(); } catch { return; }
  $('stillSky').dataset.stage = String(j.stage || 0);
  $('stillSky').firstElementChild.innerHTML = starCircles(j.stars);
  const show = j.showDay && j.total;
  $('stillDay').hidden = !show;
  if (show) $('stillDay').textContent = `Day ${j.dayNo} of your journey`;
}
loadSky();

// Fade in on load, and replay it each time the overlay opens (window is reused).
document.body.classList.add('enter');
pw.onStillShow(() => {
  document.body.classList.remove('enter');
  void document.body.offsetWidth;
  document.body.classList.add('enter');
  loadSky();
});

// Any input wakes the screen: first input un-dims, the next one closes it.
// Pointer moves send their screen point so main can drop fake moves.
addEventListener('pointermove', (e) => pw.stillWake({ ev: 'pointermove', x: e.screenX, y: e.screenY }), { passive: true });
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => pw.stillWake({ ev }), { passive: true });
