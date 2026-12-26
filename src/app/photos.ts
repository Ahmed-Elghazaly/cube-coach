import type { Face, FaceName } from '../cube/facelets';
import { FACES } from '../cube/facelets';
import { centredSquare, type Img, type Quad } from '../vision/sample';
import meta from '../assets/samples/photos.json';
import uUrl from '../assets/samples/U.jpg?inline';
import rUrl from '../assets/samples/R.jpg?inline';
import fUrl from '../assets/samples/F.jpg?inline';
import dUrl from '../assets/samples/D.jpg?inline';
import lUrl from '../assets/samples/L.jpg?inline';
import bUrl from '../assets/samples/B.jpg?inline';

/**
 * Photos for the photo reader: the six bundled real photos, or one the
 * person picks. The bundled images are inlined as data URLs, so reading their
 * pixels works even inside sandboxed frames, where images from the frame's
 * own server would count as cross-origin.
 */

export interface FacePhoto {
  face: Face;
  url: string;
  bitmap: CanvasImageSource;
  img: Img;
  quad: Quad;
}

const URLS: Record<FaceName, string> = { U: uUrl, R: rUrl, F: fUrl, D: dUrl, L: lUrl, B: bUrl };

interface Meta {
  truth: string;
  faces: Record<FaceName, { file: string; quad: number[][] }>;
}

export const SAMPLE_TRUTH = (meta as Meta).truth;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      reject(new Error('That image could not be opened.'));
    };
    img.src = url;
  });
}

function pixels(img: HTMLImageElement, maxSide = 800): { img: Img; bitmap: HTMLCanvasElement } {
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return { img: ctx.getImageData(0, 0, w, h), bitmap: c };
}

export async function loadSamplePhotos(): Promise<FacePhoto[]> {
  const m = meta as Meta;
  return Promise.all(
    FACES.map(async (name, f) => {
      const url = URLS[name];
      const { img, bitmap } = pixels(await loadImage(url));
      return { face: f as Face, url, bitmap, img, quad: m.faces[name].quad as unknown as Quad };
    }),
  );
}

export async function photoFromFile(file: File, face: Face): Promise<FacePhoto> {
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      resolve(typeof r.result === 'string' ? r.result : '');
    };
    r.onerror = () => {
      reject(new Error('That file could not be read.'));
    };
    r.readAsDataURL(file);
  });
  const { img, bitmap } = pixels(await loadImage(url));
  return { face, url, bitmap, img, quad: centredSquare(img.width, img.height, 0.6) };
}
