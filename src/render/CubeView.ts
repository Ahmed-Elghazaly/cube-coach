import * as THREE from 'three';
import { arrowOnFace, faceAxes, type FaceArrow } from '../cube/arrows';
import { opposite, type Face } from '../cube/facelets';
import { NORMALS, stickerAt, stickerPosition, type Vec3 } from '../cube/geometry';
import type { Move } from '../cube/moves';
import type { Img, Quad } from '../vision/sample';

/**
 * The 3D cube: 27 cubies with rounded stickers, animated layer turns, whole
 * cube rotations for the scanning poses, arrows for the next move, and a
 * fixed "virtual camera" that photographs a face for the demo scan.
 *
 * Stickers stay attached to their cubies only during an animation. Afterwards
 * the cubies snap back home and the stickers are recoloured from the new
 * state, so the model can never drift from the facelet state it shows.
 */

const STICKER = 0.84;
const GAP = 0.04;
const UNKNOWN = '#3a3f4b';

interface Sticker {
  index: number;
  mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>;
}

function roundedSquare(size: number, radius: number): THREE.Shape {
  const s = size / 2;
  const r = radius;
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);
  return shape;
}

const v3 = (v: Vec3): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]);

export interface CubeViewOptions {
  /** Let the person drag to look around the cube (default true). */
  orbit?: boolean;
  /** Draw arrows on the faces next to the turning one too (default true). */
  sideArrows?: boolean;
}

