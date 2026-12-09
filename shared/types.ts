// Shared contract between server and client. Do not change without updating both.

export type EventPhase = 'lobby' | 'rotating' | 'running' | 'paused' | 'finished';
export type Role = 'idea' | 'builder' | 'designer';
export const ROLE_LABEL: Record<Role, string> = { idea: 'Idea-holder', builder: 'Builder', designer: 'Designer' };
export type CallStatus = 'idle' | 'connecting' | 'connected' | 'failed';

export interface Participant {
  id: string;        // stable id stored in localStorage by the client
  name: string;
  role: Role;
  line: string;      // one-liner shown to the people they meet
  connected: boolean;
  callStatus: CallStatus; // what this participant last reported about their current call
  isHost: boolean;
}

export interface Pair {
  a: string;          // participant id (inner ring)
  b: string | null;   // participant id (outer ring); null => `a` takes a breather this round
  room: string;       // unique room id for this pair in this round
}

export interface Round {
  index: number;        // 0-based
  pairs: Pair[];
  startedAt: number;    // epoch ms (0 while rotating)
  endsAt: number;       // epoch ms: end of the chat (running/paused) or end of the seat change (rotating)
  prompt: string | null; // conversation opener for this round, null if prompts are off
}

export interface EventConfig {
  title: string;
  roundMinutes: number;      // 2..180
  expected: number;          // people expected, for the lobby ring
  hostInRotation: boolean;   // host takes a seat like everyone else
  timeBoxMinutes: number | null; // null => everyone meets everyone; else rounds are capped to fit
  prompts: boolean;          // show a conversation opener each round
}

export const ROTATE_SECONDS = 15;

export interface Notice { text: string; at: number; }

export interface EventState {
  code: string;                 // 6-char join code
  config: EventConfig;
  hostId: string;
  hostToken?: string;           // only sent to the host
  phase: EventPhase;
  participants: Participant[];
  totalRounds: number;          // rounds that will be played (after time box cap); 0 while in lobby
  currentRound: Round | null;   // while 'rotating' this is the UPCOMING round
  nextRound: Round | null;      // the round after currentRound (pairs only), null if none
  pausedRemainingMs?: number;   // set when phase==='paused'
  notice: Notice | null;        // last host broadcast
  serverNow: number;            // epoch ms, for clock-skew correction
  me: {                         // personalised per socket
    stars: string[];            // participant ids I starred ("would team up")
    matches: string[];          // mutual stars; only filled when phase==='finished'
    met: string[];              // participant ids I have been paired with in rounds that already ran
  };
}

export interface Profile { name: string; role: Role; line: string; }

// ---------- Socket.IO events ----------
// Client -> Server
export interface ClientToServer {
  'event:create': (p: { config: EventConfig; host: Profile; hostId: string }, cb: (res: Ack<EventState>) => void) => void;
  'event:join': (p: { code: string; participantId: string; profile: Profile; hostToken?: string }, cb: (res: Ack<EventState>) => void) => void;
  'event:leave': () => void;
  'me:update': (p: Partial<Profile>, cb: (res: Ack<EventState>) => void) => void;
  'me:star': (p: { participantId: string; on: boolean }, cb: (res: Ack<EventState>) => void) => void;
  'call:status': (p: { room: string; status: CallStatus }) => void;
  // host-only (must have joined with hostToken)
  'host:start': (cb: (res: Ack<EventState>) => void) => void;   // lobby -> rotating (round 0), schedule built for connected participants
  'host:next': (cb: (res: Ack<EventState>) => void) => void;    // end this round now -> rotating into the next (or finished)
  'host:pause': (cb: (res: Ack<EventState>) => void) => void;
  'host:resume': (cb: (res: Ack<EventState>) => void) => void;
  'host:extend': (p: { seconds: number }, cb: (res: Ack<EventState>) => void) => void; // add time to the current round
  'host:setConfig': (p: Partial<EventConfig>, cb: (res: Ack<EventState>) => void) => void;
  'host:broadcast': (p: { text: string }, cb: (res: Ack<EventState>) => void) => void;
  'host:kick': (p: { participantId: string }, cb: (res: Ack<EventState>) => void) => void;
  // WebRTC signaling, relayed only to the other peer in the same room
  'rtc:signal': (p: { room: string; to: string; data: RtcSignal }) => void;
}

// Server -> Client
export interface ServerToClient {
  'event:state': (state: EventState) => void;                     // full state on any change (personalised per socket)
  'event:tick': (p: { serverNow: number; endsAt: number; phase: EventPhase }) => void; // every 1s while rotating/running
  'rtc:signal': (p: { room: string; from: string; data: RtcSignal }) => void;
  'event:error': (p: { message: string }) => void;
}

export type RtcSignal =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; candidate: RTCIceCandidateInit };

export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

// Polite/impolite roles: lexicographically smaller participant id is the offerer.
export function isOfferer(myId: string, peerId: string): boolean {
  return myId < peerId;
}

/** Rounds a full rotation takes for n people: n-1 (even) or n (odd, one breather each round). */
export function fullRounds(n: number): number { return n < 2 ? 0 : n % 2 === 0 ? n - 1 : n; }

/** Rounds that fit a time box, counting the seat change between rounds. */
export function cappedRounds(n: number, roundMinutes: number, timeBoxMinutes: number | null): number {
  const full = fullRounds(n);
  if (timeBoxMinutes == null) return full;
  const per = roundMinutes + ROTATE_SECONDS / 60;
  return Math.max(1, Math.min(full, Math.floor(timeBoxMinutes / per)));
}

/** Pair helpers */
export function pairOf(round: Round | null, id: string): Pair | null {
  return round?.pairs.find((p) => p.a === id || p.b === id) ?? null;
}
export function peerOf(round: Round | null, id: string): string | null {
  const p = pairOf(round, id);
  return p ? (p.a === id ? p.b : p.a) : null;
}
