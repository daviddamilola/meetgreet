import { Injectable } from '@nestjs/common';
import { customAlphabet, nanoid } from 'nanoid';
import type { Ack, EventState, Pair, Participant, RtcSignal } from '../../../shared/types';
import { buildSchedule } from '../../../shared/pairing';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = customAlphabet(CODE_ALPHABET, 6);
const CLEANUP_MS = 2 * 60 * 60 * 1000;

/** Minimal output channel, implemented by the gateway (and by fakes in tests). */
export interface Emitter {
  emitRoom(room: string, event: string, payload: unknown, exceptSocketIds?: string[]): void;
  emitSocket(socketId: string, event: string, payload: unknown): void;
}

interface EventRecord {
  state: EventState; // includes hostToken
  hostId: string;
  schedule: Pair[][];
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

export const roomName = (code: string) => `event:${code}`;

@Injectable()
export class EventsService {
  private events = new Map<string, EventRecord>();
  private socketInfo = new Map<string, SocketInfo>();
  private emitter: Emitter | null = null;

  setEmitter(e: Emitter) {
    this.emitter = e;
  }

  // ---------- helpers ----------
  private publicState(rec: EventState): EventState {
    const { hostToken: _t, ...rest } = rec;
    return { ...rest, serverNow: Date.now() };
  }
  private fullState(rec: EventState): EventState {
    return { ...rec, serverNow: Date.now() };
  }

  /** State as seen by a specific socket. */
  stateFor(code: string, socketId: string): EventState | null {
    const rec = this.events.get(code);
    if (!rec) return null;
    return rec.hostSockets.has(socketId) ? this.fullState(rec.state) : this.publicState(rec.state);
  }

  getState(code: string): EventState | undefined {
    const rec = this.events.get(code);
    return rec ? this.fullState(rec.state) : undefined;
  }

