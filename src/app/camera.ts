import type { Img } from '../vision/sample';

/**
 * The camera: start it, grab frames as pixels, and explain failures in plain words.
 *
 * Frames are drawn into a small offscreen canvas and read back on this
 * device; nothing is recorded or sent anywhere.
 */

export type CameraProblem = 'unsupported' | 'insecure' | 'blocked-by-page' | 'denied' | 'no-camera' | 'busy' | 'other';

export const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  unsupported: "This browser can't use a camera here. You can still try the virtual cube or the sample photos.",
  insecure: 'Browsers only allow the camera on https:// pages or on localhost.',
  'blocked-by-page':
    "This page is shown inside a frame that doesn't allow the camera. Open it on its own page to use your camera, or try the virtual cube.",
  denied: 'Camera access was turned down. You can allow it in your browser’s site settings and try again.',
  'no-camera': 'No camera was found.',
  busy: 'The camera is in use by another app. Close that app and try again.',
  other: "The camera didn't start.",
};

/** Can this page ask for the camera at all? (Checked before showing the button.) */
export function cameraAvailability(): CameraProblem | null {
  const media = (navigator as Partial<Navigator>).mediaDevices as Partial<MediaDevices> | undefined;
  if (typeof media?.getUserMedia !== 'function') return window.isSecureContext ? 'unsupported' : 'insecure';
  const policy = (document as Document & { permissionsPolicy?: { allowsFeature(f: string): boolean } })
    .permissionsPolicy;
  const legacy = (document as Document & { featurePolicy?: { allowsFeature(f: string): boolean } }).featurePolicy;
  const p = policy ?? legacy;
  if (p && !p.allowsFeature('camera')) return 'blocked-by-page';
  return null;
}

export function classifyCameraError(err: unknown): CameraProblem {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-camera';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'busy';
  if (name === 'SecurityError') return 'blocked-by-page';
  return 'other';
}

export class Camera {
  readonly video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private readonly grab = document.createElement('canvas');
  private readonly grabCtx: CanvasRenderingContext2D;
  /** True when the camera faces the person (so the preview should look like a mirror). */
  facingUser = true;

  constructor() {
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.grabCtx = this.grab.getContext('2d', { willReadFrequently: true })!;
  }

  get running(): boolean {
    return this.stream !== null;
  }

  async start(facing: 'user' | 'environment' = 'user'): Promise<void> {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const track = this.stream.getVideoTracks()[0];
    const settings = track?.getSettings();
    this.facingUser = settings?.facingMode ? settings.facingMode !== 'environment' : facing === 'user';
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  stop(): void {
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.video.srcObject = null;
  }

  /**
   * Try to hold the camera's exposure and white balance where they are, so
   * every face is lit the same way. Not every camera or browser supports it;
   * the colour reader corrects per-face light anyway.
   */
  async lockLight(): Promise<boolean> {
    const track = this.stream?.getVideoTracks()[0];
    if (!track?.getCapabilities) return false;
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      exposureMode?: string[];
      whiteBalanceMode?: string[];
    };
    const advanced: Record<string, string>[] = [];
    if (caps.exposureMode?.includes('manual')) advanced.push({ exposureMode: 'manual' });
    if (caps.whiteBalanceMode?.includes('manual')) advanced.push({ whiteBalanceMode: 'manual' });
    if (!advanced.length) return false;
    try {
      await track.applyConstraints({ advanced });
      return true;
    } catch {
      return false;
    }
  }

  async unlockLight(): Promise<void> {
    const track = this.stream?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ exposureMode: 'continuous', whiteBalanceMode: 'continuous' }],
      } as unknown as MediaTrackConstraints);
    } catch {
      /* not supported: nothing to undo */
    }
  }

  /** The current frame, scaled so its shorter side is `short` pixels. */
  frame(short = 360): Img | null {
    const w = this.video.videoWidth;
    const h = this.video.videoHeight;
    if (!w || !h) return null;
    const k = short / Math.min(w, h);
    const gw = Math.round(w * k);
    const gh = Math.round(h * k);
    if (this.grab.width !== gw || this.grab.height !== gh) {
      this.grab.width = gw;
      this.grab.height = gh;
    }
    this.grabCtx.drawImage(this.video, 0, 0, gw, gh);
    return this.grabCtx.getImageData(0, 0, gw, gh);
  }
}
