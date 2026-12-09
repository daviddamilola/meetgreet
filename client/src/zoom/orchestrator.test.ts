import { describe, it, expect, afterEach } from 'vitest';
import { FakeZoomAdapter } from './adapter';
import { Orchestrator, type OrchestratorState, type Settings } from './orchestrator';

const settings = (o: Partial<Settings> = {}): Settings => ({ minutes: 2, seatChangeSeconds: 15, strategy: 'return', roomSize: 2, rounds: 99, ...o });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 20000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(5); }
}

let orch: Orchestrator | null = null;
let fake: FakeZoomAdapter | null = null;
afterEach(() => { orch?.dispose(); fake?.dispose(); orch = null; fake = null; });

async function setup(speed: number, n: number, s: Settings) {
  fake = new FakeZoomAdapter(speed);
  const all = (await fake.getParticipants()).filter((p) => p.role === 'attendee').slice(0, n);
  const phases: string[] = []; const rounds: number[] = [];
  let state!: OrchestratorState;
  orch = new Orchestrator(fake, s, all, (st) => { state = st; if (phases[phases.length - 1] !== st.phase) phases.push(st.phase); if (st.phase === 'running' && rounds[rounds.length - 1] !== st.roundIndex) rounds.push(st.roundIndex); }, { speed });
  return { fake, all, phases, rounds, get state() { return state; } };
}

describe('Orchestrator (return strategy)', () => {
  it('5 participants: 5 rounds, every pair exactly once, one breather per round', async () => {
    const t = await setup(1000, 5, settings());
    orch!.start();
    await until(() => t.state?.phase === 'finished');
    expect(t.state.totalRounds).toBe(5);
    expect(t.fake.history).toHaveLength(5);
    const seen = new Map<string, number>(); const breathers = new Set<string>();
    for (const h of t.fake.history) {
      const inRooms = h.rooms.flat();
      expect(h.rooms.filter((r) => r.length).every((r) => r.length === 2)).toBe(true);
      expect(inRooms).toHaveLength(4);
      const b = t.all.map((p) => p.screenName).filter((n) => !inRooms.includes(n));
      expect(b).toHaveLength(1);
      breathers.add(b[0]);
      for (const r of h.rooms) if (r.length === 2) { const k = [...r].sort().join('|'); seen.set(k, (seen.get(k) ?? 0) + 1); }
    }
    expect(seen.size).toBe(10);
    expect([...seen.values()].every((v) => v === 1)).toBe(true);
    expect(breathers.size).toBe(5);
    for (const p of ['opening', 'running', 'closing', 'waitingReturn', 'finished']) expect(t.phases).toContain(p);
    expect(t.rounds).toEqual([0, 1, 2, 3, 4]);
    expect(t.fake.isOpen).toBe(false);
  });

  it('rotateNow skips the rest of the round', async () => {
    const t = await setup(50, 4, settings({ minutes: 5 })); // 6 s per round at speed 50
    orch!.start();
    await until(() => t.state?.phase === 'running');
    const t0 = Date.now();
    orch!.rotateNow();
    await until(() => t.state.roundIndex === 1 && t.state.phase === 'running');
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(t.fake.history).toHaveLength(2);
  });

  it('pause freezes the round, resume continues', async () => {
    const t = await setup(100, 4, settings()); // 1.2 s per round
    orch!.start();
    await until(() => t.state?.phase === 'running');
    orch!.pause();
    expect(t.state.phase).toBe('paused');
    expect(t.state.pausedRemainingMs).toBeGreaterThan(0);
    await wait(1800);
    expect(t.state.phase).toBe('paused');
    expect(t.state.roundIndex).toBe(0);
    expect(t.fake.isOpen).toBe(true);
    orch!.resume();
    expect(t.state.phase).toBe('running');
    await until(() => t.state.roundIndex === 1);
  });

  it('a participant who disappears is skipped; one who rejoins is re-matched', async () => {
    const t = await setup(1000, 5, settings());
    orch!.start();
    await until(() => t.state?.phase === 'running' && t.state.roundIndex === 0);
    const gone = t.all[0]; const back = t.all[1];
    t.fake.removeParticipant(gone.participantUUID);
    const newId = t.fake.rejoin(back.participantUUID)!;
    await until(() => t.state?.phase === 'finished');
    expect(t.state.log.some((l) => l.level === 'error' && l.text.includes(gone.screenName))).toBe(true);
    expect(t.state.log.some((l) => l.level === 'warn' && l.text.includes(back.screenName) && l.text.includes('re-matched'))).toBe(true);
    expect(t.fake.uuidByName(back.screenName)).toBe(newId);
    for (const h of t.fake.history.slice(1)) expect(h.rooms.flat()).not.toContain(gone.screenName);
    expect(t.fake.history.slice(1).some((h) => h.rooms.flat().includes(back.screenName))).toBe(true);
  });

  it('end() closes open rooms and finishes', async () => {
    const t = await setup(50, 4, settings({ minutes: 5 }));
    orch!.start();
    await until(() => t.state?.phase === 'running');
    orch!.end();
    await until(() => t.state.phase === 'finished');
    await until(() => !t.fake.isOpen);
  });
});