export class CubeView {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  /** Orbit rotation (from the person dragging). */
  private readonly view = new THREE.Group();
  /** Whole-cube pose (for scanning poses). */
  private readonly pose = new THREE.Group();
  private readonly cubies: THREE.Group[] = [];
  private readonly stickers: Sticker[] = [];
  private readonly arrows = new THREE.Group();
  private colours: string[] = Array<string>(54).fill(UNKNOWN);
  private animating: Promise<void> = Promise.resolve();
  private raf = 0;
  private dirty = true;
  private yaw = -0.6;
  private pitch = 0.5;
  private readonly lights: { key: THREE.DirectionalLight; fill: THREE.HemisphereLight };
  private readonly resizeObserver: ResizeObserver | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly options: CubeViewOptions = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera.position.set(0, 0, 13);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.view);
    this.view.add(this.pose);
    this.pose.add(this.arrows);

    const fill = new THREE.HemisphereLight(0xffffff, 0x9aa4b8, 2.0);
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(2, 4, 10);
    this.scene.add(fill, key);
    this.lights = { key, fill };

    const body = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.6, metalness: 0.05 });
    const box = new THREE.BoxGeometry(1 - GAP, 1 - GAP, 1 - GAP);
    const stickerGeom = new THREE.ShapeGeometry(roundedSquare(STICKER, 0.12), 6);
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const g = new THREE.Group();
          g.position.set(x, y, z);
          g.userData.home = new THREE.Vector3(x, y, z);
          g.add(new THREE.Mesh(box, body));
          this.pose.add(g);
          this.cubies.push(g);
          for (let f = 0 as Face; f < 6; f = (f + 1) as Face) {
            const n = NORMALS[f]!;
            const p: Vec3 = [x, y, z];
            if (p[0] * n[0] + p[1] * n[1] + p[2] * n[2] !== 1) continue;
            const { r, c } = stickerAt(f, p);
            const mat = new THREE.MeshStandardMaterial({ color: UNKNOWN, roughness: 0.5, metalness: 0 });
            const mesh = new THREE.Mesh(stickerGeom, mat);
            mesh.position.copy(v3(n).multiplyScalar(0.5 - GAP / 2 + 0.003));
            mesh.lookAt(mesh.position.clone().add(v3(n)));
            // Align the shape's own axes with the face's picture axes (not needed for squares, but keeps UVs sane).
            g.add(mesh);
            this.stickers.push({ index: f * 9 + r * 3 + c, mesh });
          }
        }
    this.applyOrbit();
    if (options.orbit !== false) this.enableOrbit();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this.resizeObserver.observe(canvas);
    }
    this.resize();
    const loop = (): void => {
      this.raf = requestAnimationFrame(loop);
      if (this.dirty) {
        this.dirty = false;
        this.renderer.render(this.scene, this.camera);
      }
    };
    loop();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.renderer.dispose();
  }

  private resize(): void {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the whole cube in view whatever the shape of the canvas.
    const fit = Math.max(1, (h / w) * 1.0);
    this.camera.position.set(0, 0, 13 * fit);
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private applyOrbit(): void {
    this.view.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    this.dirty = true;
  }

  /** Look straight at the front face (as the virtual camera does) or from the usual three-quarter view. */
  setView(kind: 'three-quarter' | 'front'): void {
    if (kind === 'front') {
      this.yaw = 0;
      this.pitch = 0;
    } else {
      this.yaw = -0.6;
      this.pitch = 0.5;
    }
    this.applyOrbit();
  }

  private enableOrbit(): void {
    let last: { x: number; y: number } | null = null;
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (e) => {
      last = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.yaw += (e.clientX - last.x) * 0.01;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + (e.clientY - last.y) * 0.01));
      last = { x: e.clientX, y: e.clientY };
      this.applyOrbit();
    });
    const end = (): void => {
      last = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  /** Show colours (CSS colours, one per facelet). */
  setColours(colours: readonly string[]): void {
    this.colours = colours.slice();
    for (const s of this.stickers) s.mesh.material.color.set(this.colours[s.index] ?? UNKNOWN);
    this.dirty = true;
  }

  /** Outline-free emphasis: dim every sticker not listed. */
  highlight(indices: readonly number[] | null): void {
    const set = indices ? new Set(indices) : null;
    for (const s of this.stickers) s.mesh.material.emissive.set(set && set.has(s.index) ? 0x333333 : 0x000000);
    this.dirty = true;
  }

  /** Animate one move, then show `after` (the colours once the move is done). */
  turn(move: Move, after: readonly string[], ms = 320): Promise<void> {
    this.animating = this.animating.then(
      () =>
        new Promise<void>((resolve) => {
          const n = v3(NORMALS[move.face]!);
          const layer = this.cubies.filter((c) => c.position.dot(n) > 0.5);
          const pivot = new THREE.Group();
          this.pose.add(pivot);
          for (const c of layer) pivot.attach(c);
          // Clockwise as seen from outside = negative rotation about the outward normal.
          const angle = -(Math.PI / 2) * (move.quarters === 3 ? -1 : move.quarters);
          const start = performance.now();
          const duration = ms * (move.quarters === 2 ? 1.4 : 1);
          const step = (): void => {
            const t = Math.min(1, (performance.now() - start) / Math.max(1, duration));
            const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
            pivot.quaternion.setFromAxisAngle(n, angle * e);
            this.dirty = true;
            if (t < 1) requestAnimationFrame(step);
            else {
              for (const c of layer) {
                this.pose.attach(c);
                c.position.copy(c.userData.home as THREE.Vector3);
                c.quaternion.identity();
              }
              this.pose.remove(pivot);
              this.setColours(after);
              resolve();
            }
          };
          if (ms <= 0) {
            pivot.quaternion.setFromAxisAngle(n, angle);
            requestAnimationFrame(step);
          } else requestAnimationFrame(step);
        }),
    );
    return this.animating;
  }

  /** Rotate the whole cube to a scanning pose (axis, quarter turns), animated. */
  setPose(axis: 'x' | 'y', quarters: number, ms = 600): Promise<void> {
    const target = new THREE.Quaternion().setFromAxisAngle(
      axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0),
      (Math.PI / 2) * quarters,
    );
    const from = this.pose.quaternion.clone();
    this.animating = this.animating.then(
      () =>
        new Promise<void>((resolve) => {
          const start = performance.now();
          const step = (): void => {
            const t = ms <= 0 ? 1 : Math.min(1, (performance.now() - start) / ms);
            const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
            this.pose.quaternion.slerpQuaternions(from, target, e);
            this.dirty = true;
            if (t < 1) requestAnimationFrame(step);
            else resolve();
          };
          step();
        }),
    );
    return this.animating;
  }

  /** Show the arrows for a move (or none). */
  showMove(move: Move | null): void {
    this.arrows.clear();
    if (move) {
      for (let f = 0 as Face; f < 6; f = (f + 1) as Face) {
        if (f === opposite(move.face)) continue;
        if (f !== move.face && this.options.sideArrows === false) continue;
        this.arrows.add(arrowMesh(f, arrowOnFace(move, f)));
      }
    }
    this.dirty = true;
  }

  /** Set the light for the next virtual photo: overall level and colour temperature tint. */
  setLighting(level: number, warmth: number, keyDirection: Vec3 = [2, 4, 10]): void {
    const tint = new THREE.Color(1 + 0.25 * warmth, 1, 1 - 0.25 * warmth);
    this.lights.key.color.copy(tint);
    this.lights.fill.color.copy(tint);
    this.lights.key.intensity = 1.6 * level;
    this.lights.fill.intensity = 2.0 * level;
    this.lights.key.position.set(...keyDirection);
    this.dirty = true;
  }

  /**
   * Photograph the face toward the camera, straight on, as the virtual
   * camera of the demo scan. Returns the pixels and where the face's corners
   * are in them.
   */
  photograph(size = 320): { img: Img; quad: Quad } {
    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
    cam.position.set(0, 0, 14);
    cam.lookAt(0, 0, 0);
    const saved = this.view.quaternion.clone();
    this.view.quaternion.identity();
    this.arrows.visible = false;
    this.scene.updateMatrixWorld(true);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, cam);
    const buf = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, size, size, buf);
    this.renderer.setRenderTarget(null);
    target.dispose();
    this.view.quaternion.copy(saved);
    this.arrows.visible = true;
    this.dirty = true;
    // WebGL rows run bottom-up; flip them.
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++)
      data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    const project = (x: number, y: number): [number, number] => {
      const v = new THREE.Vector3(x, y, 1.5).project(cam);
      return [((v.x + 1) / 2) * size, ((1 - v.y) / 2) * size];
    };
    return {
      img: { width: size, height: size, data },
      quad: [project(-1.5, 1.5), project(1.5, 1.5), project(1.5, -1.5), project(-1.5, -1.5)],
    };
  }

  /** Current canvas as a PNG data URL (for screenshots and tests). */
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }
}

