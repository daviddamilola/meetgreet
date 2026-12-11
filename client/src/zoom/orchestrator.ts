import { buildGroupSchedule, type Group } from '../../../shared/grouping';
import type { ZoomAdapter, ZoomParticipant } from './adapter';

export type Strategy = 'return' | 'direct';
export interface Settings {
  minutes: number; seatChangeSeconds: number; strategy: Strategy; roomSize: number; rounds: number;
  teamOf?: (id: string) => string | undefined;
  /** Team lookup by screen name, for people who join after the start. */
  teamOfName?: (screenName: string) => string | undefined;
  /** Participant UUIDs never to add automatically (host, co-hosts, people left unticked at the start). */
  ignore?: string[];
}
export type Phase = 'idle' | 'opening' | 'running' | 'paused' | 'closing' | 'waitingReturn' | 'finished' | 'error';
export interface LogLine { at: number; level: 'info' | 'warn' | 'error'; text: string }
export interface OrchestratorState {
  phase: Phase;
  roundIndex: number;
  totalRounds: number;
  rounds: Group[][];
  /** per round: ids who stay in the main room (groups of one) */
  mainRoom: string[][];
  endsAt: number | null;
  pausedRemainingMs?: number;
  log: LogLine[];
  people: Record<string, ZoomParticipant>;
  /** ids (keys of `people`) that are currently missing from the meeting */
  absent: string[];
  /** ids of people who joined after the start and were folded into later rounds */
  late: string[];
  error?: string;
}
export interface OrchestratorOpts {
  /** Divides every app-side delay (round length, seat change, polls, gaps). Used by the fake adapter / tests. */
  speed?: number;
}

type Wake = 'expire' | 'rotate' | 'closed' | 'end' | 'pause' | 'resume';
interface EffGroup { uuids: string[]; ids: string[] } // current UUIDs + original ids

export class Orchestrator {
  private s: OrchestratorState;
  private cur: Record<string, string | null> = {};
  private stopped = false;
  private disposed = false;
  private wake: ((w: Wake) => void) | null = null;
  private timeouts = new Set<ReturnType<typeof setTimeout>>();
  private intervals = new Set<ReturnType<typeof setInterval>>();
  private sleepers = new Set<() => void>();
  private rooms: { uuid: string; name: string }[] = [];
  private ignore: Set<string>;
  private readonly size: number;
  private readonly speed: number;
  private readonly pollMs: number;
  private readonly gapMs: number;
  private readonly returnTimeoutMs: number;

  constructor(private adapter: ZoomAdapter, private settings: Settings, participants: ZoomParticipant[], private onState: (s: OrchestratorState) => void, opts: OrchestratorOpts = {}) {
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
    this.pollMs = 2000 / this.speed;
    this.gapMs = 150 / this.speed;
    this.returnTimeoutMs = 60000 / this.speed;
    const people: Record<string, ZoomParticipant> = {};
    for (const p of participants) { people[p.participantUUID] = { ...p }; this.cur[p.participantUUID] = p.participantUUID; }
    this.ignore = new Set(settings.ignore ?? []);
    this.size = Math.max(2, Math.min(6, Math.floor(settings.roomSize || 2)));
    const rounds = buildGroupSchedule(participants.map((p) => p.participantUUID), this.size, Math.max(1, Math.floor(settings.rounds || 1)), 1, settings.teamOf);
    const mainRoom = rounds.map((r) => r.filter((g) => g.length < 2).flat());
    this.s = { phase: 'idle', roundIndex: 0, totalRounds: rounds.length, rounds, mainRoom, endsAt: null, log: [], people, absent: [], late: [] };
  }

  /** Team of a person by id, falling back to their screen name for late joiners. */
  private teamOfId = (id: string): string | undefined => this.settings.teamOf?.(id) ?? this.settings.teamOfName?.(this.s.people[id]?.screenName ?? '');

