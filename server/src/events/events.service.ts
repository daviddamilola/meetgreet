import { Injectable } from '@nestjs/common';
import { customAlphabet, nanoid } from 'nanoid';
import {
  ROTATE_SECONDS,
  cappedRounds,
  type Ack,
  type CallStatus,
  type EventConfig,
  type EventState,
  type Pair,
  type Participant,
  type Profile,
  type Role,
  type Round,
  type RtcSignal,
} from '../../../shared/types';
import { buildSchedule } from '../../../shared/pairing';
import { promptFor } from '../../../shared/prompts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = customAlphabet(CODE_ALPHABET, 6);
const CLEANUP_MS = 2 * 60 * 60 * 1000;

/** Minimal output channel, implemented by the gateway (and by fakes in tests). */
export interface Emitter {
  emitRoom(room: string, event: string, payload: unknown, exceptSocketIds?: string[]): void;
  emitSocket(socketId: string, event: string, payload: unknown): void;
}

type BaseState = Omit<EventState, 'me' | 'hostToken' | 'serverNow' | 'nextRound'>;

interface EventRecord {
  state: BaseState;
  hostToken: string;
  hostId: string;
  schedule: Round[]; // full rounds (startedAt/endsAt 0 until played)
  stars: Map<string, Set<string>>; // participantId -> starred ids
  sockets: Map<string, string>; // participantId -> socketId
  hostSockets: Set<string>;
  timer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

interface SocketInfo {
  code: string;
  participantId: string;
  isHost: boolean;
}

const ok = <T>(data: T): Ack<T> => ({ ok: true, data });
const fail = (error: string): Ack<never> => ({ ok: false, error });

const ROLES: Role[] = ['idea', 'builder', 'designer'];
const CALL_STATUSES: CallStatus[] = ['idle', 'connecting', 'connected', 'failed'];

function parseProfile(p: Partial<Profile> | undefined, partial: boolean): { ok: true; v: Partial<Profile> } | { ok: false; error: string } {
  const v: Partial<Profile> = {};
  if (!partial || p?.name !== undefined) {
    const name = typeof p?.name === 'string' ? p.name.trim() : '';
    if (name.length < 1 || name.length > 40) return { ok: false, error: 'Name must be 1-40 characters' };
    v.name = name;
  }
  if (!partial || p?.line !== undefined) {
    const line = typeof p?.line === 'string' ? p.line.trim() : p?.line === undefined ? '' : null;
    if (line === null || line.length > 120) return { ok: false, error: 'Line must be at most 120 characters' };
    v.line = line;
  }
  if (!partial || p?.role !== undefined) {
    if (!ROLES.includes(p?.role as Role)) return { ok: false, error: 'Invalid role' };
    v.role = p!.role as Role;
  }
  return { ok: true, v };
}

/** Validates the given keys of a config patch. */
function parseConfig(p: Partial<EventConfig> | undefined, full: boolean): { ok: true; v: Partial<EventConfig> } | { ok: false; error: string } {
  const v: Partial<EventConfig> = {};
  const has = (k: keyof EventConfig) => full || (p != null && p[k] !== undefined);
  if (has('title')) {
    const t = typeof p?.title === 'string' ? p.title.trim().slice(0, 80) : '';
    v.title = t || 'Speed Meet';
  }
  if (has('roundMinutes')) {
    const m = Number(p?.roundMinutes);
    if (!(m >= 1 && m <= 180)) return { ok: false, error: 'Round length must be 1-180 minutes' };
    v.roundMinutes = m;
  }
  if (has('expected')) {
    const e = Math.round(Number(p?.expected));
    if (!(e >= 2 && e <= 500)) return { ok: false, error: 'Expected people must be 2-500' };
    v.expected = e;
  }
  if (has('timeBoxMinutes')) {
    const t = p?.timeBoxMinutes;
    if (t == null) v.timeBoxMinutes = null;
    else {
      const n = Number(t);
      if (!(n >= 5 && n <= 600)) return { ok: false, error: 'Time box must be 5-600 minutes' };
      v.timeBoxMinutes = n;
    }
  }
  if (has('hostInRotation')) v.hostInRotation = !!p?.hostInRotation;
  if (has('prompts')) v.prompts = !!p?.prompts;
  return { ok: true, v };
}

export const roomName = (code: string) => `event:${code}`;

@Injectable()
export class EventsService {
  private events = new Map<string, EventRecord>();
  private socketInfo = new Map<string, SocketInfo>();
  private emitter: Emitter | null = null;

