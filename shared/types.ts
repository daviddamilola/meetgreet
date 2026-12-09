// Shared contract between server and client. Do not change without updating both.

export type EventPhase = 'lobby' | 'running' | 'paused' | 'finished';

export interface Participant {
  id: string;        // stable id stored in localStorage by the client
  name: string;
  connected: boolean;
}

export interface Pair {
  a: string;          // participant id
  b: string | null;   // null => participant `a` sits out this round (odd count)
  room: string;       // unique room id for this pair in this round
}

export interface Round {
  index: number;        // 0-based
  pairs: Pair[];
  startedAt: number;    // epoch ms
  endsAt: number;       // epoch ms
}

export interface EventState {
  code: string;                 // 6-char join code
  title: string;
  hostToken?: string;           // only sent to the host
  phase: EventPhase;
  roundMinutes: number;
  participants: Participant[];
  totalRounds: number;          // n or n-1, 0 while in lobby
  currentRound: Round | null;
  pausedRemainingMs?: number;   // set when phase==='paused'
  serverNow: number;            // epoch ms, for clock-skew correction
}

// ---------- Socket.IO events ----------
// Client -> Server
export interface ClientToServer {
  // host creates an event; receives state including hostToken
  'event:create': (p: { title: string; roundMinutes: number; hostName: string; hostId: string }, cb: (res: Ack<EventState>) => void) => void;
  'event:join': (p: { code: string; name: string; participantId: string; hostToken?: string }, cb: (res: Ack<EventState>) => void) => void;
  'event:leave': () => void;
  // host-only (must have joined with hostToken)
  'host:start': (cb: (res: Ack<EventState>) => void) => void;   // lobby -> running, builds schedule for current participants
  'host:next': (cb: (res: Ack<EventState>) => void) => void;    // skip to next round now
  'host:pause': (cb: (res: Ack<EventState>) => void) => void;
  'host:resume': (cb: (res: Ack<EventState>) => void) => void;
  'host:setMinutes': (p: { roundMinutes: number }, cb: (res: Ack<EventState>) => void) => void;
  'host:kick': (p: { participantId: string }, cb: (res: Ack<EventState>) => void) => void;
  // WebRTC signaling, relayed only to the other peer in the same room
  'rtc:signal': (p: { room: string; to: string; data: RtcSignal }) => void;
}

// Server -> Client
export interface ServerToClient {
  'event:state': (state: EventState) => void;                     // full state broadcast on any change
  'event:tick': (p: { serverNow: number; endsAt: number }) => void; // every 1s during running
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
