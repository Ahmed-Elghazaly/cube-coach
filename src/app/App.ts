import { arrowOnFace, describeOnFace } from '../cube/arrows';
import { F, FACES, U, solvedFacelets, type Face } from '../cube/facelets';
import {
  applyMoveToFacelets,
  applyMovesToFacelets,
  formatMove,
  parseMoves,
  randomScramble,
  type Move,
} from '../cube/moves';
import { SCAN_STEPS, scanInstruction } from '../cube/scanPlan';
import { validateFacelets } from '../cube/validate';
import { CubeView } from '../render/CubeView';
import { drawOverlay } from '../render/overlay';
import { SolverClient } from '../solver/client';
import { toHex, type RGB } from '../vision/colour';
import { SteadyDetector, colourDistances, logDistance } from '../vision/live';
import { DISPLAY, STANDARD_SCHEME, nameColours, type ColourName } from '../vision/names';
import { resolveColours, type Resolution } from '../vision/resolve';
import { centredSquare, sampleFace, type CellSample, type Img, type Quad } from '../vision/sample';
import { Camera, CAMERA_MESSAGES, cameraAvailability, classifyCameraError } from './camera';
import { Coach, describeSlip } from './coach';
import { describeProblem, moveInWords, summarise } from './describe';
import type { FacePhoto } from './photos';
import { $, el } from './dom';
import { loadSettings, saveSettings } from './settings';

type Mode = 'start' | 'scan' | 'virtual' | 'photos' | 'review' | 'solve';
type Source = 'camera' | 'virtual' | 'photos' | 'manual';

/** Share of the camera picture's shorter side covered by the guide square. */
const GUIDE = 0.62;
const rand = (): number => Math.random();

/**
 * The application: one controller that moves between the screens (start,
 * scan, virtual cube, photos, review, solve) and owns the state they share.
 * Everything clever lives in the pure modules it calls; this file is wiring.
 */
export class App {
  private readonly root = $('#app');
  private readonly cube = new CubeView($<HTMLCanvasElement>('#cube3d'));
  private readonly solver = new SolverClient();
  private readonly camera = new Camera();
  private readonly settings = loadSettings();
  private mode: Mode = 'start';
  private source: Source = 'virtual';

  // The cube being worked on.
  private samples: (CellSample[] | null)[] = Array<CellSample[] | null>(6).fill(null);
  private resolution: Resolution | null = null;
  private labels: Face[] = solvedFacelets();
  private names: ColourName[] = [...STANDARD_SCHEME];
  /** Measured colour of each face's group (for reading the live camera while coaching). */
  private palette: RGB[] = [];
  private needsCheck = new Set<number>();

  // The virtual cube.
  private virtual: Face[] = solvedFacelets();

  // Scanning.
  private scanStep = 0;
  private readonly steady = new SteadyDetector();
  private scanLoop = 0;
  private lastCells: CellSample[] | null = null;

  // Photos.
  private photos: FacePhoto[] = [];
  private photoFace: Face = F;

  // Solving.
  private coach: Coach | null = null;
  private phase1Length = 0;
  /** The virtual cube as it really is while solving (it can differ from the plan after a slip). */
  private actual: Face[] = solvedFacelets();
  private playing = false;
  private busy = false;

  start(): void {
    this.wire();
    this.showVirtual();
    const problem = cameraAvailability();
    if (problem) {
      $('#camera-sub').textContent = CAMERA_MESSAGES[problem];
      $('#btn-start-camera').classList.add('unavailable');
    }
    this.setMode('start');
    // Expose a small handle for the browser tests.
    (window as unknown as { facelet: unknown }).facelet = {
      state: () => ({
        mode: this.mode,
        labels: this.labels.map((f) => FACES[f]).join(''),
        virtual: this.virtual.map((f) => FACES[f]).join(''),
        moves: this.coach?.moves.map(formatMove).join(' ') ?? null,
        index: this.coach?.current ?? null,
        corrected: this.resolution?.corrected ?? [],
      }),
    };
  }

  /* ---------- wiring ---------- */