  setEmitter(e: Emitter) {
    this.emitter = e;
  }

  // ---------- state building ----------
  private metFor(rec: EventRecord, pid: string): string[] {
    const cur = rec.state.currentRound;
    if (!cur) return [];
    const includeCur = ['running', 'paused', 'finished'].includes(rec.state.phase);
    const met = new Set<string>();
    for (const r of rec.schedule) {
      if (!(r.index < cur.index || (includeCur && r.index === cur.index))) continue;
      for (const pr of r.pairs) {
        if (pr.b === null) continue;
        if (pr.a === pid) met.add(pr.b);
        else if (pr.b === pid) met.add(pr.a);
      }
    }
    return [...met];
  }

  private buildState(rec: EventRecord, pid: string, withToken: boolean): EventState {
    const present = new Set(rec.state.participants.map((p) => p.id));
    const stars = [...(rec.stars.get(pid) ?? [])].filter((id) => present.has(id));
    const matches =
      rec.state.phase === 'finished'
        ? stars.filter((id) => rec.stars.get(id)?.has(pid))
        : [];
    const cur = rec.state.currentRound;
    const nr = cur ? rec.schedule[cur.index + 1] : undefined;
    const st: EventState = {
      ...rec.state,
      config: { ...rec.state.config },
      participants: rec.state.participants.map((p) => ({ ...p })),
      nextRound: nr ? { ...nr, startedAt: 0, endsAt: 0 } : null,
      serverNow: Date.now(),
      me: { stars, matches, met: this.metFor(rec, pid) },
    };
    if (withToken) st.hostToken = rec.hostToken;
    return st;
  }

  /** State as seen by a specific socket. */
  stateFor(code: string, socketId: string): EventState | null {
    const rec = this.events.get(code);
    const info = this.socketInfo.get(socketId);
    if (!rec || !info) return null;
    return this.buildState(rec, info.participantId, rec.hostSockets.has(socketId));
  }

  /** Host's view (or the given participant's). */
  getState(code: string, participantId?: string): EventState | undefined {
    const rec = this.events.get(code);
    if (!rec) return undefined;
    const pid = participantId ?? rec.hostId;
    return this.buildState(rec, pid, pid === rec.hostId);
  }

  private broadcast(rec: EventRecord) {
    if (!this.emitter) return;
    for (const [pid, sid] of rec.sockets) {
      this.emitter.emitSocket(sid, 'event:state', this.buildState(rec, pid, rec.hostSockets.has(sid)));
    }
  }

  private connectedIds(rec: EventRecord): string[] {
    return rec.state.participants.filter((p) => p.connected).map((p) => p.id);
  }

  private scheduleCleanup(rec: EventRecord) {
    const anyConnected = rec.state.participants.some((p) => p.connected);
    if (anyConnected) {
      if (rec.cleanupTimer) clearTimeout(rec.cleanupTimer);
      rec.cleanupTimer = null;
    } else if (!rec.cleanupTimer) {
      rec.cleanupTimer = setTimeout(() => this.destroy(rec.state.code), CLEANUP_MS);
      rec.cleanupTimer.unref?.();
    }
  }

  private destroy(code: string) {
    const rec = this.events.get(code);
    if (!rec) return;
    this.stopTimer(rec);
    if (rec.cleanupTimer) clearTimeout(rec.cleanupTimer);
    for (const sid of rec.sockets.values()) this.socketInfo.delete(sid);
    this.events.delete(code);
  }

  private stopTimer(rec: EventRecord) {
    if (rec.timer) clearInterval(rec.timer);
    rec.timer = null;
  }

  private startTimer(rec: EventRecord) {
    this.stopTimer(rec);
    rec.timer = setInterval(() => this.tick(rec.state.code), 1000);
    rec.timer.unref?.();
  }

  // ---------- phase machine ----------
  /** Called every second; public for tests. */
  tick(code: string) {
    const rec = this.events.get(code);
    const cur = rec?.state.currentRound;
    if (!rec || !cur || (rec.state.phase !== 'rotating' && rec.state.phase !== 'running')) return;
    const now = Date.now();
    if (now >= cur.endsAt) {
      if (rec.state.phase === 'rotating') this.beginRunning(rec);
      else this.endRound(rec);
      this.broadcast(rec);
      return;
    }
    this.emitter?.emitRoom(roomName(code), 'event:tick', {
      serverNow: now,
      endsAt: cur.endsAt,
      phase: rec.state.phase,
    });
  }

