import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Emitter, EventsService } from './events.service';

function setup() {
  const svc = new EventsService();
  const log: { room?: string; socket?: string; event: string; payload: any; except?: string[] }[] = [];
  const em: Emitter = {
    emitRoom: (room, event, payload, except) => log.push({ room, event, payload, except }),
    emitSocket: (socket, event, payload) => log.push({ socket, event, payload }),
  };
  svc.setEmitter(em);
  return { svc, log };
}

function make(n: number) {
  const { svc, log } = setup();
  const res = svc.create('s-host', { title: 'T', roundMinutes: 5, hostName: 'Host', hostId: 'p0' });
  if (!res.ok) throw new Error(res.error);
  const code = res.data.code;
  for (let i = 1; i < n; i++) {
    const j = svc.join(`s${i}`, { code, name: `P${i}`, participantId: `p${i}` });
    expect(j.ok).toBe(true);
  }
  return { svc, log, code, token: res.data.hostToken! };
}

describe('EventsService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('creates an event with code and hostToken', () => {
    const { svc } = setup();
    const r = svc.create('s', { title: 'T', roundMinutes: 3, hostName: 'H', hostId: 'h' });
    expect(r.ok && r.data.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(r.ok && r.data.hostToken).toBeTruthy();
    expect(r.ok && r.data.participants).toEqual([{ id: 'h', name: 'H', connected: true }]);
  });

  it('strips hostToken for non-hosts, keeps for hosts', () => {
    const { svc, code, token, log } = make(2);
    const j = svc.join('sx', { code, name: 'X', participantId: 'px' });
    expect(j.ok && j.data.hostToken).toBeUndefined();
    const h = svc.join('sh2', { code, name: 'Host', participantId: 'p0', hostToken: token });
    expect(h.ok && h.data.hostToken).toBe(token);
    log.length = 0;
    svc.join('sy', { code, name: 'Y', participantId: 'py' });
    const room = log.find((l) => l.room && l.event === 'event:state')!;
    expect(room.payload.hostToken).toBeUndefined();
    expect(room.except).toContain('sh2');
    expect(log.find((l) => l.socket === 'sh2')!.payload.hostToken).toBe(token);
  });

  it('rejects wrong code and non-host actions', () => {
    const { svc, code } = make(3);
    expect(svc.join('z', { code: 'NOPE00', name: 'a', participantId: 'a' }).ok).toBe(false);
    expect(svc.start('s1').ok).toBe(false);
  });

  it('reconnect replaces socket and disconnect marks disconnected', () => {
    const { svc, code } = make(3);
    svc.disconnect('s1');
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(false);
    svc.join('s1b', { code, name: 'P1', participantId: 'p1' });
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(true);
    svc.disconnect('s1'); // stale socket must not flip state
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(true);
  });

  it('needs 2 connected participants to start', () => {
    const { svc } = make(1);
    expect(svc.start('s-host').ok).toBe(false);
  });

  it('builds 5 rounds for 5 participants and runs start/next/finish', () => {
    const { svc, code } = make(5);
    const s = svc.start('s-host');
    expect(s.ok && s.data.totalRounds).toBe(5);
    expect(s.ok && s.data.phase).toBe('running');
    expect(s.ok && s.data.currentRound!.index).toBe(0);
    expect(s.ok && s.data.currentRound!.endsAt - s.data.currentRound!.startedAt).toBe(5 * 60000);
    for (let i = 1; i < 5; i++) {
      const n = svc.next('s-host');
      expect(n.ok && n.data.currentRound!.index).toBe(i);
    }
    const f = svc.next('s-host');
    expect(f.ok && f.data.phase).toBe('finished');
    expect(svc.getState(code)!.currentRound).toBeNull();
  });

  it('auto-advances via timer and emits ticks', () => {
    const { svc, log, code } = make(4);
    svc.start('s-host');
    vi.advanceTimersByTime(1000);
    expect(log.some((l) => l.event === 'event:tick')).toBe(true);
    vi.advanceTimersByTime(5 * 60000);
    expect(svc.getState(code)!.currentRound!.index).toBe(1);
    vi.advanceTimersByTime(3 * 5 * 60000 + 1000);
    expect(svc.getState(code)!.phase).toBe('finished');
    svc.shutdown();
  });

  it('pauses and resumes', () => {
    const { svc } = make(3);
    svc.start('s-host');
    vi.advanceTimersByTime(60000);
    const p = svc.pause('s-host');
    expect(p.ok && p.data.phase).toBe('paused');
    expect(p.ok && p.data.pausedRemainingMs).toBe(4 * 60000);
    vi.advanceTimersByTime(10 * 60000);
    const r = svc.resume('s-host');
    expect(r.ok && r.data.phase).toBe('running');
    expect(r.ok && r.data.currentRound!.endsAt).toBe(Date.now() + 4 * 60000);
    expect(r.ok && r.data.pausedRemainingMs).toBeUndefined();
    svc.shutdown();
  });

  it('setMinutes affects future rounds; kick removes participant', () => {
    const { svc, code } = make(4);
    svc.start('s-host');
    svc.setMinutes('s-host', { roundMinutes: 2 });
    const n = svc.next('s-host');
    expect(n.ok && n.data.currentRound!.endsAt - n.data.currentRound!.startedAt).toBe(2 * 60000);
    const k = svc.kick('s-host', { participantId: 'p3' });
    expect(k.ok && k.data.participants.length).toBe(3);
    expect(svc.getState(code)!.participants.some((p) => p.id === 'p3')).toBe(false);
    svc.shutdown();
  });

  it('late joiners are not scheduled', () => {
    const { svc, code } = make(4);
    svc.start('s-host');
    svc.join('late', { code, name: 'L', participantId: 'pl' });
    const st = svc.getState(code)!;
    expect(st.participants.length).toBe(5);
    expect(st.totalRounds).toBe(3);
    svc.shutdown();
  });

  it('relays rtc signals only within the pair room', () => {
    const { svc, code } = make(4);
    const s = svc.start('s-host');
    const pair = s.ok ? s.data.currentRound!.pairs[0] : null!;
    const sockOf = (id: string) => (id === 'p0' ? 's-host' : `s${id.slice(1)}`);
    const data = { type: 'ice', candidate: {} } as any;
    const r = svc.signal(sockOf(pair.a), { room: pair.room, to: pair.b!, data });
    expect(r).toEqual({ socketId: sockOf(pair.b!), payload: { room: pair.room, from: pair.a, data } });
    const other = ['p0', 'p1', 'p2', 'p3'].find((x) => x !== pair.a && x !== pair.b)!;
    expect(svc.signal(sockOf(other), { room: pair.room, to: pair.a, data })).toBeNull();
    expect(svc.signal(sockOf(pair.a), { room: 'bogus', to: pair.b!, data })).toBeNull();
    svc.shutdown();
  });

  it('cleans up abandoned events after 2h', () => {
    const { svc, code } = make(2);
    svc.disconnect('s-host');
    svc.disconnect('s1');
    vi.advanceTimersByTime(2 * 3600 * 1000 + 10);
    expect(svc.getState(code)).toBeUndefined();
  });
});
