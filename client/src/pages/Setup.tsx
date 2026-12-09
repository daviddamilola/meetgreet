import { useState } from 'react';
import { navigate } from '../App';
import { getSocket } from '../hooks/useSocket';
import { getParticipantId, getProfile, setHostToken, setProfile, ROLES } from '../lib/identity';
import { fmtMinutes } from '../lib/time';
import { AppHeader, Button, Chips } from '../ui';
import { ROLE_LABEL, ROTATE_SECONDS, cappedRounds, fullRounds, type Role } from '../../../shared/types';

export default function Setup() {
  const saved = getProfile();
  const [name, setName] = useState(saved?.name ?? '');
  const [role, setRole] = useState<Role>(saved?.role ?? 'idea');
  const [line, setLine] = useState(saved?.line ?? '');
  const [title, setTitle] = useState('');
  const [expected, setExpected] = useState(25);
  const [minutes, setMinutes] = useState(3);
  const [mode, setMode] = useState<'all' | 'box'>('all');
  const [box, setBox] = useState(45);
  const [hostIn, setHostIn] = useState(true);
  const [prompts, setPrompts] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');

  const n = Math.max(0, expected) + (hostIn ? 1 : 0);
  const odd = n % 2 === 1;
  const fullR = fullRounds(n);
  const timeBox = mode === 'box' ? box : null;
  const rounds = cappedRounds(n, minutes, timeBox);
  const per = minutes + ROTATE_SECONDS / 60;
  const full = rounds >= fullR;
  const meets = full ? `All ${Math.max(0, n - 1)}` : odd ? `${Math.max(0, rounds - 1)} or ${rounds}` : String(rounds);
  const canCreate = name.trim().length > 0 && expected >= 2 && !busy;

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setBusy(true);
    setErr(null);
    const host = { name: name.trim(), role, line: line.trim() };
    getSocket().emit(
      'event:create',
      {
        config: { title: title.trim() || 'Speed Meet session', roundMinutes: minutes, expected, hostInRotation: hostIn, timeBoxMinutes: timeBox, prompts },
        host,
        hostId: getParticipantId(),
      },
      (res) => {
        setBusy(false);
        if (!res.ok) return setErr(res.error);
        setProfile(host);
        if (res.data.hostToken) setHostToken(res.data.code, res.data.hostToken);
        navigate(`/e/${res.data.code}/console`);
      },
    );
  };
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) navigate(`/e/${c}`);
  };

  return (
    <>
      <AppHeader right={saved ? <span>Signed in as {saved.name}</span> : null} />
      <main className="page">
        <span className="eyebrow">New session</span>
        <h1 style={{ marginTop: 10 }}>Set up the rotation</h1>
        <p className="lede">Two rings, one inside the other. Each round the inner ring moves one seat, so everybody gets a one-to-one with someone new.</p>
        <div className="split" style={{ marginTop: 32 }}>
          <div className="grow stack" style={{ gap: 24 }}>
            <form id="create" onSubmit={create} className="stack" style={{ gap: 24 }}>
              <section className="card">
                <h2>You</h2>
                <div className="field"><label htmlFor="hname">Your name</label><input id="hname" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>
                <div className="field"><span className="label">You are here as</span><Chips options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={role} onChange={setRole} /></div>
                <div className="field"><label htmlFor="hline">One line people will see when they meet you</label><input id="hline" type="text" value={line} onChange={(e) => setLine(e.target.value)} /></div>
              </section>
              <section className="card">
                <h2>The basics</h2>
                <div className="field"><label htmlFor="sname">Session name</label><input id="sname" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hackathon kickoff mixer" /></div>
                <div className="field"><label htmlFor="scount">People expected</label>
                  <input id="scount" type="number" min={2} max={200} value={expected} onChange={(e) => setExpected(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
                  <span className="hint">The schedule recalculates if the number in the lobby is different when you start.</span></div>
              </section>
              <section className="card">
                <h2>Time</h2>
                <div className="field"><span className="label">Minutes per chat</span><Chips options={[2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} value={minutes} onChange={setMinutes} /></div>
                <div className="field"><span className="label">Goal</span><Chips<'all' | 'box'> options={[{ value: 'all', label: 'Everyone meets everyone' }, { value: 'box', label: 'Fit a time box' }]} value={mode} onChange={setMode} /></div>
                {mode === 'box' && <div className="field"><span className="label">Time box, in minutes</span><Chips options={[30, 45, 60].map((v) => ({ value: v, label: String(v) }))} value={box} onChange={setBox} /></div>}
              </section>
              <section className="card">
                <h2>Pairing</h2>
                <div className="field"><span className="label">Host joins the rotation</span>
                  <Chips<'yes' | 'no'> options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} value={hostIn ? 'yes' : 'no'} onChange={(v) => setHostIn(v === 'yes')} />
                  <span className="hint">The host gets a seat like everyone else, with the controls in a bar above their own chat. If not, you run the session from the console.</span></div>
                <div className="divider">
                  <strong>{odd ? `${n} people in the rotation is an odd number, so one seat is empty each round.` : `${n} people in the rotation is an even number, so nobody sits out.`}</strong>
                  {odd && <span className="muted small" style={{ display: 'block' }}>One person takes a breather each round. They see who is next and rejoin on the rotation. Nobody sits out twice.</span>}
                </div>
                <label className="check"><input type="checkbox" checked={prompts} onChange={(e) => setPrompts(e.target.checked)} /><span><strong>Show a conversation prompt each round</strong><span className="sub">A new opener every rotation, so no chat starts in silence.</span></span></label>
              </section>
            </form>
            <form onSubmit={join} className="card">
              <h2>Have a code? Join a session</h2>
              <div className="row">
                <input aria-label="Session code" type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={8}
                  style={{ minHeight: 48, padding: '0 14px', border: '1px solid var(--line-2)', borderRadius: 12, flex: '1 1 160px', textTransform: 'uppercase' }} />
                <Button type="submit" variant="primary" disabled={!code.trim()}>Join</Button>
              </div>
            </form>
          </div>
          <aside className="side card dark" style={{ position: 'sticky', top: 16 }}>
            <span className="eyebrow amber">Your schedule</span>
            <div><span className="big-number">{fmtMinutes(rounds * per)}</span><span className="muted">start to finish, with {ROTATE_SECONDS} seconds to change seats</span></div>
            <div><span className="muted small">Rounds</span><span className="stat-number">{rounds}</span><span className="muted small">{Math.floor(n / 2)} chats running at once</span></div>
            <div><span className="muted small">Each person meets</span><span className="stat-number">{meets}</span><span className="muted small">of the {Math.max(0, n - 1)} others</span></div>
            <p style={{ margin: 0 }}>{full ? `A full rotation for ${n} people always takes ${fullR} rounds. Shorter chats are the only way to finish sooner.` : 'A time box stops the rotation early, so not everyone will meet everyone.'}</p>
            {err && <div className="status-banner" role="alert">{err}</div>}
            <Button type="submit" form="create" variant="amber" pill full disabled={!canCreate}>{busy ? 'Creating…' : 'Create session and get link'}</Button>
            {!name.trim() && <span className="muted small">Add your name to continue.</span>}
          </aside>
        </div>
      </main>
    </>
  );
}