  private beginRotating(rec: EventRecord, index: number) {
    const base = rec.schedule[index];
    rec.state.currentRound = { ...base, startedAt: 0, endsAt: Date.now() + ROTATE_SECONDS * 1000 };
    rec.state.phase = 'rotating';
    delete rec.state.pausedRemainingMs;
    for (const p of rec.state.participants) p.callStatus = 'idle';
    if (!rec.timer) this.startTimer(rec);
  }

  private beginRunning(rec: EventRecord) {
    const cur = rec.state.currentRound!;
    const now = Date.now();
    cur.startedAt = now;
    cur.endsAt = now + rec.state.config.roundMinutes * 60000;
    rec.state.phase = 'running';
    delete rec.state.pausedRemainingMs;
    if (!rec.timer) this.startTimer(rec);
  }

  private endRound(rec: EventRecord) {
    const idx = rec.state.currentRound?.index ?? -1;
    if (idx + 1 < rec.schedule.length) {
      this.beginRotating(rec, idx + 1);
    } else {
      rec.state.phase = 'finished';
      delete rec.state.pausedRemainingMs;
      this.stopTimer(rec);
    }
  }

  private hostRecord(socketId: string): { rec: EventRecord } | { error: string } {
    const info = this.socketInfo.get(socketId);
    if (!info) return { error: 'Not in an event' };
    const rec = this.events.get(info.code);
    if (!rec) return { error: 'Event not found' };
    if (!rec.hostSockets.has(socketId)) return { error: 'Host only' };
    return { rec };
  }

  private hostAck(rec: EventRecord, socketId: string): Ack<EventState> {
    this.broadcast(rec);
    return ok(this.stateFor(rec.state.code, socketId)!);
  }

  private attach(rec: EventRecord, socketId: string, participantId: string, isHost: boolean) {
    const prev = rec.sockets.get(participantId);
    if (prev && prev !== socketId) {
      this.socketInfo.delete(prev);
      rec.hostSockets.delete(prev);
    }
    rec.sockets.set(participantId, socketId);
    this.socketInfo.set(socketId, { code: rec.state.code, participantId, isHost });
    if (isHost) rec.hostSockets.add(socketId);
    else rec.hostSockets.delete(socketId);
  }

  // ---------- client events ----------
  create(socketId: string, p: { config: EventConfig; host: Profile; hostId: string }): Ack<EventState> {
    const hostId = typeof p?.hostId === 'string' ? p.hostId.trim() : '';
    if (!hostId) return fail('Host id is required');
    const prof = parseProfile(p.host, false);
    if (!prof.ok) return fail(prof.error);
    const cfg = parseConfig(p.config, true);
    if (!cfg.ok) return fail(cfg.error);
    let code = makeCode();
    while (this.events.has(code)) code = makeCode();
    const v = prof.v as Profile;
    const rec: EventRecord = {
      state: {
        code,
        config: cfg.v as EventConfig,
        hostId,
        phase: 'lobby',
        participants: [{ id: hostId, name: v.name, role: v.role, line: v.line, connected: true, callStatus: 'idle', isHost: true }],
        totalRounds: 0,
        currentRound: null,
        notice: null,
      },
      hostToken: nanoid(24),
      hostId,
      schedule: [],
      stars: new Map(),
      sockets: new Map(),
      hostSockets: new Set(),
      timer: null,
      cleanupTimer: null,
    };
    this.events.set(code, rec);
    this.attach(rec, socketId, hostId, true);
    this.scheduleCleanup(rec);
    return ok(this.stateFor(code, socketId)!);
  }

  join(socketId: string, p: { code: string; participantId: string; profile: Profile; hostToken?: string }): Ack<EventState> {
    const code = (p?.code ?? '').trim().toUpperCase();
    const rec = this.events.get(code);
    if (!rec) return fail('Event not found');
    const pid = typeof p.participantId === 'string' ? p.participantId.trim() : '';
    if (!pid) return fail('Participant id is required');
    const prof = parseProfile(p.profile, false);
    if (!prof.ok) return fail(prof.error);
    const v = prof.v as Profile;
    const isHost = !!p.hostToken && p.hostToken === rec.hostToken;
    let part = rec.state.participants.find((x) => x.id === pid);
    if (part) {
      Object.assign(part, v, { connected: true });
    } else {
      part = { id: pid, ...v, connected: true, callStatus: 'idle', isHost: pid === rec.hostId } as Participant;
      rec.state.participants.push(part);
    }
    this.attach(rec, socketId, pid, isHost);
    this.scheduleCleanup(rec);
    this.broadcast(rec);
    return ok(this.stateFor(code, socketId)!);
  }