  /** Rebuild rounds `from` onwards for the current roster, remembering who has already met. */
  private reschedule(from: number) {
    const played = this.s.rounds.slice(0, from);
    const left = this.s.totalRounds - from;
    const ids = Object.keys(this.s.people);
    const rest = left > 0 && ids.length >= 2 ? buildGroupSchedule(ids, this.size, left, 1 + from, this.teamOfId, played) : [];
    const rounds = [...played, ...rest];
    this.s = { ...this.s, rounds, mainRoom: rounds.map((r) => r.filter((g) => g.length < 2).flat()) };
    this.emit();
  }

  /** Take someone out of the rotation (from the next round on) and stop adding them back automatically. */
  exclude(id: string) {
    const p = this.s.people[id];
    if (!p) return;
    this.ignore.add(p.participantUUID);
    if (this.cur[id]) this.ignore.add(this.cur[id] as string);
    const people = { ...this.s.people }; delete people[id]; delete this.cur[id];
    this.s = { ...this.s, people, absent: this.s.absent.filter((x) => x !== id), late: this.s.late.filter((x) => x !== id) };
    const from = this.s.phase === 'opening' ? this.s.roundIndex : this.s.roundIndex + 1;
    this.reschedule(Math.min(from, this.s.totalRounds));
    this.log('info', `${p.screenName} is out of the rotation from round ${Math.min(from, this.s.totalRounds - 1) + 1}; they stay in the main room.`);
  }

  get state() { return this.s; }

  /* ---------------- public controls ---------------- */
  start() {
    if (this.s.phase !== 'idle') return;
    this.log('info', `Starting: ${this.s.totalRounds} rounds, ${this.settings.minutes} min each, strategy "${this.settings.strategy}".`);
    if (this.settings.strategy === 'return' && !Number.isInteger(this.settings.minutes)) this.log('info', `${this.settings.minutes} min is not a whole number: Zoom's own timer is set to ${Math.ceil(this.settings.minutes)} min, and this app closes the rooms early at ${this.settings.minutes} min.`);
    void this.runLoop().catch((e) => this.fail(e));
  }
  pause() {
    if (this.s.phase !== 'running') return;
    const rem = Math.max(0, (this.s.endsAt ?? Date.now()) - Date.now());
    this.s = { ...this.s, phase: 'paused', pausedRemainingMs: rem, endsAt: null };
    this.log('info', 'Paused.');
    if (this.settings.strategy === 'return') {
      this.adapter.configure({ closeAfter: 0 }).catch((e) => this.log('warn', `Could not stop Zoom's close timer: ${msg(e)}`));
    }
    this.wake?.('pause');
  }
  resume() {
    if (this.s.phase !== 'paused') return;
    const rem = this.s.pausedRemainingMs ?? 0;
    this.s = { ...this.s, phase: 'running', endsAt: Date.now() + rem, pausedRemainingMs: undefined };
    this.log('info', 'Resumed.');
    if (this.settings.strategy === 'return') {
      // Approximation: Zoom's closeAfter is whole minutes, so we round the remainder UP. The app timer fires first and closes the rooms itself.
      const mins = Math.max(1, Math.ceil((rem * this.speed) / 60000));
      this.adapter.configure({ closeAfter: mins }).catch((e) => this.log('warn', `Could not restore Zoom's close timer: ${msg(e)}`));
    }
    this.wake?.('resume');
  }
  rotateNow() {
    if (this.s.phase !== 'running' && this.s.phase !== 'paused') return;
    this.log('info', 'Rotating now.');
    this.wake?.('rotate');
  }
  end() {
    if (this.s.phase === 'finished' || this.stopped) return;
    this.stopped = true;
    this.clearTimers();
    this.sleepers.forEach((f) => f());
    this.wake?.('end');
    this.log('info', 'Ending rotation.');
    void (async () => {
      await this.closeIfOpen();
      this.s = { ...this.s, phase: 'finished', endsAt: null, pausedRemainingMs: undefined };
      this.emit();
    })();
  }
  dispose() {
    this.disposed = true; this.stopped = true;
    this.clearTimers();
    this.sleepers.forEach((f) => f());
    this.wake?.('end');
  }

