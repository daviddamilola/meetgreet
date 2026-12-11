import { describe, it, expect } from 'vitest';
import { buildGroupSchedule, coverage, roomSizes, roundsToMeetAll } from './grouping';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('buildGroupSchedule', () => {
  it('size 2, even count equals the exact round-robin', () => {
    const r = buildGroupSchedule(ids(6), 2, 99);
    expect(r.length).toBe(5);
    expect(coverage(ids(6), r)).toMatchObject({ met: 15, total: 15, repeats: 0 });
  });
  it('size 2, odd count: nobody sits out, the odd one joins a pair', () => {
    const r = buildGroupSchedule(ids(5), 2, 99);
    expect(r.length).toBe(5);
    for (const round of r) {
      expect(round.flat().sort()).toEqual(ids(5).sort());
      expect(round.map((g) => g.length).sort()).toEqual([2, 3]);
    }
    expect(coverage(ids(5), r).fraction).toBe(1);
    expect(buildGroupSchedule(ids(3), 2, 2)).toEqual([[['p0', 'p1', 'p2']], [['p0', 'p1', 'p2']]]);
  });
  it('roomSizes spreads the remainder, one extra per room', () => {
    expect(roomSizes(25, 4)).toEqual([5, 4, 4, 4, 4, 4]);
    expect(roomSizes(3, 2)).toEqual([3]);
    expect(roomSizes(9, 2)).toEqual([3, 2, 2, 2]);
    expect(roomSizes(7, 5)).toEqual([4, 3]); // two extras would be needed: use another room instead
    expect(roomSizes(24, 5, 5)).toEqual([5, 5, 5, 5, 4]); // never fewer rooms than the largest team
  });
  it('seats everyone each round in rooms of size or size + 1', () => {
    for (const [n, size] of [[25, 4], [24, 4], [13, 3], [25, 6], [9, 2], [10, 4]] as const) {
      const r = buildGroupSchedule(ids(n), size, 6);
      expect(r.length).toBe(6);
      for (const round of r) {
        expect(round.flat().sort()).toEqual(ids(n).sort());
        expect(round.length).toBe(Math.floor(n / size));
        for (const g of round) { expect(g.length).toBeLessThanOrEqual(size + 1); expect(g.length).toBeGreaterThanOrEqual(size); }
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
  it('history seeds the met counts so rescheduled rounds avoid repeats', () => {
    const played = [[['p0', 'p1'], ['p2', 'p3']]];
    for (let seed = 1; seed < 6; seed++) {
      const rest = buildGroupSchedule(ids(4), 2, 1, seed, undefined, played);
      expect(rest).toHaveLength(1);
      expect(rest[0].flat().sort()).toEqual(ids(4));
      expect(coverage(ids(4), [...played, ...rest]).repeats).toBe(0);
    }
    // a late joiner (p4) folded into a pairs schedule: everyone seated, no repeat of the played pair
    const more = buildGroupSchedule(ids(5), 2, 1, 1, undefined, played);
    expect(more[0].flat().sort()).toEqual(ids(5));
    expect(coverage(ids(5), [...played, ...more]).repeats).toBe(0);
  });
  it('is deterministic for a seed', () => {
    expect(buildGroupSchedule(ids(10), 3, 3, 7)).toEqual(buildGroupSchedule(ids(10), 3, 3, 7));
  });
});

describe('team constraints', () => {
  const teams = { A: 5, B: 5, C: 4, D: 5, E: 5 };
  const ids: string[] = []; const teamOf = new Map<string, string>();
  for (const [t, n] of Object.entries(teams)) for (let i = 0; i < n; i++) { const id = `${t}${i}`; ids.push(id); teamOf.set(id, t); }
  const tf = (id: string) => teamOf.get(id);
  it('5 teams, rooms of 5, 5 rounds: every cross-team pair once, no teammates together', () => {
    const r = buildGroupSchedule(ids, 5, 5, 1, tf);
    const c = coverage(ids, r, tf);
    expect(c.teammateClashes).toBe(0);
    expect(c.repeats).toBe(0);
    expect(c.fraction).toBe(1);
  });
  it('never seats teammates together when rooms are no bigger than the team count', () => {
    for (const size of [2, 3, 4]) expect(coverage(ids, buildGroupSchedule(ids, size, 6, 2, tf), tf).teammateClashes).toBe(0);
  });
});