describe('Orchestrator (groups)', () => {
  it('9 people, rooms of 3, 4 rounds: 3 rooms of 3 each round, nobody left out', async () => {
    const t = await setup(1000, 9, settings({ roomSize: 3, rounds: 4 }));
    orch!.start();
    await until(() => t.state?.phase === 'finished');
    expect(t.state.totalRounds).toBe(4);
    expect(t.fake.history).toHaveLength(4);
    for (const h of t.fake.history) {
      const rooms = h.rooms.filter((r) => r.length);
      expect(rooms.map((r) => r.length)).toEqual([3, 3, 3]);
      expect(new Set(h.rooms.flat()).size).toBe(9);
    }
    for (const g of t.state.rounds) expect(g.flat()).toHaveLength(9);
    expect(t.state.mainRoom.every((m) => m.length === 0)).toBe(true);
    expect(t.fake.isOpen).toBe(false);
  });

  it('10 people, rooms of 4: sizes 4,3,3', async () => {
    const t = await setup(1000, 10, settings({ roomSize: 4, rounds: 2 }));
    orch!.start();
    await until(() => t.state?.phase === 'finished');
    for (const h of t.fake.history) expect(h.rooms.filter((r) => r.length).map((r) => r.length).sort()).toEqual([3, 3, 4]);
  });

  it('direct strategy with groups of 3 assigns everyone every round', async () => {
    const t = await setup(1000, 9, settings({ roomSize: 3, rounds: 2, strategy: 'direct' }));
    orch!.start();
    await until(() => t.state?.phase === 'finished');
    expect(t.state.totalRounds).toBe(2);
    expect(t.fake.calls.filter((c) => c === 'createRooms')).toHaveLength(1);
  });
});

describe('Orchestrator (direct strategy)', () => {
  it('reassigns between rounds with rooms opened once', async () => {
    const t = await setup(1000, 4, settings({ strategy: 'direct' }));
    orch!.start();
    await until(() => t.state?.phase === 'finished');
    expect(t.state.totalRounds).toBe(3);
    expect(t.fake.history).toHaveLength(1);
    expect(t.fake.calls.filter((c) => c === 'createRooms')).toHaveLength(1);
    await until(() => !t.fake.isOpen);
  });
});

describe('Orchestrator teams', () => {
  it('24 people in 5 teams, rooms of 5, 5 rounds: no room has two teammates', async () => {
    const sizes = [5, 5, 4, 5, 5];
    const all = Array.from({ length: 24 }, (_, i) => ({ participantUUID: `t${i}`, screenName: `Person ${i}`, role: 'attendee' }));
    const teamMap = new Map<string, string>();
    let k = 0; sizes.forEach((sz, t) => { for (let i = 0; i < sz; i++) teamMap.set(all[k++].participantUUID, `T${t}`); });
    fake = new FakeZoomAdapter(1000);
    fake.participants = all; for (const p of all) fake.location.set(p.participantUUID, null);
    let state!: OrchestratorState;
    orch = new Orchestrator(fake, settings({ roomSize: 5, rounds: 5, teamOf: (id) => teamMap.get(id) }), all, (st) => { state = st; }, { speed: 1000 });
    orch.start();
    await until(() => state?.phase === 'finished');
    expect(fake.history).toHaveLength(5);
    const byName = new Map(all.map((p) => [p.screenName, teamMap.get(p.participantUUID)]));
    for (const h of fake.history) for (const r of h.rooms) {
      const ts = r.map((n) => byName.get(n));
      expect(new Set(ts).size).toBe(ts.length);
    }
  });
});
