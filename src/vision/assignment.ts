/**
 * Assignment problems: give each row exactly one column, each column at most
 * one row, at minimum total cost.
 *
 * `hungarian` is the O(n³) shortest-augmenting-path algorithm (Jonker–Volgenant
 * style potentials). `kBestAssignments` is Murty's algorithm: it lists the
 * cheapest assignments in increasing order of cost by splitting the solution
 * space around each answer.
 */

export interface Assignment {
  /** cols[row] = column given to that row. */
  cols: number[];
  cost: number;
}

/** Square cost matrix, row-major, `n × n`. Use `Infinity` for forbidden pairs. */
export function hungarian(cost: ArrayLike<number>, n: number): Assignment | null {
  const INF = Number.POSITIVE_INFINITY;
  // 1-based arrays, as in the classic formulation.
  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1); // p[col] = row matched to col
  const way = new Int32Array(n + 1);
  const minv = new Float64Array(n + 1);
  const used = new Uint8Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(INF);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0]!;
      let delta = INF;
      let j1 = -1;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const c = cost[(i0 - 1) * n + (j - 1)]!;
        const cur = c === INF ? INF : c - u[i0]! - v[j]!;
        if (cur < minv[j]!) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j]! < delta) {
          delta = minv[j]!;
          j1 = j;
        }
      }
      if (j1 < 0 || delta === INF) return null; // no feasible assignment
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]!] = u[p[j]!]! + delta;
          v[j] = v[j]! - delta;
        } else minv[j] = minv[j]! - delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0 !== 0);
  }
  const cols = new Array<number>(n);
  for (let j = 1; j <= n; j++) cols[p[j]! - 1] = j - 1;
  let total = 0;
  for (let i = 0; i < n; i++) total += cost[i * n + cols[i]!]!;
  return { cols, cost: total };
}

/**
 * The `k` cheapest assignments, cheapest first (Murty, 1968). Stops early if
 * `keepGoing` returns false for the assignment just produced.
 */
export function kBestAssignments(
  cost: ArrayLike<number>,
  n: number,
  k: number,
  keepGoing: (a: Assignment) => boolean = () => true,
): Assignment[] {
  interface Node {
    cost: Float64Array;
    /** Rows whose column is fixed in this subproblem. */
    fixed: number[];
    sol: Assignment;
  }
  const base = Float64Array.from(cost);
  const first = hungarian(base, n);
  if (!first) return [];
  const heap: Node[] = [{ cost: base, fixed: [], sol: first }];
  const out: Assignment[] = [];
  while (heap.length > 0 && out.length < k) {
    // Small n and k: a linear scan for the cheapest node is fine.
    let bi = 0;
    for (let i = 1; i < heap.length; i++) if (heap[i]!.sol.cost < heap[bi]!.sol.cost) bi = i;
    const node = heap.splice(bi, 1)[0]!;
    out.push(node.sol);
    if (!keepGoing(node.sol)) break;
    // Partition: for each free row in turn, forbid its current column, and fix all earlier free rows.
    const free = Array.from({ length: n }, (_, i) => i).filter((i) => !node.fixed.includes(i));
    const c = Float64Array.from(node.cost);
    const fixed = node.fixed.slice();
    for (const row of free) {
      const sub = Float64Array.from(c);
      sub[row * n + node.sol.cols[row]!] = Number.POSITIVE_INFINITY;
      const sol = hungarian(sub, n);
      if (sol && Number.isFinite(sol.cost)) heap.push({ cost: sub, fixed: fixed.slice(), sol });
      // Fix this row to its current column for the next subproblems.
      const col = node.sol.cols[row]!;
      for (let j = 0; j < n; j++) if (j !== col) c[row * n + j] = Number.POSITIVE_INFINITY;
      for (let i = 0; i < n; i++) if (i !== row) c[i * n + col] = Number.POSITIVE_INFINITY;
      fixed.push(row);
    }
  }
  return out;
}
