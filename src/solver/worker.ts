/// <reference lib="webworker" />
import { CubieCube } from '../cube/cubie';
import type { Face } from '../cube/facelets';
import { moveIndex } from '../cube/moves';
import { solve, warmUp } from './search';

/** Builds the tables once, then answers solve requests off the main thread. */

export type WorkerRequest =
  { id: number; kind: 'warm' } | { id: number; kind: 'solve'; facelets: Face[]; timeoutMs: number };
export type WorkerResponse =
  | { id: number; kind: 'ready'; ms: number }
  | { id: number; kind: 'solved'; moves: number[]; phase1Length: number; optimal: boolean; ms: number }
  | { id: number; kind: 'error'; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  try {
    if (req.kind === 'warm') {
      const t0 = performance.now();
      warmUp();
      scope.postMessage({ id: req.id, kind: 'ready', ms: performance.now() - t0 } satisfies WorkerResponse);
      return;
    }
    const sol = solve(CubieCube.fromFacelets(req.facelets), { timeoutMs: req.timeoutMs });
    scope.postMessage({
      id: req.id,
      kind: 'solved',
      moves: sol.moves.map(moveIndex),
      phase1Length: sol.phase1Length,
      optimal: sol.optimal,
      ms: sol.elapsedMs,
    } satisfies WorkerResponse);
  } catch (err) {
    scope.postMessage({ id: req.id, kind: 'error', message: String(err) } satisfies WorkerResponse);
  }
};