  /** Gateway calls this so it can join the socket.io room. */
  codeOf(socketId: string): string | undefined {
    return this.socketInfo.get(socketId)?.code;
  }

  private removeParticipant(rec: EventRecord, pid: string) {
    rec.state.participants = rec.state.participants.filter((x) => x.id !== pid);
    rec.stars.delete(pid);
    const sid = rec.sockets.get(pid);
    rec.sockets.delete(pid);
    if (sid) {
      this.socketInfo.delete(sid);
      rec.hostSockets.delete(sid);
    }
    return sid;
  }

  leave(socketId: string): string | undefined {
    const info = this.socketInfo.get(socketId);
    if (!info) return;
    const rec = this.events.get(info.code);
    if (rec && rec.state.phase === 'lobby' && info.participantId !== rec.hostId) {
      this.removeParticipant(rec, info.participantId);
      this.scheduleCleanup(rec);
      this.broadcast(rec);
      return info.code;
    }
    this.disconnect(socketId);
    return info.code;
  }

  disconnect(socketId: string) {
    const info = this.socketInfo.get(socketId);
    if (!info) return;
    this.socketInfo.delete(socketId);
    const rec = this.events.get(info.code);
    if (!rec) return;
    rec.hostSockets.delete(socketId);
    if (rec.sockets.get(info.participantId) !== socketId) return;
    rec.sockets.delete(info.participantId);
    const part = rec.state.participants.find((x) => x.id === info.participantId);
    if (part) {
      part.connected = false;
      part.callStatus = 'idle';
    }
    this.scheduleCleanup(rec);
    this.broadcast(rec);
  }

  updateMe(socketId: string, p: Partial<Profile>): Ack<EventState> {
    const info = this.socketInfo.get(socketId);
    const rec = info && this.events.get(info.code);
    if (!info || !rec) return fail('Not in an event');
    const prof = parseProfile(p, true);
    if (!prof.ok) return fail(prof.error);
    const part = rec.state.participants.find((x) => x.id === info.participantId);
    if (!part) return fail('Participant not found');
    Object.assign(part, prof.v);
    this.broadcast(rec);
    return ok(this.stateFor(info.code, socketId)!);
  }

  star(socketId: string, p: { participantId: string; on: boolean }): Ack<EventState> {
    const info = this.socketInfo.get(socketId);
    const rec = info && this.events.get(info.code);
    if (!info || !rec) return fail('Not in an event');
    const target = p?.participantId;
    if (target === info.participantId) return fail('Cannot star yourself');
    if (!rec.state.participants.some((x) => x.id === target)) return fail('Participant not found');
    let set = rec.stars.get(info.participantId);
    if (!set) rec.stars.set(info.participantId, (set = new Set()));
    if (p.on) set.add(target);
    else set.delete(target);
    // Only this socket's view changes (stars are private until the event finishes).
    const st = this.stateFor(info.code, socketId)!;
    this.emitter?.emitSocket(socketId, 'event:state', st);
    return ok(st);
  }

  /** Returns true if accepted (and state broadcast). */
  callStatus(socketId: string, p: { room: string; status: CallStatus }): boolean {
    const info = this.socketInfo.get(socketId);
    const rec = info && this.events.get(info.code);
    if (!info || !rec || !CALL_STATUSES.includes(p?.status)) return false;
    const cur = rec.state.currentRound;
    const pair = cur?.pairs.find((x) => x.room === p.room);
    if (!pair || (pair.a !== info.participantId && pair.b !== info.participantId)) return false;
    const part = rec.state.participants.find((x) => x.id === info.participantId);
    if (!part) return false;
    part.callStatus = p.status;
    this.broadcast(rec);
    return true;
  }

