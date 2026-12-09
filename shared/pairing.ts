import type { Pair } from './types';

/**
 * Round-robin ("circle method") schedule: every participant meets every other exactly once.
 * For odd n a BYE is inserted; the person paired with BYE sits out (b === null).
 * Returns rounds[roundIndex] = Pair[] (rooms are filled in by caller).
 */
export function buildSchedule(ids: string[], eventCode: string): Pair[][] {
  if (ids.length < 2) return [];
  const players: (string | null)[] = [...ids];
  if (players.length % 2 === 1) players.push(null);
  const n = players.length;
  if (n < 2) return [];
  const rounds: Pair[][] = [];
  const fixed = players[0];
  let rotating = players.slice(1);
  for (let r = 0; r < n - 1; r++) {
    const row = [fixed, ...rotating];
    const pairs: Pair[] = [];
    for (let i = 0; i < n / 2; i++) {
      const x = row[i];
      const y = row[n - 1 - i];
      const a = x ?? y;        // if one is BYE, the real person is `a`
      const b = x === null || y === null ? null : y;
      if (a === null) continue;
      pairs.push({ a: a as string, b, room: `${eventCode}-r${r}-${i}` });
    }
    rounds.push(pairs);
    // rotate: last element moves to front
    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }
  return rounds;
}
