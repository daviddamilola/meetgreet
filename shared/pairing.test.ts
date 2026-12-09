import { describe, it, expect } from 'vitest';
import { buildSchedule } from './pairing';

function check(n: number) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const rounds = buildSchedule(ids, 'EV');
  const expectedRounds = n % 2 === 0 ? n - 1 : n;
  expect(rounds.length).toBe(expectedRounds);
  const met = new Map<string, Set<string>>();
  for (const round of rounds) {
    const seen = new Set<string>();
    for (const p of round.pairs ? (round as any).pairs : round) {
      expect(seen.has(p.a)).toBe(false); seen.add(p.a);
      if (p.b) { expect(seen.has(p.b)).toBe(false); seen.add(p.b);
        met.set(p.a, (met.get(p.a) ?? new Set()).add(p.b));
        met.set(p.b, (met.get(p.b) ?? new Set()).add(p.a)); }
    }
    expect(seen.size).toBe(n); // everyone appears each round (byes included)
  }
  for (const id of ids) expect(met.get(id)?.size ?? 0).toBe(n - 1);
}

describe('buildSchedule', () => {
  it('works for 25 (odd)', () => check(25));
  it('works for 24 (even)', () => check(24));
  it('works for 2 and 3', () => { check(2); check(3); });
  it('returns [] for <2', () => expect(buildSchedule(['a'], 'E')).toEqual([]));
});
