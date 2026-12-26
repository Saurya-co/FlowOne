// Focus timer and daily stats. Lives in the main process so a session
// survives sleep and restarts (wall-clock end time). State is saved to
// focus-state.json; tests run with a fake clock and no Electron.
const fs = require('node:fs');
const { saveJson, dayKey } = require('./statefile');

function createFocus({ stateFile, now = () => Date.now(), onFinish = () => {} }) {
  let s = {
    presetMin: 25, remaining: 25 * 60, endAt: 0, day: dayKey(now()),
    todaySec: 0, todayStopped: 0, sessionStopped: 0, done: null,
  };
  try { s = { ...s, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch {}
  s.presetMin = [25, 50, 90].includes(Number(s.presetMin)) ? Number(s.presetMin) : 25;
  s.remaining = Math.max(0, Number(s.remaining) || 0);
  s.todaySec = Math.max(0, Number(s.todaySec) || 0);
  s.todayStopped = Math.max(0, Number(s.todayStopped) || 0);
  s.sessionStopped = Math.max(0, Number(s.sessionStopped) || 0);
  s.endAt = Math.max(0, Number(s.endAt) || 0);
  const save = () => saveJson(stateFile, s);

  function rollover() {
    const d = dayKey(now());
    if (s.day === d) return false;
    s.day = d; s.todaySec = 0; s.todayStopped = 0;
    return true;
  }
  // Move remaining down to the wall clock and add the difference to today.
  // Only time that falls on today counts, so a step across midnight or a
  // session that ended while the app was closed does not move minutes across days.
  function accrue() {
    const t = now();
    const prev = s.remaining;
    s.remaining = Math.max(0, Math.ceil((s.endAt - t) / 1000));
    const gained = Math.max(0, prev - s.remaining);
    if (!gained) return;
    const end = Math.min(t, s.endAt); // ms when the counted time actually ended
    const from = Math.max(end - gained * 1000, new Date(t).setHours(0, 0, 0, 0));
    if (end > from) s.todaySec += Math.round((end - from) / 1000);
  }
  function finish() {
    s.endAt = 0;
    s.done = { min: s.presetMin, stopped: s.sessionStopped };
    s.remaining = s.presetMin * 60;
    s.sessionStopped = 0;
    save();
    onFinish(s.done);
  }
  // Advance the clock. Returns true when something changed (save + push).
  function tick() {
    let changed = rollover();
    if (s.endAt) {
      accrue();
      changed = true;
      if (s.remaining <= 0) finish();
    }
    return changed;
  }
  tick(); // finish a session that ended while the app was closed

  function start() {
    rollover();
    const fresh = s.remaining >= s.presetMin * 60;
    if (s.remaining <= 0) s.remaining = s.presetMin * 60;
    s.endAt = now() + s.remaining * 1000;
    s.done = null;
    if (fresh) s.sessionStopped = 0; // resume keeps the count for this session
    save();
  }
  function toggle() {
    if (s.endAt) {
      accrue();
      if (s.remaining <= 0) finish();
      else s.endAt = 0;
    } else {
      start();
    }
    save();
  }
  function setPreset(min) {
    s.endAt = 0;
    s.presetMin = min;
    s.remaining = min * 60;
    s.done = null;
    save();
  }
  function reset() {
    s.endAt = 0;
    s.remaining = s.presetMin * 60;
    s.done = null;
    save();
  }
  function dismissDone() {
    s.done = null;
    save();
  }
  function resetData() {
    s.endAt = 0;
    s.remaining = s.presetMin * 60;
    s.todaySec = 0;
    s.todayStopped = 0;
    s.sessionStopped = 0;
    s.done = null;
    s.day = dayKey(now());
    save();
  }
  function recordBlocked(n = 1) {
    rollover();
    s.todayStopped += n;
    if (s.endAt) s.sessionStopped += n;
    save();
  }
  function snapshot() {
    return {
      presetMin: s.presetMin,
      total: s.presetMin * 60,
      remaining: s.remaining,
      running: !!s.endAt,
      todaySec: s.todaySec,
      todayStopped: s.todayStopped,
      done: s.done,
    };
  }

  return { tick, start, toggle, setPreset, reset, dismissDone, resetData, recordBlocked, snapshot };
}

module.exports = { createFocus };
