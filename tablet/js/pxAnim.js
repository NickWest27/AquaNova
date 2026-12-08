// A short animation needs the page to redraw every frame, but the Comms pages redraw about five times a second (pxPage.js GAPS), which showed the message zoom
// as one or two jumps (owner, 2026-12-08: "my animation didn't seem to work"). keepFast(ms) makes the page redraw every frame for that long.
export const fast = { until: 0 };
export const keepFast = (ms) => { fast.until = Math.max(fast.until, Date.now() + ms); };
export const isFast = () => Date.now() < fast.until;
