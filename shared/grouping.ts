import { buildSchedule } from './pairing';

export type Group = string[]; // participant ids in one room; a group of 1 = that person stays in the main room

/** Lower bound on rounds for everyone to meet everyone with rooms of `size`. */
export function roundsToMeetAll(n: number, size: number): number {
  if (n < 2 || size < 2) return 0;
  return Math.ceil((n - 1) / (size - 1));
}

/** Fraction of all pairs that have shared a room at least once over the schedule. */
export function coverage(ids: string[], rounds: Group[][]): { met: number; total: number; fraction: number; repeats: number } {
  const seen = new Set<string>();
  let repeats = 0;
  for (const round of rounds) for (const g of round) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const k = g[i] < g[j] ? `${g[i]}|${g[j]}` : `${g[j]}|${g[i]}`;
    if (seen.has(k)) repeats++; else seen.add(k);
  }
  const total = (ids.length * (ids.length - 1)) / 2;
  return { met: seen.size, total, fraction: total ? seen.size / total : 0, repeats };
}

/** Small deterministic PRNG so previews are stable for the same inputs. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * Rooms of up to `size` people, `rounds` rounds, minimising repeated encounters.
 * size === 2 uses the exact round-robin (every pair once; odd counts give a breather = group of 1),
 * and `rounds` caps it. For size > 2 each round is a greedy partition improved by swap search.
 * Group sizes are as even as possible: n = 25, size 4 -> rooms of 4,4,4,4,3,3,3 (never over `size`).
 */
export function buildGroupSchedule(ids: string[], size: number, rounds: number, seed = 1): Group[][] {
  const n = ids.length;
  if (n < 2 || size < 2 || rounds < 1) return [];
  if (size === 2) {
    return buildSchedule(ids, 'g').slice(0, rounds).map((pairs) => pairs.map((p) => (p.b ? [p.a, p.b] : [p.a])));
  }
  const roomCount = Math.ceil(n / size);
  const sizes = Array.from({ length: roomCount }, (_, i) => Math.floor(n / roomCount) + (i < n % roomCount ? 1 : 0));
  const met = new Map<string, number>(); // "a|b" -> times met
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const cost = (g: Group) => { let c = 0; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) c += met.get(key(g[i], g[j])) ?? 0; return c; };
  const rand = rng(seed);
  const out: Group[][] = [];
  const totalCost = (gs: Group[]) => gs.reduce((c, g) => c + cost(g), 0);
  for (let r = 0; r < rounds; r++) {
    let groups: Group[] = [];
    let best = Infinity;
    for (let attempt = 0; attempt < 12; attempt++) {
      // start: shuffle, slice into rooms
      const order = [...ids];
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const cand: Group[] = []; let at = 0;
      for (const s of sizes) { cand.push(order.slice(at, at + s)); at += s; }
      // improve: swap members between two rooms while it lowers total repeat cost
      let improved = true, passes = 0;
      while (improved && passes++ < 50) {
        improved = false;
        for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
          for (let i = 0; i < cand[a].length; i++) for (let j = 0; j < cand[b].length; j++) {
            const before = cost(cand[a]) + cost(cand[b]);
            [cand[a][i], cand[b][j]] = [cand[b][j], cand[a][i]];
            const after = cost(cand[a]) + cost(cand[b]);
            if (after < before) improved = true; else [cand[a][i], cand[b][j]] = [cand[b][j], cand[a][i]];
          }
        }
      }
      const c = totalCost(cand);
      if (c < best) { best = c; groups = cand; }
      if (best === 0) break;
    }
    for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const k = key(g[i], g[j]); met.set(k, (met.get(k) ?? 0) + 1); }
    out.push(groups.map((g) => [...g].sort()));
  }
  return out;
}
