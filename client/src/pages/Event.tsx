import { useState } from 'react';
import { pairOf, peerOf, ROLE_LABEL, type Profile, type Role } from '../../../shared/types';
import { useEventState } from '../hooks/useEventState';
import { useLocalMedia } from '../hooks/useLocalMedia';
import { getSocket } from '../hooks/useSocket';
import { getParticipantId, getProfile, setProfile as saveProfile, ROLES } from '../lib/identity';
import { AppHeader, Button, Chips } from '../ui';
import Lobby from '../screens/Lobby';
import Round from '../screens/Round';
import Rotate from '../screens/Rotate';
import SitOut from '../screens/SitOut';
import HostConsole from '../screens/HostConsole';
import HostBar from '../screens/HostBar';
import Wrap from '../screens/Wrap';

function JoinCard({ code, onDone }: { code: string; onDone: (p: Profile) => void }) {
  const init = getProfile();
  const [name, setName] = useState(init?.name ?? '');
  const [role, setRole] = useState<Role>(init?.role ?? 'builder');
  const [line, setLine] = useState(init?.line ?? '');
  return (
    <>
      <AppHeader right={<span>Session {code}</span>} />
      <main className="page">
        <form className="card" style={{ maxWidth: 560 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone({ name: name.trim(), role, line: line.trim() }); }}>
          <h2>Join session {code}</h2>
          <div className="field"><label htmlFor="jname">Your name</label><input id="jname" type="text" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><span className="label">You are here as</span><Chips options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={role} onChange={setRole} /></div>
          <div className="field"><label htmlFor="jline">One line people will see when they meet you</label><input id="jline" type="text" value={line} onChange={(e) => setLine(e.target.value)} /></div>
          <Button type="submit" variant="primary" disabled={!name.trim()}>Join</Button>
        </form>
      </main>
    </>
  );
}

export default function Event({ code, view }: { code: string; view?: 'console' }) {
  const [profile, setProfileState] = useState<Profile | null>(getProfile());
  const { state, error, connected, offset, endsAt } = useEventState(code, profile);
  const media = useLocalMedia();
  const myId = getParticipantId();

  if (!profile) return <JoinCard code={code} onDone={(p) => { saveProfile(p); setProfileState(p); }} />;
  if (!state) {
    return (
      <>
        <AppHeader />
        <main className="page">{error ? <div className="status-banner" role="alert">{error}</div> : <p className="muted">Connecting to session {code}…</p>}</main>
      </>
    );
  }

  const isHost = !!state.hostToken || state.hostId === myId;
  const onProfile = (p: Profile) => {
    saveProfile(p);
    setProfileState(p);
    getSocket().emit('me:update', p, () => {});
  };
  const common = { state, myId, offset, endsAt };
  const console_ = view === 'console' && isHost;
  const fresh = state.notice && Date.now() + offset - state.notice.at < 2 * 60 * 1000;
  const wrap = (body: React.ReactNode, banners = true) => (
    <>
      {!connected && <div className="status-banner" role="status" style={{ position: 'fixed', top: 12, right: 12, zIndex: 50, padding: '6px 14px', borderRadius: 999 }}>Reconnecting…</div>}
      {banners && fresh && <div className="notice" role="status" style={{ margin: '12px var(--pad) 0' }}>{state.notice!.text}</div>}
      {body}
    </>
  );

  switch (state.phase) {
    case 'lobby':
      if (console_ || (isHost && !state.config.hostInRotation)) return wrap(<HostConsole {...common} />, false);
      return wrap(<Lobby state={state} myId={myId} media={media} onProfile={onProfile} />);
    case 'finished':
      return wrap(<Wrap state={state} myId={myId} code={code} />);
    case 'rotating':
      return wrap(console_ ? <HostConsole {...common} /> : <Rotate {...common} />, !console_);
    default: {
      if (console_) return wrap(<HostConsole {...common} />, false);
      const pair = pairOf(state.currentRound, myId);
      if (!pair) {
        return wrap(
          <>
            <AppHeader right={<span>{state.config.title}</span>} />
            <main className="page"><div className="card" style={{ maxWidth: 560 }}>
              <h2>You joined after the start</h2>
              <p className="muted" style={{ margin: 0 }}>This round is already paired. You will be seated when the host starts a new session, or you can wait and watch for a gap.</p>
            </div></main>
          </>,
        );
      }
      if (!peerOf(state.currentRound, myId)) return wrap(<><SitOut {...common} code={code} /></>);
      return wrap(<>{isHost && <HostBar state={state} offset={offset} />}<Round key={pair.room} {...common} media={media} isHost={isHost} /></>);
    }
  }
}
