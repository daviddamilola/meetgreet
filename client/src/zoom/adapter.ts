export interface ZoomParticipant { participantUUID: string; screenName: string; role: string }
export interface ZoomRoom { uuid: string; name: string; participants?: ZoomParticipant[] }
export interface ZoomConfigureOpts {
  automaticallyMoveParticipantsIntoRooms?: boolean;
  closeAfter?: number; // minutes, 0 = none
  countDown?: number; // seconds, 0 = none
  automaticallyMoveParticipantsIntoMainRoom?: boolean;
  allowParticipantsReturnToMainSession?: boolean;
}
export interface ZoomAdapter {
  readonly kind: 'real' | 'fake';
  readonly speed: number;
  init(): Promise<{ context: string; role: string; screenName: string; participantUUID: string; unsupported: string[] }>;
  getParticipants(): Promise<ZoomParticipant[]>;
  createRooms(names: string[]): Promise<ZoomRoom[]>;
  getRooms(): Promise<{ rooms: ZoomRoom[]; open: boolean }>;
  assign(participantUUID: string, roomUuid: string | null): Promise<void>; // null => main room
  configure(opts: ZoomConfigureOpts): Promise<void>;
  open(): Promise<void>;
  close(): Promise<void>;
  onChange(cb: () => void): () => void; // fires on onBreakoutRoomChange | onParticipantChange | onMeetingConfigChanged
}

/* ------------------------------------------------------------------ real */

/** Turn whatever the SDK throws into an Error that carries the Zoom error code and message. */
function toError(name: string, e: unknown): Error {
  const o = e as { code?: unknown; errorCode?: unknown; message?: unknown; reason?: unknown } | string | undefined;
  if (typeof o === 'string') return new Error(`${name}: ${o}`);
  const code = o?.code ?? o?.errorCode;
  const msg = String(o?.message ?? o?.reason ?? 'unknown error');
  const err = new Error(`${name}${code !== undefined ? ` [${String(code)}]` : ''}: ${msg}`);
  (err as Error & { code?: unknown }).code = code;
  return err;
}
async function call<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { throw toError(name, e); }
}

export const BREAKOUT_APIS = ['getBreakoutRoomList', 'createBreakoutRooms', 'configureBreakoutRooms', 'openBreakoutRooms', 'closeBreakoutRooms', 'assignParticipantToBreakoutRoom'];
const CAPABILITIES = [
  'getRunningContext', 'getUserContext', 'getMeetingUUID', 'getMeetingParticipants', 'getBreakoutRoomList', 'createBreakoutRooms',
  'configureBreakoutRooms', 'openBreakoutRooms', 'closeBreakoutRooms', 'assignParticipantToBreakoutRoom',
  'onBreakoutRoomChange', 'onParticipantChange', 'onMeetingConfigChanged',
];

/* eslint-disable @typescript-eslint/no-explicit-any */
export class RealZoomAdapter implements ZoomAdapter {
  readonly kind = 'real' as const;
  /** zoomSdk is a Proxy that warns/misbehaves when treated as a thenable, so it is imported lazily and always held inside a wrapper object. */
  private sdkBox: Promise<{ s: any }> | null = null;
  private box() { return (this.sdkBox ??= import('@zoom/appssdk').then((m) => ({ s: m.default as any }))); }
  readonly speed = 1;
  private loggedRooms = false;
  diagnostics = '';

  async init() {
    await call('config', async () => (await this.box()).s.config({ version: '0.16', popoutSize: { width: 900, height: 720 }, capabilities: CAPABILITIES } as any));
    const rc: any = await call('getRunningContext', async () => (await this.box()).s.getRunningContext());
    const uc: any = await call('getUserContext', async () => (await this.box()).s.getUserContext());
    // Which breakout APIs does this client/meeting actually allow? (error 10066 at runtime otherwise)
    let unsupported: string[] = [];
    try {
      const sup: any = await (await this.box()).s.getSupportedJsApis();
      const list: string[] = (sup?.supportedApis ?? sup?.apis ?? []).map(String);
      if (list.length) unsupported = BREAKOUT_APIS.filter((a) => !list.includes(a));
    } catch { /* older clients: ignore */ }
    return { context: String(rc?.context ?? ''), role: String(uc?.role ?? ''), screenName: String(uc?.screenName ?? ''), participantUUID: String(uc?.participantUUID ?? ''), unsupported };
  }