  private wire(): void {
    $('#btn-home').addEventListener('click', () => {
      this.home();
    });
    $('#btn-help').addEventListener('click', () => {
      $<HTMLDialogElement>('#help').showModal();
    });
    $('#btn-help-close').addEventListener('click', () => {
      $<HTMLDialogElement>('#help').close();
    });
    $('#btn-start-camera').addEventListener('click', () => void this.startCamera());
    $('#btn-start-virtual').addEventListener('click', () => {
      this.startVirtual();
    });
    $('#btn-start-photos').addEventListener('click', () => void this.startPhotos());
    $('#btn-start-manual').addEventListener('click', () => {
      this.startManual();
    });

    $('#btn-capture').addEventListener('click', () => {
      this.captureFace();
    });
    $('#btn-retake').addEventListener('click', () => {
      this.retake();
    });
    const mirror = $<HTMLInputElement>('#chk-mirror');
    mirror.addEventListener('change', () => {
      this.settings.mirror = mirror.checked;
      saveSettings(this.settings);
      this.renderScanSteps();
    });
    $('#btn-flip-camera').addEventListener('click', () => void this.flipCamera());

    $('#btn-scramble').addEventListener('click', () => void this.scrambleVirtual());
    $('#btn-reset').addEventListener('click', () => {
      this.virtual = solvedFacelets();
      this.showVirtual();
    });
    $('#btn-apply-scramble').addEventListener('click', () => {
      this.applyTypedScramble();
    });
    $<HTMLInputElement>('#scramble-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.applyTypedScramble();
    });
    const pad = $('#move-pad');
    for (const f of [0, 1, 2, 3, 4, 5] as Face[])
      for (const q of [1, 3, 2] as const) {
        const m: Move = { face: f, quarters: q };
        const b = el(
          'button',
          { class: 'btn pad', type: 'button', 'aria-label': `Turn ${formatMove(m)}` },
          formatMove(m),
        );
        b.addEventListener('click', () => void this.turnVirtual(m));
        pad.append(b);
      }
    $('#btn-virtual-scan').addEventListener('click', () => void this.virtualScan());

    $('#btn-photos-read').addEventListener('click', () => {
      this.readPhotos();
    });
    $<HTMLInputElement>('#photo-upload').addEventListener('change', (e) => void this.uploadPhoto(e));

    $('#btn-solve').addEventListener('click', () => void this.solve());
    $('#btn-rescan').addEventListener('click', () => {
      this.home();
    });
    $('#btn-next').addEventListener('click', () => void this.step(1));
    $('#btn-prev').addEventListener('click', () => void this.step(-1));
    $('#btn-play').addEventListener('click', () => void this.togglePlay());
    $('#btn-restart').addEventListener('click', () => void this.restartSolve());
    $('#btn-edit').addEventListener('click', () => {
      this.showReview();
    });

