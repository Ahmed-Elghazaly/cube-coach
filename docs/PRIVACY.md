# Privacy

## What stays on your device

Everything. Camera frames go from the `<video>` element into a small offscreen canvas, are read as pixels, and are thrown away; only the 54 sticker colours are kept, in memory, until you leave the page. Nothing is recorded, uploaded or stored. Photos you choose are read by your browser the same way and never leave the device.

Facelet has no analytics, no fonts or scripts from other servers, and no machine-learning model to download: the colour reading is plain arithmetic in [`src/vision`](../src/vision). The only thing kept between visits is two preferences (which camera to use, and whether to mirror the preview), in your browser's `localStorage`.

## Enforced, not just promised

`index.html` sets a Content-Security-Policy that only allows the page to load from, and connect to, its own origin:

```
default-src 'self'; script-src 'self'; connect-src 'self' data: blob:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'
```

Every Playwright test records every request the page makes and fails if any goes to another origin, including the test that scans real photos through the fake camera.

## The preview build

`npm run build:artifact` drops the page's own policy, because a host that embeds it in a sandboxed frame applies its own. That build can't use the camera at all (sandboxed frames don't allow it), so it offers the virtual cube, the sample photos and entry by hand.

## If you host it yourself

Keep the `<meta http-equiv="Content-Security-Policy">` in `index.html`, or send an equivalent header. The camera needs `https://` (or `localhost`).
