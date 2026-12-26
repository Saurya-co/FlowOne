// The floating icon window must keep its size while it is dragged. At 125%
// scaling a plain setPosition grows the window a few pixels per move.
// Run: bun run check:calc  (needs a display, so it is not part of bun run check)
const { app, BrowserWindow } = require('electron');

const SIZE = 72;
const SLACK = 1; // DPI rounding can add one pixel once

app.whenReady().then(() => {
  const w = new BrowserWindow({ width: SIZE, height: SIZE, frame: false, show: false, resizable: false });
  for (let i = 0; i < 100; i++) {
    w.setBounds({ x: 100 + i, y: 100 + i, width: SIZE, height: SIZE });
  }
  const b = w.getBounds();
  const ok = b.width <= SIZE + SLACK && b.height <= SIZE + SLACK;
  console.log(ok ? 'calc check passed' : `calc check FAILED: icon grew to ${b.width}x${b.height}`);
  app.exit(ok ? 0 : 1);
});