  async getParticipants(): Promise<ZoomParticipant[]> {
    const r: any = await call('getMeetingParticipants', async () => (await this.box()).s.getMeetingParticipants());
    return (r?.participants ?? []).map((p: any) => ({ participantUUID: String(p.participantUUID), screenName: String(p.screenName ?? p.displayName ?? ''), role: String(p.role ?? '') }));
  }

  /**
   * Normalises a BreakoutRoomsResponse defensively. The typings say rooms[] = { breakoutRoomId, name, participants?: [{participantUUID, displayName, participantStatus}] },
   * but ZOOM.md says `uuid`/`screenName`, so we accept both. Only participants with status 'joined' (or no status) count as "in the room".
   */
  private normalize(raw: any): ZoomRoom[] {
    return (raw?.rooms ?? []).map((r: any, i: number): ZoomRoom => ({
      uuid: String(r.breakoutRoomId ?? r.uuid ?? r.id ?? `room-${i}`),
      name: String(r.name ?? `Room ${i + 1}`),
      participants: (r.participants ?? [])
        .filter((p: any) => p.participantStatus === undefined || p.participantStatus === 'joined')
        .map((p: any) => ({ participantUUID: String(p.participantUUID), screenName: String(p.displayName ?? p.screenName ?? ''), role: '' })),
    }));
  }

  async createRooms(names: string[]): Promise<ZoomRoom[]> {
    const r: any = await call('createBreakoutRooms', async () => (await this.box()).s.createBreakoutRooms({ numberOfRooms: names.length, assign: 'manually', names }));
    let rooms = this.normalize(r);
    if (rooms.length === 0) rooms = this.normalize(await call('getBreakoutRoomList', async () => (await this.box()).s.getBreakoutRoomList()));
    return rooms;
  }

  /**
   * HEURISTIC for `open`: (1) a string `state` field: open if it matches /open|start|progress/ and not /clos/ (SDK typings: 'open' | 'closed');
   * (2) else a boolean `isOpen`/`open`; (3) else open if any room has a joined participant. The raw response is logged to the console once.
   */
  async getRooms(): Promise<{ rooms: ZoomRoom[]; open: boolean }> {
    const raw: any = await call('getBreakoutRoomList', async () => (await this.box()).s.getBreakoutRoomList());
    if (!this.loggedRooms) {
      this.loggedRooms = true;
      console.log('[zoom] getBreakoutRoomList raw response', JSON.stringify(raw));
      const first = raw?.rooms?.[0] ?? (Array.isArray(raw) ? raw[0] : undefined);
      this.diagnostics = `getBreakoutRoomList keys: ${Object.keys(raw ?? {}).join(',') || typeof raw}; first room keys: ${first ? Object.keys(first).join(',') : 'none'}`;
    }
    const rooms = this.normalize(raw);
    let open: boolean;
    const st = raw?.state ?? raw?.status;
    if (typeof st === 'string') open = /open|start|progress/i.test(st) && !/clos/i.test(st);
    else if (typeof raw?.isOpen === 'boolean') open = raw.isOpen;
    else if (typeof raw?.open === 'boolean') open = raw.open;
    else open = rooms.some((r) => (r.participants?.length ?? 0) > 0);
    return { rooms, open };
  }

  async assign(participantUUID: string, roomUuid: string | null) {
    await call('assignParticipantToBreakoutRoom', async () => (await this.box()).s.assignParticipantToBreakoutRoom(roomUuid ? { participantUUID, uuid: roomUuid } : { participantUUID }));
  }
  async configure(opts: ZoomConfigureOpts) { await call('configureBreakoutRooms', async () => (await this.box()).s.configureBreakoutRooms(opts)); }
  async open() { await call('openBreakoutRooms', async () => (await this.box()).s.openBreakoutRooms()); }
  async close() { await call('closeBreakoutRooms', async () => (await this.box()).s.closeBreakoutRooms()); }

  onChange(cb: () => void) {
    const events = ['onBreakoutRoomChange', 'onParticipantChange', 'onMeetingConfigChanged'] as const;
    const h = () => cb();
    for (const e of events) void this.box().then((b) => b.s.addEventListener(e, h));
    return () => { for (const e of events) void this.box().then((b) => b.s.removeEventListener(e, h)); };
  }
}