    document.addEventListener('keydown', (e) => {
      this.onKey(e);
    });
    document.addEventListener('click', (e) => {
      const pal = $('#palette');
      if (!pal.hidden && !pal.contains(e.target as Node) && !(e.target as HTMLElement).closest('.sticker'))
        pal.hidden = true;
    });
  }

  private onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || $<HTMLDialogElement>('#help').open) return;
    if (e.key === 'h' || e.key === 'H') {
      $<HTMLDialogElement>('#help').showModal();
      return;
    }
    if (this.mode === 'scan' && e.key === ' ') {
      e.preventDefault();
      this.captureFace();
    } else if (this.mode === 'solve' && (e.key === ' ' || e.key === 'ArrowRight')) {
      e.preventDefault();
      void this.step(1);
    } else if (this.mode === 'solve' && (e.key === 'Backspace' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      void this.step(-1);
    } else if (this.mode === 'solve' && this.source !== 'camera') {
      const f = 'URFDLB'.indexOf(e.key.toUpperCase());
      if (f >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void this.ownMove({ face: f as Face, quarters: e.shiftKey ? 3 : 1 });
      }
    } else if (this.mode === 'virtual') {
      const f = 'URFDLB'.indexOf(e.key.toUpperCase());
      if (f >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void this.turnVirtual({ face: f as Face, quarters: e.shiftKey ? 3 : 1 });
      }
    }
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.root.dataset.source = this.source;
    this.note('');
    $('#palette').hidden = true;
  }

  private note(text: string): void {
    $('#stage-note').textContent = text;
  }

  private home(): void {
    this.stopCamera();
    this.playing = false;
    this.cube.showMove(null);
    this.cube.highlight(null);
    void this.cube.setPose('y', 0, 0);
    this.cube.setView('three-quarter');
    this.cube.setLighting(1, 0);
    this.showVirtual();
    this.setMode('start');
  }

  private coloursOf(labels: readonly Face[], names: readonly ColourName[] = this.names): string[] {
    return labels.map((f) => DISPLAY[names[f]!]);
  }

  /* ---------- camera scan ---------- */

  private async startCamera(): Promise<void> {
    const problem = cameraAvailability();
    this.source = 'camera';
    this.resetScan();
    this.setMode('scan');
    const err = $('#camera-error');
    err.hidden = true;
    if (problem) {
      err.textContent = CAMERA_MESSAGES[problem];
      err.hidden = false;
      return;
    }
    try {
      await this.camera.start(this.settings.facing);
      $<HTMLInputElement>('#chk-mirror').checked = this.settings.mirror ?? this.camera.facingUser;
      this.renderScanSteps();
      this.runScanLoop();
    } catch (e) {
      err.textContent = CAMERA_MESSAGES[classifyCameraError(e)];
      err.hidden = false;
    }
  }

  private async flipCamera(): Promise<void> {
    this.settings.facing = this.settings.facing === 'user' ? 'environment' : 'user';
    this.settings.mirror = null;
    saveSettings(this.settings);
    cancelAnimationFrame(this.scanLoop);
    try {
      await this.camera.start(this.settings.facing);
      $<HTMLInputElement>('#chk-mirror').checked = this.camera.facingUser;
      this.renderScanSteps();
      if (this.mode === 'scan' || this.mode === 'solve') this.runScanLoop();
    } catch (e) {
      const err = $('#camera-error');
      err.textContent = CAMERA_MESSAGES[classifyCameraError(e)];
      err.hidden = false;
    }
  }

  private get mirrored(): boolean {
    return $<HTMLInputElement>('#chk-mirror').checked;
  }

  private stopCamera(): void {
    cancelAnimationFrame(this.scanLoop);
    if (this.camera.running) {
      void this.camera.unlockLight();
      this.camera.stop();
    }
  }

  private resetScan(): void {
    this.samples = Array<CellSample[] | null>(6).fill(null);
    this.scanStep = 0;
    this.steady.reset();
  }

  private renderScanSteps(): void {
    const list = $('#scan-steps');
    list.replaceChildren(
      ...SCAN_STEPS.map((s, i) => {
        const cells = this.samples[s.face];
        const li = el('li', { class: i === this.scanStep ? 'current' : cells ? 'done' : '' });
        const swatch = el('span', { class: 'mini-face', 'aria-hidden': 'true' });
        for (let k = 0; k < 9; k++)
          swatch.append(el('i', { style: cells ? `background:${toHex(cells[k]!.rgb)}` : '' }));
        li.append(swatch, el('span', {}, `${i + 1}. ${s.title}`));
        return li;
      }),
    );
    const step = SCAN_STEPS[this.scanStep];
    $('#scan-instruction').textContent = step
      ? scanInstruction(step, this.mirrored)
      : 'All six faces are in. Reading the colours…';
  }

  private runScanLoop(): void {
    const canvas = $<HTMLCanvasElement>('#camview');
    const ctx = canvas.getContext('2d')!;
    const loop = (t: number): void => {
      this.scanLoop = requestAnimationFrame(loop);
      const frame = this.camera.frame(360);
      if (!frame) return;
      const guide = centredSquare(frame.width, frame.height, GUIDE);
      const cells = sampleFace(frame, guide, 7);
      this.lastCells = cells;
      let progress = 0;
      let tone: 'idle' | 'ok' | 'warn' = 'idle';
      let dots: (string | null)[] | undefined;
      let arrow = null;
      if (this.mode === 'scan' && this.scanStep < 6) {
        progress = this.steady.push(t, cells);
        dots = cells.map((c) => (c.spread < 16 ? toHex(c.rgb) : null));
        const repeat = this.repeatOf(cells);
        if (repeat !== null && progress > 0.3) {
          tone = 'warn';
          this.note(
            `That looks like the ${SCAN_STEPS.find((s) => s.face === repeat)!.title.toLowerCase()} face again. Turn to the next one.`,
          );
          progress = 0;
        } else if (progress >= 1) {
          this.captureFace();
        } else this.note('');
        if (progress > 0) tone = 'ok';
      } else if (this.mode === 'solve' && this.coach) {
        const move = this.coach.nextMove;
        arrow = move ? arrowOnFace(move, F) : null;
        const reading = this.coach.readFront(colourDistances(cells, this.palette, F));
        const ev = this.coach.observe(reading);
        this.onCoachEvent(ev);
        dots = reading ? reading.map((f) => DISPLAY[this.names[f]!]) : undefined;
      }
      this.drawCamera(canvas, ctx, frame, { guide, progress, dots, arrow, tone });
    };
    this.scanLoop = requestAnimationFrame(loop);
  }

  private drawCamera(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    frame: Img,
    overlay: Parameters<typeof drawOverlay>[1],
  ): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    // Fit the frame (cover), mirrored if asked.
    const k = Math.max(w / frame.width, h / frame.height);
    const ox = (w - frame.width * k) / 2;
    const oy = (h - frame.height * k) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (this.mirrored) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.translate(ox, oy);
    ctx.scale(k, k);
    ctx.drawImage(this.camera.video, 0, 0, frame.width, frame.height);
    drawOverlay(ctx, overlay, k * dpr);
    ctx.restore();
  }

  /** If these cells show a face already scanned (same centre colour), which face. */
  private repeatOf(cells: CellSample[]): Face | null {
    for (const s of SCAN_STEPS.slice(0, this.scanStep)) {
      const prev = this.samples[s.face];
      if (
        prev &&
        logDistance(prev[4]!.rgb, cells[4]!.rgb) < 0.12 &&
        cells.every((c, i) => logDistance(c.rgb, prev[i]!.rgb) < 0.25)
      )
        return s.face;
    }
    return null;
  }

  private captureFace(): void {
    if (this.mode !== 'scan' || this.scanStep >= 6) return;
    const step = SCAN_STEPS[this.scanStep]!;
    const cells = this.steady.frameCount >= 2 ? this.steady.capture() : this.lastCells;
    if (!cells || cells.length !== 9) return;
    this.samples[step.face] = cells;
    if (this.scanStep === 0) void this.camera.lockLight();
    this.scanStep++;
    this.steady.reset();
    this.renderScanSteps();
    if (this.scanStep === 6) this.finishScan();
  }

  private retake(): void {
    if (this.scanStep === 0) return;
    this.scanStep--;
    this.samples[SCAN_STEPS[this.scanStep]!.face] = null;
    this.steady.reset();
    this.renderScanSteps();
  }

  private finishScan(): void {
    this.resolveSamples();
    this.showReview();
  }

  /* ---------- reading colours ---------- */

  private resolveSamples(): void {
    const all = this.samples.flatMap((cells) => cells!.map((c) => ({ rgb: c.rgb })));
    const r = resolveColours(all);
    this.resolution = r;
    this.labels = r.facelets.slice();
    this.names = nameColours(r.clusterColours);
    this.palette = r.clusterColours.slice();
    this.needsCheck = new Set([...r.corrected, ...r.confidence.flatMap((c, i) => (c < 0.25 ? [i] : []))]);
  }

  /* ---------- review ---------- */

  private showReview(): void {
    this.stopPlaying();
    if (this.source !== 'camera') this.stopCamera();
    else cancelAnimationFrame(this.scanLoop);
    this.setMode('review');
    this.cube.showMove(null);
    void this.cube.setPose('y', 0, 0);
    this.cube.setView('three-quarter');
    this.cube.setLighting(1, 0);
    this.renderReview();
  }

  private renderReview(): void {
    const r = this.resolution;
    const lead: string[] = [];
    if (this.source === 'manual') lead.push('Tap a sticker, then pick its colour. Start from the front face.');
    else {
      lead.push(
        this.needsCheck.size
          ? `I read every sticker and made sure they form a real cube. ${this.needsCheck.size === 1 ? 'One was' : `${this.needsCheck.size} were`} hard to tell apart and ${this.needsCheck.size === 1 ? 'has' : 'have'} a dashed outline: please check ${this.needsCheck.size === 1 ? 'it' : 'those'} against your cube.`
          : 'I read every sticker clearly. Have a quick look, then solve it.',
      );
      if (r?.rotatedFaces.length) {
        const f = r.rotatedFaces[0]!;
        lead.push(
          `The ${SCAN_STEPS.find((s) => s.face === f.face)!.title.toLowerCase()} face seemed to be held turned, so I turned it back.`,
        );
      }
      // Two alike centres only matter if the reading also struggled: overexposed
      // white and yellow can look alike and still read correctly.
      if (r?.similarCentres.length && (!r.valid || r.corrected.length >= 4))
        lead.push('Two centres look the same colour. One face may have been scanned twice.');
    }
    $('#review-lead').textContent = lead.join(' ');
    this.renderNet();
    this.cube.setColours(this.coloursOf(this.labels));
    const problems = validateFacelets(this.labels);
    const list = $('#problems');
    list.replaceChildren(...problems.map((p) => el('li', {}, describeProblem(p, this.names))));
    const ok = problems.length === 0;
    $<HTMLButtonElement>('#btn-solve').disabled = !ok;
    for (const s of this.root.querySelectorAll<HTMLElement>('.sticker')) s.classList.remove('problem');
    for (const p of problems)
      for (const i of p.stickers) this.root.querySelector(`.sticker[data-index="${i}"]`)?.classList.add('problem');
  }

  private renderNet(): void {
    const net = $('#net');
    // Cross layout: U above F; L F R B across; D below F.
    const place: Record<number, [number, number]> = {
      0: [0, 1],
      4: [1, 0],
      2: [1, 1],
      1: [1, 2],
      5: [1, 3],
      3: [2, 1],
    };
    net.replaceChildren();
    for (let f = 0 as Face; f < 6; f = (f + 1) as Face) {
      const [row, col] = place[f]!;
      const face = el('div', {
        class: 'net-face',
        style: `grid-row:${row + 1};grid-column:${col + 1}`,
        role: 'group',
        'aria-label': `${FACE_TITLES[f]} face`,
      });
      for (let k = 0; k < 9; k++) {
        const i = f * 9 + k;
        const centre = k === 4;
        const name = this.names[this.labels[i]!]!;
        const b = el(
          'button',
          {
            class: `sticker${centre ? ' centre' : ''}${this.needsCheck.has(i) ? ' check' : ''}`,
            type: 'button',
            'data-index': String(i),
            style: `background:${DISPLAY[name]}`,
            'aria-label': `${FACE_TITLES[f]} face, row ${Math.floor(k / 3) + 1}, column ${(k % 3) + 1}: ${name}${centre ? ' (centre, fixed)' : ''}`,
          },
          centre ? FACES[f] : '',
        );
        if (!centre)
          b.addEventListener('click', (e) => {
            this.openPalette(i, e.currentTarget as HTMLElement);
          });
        else b.disabled = true;
        face.append(b);
      }
      net.append(face);
    }
  }

  private openPalette(index: number, anchor: HTMLElement): void {
    const pal = $('#palette');
    pal.replaceChildren(
      ...([0, 1, 2, 3, 4, 5] as Face[]).map((f) => {
        const name = this.names[f]!;
        const b = el('button', {
          class: 'swatch',
          type: 'button',
          style: `background:${DISPLAY[name]}`,
          'aria-label': name,
          title: name,
        });
        b.addEventListener('click', () => {
          this.labels[index] = f;
          this.needsCheck.delete(index);
          pal.hidden = true;
          this.renderReview();
          this.root.querySelector<HTMLElement>(`.sticker[data-index="${index}"]`)?.focus();
        });
        return b;
      }),
    );
    pal.hidden = false;
    const r = anchor.getBoundingClientRect();
    const host = $('#panel').getBoundingClientRect();
    pal.style.left = `${Math.max(4, r.left - host.left - 40)}px`;
    pal.style.top = `${r.bottom - host.top + $('#panel').scrollTop + 6}px`;
    (pal.firstElementChild as HTMLElement | null)?.focus();
  }

  /* ---------- manual ---------- */

  private startManual(): void {
    this.source = 'manual';
    this.resolution = null;
    this.labels = solvedFacelets();
    this.names = [...STANDARD_SCHEME];
    this.needsCheck = new Set();
    this.showReview();
  }

  /* ---------- virtual cube ---------- */

  private startVirtual(): void {
    this.source = 'virtual';
    this.stopCamera();
    this.setMode('virtual');
    this.showVirtual();
    $('#virtual-thumbs').replaceChildren();
  }

  private showVirtual(): void {
    this.cube.setColours(this.coloursOf(this.virtual, STANDARD_SCHEME));
  }

  private async turnVirtual(m: Move, ms = 220): Promise<void> {
    this.virtual = applyMoveToFacelets(this.virtual, m);
    await this.cube.turn(m, this.coloursOf(this.virtual, STANDARD_SCHEME), ms);
  }

  private async scrambleVirtual(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const s = randomScramble(22, rand);
    $<HTMLInputElement>('#scramble-input').value = s.map(formatMove).join(' ');
    for (const m of s) await this.turnVirtual(m, 70);
    this.busy = false;
  }

  private applyTypedScramble(): void {
    const err = $('#scramble-error');
    try {
      const ms = parseMoves($<HTMLInputElement>('#scramble-input').value);
      err.hidden = true;
      this.virtual = applyMovesToFacelets(solvedFacelets(), ms);
      this.showVirtual();
    } catch (e) {
      err.textContent = (e as Error).message;
      err.hidden = false;
    }
  }

  /** Photograph each face with the virtual camera, under a different light each time, and read it like a real scan. */
  private async virtualScan(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.resetScan();
    const thumbs = $('#virtual-thumbs');
    thumbs.replaceChildren();
    this.cube.setView('front');
    for (const step of SCAN_STEPS) {
      await this.cube.setPose(step.pose.axis, step.pose.quarters, 450);
      this.cube.setLighting(0.75 + 0.5 * rand(), (rand() - 0.5) * 1.2, [2 + 4 * rand(), 3 + 4 * rand(), 8]);
      await new Promise((r) => requestAnimationFrame(r));
      const { img, quad } = this.cube.photograph(256);
      this.samples[step.face] = sampleFace(img, quad);
      thumbs.append(thumbnail(img, quad, step.title));
    }
    this.cube.setLighting(1, 0);
    await this.cube.setPose('y', 0, 450);
    this.cube.setView('three-quarter');
    this.busy = false;
    this.resolveSamples();
    this.showReview();
  }

  /* ---------- photos ---------- */

  private async startPhotos(): Promise<void> {
    this.source = 'photos';
    this.stopCamera();
    this.setMode('photos');
    if (!this.photos.length) this.photos = await (await import('./photos')).loadSamplePhotos();
    this.renderPhotoThumbs();
    this.selectPhoto(this.photoFace);
  }

  private renderPhotoThumbs(): void {
    const host = $('#photo-thumbs');
    host.replaceChildren(
      ...SCAN_STEPS.map((s) => {
        const p = this.photos.find((x) => x.face === s.face)!;
        const b = el('button', {
          class: `thumb${s.face === this.photoFace ? ' selected' : ''}`,
          type: 'button',
          'aria-label': `${s.title} face photo`,
        });
        const img = el('img', { src: p.url, alt: '' });
        b.append(img, el('span', {}, s.title));
        b.addEventListener('click', () => {
          this.selectPhoto(s.face);
        });
        return b;
      }),
    );
  }

  private selectPhoto(face: Face): void {
    this.photoFace = face;
    this.renderPhotoThumbs();
    this.drawPhoto();
  }

  private drawPhoto(): void {
    const p = this.photos.find((x) => x.face === this.photoFace);
    if (!p) return;
    const canvas = $<HTMLCanvasElement>('#photoview');
    drawPhotoEditor(canvas, p, () => {
      this.drawPhoto();
    });
  }

  private async uploadPhoto(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const { photoFromFile } = await import('./photos');
    const p = await photoFromFile(file, this.photoFace);
    this.photos = this.photos.map((x) => (x.face === p.face ? p : x));
    $('#photos-lead').textContent =
      'Using your photo for this face. Drag the corners onto the face, then read the colours.';
    this.renderPhotoThumbs();
    this.drawPhoto();
  }

  private readPhotos(): void {
    for (const p of this.photos) this.samples[p.face] = sampleFace(p.img, p.quad);
    this.resolveSamples();
    this.showReview();
  }

  /* ---------- solving ---------- */

  private async solve(): Promise<void> {
    if (validateFacelets(this.labels).length) return;
    const btn = $<HTMLButtonElement>('#btn-solve');
    btn.disabled = true;
    btn.textContent = 'Thinking…';
    // Let the button repaint before a possibly blocking solve (no worker in some frames).
    await new Promise((r) => setTimeout(r, 30));
    try {
      const sol = await this.solver.solve(this.labels, this.solver.inWorker ? 1000 : 600);
      this.coach = new Coach(this.labels, sol.moves);
      this.phase1Length = sol.phase1Length;
      $('#solve-summary').textContent = summarise(sol.moves, sol.phase1Length, sol.optimal);
      this.setMode('solve');
      this.renderMoveList();
      if (this.source === 'camera' && this.camera.running) this.runScanLoop();
      this.cube.setView('three-quarter');
      this.showCoachStep();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Solve it';
    }
  }

  private renderMoveList(): void {
    const c = this.coach!;
    $('#move-list').replaceChildren(
      ...c.moves.map((m, i) => {
        const li = el('li', { class: i < c.current ? 'done' : i === c.current ? 'current' : '' }, formatMove(m));
        if (i === this.phase1Length && i > 0) li.classList.add('phase2');
        return li;
      }),
    );
    this.root.querySelector('#move-list .current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private showCoachStep(): void {
    const c = this.coach!;
    const state = c.states[c.current]!;
    this.actual = state.slice();
    this.cube.setColours(this.coloursOf(state));
    const move = c.nextMove;
    this.cube.showMove(move);
    const live = this.source === 'camera' && this.camera.running;
    $('#hold-hint').textContent =
      `Hold the cube with the ${this.names[F]} centre facing ${live ? 'the camera' : 'you'} and the ${this.names[U]} centre on top.`;
    if (move) {
      $('#move-notation').textContent = formatMove(move);
      $('#move-words').textContent = live ? describeOnFace(move, F, this.mirrored) : moveInWords(move, this.names);
      $('#coach-status').textContent = live
        ? c.nextIsVisible
          ? 'Watching for the move…'
          : "This move doesn't change the face I can see, so press Done when you've made it."
        : `Move ${c.current + 1} of ${c.moves.length}.${matchMedia('(pointer: fine)').matches ? " Press Done, or make the move yourself with the keys (Shift for anticlockwise) and I'll check it with the virtual camera." : ''}`;
    } else {
      $('#move-notation').textContent = '✓';
      $('#move-words').textContent = 'Solved!';
      $('#coach-status').textContent = c.moves.length
        ? `That's all ${c.moves.length} moves. Well done.`
        : 'This cube is already solved.';
    }
    $<HTMLButtonElement>('#btn-next').disabled = !move;
    $<HTMLButtonElement>('#btn-prev').disabled = c.current === 0;
    $<HTMLButtonElement>('#btn-play').hidden = live;
    this.renderMoveList();
  }

  private onCoachEvent(ev: ReturnType<Coach['observe']>): void {
    if (ev.kind === 'advanced' || ev.kind === 'finished') this.showCoachStep();
    else if (ev.kind === 'ready' && this.coach?.nextIsVisible)
      $('#coach-status').textContent = 'Watching for the move…';
    else if (ev.kind === 'slip') $('#coach-status').textContent = describeSlip(ev.did, ev.undo);
    else if (ev.kind === 'wrong-face')
      $('#coach-status').textContent =
        `Turn the cube so the ${this.names[F]} centre faces the camera, with ${this.names[U]} on top.`;
  }

  private async step(delta: number): Promise<void> {
    const c = this.coach;
    if (!c || this.busy) return;
    if (delta > 0 && !c.done) {
      const m = c.nextMove!;
      this.busy = true;
      c.goTo(c.current + 1);
      this.cube.showMove(null);
      await this.cube.turn(m, this.coloursOf(c.states[c.current]!), 300);
      this.busy = false;
    } else if (delta < 0 && c.current > 0) c.goTo(c.current - 1);
    this.showCoachStep();
  }

  /**
   * The person makes a move themselves (keyboard, virtual cube). The virtual
   * camera then photographs the front and the coach checks it exactly as it
   * checks a real camera: same sampling, same colour reading, same rules.
   */
  private async ownMove(m: Move): Promise<void> {
    const c = this.coach;
    if (!c || this.busy) return;
    this.busy = true;
    this.actual = applyMoveToFacelets(this.actual, m);
    this.cube.showMove(null);
    await this.cube.turn(m, this.coloursOf(this.actual), 240);
    const { img, quad } = this.cube.photograph(256);
    // A virtual scan learned the rendered colours; otherwise read against the display colours.
    const palette = this.source === 'virtual' && this.palette.length ? this.palette : this.displayPalette();
    const reading = c.readFront(colourDistances(sampleFace(img, quad), palette, F));
    let ev: ReturnType<Coach['observe']> = { kind: 'waiting' };
    for (let i = 0; i < 6 && ev.kind === 'waiting'; i++) ev = c.observe(reading);
    this.busy = false;
    const status = $('#coach-status');
    if (ev.kind === 'advanced' || ev.kind === 'finished') {
      this.showCoachStep();
      status.textContent = `Seen it: ${formatMove(m)} was right.${c.done ? ' Solved!' : ''}`;
    } else if (sameState(this.actual, c.states[c.current + 1])) {
      // Right move, but it doesn't change the front, so no camera could see it.
      c.goTo(c.current + 1);
      this.showCoachStep();
      status.textContent = "Right move. The front face didn't change, so a camera couldn't have seen it.";
    } else if (ev.kind === 'slip') {
      this.cube.showMove(c.nextMove);
      status.textContent = describeSlip(ev.did, ev.undo);
    } else if (ev.kind === 'ready' || sameState(this.actual, c.states[c.current])) {
      this.cube.showMove(c.nextMove);
      status.textContent = 'Back on track.';
    } else {
      this.cube.showMove(c.nextMove);
      status.textContent = `That wasn't the next move. Turn ${formatMove({ face: m.face, quarters: (4 - m.quarters) as 1 | 2 | 3 })} to undo it.`;
    }
  }

  /** The colours the 3D cube shows, as RGB, for reading the virtual camera when no scan palette exists. */
  private displayPalette(): RGB[] {
    return this.names.map((n) => {
      const h = DISPLAY[n];
      return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const;
    });
  }

  private async togglePlay(): Promise<void> {
    if (this.playing) {
      this.stopPlaying();
      return;
    }
    this.playing = true;
    $('#btn-play').textContent = 'Pause';
    // Read through a method: the awaits below can change `playing`.
    while (this.isPlaying() && this.coach?.done === false) {
      await this.step(1);
      await new Promise((r) => setTimeout(r, 350));
    }
    this.stopPlaying();
  }

  private isPlaying(): boolean {
    return this.playing;
  }

  private stopPlaying(): void {
    this.playing = false;
    $('#btn-play').textContent = 'Play';
  }

  private async restartSolve(): Promise<void> {
    this.stopPlaying();
    await Promise.resolve();
    this.coach?.goTo(0);
    this.showCoachStep();
  }
}