  /* ---------------- plumbing ---------------- */
  private emit() { if (!this.disposed) this.onState({ ...this.s, log: [...this.s.log], people: { ...this.s.people }, absent: [...this.s.absent], late: [...this.s.late] }); }
  private log(level: LogLine['level'], text: string) {
    this.s = { ...this.s, log: [...this.s.log, { at: Date.now(), level, text }].slice(-300) };
    this.emit();
  }
  private setPhase(phase: Phase, endsAt: number | null = null) {
    if (this.stopped) return;
    this.s = { ...this.s, phase, endsAt };
    this.emit();
  }
  private fail(e: unknown) {
    if (this.stopped) return;
    this.log('error', msg(e));
    this.s = { ...this.s, phase: 'error', error: msg(e), endsAt: null };
    this.emit();
  }
  private clearTimers() {
    this.timeouts.forEach(clearTimeout); this.timeouts.clear();
    this.intervals.forEach(clearInterval); this.intervals.clear();
  }
  private sleep(ms: number) {
    return new Promise<void>((res) => {
      if (this.stopped) return res();
      const done = () => { clearTimeout(t); this.sleepers.delete(done); res(); };
      const t = setTimeout(done, Math.max(0, ms));
      this.sleepers.add(done);
    });
  }
  private roundMs() { return (this.settings.minutes * 60000) / this.speed; }
  private seatMs() { return (this.settings.seatChangeSeconds * 1000) / this.speed; }

  /* ---------------- main loop ---------------- */
  private async runLoop() {
    const { strategy } = this.settings;
    const total = this.s.totalRounds;
    for (let r = 0; r < total && !this.stopped; r++) {
      this.s = { ...this.s, roundIndex: r }; this.emit();
      if (strategy === 'return') await this.roundReturn(r); else await this.roundDirect(r);
    }
    if (this.stopped) return;
    if (strategy === 'direct') { this.setPhase('closing'); await this.closeIfOpen(); }
    this.log('info', 'Rotation finished.');
    this.setPhase('finished');
  }

  /** Everyone the host can see: main-room participants plus people listed inside breakout rooms. */
  private async locate(): Promise<{ list: ZoomParticipant[]; where: Map<string, string | null>; open: boolean }> {
    const where = new Map<string, string | null>();
    const list: ZoomParticipant[] = [];
    const main = await this.adapter.getParticipants();
    for (const p of main) { list.push(p); where.set(p.participantUUID, null); }
    let open = false;
    try {
      const rooms = await this.adapter.getRooms();
      open = rooms.open;
      if (!this.loggedRoomShape) {
        this.loggedRoomShape = true;
        const diag = (this.adapter as { diagnostics?: string }).diagnostics;
        this.log('info', `Room list check: open=${open}, ${rooms.rooms.length} rooms, ${rooms.rooms.reduce((n, r) => n + (r.participants?.length ?? 0), 0)} people listed in rooms.${diag ? ' ' + diag : ''}`);
      }
      for (const r of rooms.rooms) for (const p of r.participants ?? []) if (!where.has(p.participantUUID)) { list.push({ ...p, role: p.role ?? '' }); where.set(p.participantUUID, r.uuid); }
    } catch (e) { this.log('warn', `Could not read the room list: ${msg(e)}`); }
    return { list, where, open };
  }

