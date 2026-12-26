import { CubieCube } from '../cube/cubie';
import type { Face } from '../cube/facelets';
import { moveFromIndex, type Move } from '../cube/moves';
import type { WorkerRequest, WorkerResponse } from './worker';

/**
 * The page's side of the solver. It runs in a Web Worker so building the
 * tables and searching never freeze the page; where workers aren't allowed
 * (some sandboxed frames), it falls back to solving on the page itself.
 */

export interface SolveResult {
  moves: Move[];
  phase1Length: number;
  optimal: boolean;
  ms: number;
}

export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, (r: WorkerResponse) => void>();
  readonly ready: Promise<void>;

  constructor() {
    try {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const cb = this.pending.get(e.data.id);
        this.pending.delete(e.data.id);
        cb?.(e.data);
      };
      this.worker.onerror = () => {
        this.fallBack();
      };
    } catch {
      this.worker = null;
    }
    this.ready = this.worker
      ? Promise.race([
          this.request({ id: 0, kind: 'warm' }).then(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 15_000)),
        ])
      : Promise.resolve();
  }

  /** Whether the solver runs in a worker (false means on the page). */
  get inWorker(): boolean {
    return this.worker !== null;
  }

  private fallBack(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const [id, cb] of this.pending) cb({ id, kind: 'error', message: 'worker-failed' });
    this.pending.clear();
  }

  private request(req: WorkerRequest): Promise<WorkerResponse> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.worker!.postMessage({ ...req, id });
    });
  }

  async solve(facelets: readonly Face[], timeoutMs = 1000): Promise<SolveResult> {
    if (this.worker) {
      const r = await this.request({ id: 0, kind: 'solve', facelets: facelets.slice(), timeoutMs });
      if (r.kind === 'solved')
        return { moves: r.moves.map(moveFromIndex), phase1Length: r.phase1Length, optimal: r.optimal, ms: r.ms };
      if (r.kind === 'error' && r.message !== 'worker-failed') throw new Error(r.message);
    }
    // On the page: load the solver only now, so the start page stays light.
    const { solve } = await import('./search');
    const s = solve(CubieCube.fromFacelets(facelets), { timeoutMs });
    return { moves: s.moves, phase1Length: s.phase1Length, optimal: s.optimal, ms: s.elapsedMs };
  }
}
