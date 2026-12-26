/** Preferences kept in this browser, checked field by field so stale storage can't break start-up. */

export interface Settings {
  facing: 'user' | 'environment';
  /** null = decide from the camera (mirror a camera that faces you). */
  mirror: boolean | null;
}

const KEY = 'facelet.settings.v1';

export const DEFAULT_SETTINGS: Settings = { facing: 'user', mirror: null };

export function parseSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (r.facing === 'user' || r.facing === 'environment') s.facing = r.facing;
    if (typeof r.mirror === 'boolean' || r.mirror === null) s.mirror = r.mirror;
  }
  return s;
}

export function loadSettings(): Settings {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage may be unavailable (private mode, sandboxed frames) */
  }
}