  /** Re-fetch participants (main room and rooms) and re-match missing UUIDs by screen name. */
  private async refreshPeople(round = this.s.roundIndex): Promise<Map<string, string | null>> {
    let list: ZoomParticipant[]; let where = new Map<string, string | null>();
    try { ({ list, where } = await this.locate()); } catch (e) { this.log('warn', `Could not refresh participants: ${msg(e)}`); return where; }
    const byUuid = new Map(list.map((p) => [p.participantUUID, p]));
    const claimed = new Set<string>();
    for (const id of Object.keys(this.s.people)) { const c = this.cur[id]; if (c && byUuid.has(c)) claimed.add(c); }
    const people = { ...this.s.people };
    const absent: string[] = [];
    for (const id of Object.keys(people)) {
      const c = this.cur[id];
      if (c && byUuid.has(c)) continue;
      const name = people[id].screenName;
      const match = list.find((p) => p.screenName === name && !claimed.has(p.participantUUID));
      if (match) {
        claimed.add(match.participantUUID);
        this.cur[id] = match.participantUUID;
        people[id] = { ...people[id], participantUUID: match.participantUUID };
        this.log('warn', `${name} rejoined with a new id; re-matched by name.`);
      } else {
        if (c) this.log('error', `${name} is not in the meeting right now; they sit out this round and rejoin when they are back.`);
        this.cur[id] = null;
        absent.push(id);
      }
    }
    // Newcomers: visible, not matched to anyone in the roster, not staff, not deliberately left out.
    const late = [...this.s.late];
    const added: string[] = [];
    for (const p of list) {
      if (claimed.has(p.participantUUID) || this.ignore.has(p.participantUUID) || /host/i.test(p.role ?? '')) continue;
      if (Object.values(people).some((x) => x.participantUUID === p.participantUUID)) continue;
      people[p.participantUUID] = { ...p };
      this.cur[p.participantUUID] = p.participantUUID;
      late.push(p.participantUUID); added.push(p.participantUUID);
    }
    this.s = { ...this.s, people, absent, late };
    if (added.length) {
      this.reschedule(round);
      const team = (id: string) => { const t = this.teamOfId(id); return t ? ` (${t})` : ''; };
      this.log('info', `${added.map((id) => people[id].screenName + team(id)).join(', ')} joined late and ${added.length === 1 ? 'is' : 'are'} in from round ${round + 1}. Later rounds were replanned.`);
    }
    this.emit();
    return where;
  }

  private effectiveGroups(r: number): { groups: EffGroup[]; present: string[] } {
    const groups: EffGroup[] = [];
    const strays: { id: string; missing: string[] }[] = [];
    for (const g of this.s.rounds[r]) {
      if (g.length < 2) continue;
      const here = g.filter((id) => this.cur[id]);
      const missing = g.filter((id) => !this.cur[id]);
      if (here.length >= 2) groups.push({ uuids: here.map((id) => this.cur[id] as string), ids: here });
      else if (here.length === 1) strays.push({ id: here[0], missing });
    }
    // Someone whose room-mates are all missing joins the smallest room instead of sitting out.
    for (const st of strays) {
      if (!groups.length) { this.log('warn', `${this.nm(st.missing[0])} is missing, so ${this.nm(st.id)} stays in the main room this round.`); continue; }
      let gi = 0; groups.forEach((g, i) => { if (g.ids.length < groups[gi].ids.length) gi = i; });
      groups[gi].ids.push(st.id); groups[gi].uuids.push(this.cur[st.id] as string);
      this.log('warn', `${this.nm(st.missing[0])} is missing, so ${this.nm(st.id)} joins ${groups[gi].ids.filter((x) => x !== st.id).map((x) => this.nm(x)).join(' and ')} this round.`);
    }
    const present = Object.keys(this.s.people).map((id) => this.cur[id]).filter((u): u is string => !!u);
    return { groups, present };
  }
  private nm(id: string) { return this.s.people[id]?.screenName ?? id; }