  private broadcast(rec: EventRecord) {
    if (!this.emitter) return;
    const room = roomName(rec.state.code);
    const hosts = [...rec.hostSockets];
    this.emitter.emitRoom(room, 'event:state', this.publicState(rec.state), hosts);
    for (const h of hosts) this.emitter.emitSocket(h, 'event:state', this.fullState(rec.state));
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

  /** Called every second; public for tests. */
  tick(code: string) {
    const rec = this.events.get(code);
    if (!rec || rec.state.phase !== 'running' || !rec.state.currentRound) return;
    const now = Date.now();
    if (now >= rec.state.currentRound.endsAt) {
      this.advance(rec);
      this.broadcast(rec);
      return;
    }
    this.emitter?.emitRoom(roomName(code), 'event:tick', {
      serverNow: now,
      endsAt: rec.state.currentRound.endsAt,
    });
  }

  private startRound(rec: EventRecord, index: number) {
    const now = Date.now();
    rec.state.currentRound = {
      index,
      pairs: rec.schedule[index],
      startedAt: now,
      endsAt: now + rec.state.roundMinutes * 60000,
    };
    rec.state.phase = 'running';
    delete rec.state.pausedRemainingMs;
  }

  private advance(rec: EventRecord) {
    const cur = rec.state.currentRound;
    const next = (cur?.index ?? -1) + 1;
    if (next >= rec.schedule.length) {
      rec.state.phase = 'finished';
      rec.state.currentRound = null;
      delete rec.state.pausedRemainingMs;
      this.stopTimer(rec);
    } else {
      this.startRound(rec, next);
      if (!rec.timer) this.startTimer(rec);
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
  create(
    socketId: string,
    p: { title: string; roundMinutes: number; hostName: string; hostId: string },
  ): Ack<EventState> {
    const hostName = p?.hostName?.trim();
    const hostId = p?.hostId?.trim();
    if (!hostName || !hostId) return fail('Host name and id are required');
    const minutes = Number(p.roundMinutes);
    if (!(minutes > 0 && minutes <= 180)) return fail('Invalid round length');
    let code = makeCode();
    while (this.events.has(code)) code = makeCode();
    const rec: EventRecord = {
      state: {
        code,
        title: (p.title ?? '').trim() || 'Speed Meet',
        hostToken: nanoid(24),
        phase: 'lobby',
        roundMinutes: minutes,
        participants: [{ id: hostId, name: hostName, connected: true }],
        totalRounds: 0,
        currentRound: null,
        serverNow: Date.now(),
      },
      hostId,
      schedule: [],
      sockets: new Map(),
      hostSockets: new Set(),
      timer: null,
      cleanupTimer: null,
    };
    this.events.set(code, rec);
    this.attach(rec, socketId, hostId, true);
    this.scheduleCleanup(rec);
    return ok(this.fullState(rec.state));
  }

  join(
    socketId: string,
    p: { code: string; name: string; participantId: string; hostToken?: string },
  ): Ack<EventState> {
    const code = (p?.code ?? '').trim().toUpperCase();
    const rec = this.events.get(code);
    if (!rec) return fail('Event not found');
    const name = p.name?.trim();
    const pid = p.participantId?.trim();
    if (!name || !pid) return fail('Name and participant id are required');
    const isHost = !!p.hostToken && p.hostToken === rec.state.hostToken;
    let part = rec.state.participants.find((x) => x.id === pid);
    if (part) {
      part.connected = true;
      part.name = name;
    } else {
      part = { id: pid, name, connected: true };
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

  leave(socketId: string): string | undefined {
    const info = this.socketInfo.get(socketId);
    if (!info) return;
    const rec = this.events.get(info.code);
    if (rec) {
      if (rec.state.phase === 'lobby' && info.participantId !== rec.hostId) {
        rec.state.participants = rec.state.participants.filter((x) => x.id !== info.participantId);
        rec.sockets.delete(info.participantId);
        this.socketInfo.delete(socketId);
        rec.hostSockets.delete(socketId);
        this.scheduleCleanup(rec);
        this.broadcast(rec);
        return info.code;
      }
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
    if (part) part.connected = false;
    this.scheduleCleanup(rec);
    this.broadcast(rec);
  }

  start(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'lobby') return fail('Event already started');
    const ids = this.connectedIds(rec);
    if (ids.length < 2) return fail('Need at least 2 connected participants');
    rec.schedule = buildSchedule(ids, rec.state.code);
    rec.state.totalRounds = rec.schedule.length;
    this.startRound(rec, 0);
    this.startTimer(rec);
    this.broadcast(rec);
    return ok(this.fullState(rec.state));
  }

  next(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'running' && rec.state.phase !== 'paused') return fail('Event is not in progress');
    this.advance(rec);
    this.broadcast(rec);
    return ok(this.fullState(rec.state));
  }

  pause(socketId: string): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (rec.state.phase !== 'running' || !rec.state.currentRound) return fail('Event is not running');
    rec.state.pausedRemainingMs = Math.max(0, rec.state.currentRound.endsAt - Date.now());
    rec.state.phase = 'paused';
    this.stopTimer(rec);
    this.broadcast(rec);
    return ok(this.fullState(rec.state));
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
    this.broadcast(rec);
    return ok(this.fullState(rec.state));
  }

  setMinutes(socketId: string, p: { roundMinutes: number }): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const m = Number(p?.roundMinutes);
    if (!(m > 0 && m <= 180)) return fail('Invalid round length');
    h.rec.state.roundMinutes = m;
    this.broadcast(h.rec);
    return ok(this.fullState(h.rec.state));
  }

  kick(socketId: string, p: { participantId: string }): Ack<EventState> {
    const h = this.hostRecord(socketId);
    if ('error' in h) return fail(h.error);
    const rec = h.rec;
    if (p?.participantId === rec.hostId) return fail('Cannot kick the host');
    if (!rec.state.participants.some((x) => x.id === p?.participantId)) return fail('Participant not found');
    rec.state.participants = rec.state.participants.filter((x) => x.id !== p.participantId);
    const sid = rec.sockets.get(p.participantId);
    if (sid) {
      rec.sockets.delete(p.participantId);
      this.socketInfo.delete(sid);
      rec.hostSockets.delete(sid);
      this.emitter?.emitSocket(sid, 'event:error', { message: 'You were removed by the host' });
    }
    this.scheduleCleanup(rec);
    this.broadcast(rec);
    return ok(this.fullState(rec.state));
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
