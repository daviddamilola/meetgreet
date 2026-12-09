import { buildSchedule } from './pairing';

export type Group = string[]; // participant ids in one room; a group of 1 = that person stays in the main room

/** Lower bound on rounds for everyone to meet everyone with rooms of `size`. */
export function roundsToMeetAll(n: number, size: number): number {
  if (n < 2 || size < 2) return 0;
  return Math.ceil((n - 1) / (size - 1));
}

/** Fraction of all pairs that have shared a room at least once over the schedule. */
export type TeamOf = (id: string) => string | undefined;

/**
 * Fraction of all ELIGIBLE pairs that have shared a room at least once. With `team`, pairs on the
 * same team are not eligible and count as `teammateClashes` if they ever share a room.
 */
export function coverage(ids: string[], rounds: Group[][], team?: TeamOf): { met: number; total: number; fraction: number; repeats: number; teammateClashes: number } {
  const seen = new Set<string>();
  let repeats = 0, teammateClashes = 0;
  const same = (a: string, b: string) => !!team && team(a) !== undefined && team(a) === team(b);
  for (const round of rounds) for (const g of round) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    if (same(g[i], g[j])) { teammateClashes++; continue; }
    const k = g[i] < g[j] ? `${g[i]}|${g[j]}` : `${g[j]}|${g[i]}`;
    if (seen.has(k)) repeats++; else seen.add(k);
  }
  let total = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (!same(ids[i], ids[j])) total++;
  return { met: seen.size, total, fraction: total ? seen.size / total : 0, repeats, teammateClashes };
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
export function buildGroupSchedule(ids: string[], size: number, rounds: number, seed = 1, team?: TeamOf): Group[][] {
  const n = ids.length;
  if (n < 2 || size < 2 || rounds < 1) return [];
  if (size === 2 && !team) {
    return buildSchedule(ids, 'g').slice(0, rounds).map((pairs) => pairs.map((p) => (p.b ? [p.a, p.b] : [p.a])));
  }
  const roomCount = Math.ceil(n / size);
  const sizes = Array.from({ length: roomCount }, (_, i) => Math.floor(n / roomCount) + (i < n % roomCount ? 1 : 0));
  const met = new Map<string, number>(); // "a|b" -> times met
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const CLASH = 1000; // teammates in one room cost far more than any repeat
  const same = (a: string, b: string) => !!team && team(a) !== undefined && team(a) === team(b);
  const cost = (g: Group) => { let c = 0; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) c += same(g[i], g[j]) ? CLASH : (met.get(key(g[i], g[j])) ?? 0); return c; };
  // With teams, a structured start: deal members of each team across rooms with a per-round shift
  // (for prime room counts and one-per-team rooms this is already a perfect design).
  const byTeam = new Map<string, string[]>();
  if (team) for (const id of ids) { const t = team(id) ?? `_${id}`; byTeam.set(t, [...(byTeam.get(t) ?? []), id]); }
  const teamList = [...byTeam.values()];
  const rand = rng(seed);
  const out: Group[][] = [];
  const totalCost = (gs: Group[]) => gs.reduce((c, g) => c + cost(g), 0);
  for (let r = 0; r < rounds; r++) {
    let groups: Group[] = [];
    let best = Infinity;
    for (let attempt = 0; attempt < 12; attempt++) {
      // start: shuffle, slice into rooms
      let cand: Group[] = [];
      if (team && attempt === 0) {
        const rooms: Group[] = sizes.map(() => []);
        teamList.forEach((members, t) => members.forEach((id, i) => {
          // place into the first room with space, starting at a shifted index
          let k = (i + r * t) % roomCount;
          for (let tries = 0; tries < roomCount && rooms[k].length >= size; tries++) k = (k + 1) % roomCount;
          rooms[k].push(id);
        }));
        cand = rooms;
      } else {
        const order = [...ids];
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        let at = 0;
        for (const s of sizes) { cand.push(order.slice(at, at + s)); at += s; }
      }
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
