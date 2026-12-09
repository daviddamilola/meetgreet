import { useEffect, useRef, useState } from 'react';
import { ROLE_LABEL, pairOf, peerOf, type EventState } from '../../../shared/types';
import type { useLocalMedia } from '../hooks/useLocalMedia';
import type { CallStatus } from '../hooks/useCall';
import { getSocket } from '../hooks/useSocket';
import { beep } from '../lib/beep';
import VideoCall from '../components/VideoCall';
import TimerRing, { useRemaining } from '../components/TimerRing';
import { D, DarkPage, DarkHeader, Eyebrow, RoleChip, cardStyle, pillStyle, roundBtnStyle, MicIcon, MicOffIcon, CameraIcon, CameraOffIcon, StarIcon, NoteInput, first } from '../components/dark';

interface Props { state: EventState; myId: string; offset: number; endsAt: number | null; media: ReturnType<typeof useLocalMedia>; isHost: boolean }

export default function Round({ state, myId, offset, endsAt, media }: Props) {
  const round = state.currentRound;
  const pair = pairOf(round, myId);
  const peerId = peerOf(round, myId);
  const peer = state.participants.find((p) => p.id === peerId);
  const me = state.participants.find((p) => p.id === myId);
  const nextId = peerOf(state.nextRound, myId);
  const next = state.participants.find((p) => p.id === nextId);
  const paused = state.phase === 'paused';
  const frozen = paused ? state.pausedRemainingMs ?? 0 : undefined;
  const remaining = useRemaining(endsAt, offset, frozen);
  const warn = !paused && endsAt !== null && remaining <= 20_000;
  const [callKey, setCallKey] = useState(0);
  const [status, setStatus] = useState<CallStatus>('idle');
  const room = pair?.room ?? null;

  useEffect(() => {
    if (room) getSocket().emit('call:status', { room, status });
  }, [room, status]);

  const beeped = useRef<string | null>(null);
  useEffect(() => {
    if (state.phase === 'running' && room && beeped.current !== room) { beeped.current = room; beep(); }
  }, [state.phase, room]);

  const starred = peerId ? state.me.stars.includes(peerId) : false;
  const [starOn, setStarOn] = useState(starred);
  useEffect(() => setStarOn(starred), [starred, peerId]);
  const toggleStar = () => {
    if (!peerId) return;
    const on = !starOn;
    setStarOn(on);
    getSocket().emit('me:star', { participantId: peerId, on }, () => {});
  };
  const somethingWrong = () => { media.retry(); setCallKey((k) => k + 1); };

  const total = state.totalRounds;
  const idx = round?.index ?? 0;
  const met = state.me.met.length;
  const toGo = Math.max(0, state.participants.filter((p) => p.id !== myId).length - met);
  const totalMs = Math.max(state.config.roundMinutes * 60_000, remaining);
  const f = first(peer?.name);

  return (
    <DarkPage>
      <DarkHeader>
        <span>Round {idx + 1} of {total}</span>
        <span>{met} met, {toGo} to go</span>
      </DarkHeader>
      <main style={{ minHeight: 'calc(100vh - 71px)', boxSizing: 'border-box', padding: 'clamp(16px,3vw,24px) clamp(20px, 4vw, 40px) 28px', display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {warn && (
            <div role="status" style={{ padding: '12px 18px', borderRadius: 12, background: D.amber, color: '#171a2e', fontWeight: 600 }}>
              {next ? `Start wrapping up. You move to ${next.name} when the timer ends.` : 'Start wrapping up. You take a breather after this one.'}
            </div>
          )}
          <div style={{ position: 'relative', flex: '1 1 auto', display: 'flex', flexDirection: 'column' }}>
            {pair && peerId && peer ? (
              <VideoCall key={`${room}:${callKey}`} room={pair.room} peerId={peerId} peerName={peer.name} peerRole={ROLE_LABEL[peer.role]} myRole={me ? ROLE_LABEL[me.role] : ''}
                myId={myId} localStream={media.stream} mediaReady={!!media.stream || !!media.error} camOn={media.camOn} onStatus={setStatus} />
            ) : null}
            {paused && (
              <div role="status" style={{ position: 'absolute', inset: 0, borderRadius: 16, background: 'rgba(16,18,31,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 36 }}>
                Paused by host
              </div>
            )}
          </div>
          {media.error && <div role="alert" style={{ fontSize: 14, color: D.muted }}>Camera or microphone unavailable: {media.error}</div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" aria-label={media.micOn ? 'Mute microphone' : 'Unmute microphone'} aria-pressed={!media.micOn} onClick={media.toggleMic} style={roundBtnStyle(!media.micOn)}>{media.micOn ? <MicIcon /> : <MicOffIcon />}</button>
              <button type="button" aria-label={media.camOn ? 'Turn camera off' : 'Turn camera on'} aria-pressed={!media.camOn} onClick={media.toggleCam} style={roundBtnStyle(!media.camOn)}>{media.camOn ? <CameraIcon /> : <CameraOffIcon />}</button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" aria-pressed={starOn} onClick={toggleStar} style={pillStyle(starOn)}><StarIcon filled={starOn} />Would team up</button>
              <button type="button" onClick={somethingWrong} style={pillStyle()}>Something is wrong</button>
            </div>
          </div>
        </div>
        <aside style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
            <TimerRing endsAt={endsAt} offset={offset} frozenMs={frozen} totalMs={totalMs} label={`left with ${f}`} />
          </div>
          <div style={cardStyle}>
            <Eyebrow>You are talking to</Eyebrow>
            <h1 style={{ margin: '10px 0 8px', fontWeight: 600, fontSize: 28, lineHeight: 1.1, letterSpacing: '-0.02em' }}>{peer?.name ?? 'Your partner'}</h1>
            {peer && <RoleChip>{ROLE_LABEL[peer.role]}</RoleChip>}
            {peer?.line && <p style={{ margin: '12px 0 0', fontSize: 15, color: D.muted }}>{peer.line}</p>}
          </div>
          {round?.prompt && (
            <div style={cardStyle}>
              <Eyebrow>If you need an opener</Eyebrow>
              <p style={{ margin: '10px 0 0', fontFamily: 'var(--font-display)', fontWeight: 300, fontSize: 24, lineHeight: 1.18, letterSpacing: '-0.01em' }}>{round.prompt}</p>
            </div>
          )}
          {peerId && (
            <div style={cardStyle}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Private note about {f}</span>
              <NoteInput key={peerId} code={state.code} id={peerId} label={`Private note about ${f}`} />
            </div>
          )}
          <div style={{ padding: '4px 4px 0', fontSize: 15, color: D.muted }}>
            {next ? <>Next: <strong style={{ fontWeight: 600, color: D.ink }}>{next.name}</strong>, {ROLE_LABEL[next.role].toLowerCase()}</> : state.nextRound ? 'Next: a breather' : 'This is your last round.'}
          </div>
        </aside>
      </main>
    </DarkPage>
  );
}
