# FlowOne — resource efficiency research

What could lower CPU, GPU, memory, disk and network use in FlowOne. Based on
reading the current code and on published Electron, Chromium and browser
rendering guidance. No numbers were measured on this machine, and no app code
was changed. Treat the impact labels as estimates until measured (see
"Measure first" at the end).

## What the app does well now

- Privacy and network switches are already set in `main.js`: background
  networking, component update, domain reliability and breakpad are off, and
  noisy Chromium features are disabled. Network use is mostly the study page.
- `layout()` skips native bounds calls when nothing changed (`setBounds` guard,
  `lastZoom`), and `push()` skips `setTitle` when the title is unchanged.
- The 500 ms timer loop skips work when the window is hidden or minimized
  (`idle()`).
- The screensaver idle check returns early when the screensaver is off, and the
  screensaver window is reused, not recreated.
- `journey.summary()` is cached; enhancer assets (124 KB `content.js`, CSS,
  font) are read lazily and only when the enhancer is on.
- The blocked log size is kept in memory, and blocked counts are debounced per
  burst (100 ms).
- Chromium's Windows defaults stay on: native window occlusion throttling and
  EcoQoS for background processes. Do not disable these.

## Findings, highest value first

### 1. During a focus session, state is pushed at 2 Hz for a 1-second clock
`main.js` line 725 runs `focus.tick()` every 500 ms. When a session runs,
`tick()` returns true on every call, so `push()` runs twice per second. Each
push:

- builds the full state (`state()`, line 220);
- sends it to two renderers: the shell page and the header view (line 246);
- calls `win.setProgressBar()` (line 253);
- makes `header.js` and `shell.js` update the DOM. `shell.js` walks all chips
  and still chips and writes about a dozen text nodes even when no card or
  drawer is visible behind the site view. The header receives state even when
  it is collapsed to zero height.

`remaining` is a whole number of seconds, so half of these pushes show the same
clock value as the second before.

**Suggestion:** tick at 1 Hz (or keep 500 ms but push only when the displayed
second or `running` changed). Skip the header send while `headerShown` is
false. Send to the shell only when a card or the drawer is open. `setProgressBar`
only needs updating when the pushed value changed.

**Impact:** halves the app's only periodic main-process work during sessions.
Small in CPU, more useful for battery on long 90-minute sessions.

### 2. The floating calculator icon blurs the lesson every frame
`main.js` line 656 creates the 72 px icon as its own transparent, always-on-top
window at startup, and `pip.html` line 14 puts `backdrop-filter: blur(20px)
saturate(140%)` on it. It floats above the site view for the whole session.
Published rendering guidance is clear that `backdrop-filter` is cheap over a
still background but re-reads and re-blurs its region every frame when the
content behind it changes. A playing lecture changes every frame.

This is the worst placement for a blur: a permanently composited window over
the video, plus a second renderer process alive from startup even if the
calculator is never opened.

**Suggestion:** replace the blur with a near-solid dark background (over dark
video and with the existing shadow it will look almost the same). Keep a solid
or lightly translucent fill. If the blur is kept, turn it off while a video
plays or when the window is not focused.

**Impact:** removes per-frame GPU work during every lecture. Medium for
battery and fan noise, likely the largest single GPU item attributable to our
own UI.

### 3. The screensaver runs a full-screen animation while it should rest
When the Still screen is shown, `still.css` line 12 runs `still-drift` as an
infinite 26 s animation on a fixed layer that is larger than the screen
(`inset: -20%`) with `will-change: transform`. The pill has a backdrop blur
(line 57). `main.js` line 591 sets `backgroundThrottling: false` on that
window, so Chromium never throttles it, including while the window is hidden
and reused. Main also repaints it once per second.

The screen is meant to be a calm break, so this runs GPU work for minutes while
the user is away.

**Suggestion:**
- Remove `backgroundThrottling: false`. The 1 s clock and timer come from main
  through IPC, not from a renderer timer, so throttling does not hurt the
  clock. (Check the fade-in and clock on a real break after the change.)
- Stop the drift animation when the screen dims (`body.dim .still-glow
  { animation: none }`), and optionally after the first minute.
- Drop the blur on the pill; it sits over a dark background where a solid fill
  looks the same.

**Impact:** medium when a break runs; zero when it does not. Low risk.

### 4. The header auto-hide poll runs 150 ms all the time
`main.js` line 316 calls `screen.getCursorScreenPoint()` and
`win.getBounds()` every 150 ms whenever the window is visible, even when the
window is not focused and the user is not near the header. That is about seven
native calls per second forever.

**Suggestion:** poll at 250–300 ms (still feels instant at the top edge), and
return early while `!win.isFocused()` (show the header on `focus` instead). The
existing 700 ms hide delay already hides any roughness.

**Impact:** small but free; it is the only constant native polling when the
app is just sitting open.

### 5. The header island also blurs the video
`shell.css` lines 103–104 put `backdrop-filter: blur(24px) saturate(140%)` on
the 44 px header island, and the tip bubble does the same. The area is small,
so the cost is smaller than finding 2, but it is still a per-frame blur over a
playing lecture whenever the header is shown.

**Suggestion:** use a more opaque solid fill (`rgba(16,16,20,0.9)` or similar).
It reads the same over the dark site and removes the filter. Same for the
drawer/snapshot backdrop if it proves costly (line 454).

