import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROTATE_SECONDS, type EventConfig } from '../../../shared/types';
import { Emitter, EventsService } from './events.service';

const ROT = ROTATE_SECONDS * 1000;
const cfgBase: EventConfig = { title: 'T', roundMinutes: 5, expected: 10, hostInRotation: true, timeBoxMinutes: null, prompts: true };
const prof = (name: string) => ({ name, role: 'builder' as const, line: 'hi' });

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

function make(n: number, cfg: Partial<EventConfig> = {}) {
  const { svc, log } = setup();
  const res = svc.create('s-host', { config: { ...cfgBase, ...cfg }, host: prof('Host'), hostId: 'p0' });
  if (!res.ok) throw new Error(res.error);
  const code = res.data.code;
  for (let i = 1; i < n; i++) {
    const j = svc.join(`s${i}`, { code, participantId: `p${i}`, profile: prof(`P${i}`) });
    expect(j.ok).toBe(true);
  }
  return { svc, log, code, token: res.data.hostToken! };
}

const sockOf = (id: string) => (id === 'p0' ? 's-host' : `s${id.slice(1)}`);

describe('EventsService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('creates an event with code, config and hostToken', () => {
    const { svc } = setup();
    const r = svc.create('s', { config: cfgBase, host: prof('H'), hostId: 'h' });
    expect(r.ok && r.data.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(r.ok && r.data.hostToken).toBeTruthy();
    expect(r.ok && r.data.participants).toEqual([
      { id: 'h', name: 'H', role: 'builder', line: 'hi', connected: true, callStatus: 'idle', isHost: true },
    ]);
    expect(r.ok && r.data.config).toEqual(cfgBase);
    expect(r.ok && r.data.hostId).toBe('h');
    expect(r.ok && r.data.me).toEqual({ stars: [], matches: [], met: [] });
  });

  it('validates profile and config', () => {
    const { svc, code } = make(2);
    expect(svc.create('x', { config: cfgBase, host: { ...prof(''), name: '' }, hostId: 'h' }).ok).toBe(false);
    expect(svc.create('x', { config: cfgBase, host: { ...prof('a'), line: 'x'.repeat(121) }, hostId: 'h' }).ok).toBe(false);
    expect(svc.create('x', { config: cfgBase, host: { ...prof('a'), role: 'boss' as any }, hostId: 'h' }).ok).toBe(false);
    expect(svc.create('x', { config: { ...cfgBase, roundMinutes: 0 }, host: prof('a'), hostId: 'h' }).ok).toBe(false);
    expect(svc.create('x', { config: { ...cfgBase, timeBoxMinutes: 3 }, host: prof('a'), hostId: 'h' }).ok).toBe(false);
    expect(svc.join('y', { code, participantId: 'q', profile: prof('n'.repeat(41)) }).ok).toBe(false);
    expect(svc.setConfig('s-host', { expected: 501 }).ok).toBe(false);
    expect(svc.setConfig('s-host', { roundMinutes: 181 }).ok).toBe(false);
    expect(svc.setConfig('s-host', { timeBoxMinutes: 4 }).ok).toBe(false);
    const ok = svc.setConfig('s-host', { timeBoxMinutes: null, expected: 20 });
    expect(ok.ok && ok.data.config.expected).toBe(20);
  });

  it('me:update patches the profile', () => {
    const { svc } = make(2);
    const r = svc.updateMe('s1', { line: 'new line', role: 'designer' });
    expect(r.ok && r.data.participants.find((p) => p.id === 'p1')).toMatchObject({ name: 'P1', line: 'new line', role: 'designer' });
    expect(svc.updateMe('s1', { name: '' }).ok).toBe(false);
  });

  it('strips hostToken for non-hosts, keeps for hosts; emits per socket', () => {
    const { svc, code, token, log } = make(2);
    const j = svc.join('sx', { code, participantId: 'px', profile: prof('X') });
    expect(j.ok && j.data.hostToken).toBeUndefined();
    const h = svc.join('sh2', { code, participantId: 'p0', profile: prof('Host'), hostToken: token });
    expect(h.ok && h.data.hostToken).toBe(token);
    log.length = 0;
    svc.join('sy', { code, participantId: 'py', profile: prof('Y') });
    const states = log.filter((l) => l.event === 'event:state');
    expect(states.every((l) => l.socket)).toBe(true);
    expect(states.find((l) => l.socket === 's1')!.payload.hostToken).toBeUndefined();
    expect(states.find((l) => l.socket === 'sh2')!.payload.hostToken).toBe(token);
    expect(states.find((l) => l.socket === 's-host')).toBeUndefined(); // replaced socket
  });

  it('rejects wrong code and non-host actions', () => {
    const { svc } = make(3);
    expect(svc.join('z', { code: 'NOPE00', participantId: 'a', profile: prof('a') }).ok).toBe(false);
    expect(svc.start('s1').ok).toBe(false);
    expect(svc.extend('s1', { seconds: 5 }).ok).toBe(false);
    expect(svc.broadcastNotice('s1', { text: 'hi' }).ok).toBe(false);
  });

  it('reconnect replaces socket and disconnect marks disconnected + idle', () => {
    const { svc, code } = make(3);
    svc.disconnect('s1');
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(false);
    svc.join('s1b', { code, participantId: 'p1', profile: prof('P1') });
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(true);
    svc.disconnect('s1'); // stale socket must not flip state
    expect(svc.getState(code)!.participants.find((p) => p.id === 'p1')!.connected).toBe(true);
  });

  it('needs 2 scheduled participants to start', () => {
    const { svc } = make(1);
    expect(svc.start('s-host').ok).toBe(false);
    const m = make(2, { hostInRotation: false });
    expect(m.svc.start('s-host').ok).toBe(false);
  });

  it('flows rotating -> running -> rotating -> finished with timers', () => {
    const { svc, log, code } = make(3); // 3 people -> 3 rounds
    const s = svc.start('s-host');
    expect(s.ok && s.data.phase).toBe('rotating');
    expect(s.ok && s.data.totalRounds).toBe(3);
    const r0 = s.ok ? s.data.currentRound! : null!;
    expect(r0.index).toBe(0);
    expect(r0.startedAt).toBe(0);
    expect(r0.endsAt).toBe(Date.now() + ROT);
    expect(r0.prompt).toBeTruthy();
    expect(s.ok && s.data.nextRound!.index).toBe(1);
    expect(s.ok && s.data.nextRound!.startedAt).toBe(0);

    vi.advanceTimersByTime(1000);
    expect(log.some((l) => l.event === 'event:tick' && l.payload.phase === 'rotating')).toBe(true);

    vi.advanceTimersByTime(ROT);
    let st = svc.getState(code)!;
    expect(st.phase).toBe('running');
    expect(st.currentRound!.startedAt).toBe(Date.now() - 1000);
    expect(st.currentRound!.endsAt).toBe(Date.now() - 1000 + 5 * 60000);
    expect(log.some((l) => l.event === 'event:tick' && l.payload.phase === 'running')).toBe(true);

    vi.advanceTimersByTime(5 * 60000);
    st = svc.getState(code)!;
    expect(st.phase).toBe('rotating');
    expect(st.currentRound!.index).toBe(1);
    expect(st.currentRound!.startedAt).toBe(0);

    vi.advanceTimersByTime(ROT + 5 * 60000); // into round 1 then end -> rotating round 2
    st = svc.getState(code)!;
    expect(st.phase).toBe('rotating');
    expect(st.currentRound!.index).toBe(2);
    expect(st.nextRound).toBeNull();

    vi.advanceTimersByTime(ROT + 5 * 60000);
    st = svc.getState(code)!;
    expect(st.phase).toBe('finished');
    expect(st.currentRound!.index).toBe(2);
    expect(st.nextRound).toBeNull();
    svc.shutdown();
  });

  it('host:next skips the countdown while rotating and ends rounds early', () => {
    const { svc } = make(3);
    svc.start('s-host');
    const a = svc.next('s-host');
    expect(a.ok && a.data.phase).toBe('running');
    expect(a.ok && a.data.currentRound!.endsAt - a.data.currentRound!.startedAt).toBe(5 * 60000);
    const b = svc.next('s-host');
    expect(b.ok && b.data.phase).toBe('rotating');
    expect(b.ok && b.data.currentRound!.index).toBe(1);
    svc.next('s-host');
    svc.next('s-host'); // -> rotating 2
    svc.next('s-host'); // running 2
    const f = svc.next('s-host');
    expect(f.ok && f.data.phase).toBe('finished');
    expect(svc.next('s-host').ok).toBe(false);
    svc.shutdown();
  });

  it('prompts null when disabled', () => {
    const { svc } = make(3, { prompts: false });
    const s = svc.start('s-host');
    expect(s.ok && s.data.currentRound!.prompt).toBeNull();
    expect(s.ok && s.data.nextRound!.prompt).toBeNull();
    svc.shutdown();
  });

  it('hostInRotation=false excludes host from the schedule', () => {
    const { svc, code } = make(4, { hostInRotation: false }); // 3 scheduled -> 3 rounds
    const s = svc.start('s-host');
    expect(s.ok && s.data.totalRounds).toBe(3);
    const ids = new Set<string>();
    let st = svc.getState(code)!;
    for (let i = 0; i < 3; i++) {
      st.currentRound!.pairs.forEach((p) => { ids.add(p.a); if (p.b) ids.add(p.b); });
      svc.next('s-host'); svc.next('s-host');
      st = svc.getState(code)!;
    }
    expect(ids.has('p0')).toBe(false);
    expect(ids.size).toBe(3);
    svc.shutdown();
  });

  it('caps rounds to the time box', () => {
    // 10 people -> 9 full rounds; 5.25 min each; 16 min box -> 3
    const { svc } = make(10, { timeBoxMinutes: 16 });
    const s = svc.start('s-host');
    expect(s.ok && s.data.totalRounds).toBe(3);
    svc.shutdown();
  });

  it('pauses and resumes only while running; extend works running and paused', () => {
    const { svc } = make(3);
    svc.start('s-host');
    expect(svc.pause('s-host').ok).toBe(false); // rotating
    expect(svc.extend('s-host', { seconds: 30 }).ok).toBe(false);
    vi.advanceTimersByTime(ROT);
    vi.advanceTimersByTime(60000);
    const e = svc.extend('s-host', { seconds: 30 });
    expect(e.ok && e.data.currentRound!.endsAt).toBe(Date.now() + 4 * 60000 + 30000);
    expect(svc.extend('s-host', { seconds: 0 }).ok).toBe(false);
    expect(svc.extend('s-host', { seconds: 601 }).ok).toBe(false);
    const p = svc.pause('s-host');
    expect(p.ok && p.data.phase).toBe('paused');
    expect(p.ok && p.data.pausedRemainingMs).toBe(4 * 60000 + 30000);
    const e2 = svc.extend('s-host', { seconds: 60 });
    expect(e2.ok && e2.data.pausedRemainingMs).toBe(5 * 60000 + 30000);
    vi.advanceTimersByTime(10 * 60000);
    const r = svc.resume('s-host');
    expect(r.ok && r.data.phase).toBe('running');
    expect(r.ok && r.data.currentRound!.endsAt).toBe(Date.now() + 5 * 60000 + 30000);
    expect(r.ok && r.data.pausedRemainingMs).toBeUndefined();
    svc.shutdown();
  });

  it('setConfig affects future rounds; lobby-only fields locked after start; kick removes', () => {
    const { svc, code } = make(4);
    svc.start('s-host');
    const c = svc.setConfig('s-host', { roundMinutes: 2, prompts: false, hostInRotation: false });
    expect(c.ok && c.data.config.roundMinutes).toBe(2);
    expect(c.ok && c.data.config.prompts).toBe(true);
    expect(c.ok && c.data.config.hostInRotation).toBe(true);
    const n = svc.next('s-host');
    expect(n.ok && n.data.currentRound!.endsAt - n.data.currentRound!.startedAt).toBe(2 * 60000);
    const k = svc.kick('s-host', { participantId: 'p3' });
    expect(k.ok && k.data.participants.length).toBe(3);
    expect(svc.getState(code)!.participants.some((p) => p.id === 'p3')).toBe(false);
    svc.shutdown();
  });

  it('setConfig in lobby can change hostInRotation and prompts', () => {
    const { svc } = make(3);
    const c = svc.setConfig('s-host', { hostInRotation: false, prompts: false });
    expect(c.ok && c.data.config.hostInRotation).toBe(false);
    expect(c.ok && c.data.config.prompts).toBe(false);
  });

  it('broadcast sets a notice', () => {
    const { svc, code } = make(2);
    vi.setSystemTime(1_000_000);
    const r = svc.broadcastNotice('s-host', { text: '  Break time  ' });
    expect(r.ok && r.data.notice).toEqual({ text: 'Break time', at: 1_000_000 });
    expect(svc.getState(code, 'p1')!.notice!.text).toBe('Break time');
    expect(svc.broadcastNotice('s-host', { text: '' }).ok).toBe(false);
    expect(svc.broadcastNotice('s-host', { text: 'x'.repeat(201) }).ok).toBe(false);
  });

  it('late joiners are not scheduled', () => {
    const { svc, code } = make(4);
    svc.start('s-host');
    svc.join('late', { code, participantId: 'pl', profile: prof('L') });
    const st = svc.getState(code)!;
    expect(st.participants.length).toBe(5);
    expect(st.totalRounds).toBe(3);
    svc.shutdown();
  });

  it('personalises me.met, me.stars and me.matches', () => {
    const { svc, code } = make(4); // 3 rounds
    expect(svc.star('s1', { participantId: 'nobody', on: true }).ok).toBe(false);
    expect(svc.star('s1', { participantId: 'p1', on: true }).ok).toBe(false);
    svc.start('s-host');
    const peerOf = (id: string, round: any) => {
      const p = round.pairs.find((x: any) => x.a === id || x.b === id);
      return p.a === id ? p.b : p.a;
    };
    // rotating round 0: nothing met yet
    expect(svc.getState(code, 'p1')!.me.met).toEqual([]);
    vi.advanceTimersByTime(ROT);
    const r0 = svc.getState(code)!.currentRound!;
    expect(svc.getState(code, 'p1')!.me.met).toEqual([peerOf('p1', r0)]);
    expect(svc.getState(code, 'p2')!.me.met).toEqual([peerOf('p2', r0)]);
    svc.next('s-host'); // rotating round 1
    expect(svc.getState(code, 'p1')!.me.met).toEqual([peerOf('p1', r0)]);

    const a = svc.star('s1', { participantId: 'p2', on: true });
    expect(a.ok && a.data.me.stars).toEqual(['p2']);
    svc.star('s1', { participantId: 'p3', on: true });
    svc.star('s1', { participantId: 'p3', on: false });
    svc.star('s2', { participantId: 'p1', on: true });
    svc.star('s3', { participantId: 'p1', on: true });
    expect(svc.getState(code, 'p1')!.me.stars).toEqual(['p2']);
    expect(svc.getState(code, 'p2')!.me.stars).toEqual(['p1']);
    expect(svc.getState(code, 'p1')!.me.matches).toEqual([]);

    svc.next('s-host'); svc.next('s-host'); svc.next('s-host');
    const f = svc.next('s-host');
    expect(f.ok && f.data.phase).toBe('finished');
    expect(svc.getState(code, 'p1')!.me.matches).toEqual(['p2']);
    expect(svc.getState(code, 'p2')!.me.matches).toEqual(['p1']);
    expect(svc.getState(code, 'p3')!.me.matches).toEqual([]);
    expect(svc.getState(code, 'p1')!.me.met.sort()).toEqual(['p0', 'p2', 'p3']);
    // per-socket emission is personalised
    const st = svc.stateFor(code, 's1')!;
    expect(st.me.matches).toEqual(['p2']);
    svc.shutdown();
  });

  it('call:status validates room membership and resets on rotation', () => {
    const { svc, code, log, token } = make(4);
    const s = svc.start('s-host');
    const pair = s.ok ? s.data.currentRound!.pairs[0] : null!;
    const other = ['p0', 'p1', 'p2', 'p3'].find((x) => x !== pair.a && x !== pair.b)!;
    expect(svc.callStatus(sockOf(other), { room: pair.room, status: 'connected' })).toBe(false);
    expect(svc.callStatus(sockOf(pair.a), { room: 'bogus', status: 'connected' })).toBe(false);
    expect(svc.callStatus(sockOf(pair.a), { room: pair.room, status: 'weird' as any })).toBe(false);
    log.length = 0;
    expect(svc.callStatus(sockOf(pair.a), { room: pair.room, status: 'connected' })).toBe(true);
    expect(log.some((l) => l.event === 'event:state')).toBe(true);
    expect(svc.getState(code)!.participants.find((p) => p.id === pair.a)!.callStatus).toBe('connected');
    svc.disconnect(sockOf(pair.a));
    expect(svc.getState(code)!.participants.find((p) => p.id === pair.a)!.callStatus).toBe('idle');
    const rs = pair.a === 'p0' ? 's-host' : 're';
    svc.join(rs, { code, participantId: pair.a, profile: prof('x'), hostToken: pair.a === 'p0' ? token : undefined });
    svc.callStatus(rs, { room: pair.room, status: 'failed' });
    svc.next('s-host'); // running
    svc.next('s-host'); // rotating
    expect(svc.getState(code)!.participants.every((p) => p.callStatus === 'idle')).toBe(true);
    svc.shutdown();
  });

  it('relays rtc signals only within the pair room', () => {
    const { svc } = make(4);
    const s = svc.start('s-host');
    const pair = s.ok ? s.data.currentRound!.pairs[0] : null!;
    const data = { type: 'ice', candidate: {} } as any;
    const r = svc.signal(sockOf(pair.a), { room: pair.room, to: pair.b!, data });
    expect(r).toEqual({ socketId: sockOf(pair.b!), payload: { room: pair.room, from: pair.a, data } });
    const other = ['p0', 'p1', 'p2', 'p3'].find((x) => x !== pair.a && x !== pair.b)!;
    expect(svc.signal(sockOf(other), { room: pair.room, to: pair.a, data })).toBeNull();
    expect(svc.signal(sockOf(pair.a), { room: 'bogus', to: pair.b!, data })).toBeNull();
    svc.shutdown();
  });

  it('lobby leave removes non-host', () => {
    const { svc, code } = make(3);
    svc.leave('s2');
    expect(svc.getState(code)!.participants.map((p) => p.id)).toEqual(['p0', 'p1']);
  });

  it('cleans up abandoned events after 2h', () => {
    const { svc, code } = make(2);
    svc.disconnect('s-host');
    svc.disconnect('s1');
    vi.advanceTimersByTime(2 * 3600 * 1000 + 10);
    expect(svc.getState(code)).toBeUndefined();
  });
});
