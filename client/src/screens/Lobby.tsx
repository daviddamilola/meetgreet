import { useEffect, useRef, useState } from 'react';
import type { EventState, Profile, Role } from '../../../shared/types';
import { ROLE_LABEL } from '../../../shared/types';
import type { useLocalMedia } from '../hooks/useLocalMedia';
import { ROLES, getProfile } from '../lib/identity';
import { fmtMinutes } from '../lib/time';
import { AppHeader, Button, RingSeats } from '../ui';
import { fullRounds, ROTATE_SECONDS } from '../../../shared/types';
import { navigate } from '../App';

const Icon = ({ d, off }: { d: string[]; off?: boolean }) => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d.map((x) => <path key={x} d={x} />)}{off && <path d="M3 3l18 18" />}
  </svg>
);
const roundBtn = (on: boolean): React.CSSProperties => ({ width: 48, height: 48, borderRadius: '50%', border: '2px solid var(--line-2)', background: on ? 'var(--surface)' : 'var(--red)', color: on ? 'var(--ink)' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' });

export default function Lobby({ state, myId, media, onProfile }: { state: EventState; myId: string; media: ReturnType<typeof useLocalMedia>; onProfile: (p: Profile) => void }) {
  const me = state.participants.find((p) => p.id === myId);
  const init = me ?? getProfile();
  const [name, setName] = useState(init?.name ?? '');
  const [role, setRole] = useState<Role>(init?.role ?? 'builder');
  const [line, setLine] = useState(init?.line ?? '');
  const [saved, setSaved] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (video.current) video.current.srcObject = media.stream; }, [media.stream]);

  const { config, participants } = state;
  const here = participants.length;
  const total = Math.max(config.expected, here);
  const others = Math.max(config.expected, here) - 1;
  const rounds = fullRounds(total);
  const mins = rounds * (config.roundMinutes + ROTATE_SECONDS / 60);
  const seats = Array.from({ length: total }, (_, i) => participants[i] ?? null);
  const half = Math.ceil(total / 2);
  const inner: (typeof seats[number])[] = [], outer: (typeof seats[number])[] = [];
  seats.forEach((p, i) => (i % 2 === 0 ? inner : outer).push(p));
  void half;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onProfile({ name: name.trim() || 'Guest', role, line: line.trim() });
    setSaved(true);
  };

  return (
    <>
      <AppHeader right={<span>{config.title}</span>} />
      <main className="page">
        <span className="eyebrow">Starts when the host presses go</span>
        <h1 style={{ marginTop: 10 }}>Meet all {others} people, {config.roundMinutes} minutes each</h1>
        <div className="split" style={{ marginTop: 32 }}>
          <form className="side card" onSubmit={submit}>
            <div className="stack" style={{ gap: 12, alignItems: 'center' }}>
              <video ref={video} autoPlay playsInline muted style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', transform: 'scaleX(-1)' }} />
              <div className="row">
                <button type="button" aria-label={media.micOn ? 'Mute microphone' : 'Unmute microphone'} onClick={media.toggleMic} style={roundBtn(media.micOn)}><Icon d={['M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M5 11a7 7 0 0 0 14 0M12 18v3']} off={!media.micOn} /></button>
                <button type="button" aria-label={media.camOn ? 'Turn camera off' : 'Turn camera on'} onClick={media.toggleCam} style={roundBtn(media.camOn)}><Icon d={['M3 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M15 10l6-3v10l-6-3']} off={!media.camOn} /></button>
              </div>
              {media.error
                ? <span role="alert" style={{ color: 'var(--red)', fontWeight: 600 }}>{media.error} <Button type="button" variant="ghost" onClick={() => void media.retry()}>Try again</Button></span>
                : <span className="muted small"><span className={`dot${media.stream ? '' : ' off'}`} />{media.stream ? 'Camera and mic are working' : 'Starting camera and mic…'}</span>}
            </div>
            <div className="field"><label htmlFor="lname">Your name</label><input id="lname" type="text" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} /></div>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="field">
              <legend className="label" style={{ padding: 0, marginBottom: 8, fontWeight: 600 }}>You are here as</legend>
              <div className="row" style={{ gap: 18 }}>
                {ROLES.map((r) => <label key={r} className="check" style={{ alignItems: 'center' }}><input type="radio" name="role" checked={role === r} onChange={() => { setRole(r); setSaved(false); }} />{ROLE_LABEL[r]}</label>)}
              </div>
            </fieldset>
            <div className="field"><label htmlFor="lline">One line people will see when they meet you</label><input id="lline" type="text" value={line} onChange={(e) => { setLine(e.target.value); setSaved(false); }} /></div>
            <Button type="submit" variant="primary" full>{saved ? 'Saved, you are ready' : 'I am ready'}</Button>
            {state.hostToken && <a href={`/e/${state.code}/console`} onClick={(e) => { e.preventDefault(); navigate(`/e/${state.code}/console`); }}>Open host console</a>}
          </form>
          <section className="grow stack" style={{ gap: 24 }}>
            <div className="card">
              <h2>How it works</h2>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[['You are placed in a ring', 'Half the room is on the inside, half on the outside.'], ['You get a one-to-one video chat', 'A timer and a prompt are on screen. Nothing to click.'], ['The ring turns and you meet the next person', 'When the rings have gone round, they are reshuffled until you have met everyone.']].map(([h, s], i) => (
                  <li key={h} style={{ display: 'flex', gap: 14 }}>
                    <span aria-hidden="true" style={{ flex: 'none', width: 32, height: 32, borderRadius: '50%', background: 'var(--accent)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{i + 1}</span>
                    <span><strong>{h}</strong><span className="muted" style={{ display: 'block' }}>{s}</span></span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="card">
              <RingSeats inner={inner} outer={outer} highlightId={myId} size={380}
                center={<><span className="stat-number">{here}</span><span className="muted small">of {config.expected} are here</span></>} />
              <div>
                <h2>Filling up</h2>
                <p className="muted" style={{ margin: '8px 0 0' }}>You are the outlined seat. Dashed seats are people who have not joined yet.</p>
                <p className="muted" style={{ margin: '8px 0 0' }}>About {fmtMinutes(mins)} in total.{total % 2 === 1 ? ' One breather round each.' : ''}</p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