  start(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'lobby') return fail('Event already started');
    const cfg = rec.state.config;
    const ids = this.connectedIds(rec).filter((id) => cfg.hostInRotation || id !== rec.hostId);
    if (ids.length < 2) return fail('Need at least 2 connected participants');
    const total = cappedRounds(ids.length, cfg.roundMinutes, cfg.timeBoxMinutes);
    rec.schedule = buildSchedule(ids, rec.state.code)
      .slice(0, total)
      .map((pairs, index) => ({ index, pairs, startedAt: 0, endsAt: 0, prompt: cfg.prompts ? promptFor(index) : null }));
    rec.state.totalRounds = rec.schedule.length;
    this.beginRotating(rec, 0);
    return this.hostAck(rec, socketId);
  }

  next(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    const ph = rec.state.phase;
    if (ph === 'rotating') this.beginRunning(rec);
    else if (ph === 'running' || ph === 'paused') this.endRound(rec);
    else return fail('Event is not in progress');
    return this.hostAck(rec, socketId);
  }

  pause(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'running' || !rec.state.currentRound) return fail('Event is not running');
    rec.state.pausedRemainingMs = Math.max(0, rec.state.currentRound.endsAt - Date.now());
    rec.state.phase = 'paused';
    this.stopTimer(rec);
    return this.hostAck(rec, socketId);
  }

  resume(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'paused' || !rec.state.currentRound) return fail('Event is not paused');
    rec.state.currentRound.endsAt = Date.now() + (rec.state.pausedRemainingMs ?? 0);
    rec.state.phase = 'running';
    delete rec.state.pausedRemainingMs;
    this.startTimer(rec);
    return this.hostAck(rec, socketId);
  }

  extend(socketId: string, p: { seconds: number }): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    const s = Number(p?.seconds);
    if (!(s >= 1 && s <= 600)) return fail('Seconds must be 1-600');
    const cur = rec.state.currentRound;
    if (rec.state.phase === 'running' && cur) cur.endsAt += s * 1000;
    else if (rec.state.phase === 'paused') rec.state.pausedRemainingMs = (rec.state.pausedRemainingMs ?? 0) + s * 1000;
    else return fail('Round is not running');
    return this.hostAck(rec, socketId);
  }

  setConfig(socketId: string, p: Partial<EventConfig>): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    const cfg = parseConfig(p, false);
    if (!cfg.ok) return fail(cfg.error);
    const v = { ...cfg.v };
    if (rec.state.phase !== 'lobby') {
      // seating and prompts are fixed once the schedule exists
      delete v.hostInRotation;
      delete v.prompts;
    }
    rec.state.config = { ...rec.state.config, ...v };
    return this.hostAck(rec, socketId);
  }

  broadcastNotice(socketId: string, p: { text: string }): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const text = typeof p?.text === 'string' ? p.text.trim() : '';
    if (text.length < 1 || text.length > 200) return fail('Message must be 1-200 characters');
    h.rec.state.notice = { text, at: Date.now() };
    return this.hostAck(h.rec, socketId);
  }

  kick(socketId: string, p: { participantId: string }): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (p?.participantId === rec.hostId) return fail('Cannot kick the host');
    if (!rec.state.participants.some((x) => x.id === p?.participantId)) return fail('Participant not found');
    const sid = this.removeParticipant(rec, p.participantId);
    if (sid) this.emitter?.emitSocket(sid, 'event:error', { message: 'You were removed by the host' });
    this.scheduleCleanup(rec);
    return this.hostAck(rec, socketId);
  }

  /** Returns the target socket id and payload to forward, or null if invalid. */
  signal(socketId: string, p: { room: string; to: string; data: RtcSignal }) {
    const info = this.socketInfo.get(socketId);
    if (!info) return null;
    const rec = this.events.get(info.code);
    const round = rec?.state.currentRound;
    if (!rec || !round) return null;
    const pair = round.pairs.find((x) => x.room === p?.room);
    if (!pair || pair.b === null) return null;
    const me = info.participantId;
    if (!((pair.a === me && pair.b === p.to) || (pair.b === me && pair.a === p.to))) return null;
    const target = rec.sockets.get(p.to);
    if (!target) return null;
    return { socketId: target, payload: { room: p.room, from: me, data: p.data } };
  }

  participants(code: string): Participant[] {
    return this.events.get(code)?.state.participants ?? [];
  }

  /** Test/shutdown helper. */
  shutdown() {
    for (const code of [...this.events.keys()]) this.destroy(code);
  }
}