  private loggedRoomShape = false;
  private async assignAll(items: { uuid: string; room: string | null }[]) {
    for (let i = 0; i < items.length && !this.stopped; i++) {
      const it = items[i];
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 4 && !this.stopped; attempt++) {
        try { await this.adapter.assign(it.uuid, it.room); lastErr = null; break; }
        catch (e) {
          lastErr = e;
          const m = msg(e);
          if (!/\[(10078|10103|10083)\]/.test(m) || attempt === 3) break; // only retry "not in room / assign failed / changing rooms"
          this.log('warn', `Moving ${this.nameByUuid(it.uuid)} failed (${m}); retrying in 2 s…`);
          await this.sleep(2000);
        }
      }
      if (lastErr) this.log('error', `Could not move ${this.nameByUuid(it.uuid)}: ${msg(lastErr)}`);
      if (i < items.length - 1) await this.sleep(this.gapMs);
    }
  }
  private nameByUuid(u: string) {
    return Object.values(this.s.people).find((p) => p.participantUUID === u)?.screenName ?? u;
  }
  private roomFor(i: number, names: string[]) {
    return this.rooms.find((r) => r.name === names[i]) ?? this.rooms[i];
  }

  /* ---------------- strategy: return to main room ---------------- */
  private async roundReturn(r: number) {
    this.setPhase('opening');
    await this.refreshPeople();
    if (this.stopped) return;
    const { groups, present } = this.effectiveGroups(r);
    if (groups.length === 0) { this.log('warn', `Round ${r + 1} has nobody to group; skipping.`); return; }
    const names = groups.map((_, i) => `Room ${i + 1}`);
    this.log('info', `Round ${r + 1}: creating ${names.length} rooms.`);
    this.rooms = (await this.adapter.createRooms(names)).map((x) => ({ uuid: x.uuid, name: x.name }));
    if (this.rooms.length < names.length) throw new Error(`Zoom created ${this.rooms.length} rooms, expected ${names.length}.`);
    await this.assignAll(groups.flatMap((g, i) => { const room = this.roomFor(i, names).uuid; return g.uuids.map((uuid) => ({ uuid, room })); }));
    if (this.stopped) return;
    await this.adapter.configure({
      automaticallyMoveParticipantsIntoRooms: true, closeAfter: Math.ceil(this.settings.minutes), countDown: this.settings.seatChangeSeconds,
      automaticallyMoveParticipantsIntoMainRoom: true, allowParticipantsReturnToMainSession: false,
    });
    if (this.stopped) return;
    await this.adapter.open();
    if (this.stopped) return;
    this.log('info', `Round ${r + 1} is running.`);
    this.setPhase('running', Date.now() + this.roundMs());
    const why = await this.runTimer(true);
    if (this.stopped) return;
    this.log('info', why === 'rotate' ? 'Closing rooms early.' : why === 'closed' ? 'Zoom closed the rooms.' : 'Time is up; closing rooms.');
    this.setPhase('closing');
    await this.closeIfOpen();
    if (this.stopped) return;
    await this.waitReturn(present);
  }

  private async closeIfOpen() {
    try {
      const { open } = await this.adapter.getRooms();
      if (open) await this.adapter.close();
    } catch (e) { this.log('warn', `Closing rooms: ${msg(e)}`); }
  }

  private async waitReturn(present: string[]) {
    this.setPhase('waitingReturn');
    const deadline = Date.now() + this.returnTimeoutMs;
    const nameOf = (u: string) => this.nameByUuid(u);
    let lastMissing = '';
    for (;;) {
      if (this.stopped) return;
      try {
        // From the main room the host's participant list only shows people who are back in the main room,
        // so "visible (by id, or by name for people who came back with a new id)" is the signal we trust.
        const [parts, { open }] = await Promise.all([this.adapter.getParticipants(), this.adapter.getRooms()]);
        const ids = new Set(parts.map((p) => p.participantUUID));
        const names = new Set(parts.map((p) => p.screenName));
        const missing = present.filter((u) => !ids.has(u) && !names.has(nameOf(u)));
        if (missing.length === 0 && !open) { this.log('info', 'Everyone is back in the main room.'); return; }
        const key = missing.length ? missing.map(nameOf).join(', ') : 'the rooms to close';
        if (key !== lastMissing) { lastMissing = key; this.log('info', `Waiting for ${key} to return to the main room…`); }
      } catch (e) { this.log('warn', `Polling for return: ${msg(e)}`); }
      if (Date.now() > deadline) { this.log('warn', `Not everyone came back within ${Math.round(this.returnTimeoutMs / 1000)} s; continuing with whoever is here.`); return; }
      await this.sleep(this.pollMs);
    }
  }

  /* ---------------- strategy: move directly ---------------- */
  private async roundDirect(r: number) {
    const t0 = Date.now();
    this.setPhase('opening', t0 + this.seatMs());
    const where = await this.refreshPeople();
    if (this.stopped) return;
    const { groups } = this.effectiveGroups(r);
    if (r === 0) {
      const k = Math.max(1, ...this.s.rounds.map((rd) => rd.filter((g) => g.length >= 2).length));
      const names = Array.from({ length: k }, (_, i) => `Room ${i + 1}`);
      this.log('info', `Creating ${k} rooms.`);
      this.rooms = (await this.adapter.createRooms(names)).map((x) => ({ uuid: x.uuid, name: x.name }));
    }
    const moves: { uuid: string; room: string | null }[] = [];
    if (groups.length > this.rooms.length) {
      // Rooms were created once at the start; a bigger roster now needs more. Fold the extra groups into the smallest existing ones.
      const extra = groups.splice(this.rooms.length);
      for (const g of extra) { let gi = 0; groups.forEach((x, i) => { if (x.ids.length < groups[gi].ids.length) gi = i; }); groups[gi].ids.push(...g.ids); groups[gi].uuids.push(...g.uuids); }
      this.log('warn', `Only ${this.rooms.length} rooms exist in this mode, so ${extra.length} extra group${extra.length === 1 ? '' : 's'} joined other rooms.`);
    }
    groups.forEach((g, i) => { const room = this.rooms[i]?.uuid ?? null; for (const uuid of g.uuids) moves.push({ uuid, room }); });
    const inPair = new Set(moves.map((m) => m.uuid));
    if (r > 0) for (const u of Object.values(this.cur)) if (u && !inPair.has(u)) moves.push({ uuid: u, room: null }); // people staying with the host wait in the main room
    // Zoom rejects a no-op move (error 10078 when sending someone to the main room who is already there), so skip those.
    const needed = moves.filter((m) => !(r > 0 && where.has(m.uuid) && (where.get(m.uuid) ?? null) === m.room));
    const skipped = moves.length - needed.length;
    if (skipped) this.log('info', `${skipped} ${skipped === 1 ? 'person is' : 'people are'} already where they need to be.`);
    await this.assignAll(needed);
    if (this.stopped) return;
    if (r === 0) {
      await this.adapter.configure({ automaticallyMoveParticipantsIntoRooms: true, closeAfter: 0, countDown: 0, allowParticipantsReturnToMainSession: false });
      if (this.stopped) return;
      await this.adapter.open();
      if (this.stopped) return;
    }
    await this.sleep(this.seatMs() - (Date.now() - t0));
    if (this.stopped) return;
    this.log('info', `Round ${r + 1} is running.`);
    this.setPhase('running', Date.now() + this.roundMs());
    await this.runTimer(false);
  }

  /* ---------------- timer with pause/resume ---------------- */
  private async runTimer(watchClosed: boolean): Promise<Wake> {
    let closedReads = 0;
    for (;;) {
      const why = await new Promise<Wake>((res) => {
        this.wake = res;
        if (this.s.phase !== 'running' && this.s.phase !== 'paused') return res('end');
        if (this.s.phase === 'running') {
          this.timeouts.add(setTimeout(() => res('expire'), Math.max(0, (this.s.endsAt ?? 0) - Date.now())));
          if (watchClosed) {
            this.intervals.add(setInterval(() => {
              this.adapter.getRooms().then(({ open }) => { closedReads = open ? 0 : closedReads + 1; if (closedReads >= 2) res('closed'); }).catch(() => {});
            }, this.pollMs));
          }
        }
      });
      this.wake = null;
      this.clearTimers();
      if (why === 'pause' || why === 'resume') { closedReads = 0; continue; }
      return why;
    }
  }
}

function msg(e: unknown) { return e instanceof Error ? e.message : String(e); }