/* ------------------------------------------------------------------ fake */

interface FakeRoom { uuid: string; name: string }
export interface FakeHistoryEntry { rooms: string[][] } // names of people per room at the moment the rooms opened

/** In-memory Zoom. All delays are divided by `speed` so tests and demos can run fast. */
export class FakeZoomAdapter implements ZoomAdapter {
  readonly kind = 'fake' as const;
  participants: ZoomParticipant[];
  rooms: FakeRoom[] = [];
  assignments = new Map<string, string | null>(); // participantUUID -> room uuid
  location = new Map<string, string | null>(); // where they actually are
  isOpen = false;
  closing = false;
  cfg: ZoomConfigureOpts = {};
  history: FakeHistoryEntry[] = [];
  calls: string[] = [];
  private listeners = new Set<() => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private autoClose: ReturnType<typeof setTimeout> | null = null;
  private roomSeq = 0;
  private seq = 0;

  constructor(public readonly speed = 1) {
    const teamNames = ['Paul Nti', 'Daniel Mustapha', 'Onyedikachi Ugwu', 'Chigozirim Njoku', 'Onyekachi Irechukwu', 'Prince Okunade', 'Daniel Adesanya', 'Oluwatosin Adeyemi', 'Iyanuoluwa Oladimeji', 'John Ohiomokhare', 'Benjamin Areola', 'Michael Pirisola', 'Domenic Annobil', 'Eniola Olaleye', 'Tunde Shaba', 'Dannah Chrisidisi', 'Bolu Olamousi', 'Adagbon Obosameye', 'Oreoluwa Igbekele', 'David Adesanya', 'Godswill Chrisidisi', 'Adefolake Olanrewaju', 'Emmanuel Olujobi', 'Alice Asongafeh'];
    const useTeams = typeof location !== 'undefined' && new URLSearchParams(location.search).get('teams') === '1';
    const names = useTeams ? teamNames : ['Alice Johnson', 'Ben Okafor', 'Chloe Martin', 'Dev Patel', 'Elena Rossi', 'Farid Haddad', 'Grace Kim', 'Hiro Tanaka', 'Ines Lopez', 'Jonas Berg'];
    this.participants = [
      { participantUUID: 'fake-host', screenName: 'You (Host)', role: 'host' },
      { participantUUID: 'fake-cohost', screenName: 'Dana Cohost', role: 'coHost' },
      ...names.map((n, i) => ({ participantUUID: `fake-p${i + 1}`, screenName: n, role: 'attendee' })),
    ];
    for (const p of this.participants) this.location.set(p.participantUUID, null);
  }

