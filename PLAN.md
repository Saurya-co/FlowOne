# PW Focus — a desktop shell for pw.live

A small desktop app that opens pw.live in a webview without the noise of a
normal browser: no tabs, no address bar, no other sites. Only study.

## 1. Goal

Give a learner one window that:

- opens pw.live with their own account and keeps them signed in;
- blocks every site that is not needed for study (YouTube, social media, games);
- blocks extra links, pop-ups, and new windows;
- shows one calm header with only the controls a learner needs;
- tracks focus time and shows how many distractions it stopped.

Not in scope for v1: iOS/Android, other learning sites, cloud sync, accounts,
payments, chat/help features, content downloads other than what pw.live offers.

## 2. Main risk to test first

pw.live is a third-party site. It can refuse to work inside an embedded window.
Two things can break:

1. **Login.** Google sign-in often returns "this browser is not secure" inside
   webviews. The OTP login by phone/email should work.
2. **Video.** Lectures use tokens and may use DRM. If DRM fails in the webview,
   videos will not play.

So milestone M0 is a quick test before we build any UI. If login or video fails,
the plan changes (see section 7).

Also note: we only hide distracting parts of the page with CSS and block
third-party requests. We do not bypass paywalls, DRM, or PW's device limit.
That is both an ethical line and a practical one (their servers check accounts).

## 3. Tech choice

**Electron 45** (Chromium + Node), built with Bun as the package runner.

Why Electron and not Tauri:

- The core of this app is controlling network requests and injecting small
  scripts into a site we do not own. Electron gives this first-hand through
  `session.webRequest`, preload scripts, and `WebContentsView`.
- The same Chromium runs on every machine, so video and login behave the same.
- Nothing is installed on this PC yet except Bun. Electron needs no Rust or C++
  toolchain; Tauri does.

Cost: the installer is about 100 MB. That is fine for a study tool.

Structure:

```
main/       Electron main process: window, session, domain policy, store
preload/    Bridge between shell pages and main process (contextIsolation on)
renderer/   Our UI: title bar, focus overlay, blocked page, settings
site/       The pw.live view (WebContentsView), sized to the area under the bar
```

Window: frameless (`frame: false`), custom header, min size 1000×640, opens at
1280×820. The pw.live view fills the rest of the window.

## 4. How distraction blocking works

- **Default deny for the site view.** A request is allowed only if its host is
  on a short allowlist:
  - `*.pw.live` and the auth/CDN/video hosts found in M0;
  - nothing else.

  Everything else is cancelled and counted.
- **Separate allowlist for our own UI** (only local files; no remote content).
- **New windows.** `setWindowOpenHandler` always denies. Links to allowed hosts
  load in the same view; all others are counted as blocked.
- **Extra chrome hiding.** A tiny CSS file hides PW's app-download banners and
  promo strips (`display: none`). Keep this list short and easy to edit.
- **Session persistence.** A fixed `partition: "persist:pw"` keeps cookies, so
  the learner logs in once.
- **Permissions.** Deny camera, mic, location, notifications unless a lecture
  actually needs them. Decide in M0/M1 from testing.
- **Counter.** Blocked attempts go to the main process and show as one number
  in the header ("14 distractions stopped"). No history log of visited sites.

## 5. What the learner sees (design direction)

Vibe: **Ethereal Glass** — deep OLED black (`#050505`), one soft radial glow,
vantablack panels with hairline light borders. Calm, almost no color, so the
bright pw.live lesson area feels like the page on a desk.

Layout: **Asymmetrical Bento** for our own screens (focus overlay, blocked
page, settings drawer). The window is resizable, so every bento grid falls back
to one column under 900px wide, like a phone layout.

Design rules (from the high-end visual design skill):

- Fonts: Geist (or Plus Jakarta Sans) bundled locally. No Inter/Roboto.
- Icons: Phosphor Light, thin lines only.
- No plain 1px gray borders and no hard shadows. Use the double-bezel card:
  an outer tray (`rounded-[2rem]`, `p-1.5`, faint fill, hairline ring) and an
  inner core with its own inset highlight and a concentric radius.
- Motion: only `transform` and `opacity`, with
  `cubic-bezier(0.32, 0.72, 0, 1)` and long durations (500–800 ms). No linear
  or ease-in-out.
- Blur only on fixed layers (header, overlay). Never on scrolling content.
  Grain only on a fixed, pointer-events-none layer.

Our chrome:

1. **Header** — a floating glass pill, not a full-width bar. Left: back,
   forward, reload, home. Center: small "FOCUS" eyebrow and the timer. Right:
   blocked counter, focus toggle, settings. Icons sit in circular button-in-button
   wrappers that shift on hover; buttons press down to 0.98 on click.
2. **Focus session** — a pill toggle starts a timed session (25/50/90 min).
   The pill glows softly when active. Timer text uses tabular numbers.
3. **Blocked page** — when a navigation is blocked, a bento card replaces the
   view for a moment: "Not now." with one primary pill ("Back to study", with
   a nested arrow circle) and nothing else.
4. **Settings drawer** — slides down from the header: time presets, hide-banners
   switch, clear login data, allowlist view (read-only for normal use).
5. **Entry motion** — overlay cards fade up 16px with a short blur, 800 ms.
   Staggered 100 ms per item.

Limits we accept: pw.live's page keeps its own look. Restyling it heavily would
break lectures and tests. Our design applies to the shell and our own screens.

## 6. Milestones

| # | What | Result you can check |
|---|------|----------------------|
| M0 | Spike: Electron window loads pw.live, log every request host, test OTP login, test one live and one recorded lecture | A short findings note: does login work, does video play, which hosts are required |
| M1 | Real shell: frameless window, persistent session, header with navigation, view resizing, deny-by-default policy from the M0 list | You can log in, open a lecture, and every other host is blocked |
| M2 | Focus features: blocked interstitial, counter, focus timer, new-window denial, banner hiding | Clicking an outside link shows the calm blocked screen |
| M3 | Full visual pass on header, overlay, blocked page, settings, with the motion rules | The designed screens, checked in the running app |
| M4 | Windows packaging (installer + icon), shortcuts, full-screen lecture mode | Installable app on this PC |

Each milestone ends with the app running and me telling you what I saw and
what I could not check.

## 7. If M0 fails

- **Only Google login fails, OTP works:** fine. Use OTP. We can also open the
  Google sign-in in the system browser and catch the return, but only if needed.
- **Headless webview playback fails (DRM):** try WebView2 via a small Tauri or
  plain WebView2 shell, since Microsoft's webview has a different DRM stack.
  If both fail, fall back to "companion mode": the app opens pw.live in a
  dedicated browser window (app mode) and still blocks distractions through a
  local proxy. More work; separate decision.
- **pw.live blocks embedded browsers outright:** stop and tell you before
  building more.

## 8. Defaults I assume (say if you want different)

- Windows first. The code stays cross-platform, but only Windows is tested.
- One site: pw.live. The allowlist is plain data, so adding more later is easy.
- English UI.
- Personal use with your own PW account.
- Electron despite the installer size.