const FACE_TITLES = ['Top', 'Right', 'Front', 'Bottom', 'Left', 'Back'] as const;

const sameState = (a: readonly Face[], b: readonly Face[] | undefined): boolean =>
  b !== undefined && a.every((x, i) => x === b[i]);

/** A small picture of a captured face, with the sampled area outlined. */
function thumbnail(img: Img, quad: Quad, title: string): HTMLElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(new ImageData(Uint8ClampedArray.from(img.data), img.width, img.height), 0, 0);
  ctx.strokeStyle = '#fff36b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  quad.forEach(([x, y], i) => {
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  const fig = el('figure', { class: 'thumb' });
  fig.append(c, el('figcaption', {}, title));
  return fig;
}

/** Draw a photo with draggable corner handles for its face quad. */
function drawPhotoEditor(canvas: HTMLCanvasElement, p: FacePhoto, redraw: () => void): void {
  const w = canvas.clientWidth || 400;
  const h = canvas.clientHeight || 400;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const k = Math.min(w / p.img.width, h / p.img.height);
  const ox = (w - p.img.width * k) / 2;
  const oy = (h - p.img.height * k) / 2;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(p.bitmap, ox, oy, p.img.width * k, p.img.height * k);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(k, k);
  drawOverlay(ctx, { guide: p.quad, dots: sampleFace(p.img, p.quad).map((c) => toHex(c.rgb)) }, k * dpr);
  ctx.restore();
  for (const [x, y] of p.quad) {
    ctx.fillStyle = '#fff36b';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + x * k, oy + y * k, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Dragging corners (installed once per canvas).
  const state = canvas as HTMLCanvasElement & { _photo?: FacePhoto; _redraw?: () => void; _wired?: boolean };
  state._photo = p;
  state._redraw = redraw;
  if (state._wired) return;
  state._wired = true;
  let drag = -1;
  const toImage = (e: PointerEvent): [number, number] => {
    const ph = state._photo!;
    const rect = canvas.getBoundingClientRect();
    const kk = Math.min(rect.width / ph.img.width, rect.height / ph.img.height);
    const oxx = (rect.width - ph.img.width * kk) / 2;
    const oyy = (rect.height - ph.img.height * kk) / 2;
    return [(e.clientX - rect.left - oxx) / kk, (e.clientY - rect.top - oyy) / kk];
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    const [x, y] = toImage(e);
    const q = state._photo!.quad;
    let best = -1;
    let bestD = 30;
    q.forEach(([qx, qy], i) => {
      const d = Math.hypot(qx - x, qy - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    drag = best;
    if (drag >= 0) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag < 0) return;
    const ph = state._photo!;
    const [x, y] = toImage(e);
    const q = ph.quad.slice() as [number, number][];
    q[drag] = [Math.max(0, Math.min(ph.img.width, x)), Math.max(0, Math.min(ph.img.height, y))];
    ph.quad = q as unknown as Quad;
    state._redraw!();
  });
  const end = (): void => {
    drag = -1;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}
