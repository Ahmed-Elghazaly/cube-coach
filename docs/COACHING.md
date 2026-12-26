# Scanning and coaching

How Facelet knows which picture is which face, how it draws each move, and how it checks you made it.

## The scanning order

Every face's picture is read row by row exactly as the camera sees it, which is that face's sticker order, as long as the cube is held like this ([`src/cube/scanPlan.ts`](../src/cube/scanPlan.ts)):

1. **Front:** any face toward the camera. Whatever is on top stays on top for steps 1–4.
2. **Right:** turn the whole cube a quarter turn so the face on the camera's right comes round. In a mirrored preview that face is on the left of the screen, and the instruction says so.
3. **Back** and 4. **Left:** the same turn again.
4. **Top:** turn once more to bring the front back, then tip the top toward the camera.
5. **Bottom:** tip it right over, so the bottom faces the camera.

Seen this way, the top arrives with the back at the top of the picture and the bottom with the front at the top, exactly as the sticker order expects. No picture needs rotating. A test checks this with the geometry model: each step's whole-cube rotation must bring its face to the camera, with the face's own "right" and "down" pointing right and down in the picture.

While scanning, the guide square turns green and a ring fills as you hold a face still. If the face matches one already scanned, it says so instead of capturing. After the first face, Facelet asks the camera to lock its exposure and white balance (`MediaStreamTrack.applyConstraints` with `exposureMode` and `whiteBalanceMode` set to `manual`), where the camera supports it.

## Arrows

[`src/cube/arrows.ts`](../src/cube/arrows.ts) describes a move as it appears on any one face, in that face's own picture coordinates:

- on the turning face, a circular arrow, clockwise or not;
- on a face beside it, a straight arrow along the row or column of three stickers the turn carries;
- on the opposite face, the circular arrow as seen from that side (the other way round), drawn dashed, because that layer is out of sight.

The direction comes from the geometry, not from a lookup table: a sticker at position p on a clockwise turn of the face with normal n moves along −(n × p). A test checks every arrow against the move itself: the stickers under each straight arrow must land on the face the arrow points to.

The same description is drawn in two places. On the camera picture it goes through the guide square's homography, flipped with the picture when the preview is mirrored. On the 3D cube it becomes a tube and cone lying just above each face.

The words match what you see: `R`, on the front face of an unmirrored picture, is "Turn the right column up"; mirrored, it's "Turn the left column up". With a webcam (mirrored), the face toward you is the back, so `B` is "Turn the face toward you clockwise".

## Checking each move

The coach ([`src/app/coach.ts`](../src/app/coach.ts)) knows the whole cube before and after every move, so it knows what the front face should look like next. Each camera frame:

1. The front face is sampled and its light calibrated on its centre, whose colour is known.
2. Rather than naming each sticker on its own, the coach asks **which face that could really be there fits best**: the front now, or after any one of the 18 moves. Matching whole faces settles stickers that look alike (such as overexposed white and yellow) from the stickers around them. If nothing fits well, or two different faces fit about equally, the frame is ignored.
3. A reading must repeat for four frames, so the blur of a layer mid-turn never counts.
4. Then: the front now means "ready, watching"; the front after the expected move means done, move on; the front after another move is a **slip**, and the coach names it and its undo ("That looks like R'. Turn R to undo it"). The quarter-turn halfway through a half turn isn't called a slip. A centre of the wrong colour means the cube is held the wrong way.

Some moves don't change the front face at all (turns of the back, or a turn that happens to bring the same colours round). The coach knows which, and asks you to press Done for those.

The virtual cube uses the same checks: make a move yourself with the keyboard while solving, and the virtual camera photographs the front and the coach reads it exactly as it reads a real camera.

## Limits

- The camera only sees the front, so a mistake on the back face goes unnoticed until it reaches the front.
- The live check needs the cube held in the guide square, the right way up.
- Coaching with the live camera has been tested with photos played through Chromium's fake camera, not with a person turning a cube in front of a webcam.
