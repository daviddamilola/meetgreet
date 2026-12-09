import { useEffect, useRef, useState } from 'react';
import { useEventState } from '../hooks/useEventState';
import { useLocalMedia } from '../hooks/useLocalMedia';
import { getSocket } from '../hooks/useSocket';
import { getName, getParticipantId, setName as saveName } from '../lib/identity';
import Timer from '../components/Timer';
import ParticipantList from '../components/ParticipantList';
import HostControls from '../components/HostControls';
import VideoCall from '../components/VideoCall';

function LocalPreview({ stream, error, retry }: { stream: MediaStream | null; error: string | null; retry: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return (
    <div className="card">
      <h3>Camera check</h3>
      {stream ? <video ref={ref} autoPlay playsInline muted className="preview" /> : (
        <p className="muted">{error ? `Camera/mic unavailable: ${error}` : 'Requesting camera and microphone...'}</p>
      )}
      {error && <button className="btn" onClick={retry}>Try again</button>}
    </div>
  );
}

export default function Event({ code }: { code: string }) {
  const myId = getParticipantId();
  const [name, setName] = useState<string | null>(getName() || null);
  const [draft, setDraft] = useState('');
  const { state, error, connected, offset, endsAt } = useEventState(code, name);
  const media = useLocalMedia();
  const [copied, setCopied] = useState(false);

  if (!name) {
    return (
      <form className="card narrow" onSubmit={(e) => { e.preventDefault(); const n = draft.trim(); if (n) { saveName(n); setName(n); } }}>
        <h2>Join {code}</h2>
        <label>Your name<input autoFocus required value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
        <button className="btn primary" type="submit">Continue</button>
      </form>
    );
  }
  if (!state) {
    return <div className="card narrow">{error ? <p className="error">{error}</p> : <p>Joining {code}...</p>}</div>;
  }

  const link = `${location.origin}/e/${state.code}`;
  const isHost = !!state.hostToken;
  const round = state.currentRound;
  const byId = new Map(state.participants.map((p) => [p.id, p]));
  const pair = round?.pairs.find((x) => x.a === myId || x.b === myId) ?? null;
  const peerId = pair ? (pair.a === myId ? pair.b : pair.a) : null;
  const kick = isHost ? (id: string) => getSocket().emit('host:kick', { participantId: id }, () => {}) : undefined;
  const timerProps = {
    endsAt: round?.endsAt ?? endsAt, offset,
    frozenMs: state.phase === 'paused' ? state.pausedRemainingMs ?? 0 : undefined,
    roundIndex: round?.index ?? null,
  };

  let main: React.ReactNode;
  if (state.phase === 'lobby') {
    main = (
      <>
        <div className="card center-text"><h2>Waiting for host to start</h2><p className="muted">{state.participants.length} here so far.</p></div>
        <LocalPreview stream={media.stream} error={media.error} retry={media.retry} />
      </>
    );
  } else if (state.phase === 'finished') {
    const others = state.participants.filter((p) => p.id !== myId);
    main = (
      <div className="card center-text">
        <h2>That's a wrap! You met {Math.max(0, state.participants.length - 1)} people</h2>
        <ul className="plain">{others.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
      </div>
    );
  } else if (!pair) {
    main = <div className="card center-text"><h2>You joined after the start; you'll be included if the host restarts.</h2><Timer {...timerProps} /></div>;
  } else if (!peerId) {
    main = <div className="card center-text"><h2>You sit out this round, grab a coffee</h2><Timer {...timerProps} /></div>;
  } else {
    main = (
      <>
        <div className="card center-text">
          <div className="muted">You're talking with</div>
          <h2>{byId.get(peerId)?.name ?? 'Your partner'}</h2>
          <Timer {...timerProps} />
          {state.phase === 'paused' && <div className="banner">Paused by host</div>}
        </div>
        <VideoCall key={pair.room} room={pair.room} peerId={peerId} peerName={byId.get(peerId)?.name ?? 'partner'} myId={myId}
          localStream={media.stream} mediaReady={!!media.stream || !!media.error} micOn={media.micOn} camOn={media.camOn} toggleMic={media.toggleMic} toggleCam={media.toggleCam} />
      </>
    );
  }

  return (
    <div className="event">
      <div className="topbar card">
        <div>
          <h1>{state.title}</h1>
          <div className="muted">
            {round && state.phase !== 'finished' ? `Round ${round.index + 1} of ${state.totalRounds}` : state.phase}
            {!connected && ' · reconnecting...'}
          </div>
        </div>
        <div className="codebox">
          <div className="code">{state.code}</div>
          <button className="btn small" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? 'Copied!' : 'Copy join link'}
          </button>
        </div>
      </div>
      {state.phase === 'paused' && !pair && <div className="banner">Paused by host</div>}
      {error && <p className="error">{error}</p>}
      <div className="layout">
        <section className="main">{main}</section>
        <aside>
          {isHost && <HostControls state={state} />}
          <div className="card">
            <h3>Participants ({state.participants.length})</h3>
            <ParticipantList participants={state.participants} myId={myId} onKick={kick} />
          </div>
        </aside>
      </div>
    </div>
  );
}