const ARROW_COLOUR = 0xfff36b;

/** A 3D arrow lying on face f, from its picture-space description. */
function arrowMesh(f: Face, a: FaceArrow): THREE.Object3D {
  const n = v3(NORMALS[f]!);
  const { right, down } = faceAxes(f);
  const centre = v3(stickerPosition(f, 1, 1)).add(n.clone().multiplyScalar(0.53));
  const to3 = (x: number, y: number): THREE.Vector3 =>
    centre
      .clone()
      .add(v3(right).multiplyScalar(x - 1.5))
      .add(v3(down).multiplyScalar(y - 1.5));
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: ARROW_COLOUR, transparent: true, opacity: 0.95, depthTest: true });
  let points: THREE.Vector3[];
  if (a.kind === 'arc') {
    const sweep = (a.half ? 1.6 : 1.1) * Math.PI;
    const start = -Math.PI / 2 - sweep / 2;
    points = [];
    for (let i = 0; i <= 40; i++) {
      const t = start + (sweep * i) / 40;
      // Picture space: x right, y down; clockwise on screen means increasing angle here.
      const ang = a.clockwise ? t : -t;
      points.push(to3(1.5 + 1.05 * Math.cos(ang), 1.5 + 1.05 * Math.sin(ang)));
    }
  } else {
    points = [to3(a.from[0], a.from[1]), to3(a.to[0], a.to[1])];
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.07, 8, false), mat);
  group.add(tube);
  const end = points[points.length - 1]!;
  const dir = end
    .clone()
    .sub(points[points.length - 2]!)
    .normalize();
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 16), mat);
  head.position.copy(end);
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  group.add(head);
  if (a.kind === 'strip' ? a.half : a.half) {
    const head2 = head.clone();
    head2.position.copy(end.clone().sub(dir.clone().multiplyScalar(0.38)));
    group.add(head2);
  }
  return group;
}
