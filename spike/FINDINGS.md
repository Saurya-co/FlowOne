# M0 findings — pw.live in an Electron window

Date: 2026-12-18. Electron 45.8.2, Chromium 156, Windows 11 x64.
The M0 test scripts and their log files were removed after the findings were written.

## What works

| Check | Result | Evidence |
|-------|--------|----------|
| Window loads pw.live | Works | `did-finish-load` on `https://www.pw.live/` → SPA moved to `/study-v2/...` |
| OTP login | Works | `POST api.penpencil.co/v1/users/get-otp-secure`, then `POST api.penpencil.co/v3/oauth/token`, `verify-token`; Google Analytics event `login_success`; page showed the signed-in name |
| Login survives restart | Works | After restart the same partition opened `/study-v2/study/my-batches` signed in |
| Recorded lecture, PW-hosted mp4 | Works with picture | `static.pw.live/...mp4` played; screenshot showed the lecture (frame 4, time moved) |
| Recorded lecture, YouTube embed | Works with picture | `/watch/?...&type=youtube` embeds `youtube.com/embed/...`; user screenshot shows frame at 1:46:06 of 8:12:34 while playing |
| Live lecture | **Not tested** | Account's batches: "Today's live events have ended" and "No events scheduled for the day" for 2026-12-18. No live class was running |

Other notes:
- The default Electron user agent (with `Electron/45.8.2` in it) was accepted. No "unsupported
  browser" block. Google sign-in was not tried; OTP alone is enough.
- No DRM error showed for the mp4 or the YouTube embed. Live video may use other protection.
- The home page plays a promo mp4 on load; it failed twice (`net::ERR_FAILED`) then played.
  Not a blocker.
- Direct reload of some deep study URLs (e.g. `batch-overview`) sometimes shows an empty
  page. Normal in-app navigation works. Look at this again in M1; a reload key may need
  to go to a safe start URL.

## Hosts seen (63 total, both runs)

### Needed for core site use
- `www.pw.live` — the app (pages, bundles, `/gcms-fe`)
- `pw.live` — redirect to www
- `static.pw.live` — scripts, styles, images, auth SDK, fonts, hosted mp4 lectures
- `api.penpencil.co` — main API: OTP, token, batches, schedule, lecture data, progress
- `pw-batches-mfe.pw.live` — batch UI bundles
- `study-mf.pw.live` — study area bundles
- `unleash-edge-prod.penpencil.co` — feature flags
- `d2bps9p1kiy4ka.cloudfront.net` — images (thumbnails)
- `challenges.cloudflare.com`, `hagen.challenges.cloudflare.com` — Cloudflare check seen
  around login
- `fonts.gstatic.com`, `fonts.googleapis.com` — Roboto font files

### Needed only for some features
- `payment-mf.pw.live` — checkout pages
- `pw-learn-to-earn-mfe.pw.live` — XP / rewards
- `pw-sahayak-mfe.pw.live` — help and support
- `store-svc.pw.live` — store service
- `public.releases.juspay.in` — payment SDK
- `firebaseremoteconfig.googleapis.com`, `firebase.googleapis.com`,
  `firebaseinstallations.googleapis.com`, `jnn-pa.googleapis.com` — Google/Firebase config
- `api-bdc.io`, `us1.api-bdc.net`, `nominatim.openstreetmap.org` — location lookup
  (returned 403; not needed)

### Video (recorded lectures)
- PW-hosted mp4: `static.pw.live`
- YouTube embed: `www.youtube.com`, `www.gstatic.com`, `i.ytimg.com`, `img.youtube.com`,
  `yt3.ggpht.com`, and media from `rr2---sn-...googlevideo.com`,
  `rr7---sn-...googlevideo.com` (allow `*.googlevideo.com`)
- Live video hosts: unknown until a live class is tested

### First-party telemetry (optional; safe to block or allow)
- `faro-platform.penpencil.co` — performance monitoring (most frequent host)
- `analytics-api.penpencil.co` — first-party analytics
- `maintenance.penpencil.co` — maintenance check
- `d27kene9g2gviy.cloudfront.net`, `mpc2-prod-21-is5qnl632q-uc.a.run.app` — `/events` beacons

### Trackers, ads, pixels — block these
- Google: `analytics.google.com`, `www.google.com`, `www.google.co.in`,
  `www.googletagmanager.com`, `googleads.g.doubleclick.net`, `ad.doubleclick.net`,
  `static.doubleclick.net`, `stats.g.doubleclick.net`
- Microsoft: `bat.bing.com`, `c.bing.com`
- Clarity: `j.clarity.ms`, `www.clarity.ms`, `scripts.clarity.ms`, `c.clarity.ms`
- Meta: `www.facebook.com`, `connect.facebook.net`
- Snapchat: `tr.snapchat.com`, `tr6.snapchat.com`, `sc-static.net`, `pixel.tapad.com`
- AppsFlyer / MoEngage: `wa.appsflyersdk.com`, `websdk.appsflyer.com`,
  `wa.onelink.me`, `sdk-03.moengage.com`, `cdn.moengage.com`
- OpenAI pixel: `bzr.openai.com`, `bzrcdn.openai.com`

Careful with a simple `*.google.com` / `*.pw.live` rule: `www.google.com` and
`www.pw.live` are in the allow list, while other Google hosts are trackers. Use exact hosts
or a clear split list.

## Open items for M1
1. Test one live lecture during a scheduled live class and add its hosts to the list.
2. Turn this list into the deny-by-default allow list and re-run login + lecture.
3. Check the deep-link reload problem above.

