# FlowOne — UX research note

What could make FlowOne feel better to use. Based on the current code and on
published UX guidance for focus timers, desktop apps and accessibility.
No app code was changed.

## What the app does well now

- One-tap start and resume. Clear 25 / 50 / 90 presets.
- Calm blocked page with one action ("Back to study") and Escape to close.
- Empty sky state has a clear next step ("Finish a focus session to add your first star.").
- Reduced-motion styles already exist (`shell.css`, `still.css`).
- Destructive actions need two clicks. Good.
- Focus state on buttons exists (`button:focus-visible`).

## Findings, highest value first

### 1. The session-end card covers a playing lecture
When the timer reaches zero, `chromeShowing()` becomes true and the site view
is collapsed to zero (`main.js`, `layout()`). A student who is in the middle of
a lecture loses the video at that moment. The timer can end at any time during
a 25-minute block.

Research on break prompts shows that a sudden interruption is disliked, while an
always-visible progress cue is preferred because it lets the user prepare
(ACM, SedentaryBar study). Focus-timer guidance also says the end signal must be
noticeable but not a shock (Cyklio).

**Suggestion:** if a lecture video is playing when time runs out, show a soft
sound and a small non-blocking cue (header pill "Time is up · View summary" or
OS notification). Open the full done card on click, or when no video plays.
This reuses the existing `videoPlaying()` probe in `main.js`.

### 2. No end signal when the window is not in front
The app has no sound and no system notification for session end. The search of
app sources found no `Notification`, `Audio` or `aria-live` usage. If the app is
minimized or behind another window, the user may miss the end.

**Suggestion:** add one quiet chime with a mute option, and an OS notification
when the window is not focused. Keep it optional; many users study with the
sound on for the lecture.

### 3. Window size and position are not remembered
The window opens at 1280×820 every launch (`main.js`). Desktop guidelines say
to always remember window size and position, and to restore position only if
it is still on a connected screen (KDE HIG, GNOME docs). Users on small laptop
screens or with two monitors will resize the window once and repeat that every
day.

**Suggestion:** save bounds and maximized state to `userData`; on start, check
that the saved rectangle touches a current display before using it.

### 4. Shortcuts and hidden modes are hard to discover
F11, Ctrl+Shift+H and Ctrl+Shift+B exist (`keys.js`), but they are only in
tooltips. Screensaver, Your sky, the floating calculator and the enhancer are
each found only by exploring. Onboarding guidance recommends context-specific
tips and short, optional learning placed near the task (Apple HIG, Fluent 2).

**Suggestion:** add a "Shortcuts" section to Settings and show one small,
dismissible hint the first time a session starts (for example, "Tip: the header
hides. Move the mouse to the top edge to show it."). No blocking wizard.

### 5. Accessibility gaps
- The focus ring is `outline: 1px solid rgba(255,255,255,0.4)` (`shell.css`).
  It is thin and faint on the dark background. WCAG 2.4.7 and 2.4.11 call for
  a clearly visible focus indicator. Use 2 px with a brighter color.
- The blocked counter, timer and done card update visually only. Add a polite
  live region (`aria-live="polite"`) for "Session complete" and the blocked
  counter, but not for each timer tick.
- The drawer traps Tab and returns focus. The blocked, done, sky and error
  cards move focus in, but do not trap Tab or return focus to the header on
  close.

### 6. Daily goal and a simple weekly record
The app shows today's focus time and the all-time sky, but there is no daily
goal and no week view. Focus-app guidance lists a daily goal and a simple
daily/weekly record as high-value, low-effort additions (Cyklio). Keep the tone
calm: no broken-streak punishment. Streak research shows a broken streak can
make users avoid the app (Cyklio, JCR studies).

**Suggestion:** an optional daily goal in minutes (off by default), shown as a
subtle progress bar in the drawer and done card. Add a "This week" strip to the
sky.

### 7. Break handling
"Take a break" opens the Still screensaver. There is no break length and no
end-of-break signal. Research says a break that does not end clearly becomes
too long, and a manual/automatic next-session choice helps (Cyklio).

**Suggestion:** after a session ends, offer a 5-minute break timer (manual
start) with the same quiet end cue. Do not auto-start the next focus session.

### 8. Error page shows raw codes
The error card prints the Chromium code, for example
`ERR_INTERNET_DISCONNECTED (-106)`. It is accurate but not friendly.

**Suggestion:** map common codes to plain text ("No internet connection") and
keep the code in a small line for support.

### 9. Session length is fixed to three presets
Some learners need 15 or 45 minutes. Research lists adjustable lengths as a core
feature (Cyklio). The screensaver already has a custom number field; the same
pattern could serve session length.

## What to avoid

- Feeds, leaderboards and frequent motivational pop-ups. They compete with the
  work the timer protects (Cyklio).
- Daily "come back" nag notifications. Research links them to more
  procrastination (StudyTracker).
- Punishing broken streaks or taking away rewards. The current sky design is
  already forgiving; keep it that way.

## Suggested order

| Step | Change | Cost |
|------|--------|------|
| 1 | Non-blocking end cue during video + soft chime / OS notification | Small |
| 2 | Save and restore window bounds and maximized state | Small |
| 3 | Friendly error text | Small |
| 4 | Brighter focus ring, live region for end card, focus return on cards | Small |
| 5 | Shortcuts section in Settings + one first-session tip | Small |
| 6 | Optional daily goal + week strip in the sky | Medium |
| 7 | Optional 5-minute break timer | Medium |

## Sources

- Cyklio — Pomodoro app features: https://cyklio.eu/en/pomodoro-app-features
- Cyklio — Focus timer apps: https://cyklio.eu/en/focus-timer-apps
- Cyklio — Best focus apps (streaks, calm vs gamified): https://cyklio.eu/en/best-focus-apps
- Screensdesign — Focus timers: make each cycle clear: https://screensdesign.com/articles/pomodoro-focus-session-settings-ux
- ACM — SedentaryBar prompt vs always-on progress: https://dl.acm.org/doi/fullHtml/10.1145/3290607.3313050
- ERIC — StudyTracker and procrastination: https://files.eric.ed.gov/fulltext/EJ1465939.pdf
- Apple HIG — Onboarding: https://developer.apple.com/design/human-interface-guidelines/onboarding
- Microsoft Fluent 2 — Onboarding: https://fluent2.microsoft.design/onboarding
- KDE HIG — Simple by default (remember window size, avoid wizards): https://develop.kde.org/hig/simple_by_default
- GNOME — Saving and loading window state: https://developer.gnome.org/documentation/tutorials/save-state.html
- NN/g — Designing empty states: https://www.nngroup.com/articles/empty-state-interface-design
- W3C — WCAG 2.4.7 Focus Visible: https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html
- Electron — Accessibility: https://www.electronjs.org/docs/latest/tutorial/accessibility
- Mobbin — Streak design study: https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs
