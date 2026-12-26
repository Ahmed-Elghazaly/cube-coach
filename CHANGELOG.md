# Changelog

## 1.0.0 (2026-12-20)

First release.

- Scan a 3×3 cube with the camera, face by face, with automatic capture once a face is held still, a warning when the same face is shown twice, and an attempt to lock the camera's exposure and white balance between faces.
- Colour reading that decides all 54 stickers together: per-face light correction, exactly nine of each colour, and the most likely cube made of real, solvable pieces (Hungarian assignment, Murty's k-best, twist and flip dynamic programme); faces held rotated are found and turned back.
- A flat map of the cube to check and fix colours, with plain-language explanations of anything impossible.
- Kociemba's two-phase solver in a Web Worker: about 20 moves in a second, the proven shortest solution for short scrambles.
- Coaching: the next move as an arrow over the live camera picture and on a 3D cube, with the camera checking each move and naming a slip and its undo.
- A virtual cube whose virtual camera is read by the same code as the real one, six bundled real photos, your own photos with draggable corners, and entry by hand.
- Strict Content-Security-Policy: nothing leaves the device.
- 69 unit tests (99% of lines), 9 Playwright browser tests including a camera scan of real photos, GitHub Actions CI and a GitHub Pages deploy.
