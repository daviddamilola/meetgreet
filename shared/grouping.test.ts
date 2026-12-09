import { describe, it, expect } from 'vitest';
import { buildGroupSchedule, coverage, roundsToMeetAll } from './grouping';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('buildGroupSchedule', () => {
  it('size 2 equals the exact round-robin', () => {
    const r = buildGroupSchedule(ids(5), 2, 99);
    expect(r.length).toBe(5);
    expect(coverage(ids(5), r)).toMatchObject({ met: 10, total: 10, repeats: 0 });
  });
  it('never exceeds the room size and seats everyone each round', () => {
    for (const [n, size] of [[25, 4], [24, 4], [13, 3], [25, 6], [7, 5]] as const) {
      const r = buildGroupSchedule(ids(n), size, 6);
      expect(r.length).toBe(6);
      for (const round of r) {
        expect(round.flat().sort()).toEqual(ids(n).sort());
        for (const g of round) { expect(g.length).toBeLessThanOrEqual(size); expect(g.length).toBeGreaterThanOrEqual(2); }
      }
    }
  });
  it('25 people in rooms of 4 reach high coverage near the lower bound', () => {
    const n = 25, size = 4, rounds = roundsToMeetAll(n, size); // 8
    const r = buildGroupSchedule(ids(n), size, rounds);
    const c = coverage(ids(n), r);
    expect(c.fraction).toBeGreaterThan(0.8);
    const more = coverage(ids(n), buildGroupSchedule(ids(n), size, rounds + 4));
    expect(more.fraction).toBeGreaterThan(0.97);
  });
  it('is deterministic for a seed', () => {
    expect(buildGroupSchedule(ids(10), 3, 3, 7)).toEqual(buildGroupSchedule(ids(10), 3, 3, 7));
  });
});
