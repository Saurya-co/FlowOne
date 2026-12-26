# FlowOne

A desktop window for study portals (Physics Wallah by default). It keeps the
login, blocks distractions, and adds a focus timer. Built with Electron.

## Features

- Opens one study portal in a frameless window and keeps the session signed in.
- Blocks distraction sites and outside links, and shows a calm blocked page.
- Focus timer (25/50/90 min), daily focus time, and a count of blocked requests.
- Hide-header mode for a full-window lesson.
- Bundled lecture enhancer for Physics Wallah (speed, skip silence, planner).

## Requirements

- [Bun](https://bun.sh) as the package runner
- Windows (the code is cross-platform, only Windows is tested)

## Run

```
cd app
bun install
bun start
```

## Checks

```
cd app
bun run check
```

## Build the installer

```
cd app
bun run dist
```

The installer is written to `dist/FlowOne-Setup-<version>.exe`. The build uses
the Electron runtime from `spike/node_modules`, so run `bun install` in
`spike/` once before building.

## Structure

- `app/` — the Electron app (main process, preloads, shell UI, enhancer)
- `app/enhancer/` — bundled Enhancer for Physics Wallah (MIT, see its LICENSE.txt)
- `spike/` — M0 findings and the Electron runtime used by the build
- `PLAN.md` — design plan and milestones
