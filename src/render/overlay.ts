import type { FaceArrow } from '../cube/arrows';
import { applyHomography, squareToQuad, type Point, type Quad } from '../vision/sample';

/**
 * Drawing on top of the live camera picture: the guide square the cube goes
 * in, a ring that fills while the face is held still, the colours read, and
 * the arrow for the next move. Everything is drawn in camera-picture
 * coordinates; `mirror` flips the drawing with the picture when the preview
 * is shown like a mirror.
 */

export interface OverlayState {
  guide: Quad;
  /** 0–1, fills a ring around the guide while a face is held steady. */
  progress?: number;
  /** CSS colours of the nine stickers read, to show as dots. */
  dots?: (string | null)[];
  arrow?: FaceArrow | null;
  /** 'ok' draws the guide green, 'warn' amber. */
  tone?: 'idle' | 'ok' | 'warn';
}

const ACCENT = '#fff36b';

export function drawOverlay(ctx: CanvasRenderingContext2D, s: OverlayState, scale: number): void {
  const H = squareToQuad(s.guide);
  const at = (x: number, y: number): Point => applyHomography(H, x / 3, y / 3);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Dim everything outside the guide.
  ctx.fillStyle = 'rgba(5, 8, 16, 0.45)';
  ctx.beginPath();
  ctx.rect(0, 0, ctx.canvas.width / scale, ctx.canvas.height / scale);
  const g = s.guide;
  ctx.moveTo(g[0][0], g[0][1]);
  ctx.lineTo(g[3][0], g[3][1]);
  ctx.lineTo(g[2][0], g[2][1]);
  ctx.lineTo(g[1][0], g[1][1]);
  ctx.closePath();
  ctx.fill('evenodd');

  // Grid.
  const colour = s.tone === 'ok' ? '#5cf29a' : s.tone === 'warn' ? '#ffb347' : 'rgba(255,255,255,0.85)';
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 3; i++) {
    const a = at(i, 0);
    const b = at(i, 3);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    const c = at(0, i);
    const d = at(3, i);
    ctx.moveTo(c[0], c[1]);
    ctx.lineTo(d[0], d[1]);
  }
  ctx.stroke();

  // Colours read.
  if (s.dots) {
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const col = s.dots[r * 3 + c];
        if (!col) continue;
        const [x, y] = at(c + 0.5, r + 0.5);
        const rad = Math.abs(at(1, 0)[0] - at(0, 0)[0]) * 0.13;
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
  }

  // Steady ring.
  if (s.progress && s.progress > 0) {
    const [cx, cy] = at(1.5, 1.5);
    const rad = Math.hypot(g[1][0] - g[0][0], g[1][1] - g[0][1]) * 0.78;
    ctx.strokeStyle = '#5cf29a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.progress);
    ctx.stroke();
  }

  if (s.arrow) drawArrow(ctx, s.arrow, at);
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, a: FaceArrow, at: (x: number, y: number) => Point): void {
  const pts: Point[] = [];
  if (a.kind === 'arc') {
    const sweep = (a.half ? 1.6 : 1.1) * Math.PI;
    const start = -Math.PI / 2 - sweep / 2;
    const radius = a.hidden ? 1.95 : 1.05;
    for (let i = 0; i <= 48; i++) {
      const t = start + (sweep * i) / 48;
      const ang = a.clockwise ? t : -t;
      pts.push(at(1.5 + radius * Math.cos(ang), 1.5 + radius * Math.sin(ang)));
    }
  } else {
    pts.push(at(a.from[0], a.from[1]), at(a.to[0], a.to[1]));
  }
  const unit = Math.hypot(at(1, 0)[0] - at(0, 0)[0], at(1, 0)[1] - at(0, 0)[1]);
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.55)' : ACCENT;
    ctx.lineWidth = unit * (pass === 0 ? 0.2 : 0.12);
    ctx.setLineDash(a.kind === 'arc' && a.hidden ? [unit * 0.18, unit * 0.14] : []);
    ctx.beginPath();
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    const heads = a.half ? 2 : 1;
    const end = pts[pts.length - 1]!;
    const prev = pts[Math.max(0, pts.length - 3)]!;
    const ang = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    for (let h = 0; h < heads; h++) {
      const back = h * unit * 0.32;
      const tip: Point = [end[0] - Math.cos(ang) * back, end[1] - Math.sin(ang) * back];
      const size = unit * (pass === 0 ? 0.42 : 0.34);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(tip[0] + Math.cos(ang) * size * 0.35, tip[1] + Math.sin(ang) * size * 0.35);
      ctx.lineTo(tip[0] - Math.cos(ang - 0.55) * size, tip[1] - Math.sin(ang - 0.55) * size);
      ctx.lineTo(tip[0] - Math.cos(ang + 0.55) * size, tip[1] - Math.sin(ang + 0.55) * size);
      ctx.closePath();
      ctx.fill();
    }
  }
}
