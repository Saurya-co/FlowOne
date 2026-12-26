// Screensaver setting and idle decision. Pure logic, no Electron, so
// screensaver.check.js can test it.
const fs = require('node:fs');
const { saveJson } = require('./statefile');

const DEFAULT_MIN = 5;
const MIN_MIN = 0.5; // 30 s
const MAX_MIN = 60;
const clamp = (v) => Math.min(MAX_MIN, Math.max(MIN_MIN, v));

function createScreensaver({ stateFile }) {
  let s = { minutes: DEFAULT_MIN, showFocus: false };
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {};
    if (saved.minutes === 0) s.minutes = 0;
    else if (Number.isFinite(saved.minutes) && saved.minutes > 0) s.minutes = clamp(Number(saved.minutes));
    s.showFocus = !!saved.showFocus;
  } catch {}
  const save = () => saveJson(stateFile, s);
  return {
    minutes: () => s.minutes,
    setMinutes(min) {
      const v = Number(min);
      if (!Number.isFinite(v)) return;
      s.minutes = v <= 0 ? 0 : clamp(v);
      save();
    },
    showFocus: () => s.showFocus,
    setShowFocus(on) { s.showFocus = !!on; save(); },
    // idleSec: system idle time. busy: true when the screensaver must stay
    // off (hidden window, overlay open, blocked page, error, calculator).
    // awake: false after the user woke it, so the same idle does not re-arm.
    shouldShow(idleSec, { busy = false, awake = true } = {}) {
      if (!s.minutes || busy || !awake) return false;
      return idleSec >= s.minutes * 60;
    },
  };
}

// The focus pill on the screensaver: only while a session runs. A paused or
// finished session shows no clock.
function stillTimer(t) {
  if (!t || !t.running) return null;
  return { remaining: t.remaining, total: t.total, p: t.total ? t.remaining / t.total : 1 };
}

// A window that appears under a still mouse gets a fake pointermove from
// Chromium. Only a move that leaves an 8 px box around the start point wakes.
function isRealMove(p, origin) {
  if (!p || p.ev !== 'pointermove' || !origin) return true;
  return Math.abs(p.x - origin.x) + Math.abs(p.y - origin.y) > 8;
}

module.exports = { createScreensaver, stillTimer, isRealMove };