  private emit() { for (const l of [...this.listeners]) l(); }
  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms / this.speed);
    this.timers.add(t);
    return t;
  }
  private err(code: number, msg: string) { const e = new Error(`${msg}`); (e as Error & { code?: number }).code = code; return e; }
  private nameOf(uuid: string) { return this.participants.find((p) => p.participantUUID === uuid)?.screenName ?? uuid; }

  async init() { return { context: 'inMeeting', role: 'host', screenName: 'You (Host)', participantUUID: 'fake-host', unsupported: [] }; }
  // Like Zoom: from the main room the host only sees people who are in the main room.
  async getParticipants() { return this.participants.filter((p) => !this.location.get(p.participantUUID)).map((p) => ({ ...p })); }

  private roomView(r: FakeRoom): ZoomRoom {
    const inRoom = this.participants.filter((p) => this.location.get(p.participantUUID) === r.uuid).map((p) => ({ ...p }));
    return { uuid: r.uuid, name: r.name, participants: inRoom };
  }
  async createRooms(names: string[]) {
    this.calls.push('createRooms');
    if (this.isOpen) throw this.err(10100, 'Rooms must be closed to create new ones');
    this.rooms = names.map((name) => ({ uuid: `fake-room-${++this.roomSeq}`, name }));
    this.assignments.clear();
    this.emit();
    return this.rooms.map((r) => this.roomView(r));
  }
  async getRooms() { return { rooms: this.rooms.map((r) => this.roomView(r)), open: this.isOpen }; }
  async assign(participantUUID: string, roomUuid: string | null) {
    this.calls.push('assign');
    if (!this.participants.some((p) => p.participantUUID === participantUUID)) throw this.err(10001, `Participant ${participantUUID} not found`);
    if (roomUuid && !this.rooms.some((r) => r.uuid === roomUuid)) throw this.err(10002, `Room ${roomUuid} not found`);
    this.assignments.set(participantUUID, roomUuid);
    if (this.isOpen && !this.closing) this.location.set(participantUUID, roomUuid);
    else if (!this.isOpen) this.location.set(participantUUID, null);
    this.emit();
  }
  async configure(opts: ZoomConfigureOpts) {
    this.calls.push('configure');
    this.cfg = { ...this.cfg, ...opts };
    if (opts.closeAfter !== undefined && this.isOpen && !this.closing) this.armAutoClose();
    this.emit();
  }
  private armAutoClose() {
    if (this.autoClose) { clearTimeout(this.autoClose); this.timers.delete(this.autoClose); this.autoClose = null; }
    const m = this.cfg.closeAfter ?? 0;
    if (m > 0) this.autoClose = this.later(m * 60000, () => { this.autoClose = null; void this.close().catch(() => {}); });
  }
  async open() {
    this.calls.push('open');
    if (this.isOpen) throw this.err(10121, 'Breakout rooms are already open');
    if (this.rooms.length === 0) throw this.err(10120, 'No breakout rooms');
    await new Promise<void>((res) => this.later(1000, res));
    this.isOpen = true;
    this.closing = false;
    for (const [p, r] of this.assignments) if (r) this.location.set(p, r);
    this.history.push({ rooms: this.rooms.map((r) => this.participants.filter((p) => this.location.get(p.participantUUID) === r.uuid).map((p) => p.screenName)) });
    this.armAutoClose();
    this.emit();
  }
  async close() {
    this.calls.push('close');
    if (!this.isOpen) throw this.err(10092, 'Breakout rooms are not open');
    if (this.closing) return;
    this.closing = true;
    if (this.autoClose) { clearTimeout(this.autoClose); this.timers.delete(this.autoClose); this.autoClose = null; }
    this.emit();
    this.later((this.cfg.countDown ?? 0) * 1000, () => {
      this.isOpen = false; this.closing = false;
      for (const p of this.participants) this.location.set(p.participantUUID, null);
      this.emit();
    });
  }
  onChange(cb: () => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb); }; }

  /* test / demo helpers */
  removeParticipant(uuid: string) {
    this.participants = this.participants.filter((p) => p.participantUUID !== uuid);
    this.location.delete(uuid); this.assignments.delete(uuid); this.emit();
  }
  /** Someone new joins the meeting (lands in the main room). Returns their UUID. */
  addParticipant(screenName: string, role = 'attendee') {
    const uuid = `late-${++this.seq}`;
    this.participants.push({ participantUUID: uuid, screenName, role });
    this.location.set(uuid, null); this.emit();
    return uuid;
  }
  /** Leave and rejoin: same screen name, new UUID. Returns the new UUID. */
  rejoin(uuid: string) {
    const p = this.participants.find((x) => x.participantUUID === uuid);
    if (!p) return null;
    this.removeParticipant(uuid);
    const nu = `${uuid}-r${++this.seq}`;
    this.participants.push({ ...p, participantUUID: nu });
    this.location.set(nu, null); this.emit();
    return nu;
  }
  uuidByName(name: string) { return this.participants.find((p) => p.screenName === name)?.participantUUID ?? null; }
  dispose() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); this.listeners.clear(); }
}

/* ------------------------------------------------------------------ selection */

export function getSpeed(): number {
  const s = Number(new URLSearchParams(location.search).get('speed'));
  return Number.isFinite(s) && s > 0 ? s : 1;
}
export function createAdapter(): ZoomAdapter {
  const qs = new URLSearchParams(location.search);
  const noZoom = !navigator.userAgent.includes('ZoomApps');
  if (qs.get('fake') === '1' || (noZoom && import.meta.env.DEV)) {
    const f = new FakeZoomAdapter(getSpeed());
    (window as unknown as { __fakeZoom?: FakeZoomAdapter }).__fakeZoom = f;
    return f;
  }
  return new RealZoomAdapter();
}
