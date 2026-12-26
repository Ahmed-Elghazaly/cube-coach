import './styles.css';
import { App } from './app/App';

/** True when the browser can create a WebGL context, which the 3D cube needs. */
function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function showNoWebGl(): void {
  const note = document.createElement('div');
  note.className = 'no-webgl';
  note.setAttribute('role', 'alert');
  note.innerHTML =
    '<strong>This browser has 3D graphics turned off.</strong>' +
    '<span>Facelet draws the cube with WebGL. Turn on hardware acceleration in your browser settings, ' +
    'or open this page in another browser.</span>';
  document.body.prepend(note);
}

if (hasWebGl()) {
  new App().start();
} else {
  showNoWebGl();
}