**Impact:** small to medium while the header is visible over video.

### 6. Blocked requests write to disk synchronously in the request path
`guard.js`/`main.js` call `writeLog`, which does `fs.appendFileSync` for every
blocked request inside the `webRequest` callback. `focus.recordBlocked()` then
does a synchronous write + rename of `focus-state.json` (debounced to one per
100 ms burst). Sync disk I/O in the main process blocks all IPC and window
handling while it runs.

It is small on SSD and only happens when something is blocked. Still, a single
page load can block many requests in a row.

**Suggestion:** buffer log lines in memory and flush them every second or at
256 lines (reuse the `logSize` counter and rotation rule), or use async
`fs.appendFile`. Keep the state save as is; it is already debounced and rare.

**Impact:** small; avoids main-process stalls on bursty page loads.

### 7. Memory: process count is the main cost
Always alive after startup: main process, GPU process, shell renderer, header
renderer, calculator icon renderer, plus the study page renderer and at least
one more renderer for a YouTube lecture iframe (a cross-site frame gets its own
process). The lazy calculator window and screensaver window stay alive hidden
after first use, which is intentional for speed.

The cheapest real saving is finding 2's product decision: the icon window costs
a whole renderer for a 72 px button. If the calculator is not needed on first
launch, a Settings switch or a first-use creation would save one renderer for
users who never open it. That changes behaviour, so it is a product choice, not
a cleanup.

**Suggestion:** measure per-process memory with Task Manager first. Only act
if the icon renderer is a meaningful share.

**Impact:** unknown until measured.

### 8. Minor sync IPC at page start
`enhancer-preload.js` line 7 does `sendSync('enh:site-cfg')` in every frame,
including YouTube iframes, even when the enhancer is off. That is one blocking
round-trip per frame at document start. It is needed to decide before page
scripts run, so it is hard to remove. No change recommended now; just be aware
if a page looks slow to start, and do not add more sync IPC.
When the enhancer is on, the 124 KB `content.js`, its CSS and the base64 font
are sent through that same sync reply to every matching frame. That is opt-in
and acceptable.

## What to avoid

- Do not turn off hardware acceleration or WebCodecs. Video playback is the
  main job; software decoding costs far more than any blur here.
- Do not disable native window occlusion tracking or background throttling.
- Do not add process-unloading tricks that reload the lecture on focus; losing
  the lesson position costs more than the memory.
- Do not add timers below 1 s for visuals that show whole seconds.

## Suggested order

| Step | Change | Cost | Expected effect |
|------|--------|------|-----------------|
| 1 | Push once per second; skip hidden header and hidden shell target | Small | Less IPC and DOM work per session |
| 2 | Solid fill instead of blur on the calculator icon | Tiny | Less GPU work during every lecture |
| 3 | Stop screensaver drift while dimmed; remove `backgroundThrottling: false` | Tiny | Calm idle GPU during breaks |
| 4 | Slow the cursor poll, pause it when unfocused | Tiny | Fewer native calls per second |
| 5 | Solid fill instead of blur on the header island | Tiny | Less GPU work when header shows |
| 6 | Buffered blocked-log writes | Small | No main-process stall on block bursts |
| 7 | Measure memory; decide on the always-on calculator icon | Medium | One less renderer if switched |

Steps 1–5 are independent and small. They can be checked with the existing
`bun run check` plus the dev build, and compared against today's numbers.

## Measure first

Before and after a change, record the same three things on this machine:

- Task Manager → Details, while a lecture plays for 2 minutes: grouped CPU and
  memory for FlowOne, per process type (window, GPU, utility).
- Task Manager or `powercfg /batteryreport` battery drain over 10 minutes with
  the app focused and the lecture playing.
- DevTools (when debug is on) → Performance and Layers, to confirm whether a
  blur layer is re-rastering every frame.

Electron also gives the app its own numbers: `app.getAppMetrics()` in main
returns CPU and memory per process, and `process.getProcessMemoryInfo()` gives
the current process. A small Diagnostics readout in Settings is optional.

## Sources

- Electron — Performance: https://www.electronjs.org/docs/latest/tutorial/performance
- Electron — IPC, avoid `sendSync`: https://www.electronjs.org/docs/latest/tutorial/ipc
- Electron — BrowserWindow `backgroundThrottling` and page visibility:
  https://www.electronjs.org/docs/latest/api/browser-window
- Electron — `process.getProcessMemoryInfo`:
  https://www.electronjs.org/docs/latest/api/process
- Microsoft — Reduce process interference with Task Manager Efficiency mode
  (EcoQoS): https://devblogs.microsoft.com/performance-diagnostics/reduce-process-interference-with-task-manager-efficiency-mode/
- Chromium — Windows native window occlusion detection:
  https://chromium.googlesource.com/chromium/src/+/refs/heads/main/docs/windows_native_window_occlusion_tracking.md
- Chromium — Use EcoQoS for background processes (launched):
  https://issues.chromium.org/issues/40884244
- backdrop-filter cost over video and animated content:
  https://uiglass.com/backdrop-filter-performance,
  https://graphon.co/blog/backdrop-filter-cost,
  https://www.css-animation.com/core-css-animation-fundamentals/hardware-accelerated-properties/when-filter-and-backdrop-filter-are-worth-the-paint
