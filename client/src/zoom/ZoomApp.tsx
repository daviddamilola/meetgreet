import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Chips, Logo, RoundDots } from '../ui';
import { fullRounds } from '../../../shared/types';
import { fmtMinutes, formatMs } from '../lib/time';
import { createAdapter, type ZoomAdapter, type ZoomParticipant } from './adapter';
import { Orchestrator, type OrchestratorState, type Settings, type Strategy } from './orchestrator';

const adapter: ZoomAdapter = createAdapter();
type Boot = { status: 'loading' } | { status: 'error'; error: string } | { status: 'blocked'; context: string; role: string } | { status: 'ready'; me: { screenName: string; role: string; participantUUID: string }; participants: ZoomParticipant[] };

const PHASE_LABEL: Record<string, string> = {
  idle: 'Ready', opening: 'Opening rooms and moving people', running: 'Chats are running', paused: 'Paused',
  closing: 'Closing rooms', waitingReturn: 'Waiting for everyone to return to the main room…', finished: 'Finished', error: 'Something went wrong',
};

export default function ZoomApp() {
  const [boot, setBoot] = useState<Boot>({ status: 'loading' });
  const [orch, setOrch] = useState<{ o: Orchestrator; state: OrchestratorState } | null>(null);
  const [lastSettings, setLastSettings] = useState<Settings | null>(null);

  const load = async () => {
    setBoot({ status: 'loading' });
    try {
      const me = await adapter.init();
      if (me.context !== 'inMeeting' || (me.role !== 'host' && me.role !== 'coHost')) return setBoot({ status: 'blocked', context: me.context, role: me.role });
      const participants = await adapter.getParticipants();
      setBoot({ status: 'ready', me, participants });
    } catch (e) { setBoot({ status: 'error', error: e instanceof Error ? e.message : String(e) }); }
  };
  useEffect(() => { void load(); }, []);
  const orchRef = useRef<Orchestrator | null>(null);
  orchRef.current = orch?.o ?? null;
  useEffect(() => () => orchRef.current?.dispose(), []);

  const start = (settings: Settings, selected: ZoomParticipant[]) => {
    const holder: { o?: Orchestrator } = {};
    const o = new Orchestrator(adapter, settings, selected, (state) => setOrch((cur) => (cur && cur.o !== holder.o ? cur : holder.o ? { o: holder.o, state } : cur)), { speed: adapter.speed });
    holder.o = o;
    setLastSettings(settings);
    setOrch({ o, state: o.state });
    o.start();
  };
  const reset = async () => { orch?.o.dispose(); setOrch(null); await load(); };

  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '20px var(--pad)', borderBottom: '1px solid var(--line)' }}>
        <Logo />
        <div className="row" style={{ gap: 12, color: 'var(--ink-3)' }}>
          {adapter.kind === 'fake' && <span style={{ background: 'var(--amber)', color: 'var(--ink)', borderRadius: 999, padding: '2px 12px', fontWeight: 600, fontSize: 14 }}>Demo mode</span>}
          <span>Zoom mode</span>
        </div>
      </header>
      <main className="page">
        {boot.status === 'loading' && <p className="lede" role="status">Connecting to Zoom…</p>}
        {boot.status === 'error' && (
          <section className="card" role="alert"><h2>Could not talk to Zoom</h2><p className="muted" style={{ margin: 0 }}>{boot.error}</p><div><Button onClick={() => void load()}>Try again</Button></div></section>
        )}
        {boot.status === 'blocked' && (
          <section className="card"><h1 style={{ fontSize: 36 }}>Open this app from inside a Zoom meeting as the host</h1>
            <p className="muted" style={{ margin: 0 }}>Speed Meet needs to move people between breakout rooms, which only a host or co-host can do.</p>
            <p className="small muted" style={{ margin: 0 }}>What we got: context "{boot.context || 'unknown'}", role "{boot.role || 'unknown'}".</p></section>
        )}
        {boot.status === 'ready' && !orch && <SetupView participants={boot.participants} onStart={start} initial={lastSettings} />}
        {boot.status === 'ready' && orch && orch.state.phase !== 'finished' && <LiveView o={orch.o} state={orch.state} settings={lastSettings!} />}
        {boot.status === 'ready' && orch && orch.state.phase === 'finished' && <FinishedView state={orch.state} onAgain={() => void reset()} />}
      </main>
    </>
  );
}

/* ------------------------------------------------------------------ setup */
function SetupView({ participants, onStart, initial }: { participants: ZoomParticipant[]; onStart: (s: Settings, selected: ZoomParticipant[]) => void; initial: Settings | null }) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(participants.map((p) => [p.participantUUID, p.role !== 'host' && p.role !== 'coHost'])));
  const [minutes, setMinutes] = useState(initial?.minutes ?? 3);
  const [seat, setSeat] = useState(initial?.seatChangeSeconds ?? 15);
  const [strategy, setStrategy] = useState<Strategy>(initial?.strategy ?? 'return');
  const selected = participants.filter((p) => checked[p.participantUUID]);
  const n = selected.length;
  const rounds = fullRounds(n);
  const total = rounds * (minutes + seat / 60);
  return (
    <>
      <span className="eyebrow">Zoom mode</span>
      <h1 style={{ marginTop: 10 }}>Speed Meet for Zoom</h1>
      <p className="lede">Pick who takes part, and Zoom breakout rooms become the chat rooms. Everyone meets everyone one-to-one, and you stay in the main room.</p>
      <div className="split" style={{ marginTop: 32 }}>
        <div className="grow stack" style={{ gap: 24 }}>
          <section className="card" aria-labelledby="who">
            <h2 id="who">Who is in the rotation</h2>
            <div className="row">
              <Button variant="ghost" onClick={() => setChecked(Object.fromEntries(participants.map((p) => [p.participantUUID, true])))}>Select all</Button>
              <Button variant="ghost" onClick={() => setChecked(Object.fromEntries(participants.map((p) => [p.participantUUID, false])))}>Select none</Button>
              <span className="muted small">{n} of {participants.length} selected</span>
            </div>
            <div className="stack" style={{ gap: 4 }}>
              {participants.map((p) => (
                <label key={p.participantUUID} className="check" style={{ alignItems: 'center' }}>
                  <input type="checkbox" style={{ margin: 0 }} checked={!!checked[p.participantUUID]} onChange={(e) => setChecked({ ...checked, [p.participantUUID]: e.target.checked })} />
                  <span><strong>{p.screenName}</strong>{(p.role === 'host' || p.role === 'coHost') && <span className="muted small"> · {p.role === 'host' ? 'host' : 'co-host'}</span>}</span>
                </label>
              ))}
              {participants.length === 0 && <span className="muted">Nobody else is in the meeting yet.</span>}
            </div>
          </section>
          <section className="card">
            <h2>Time</h2>
            <div className="field"><span className="label">Minutes per chat</span><Chips options={[2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} value={minutes} onChange={setMinutes} /></div>
            <div className="field"><label htmlFor="seat">Seconds to change seats</label>
              <input id="seat" type="number" min={0} max={120} value={seat} onChange={(e) => setSeat(Math.max(0, Math.min(120, Math.floor(Number(e.target.value) || 0))))} style={{ maxWidth: 160 }} />
              <span className="hint">Zoom shows this countdown before moving people.</span></div>
          </section>
          <section className="card" aria-labelledby="strat">
            <h2 id="strat">How people move</h2>
            <label className="check"><input type="radio" name="strategy" checked={strategy === 'return'} onChange={() => setStrategy('return')} />
              <span><strong>Return to main room between rounds</strong> <span className="muted small">(recommended)</span><span className="sub">New rooms every round, Zoom's own countdowns, everyone back in the main room in between.</span></span></label>
            <label className="check"><input type="radio" name="strategy" checked={strategy === 'direct'} onChange={() => setStrategy('direct')} />
              <span><strong>Move directly between rooms</strong> <span className="muted small">(experimental)</span><span className="sub">Rooms stay open and people are reassigned each round. Faster, but less tested.</span></span></label>
          </section>
        </div>
        <aside className="side card dark" style={{ position: 'sticky', top: 16 }}>
          <span className="eyebrow amber">Your schedule</span>
          <div><span className="big-number">{fmtMinutes(total)}</span><span className="muted">start to finish, with {seat} seconds to change seats</span></div>
          <div><span className="muted small">Rounds</span><span className="stat-number">{rounds}</span><span className="muted small">{Math.floor(n / 2)} chats running at once</span></div>
          <p style={{ margin: 0 }}>{n < 2 ? 'Select at least two people to start.' : n % 2 === 1 ? `${n} is an odd number, so one person takes a breather each round.` : `${n} is an even number, so nobody sits out.`}</p>
          <Button variant="amber" pill full disabled={n < 2} onClick={() => onStart({ minutes, seatChangeSeconds: seat, strategy }, selected)}>Start rotation</Button>
        </aside>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ live */
function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
function LiveView({ o, state, settings }: { o: Orchestrator; state: OrchestratorState; settings: Settings }) {
  const now = useNow();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const speed = adapter.speed;
  const { phase } = state;
  const remaining = phase === 'paused' ? state.pausedRemainingMs ?? 0 : state.endsAt ? Math.max(0, state.endsAt - now) : null;
  const name = (id: string) => state.people[id]?.screenName ?? id;
  const round = state.rounds[state.roundIndex] ?? [];
  const absent = new Set(state.absent);
  let chat = 0;
  const canControl = phase === 'running' || phase === 'paused';
  return (
    <>
      <span className="eyebrow">{settings.strategy === 'return' ? 'Return to main room' : 'Move directly'}</span>
      <h1 style={{ marginTop: 10 }}>Round {state.roundIndex + 1} of {state.totalRounds}</h1>
      <div className="split" style={{ marginTop: 28 }}>
        <div className="grow stack" style={{ gap: 24 }}>
          <section className="card" aria-live="polite">
            <div><span className="muted small">{PHASE_LABEL[phase]}</span>
              <span className={`timer big-number${phase === 'running' && remaining !== null && remaining * speed < 15000 ? ' warn' : ''}`} data-testid="timer" style={{ opacity: phase === 'paused' ? 0.55 : 1 }}>
                {remaining !== null ? formatMs(remaining * speed) : '–:––'}
              </span></div>
            <RoundDots total={state.totalRounds} done={state.roundIndex} current={state.roundIndex} />
            {state.error && <div className="status-banner" role="alert">{state.error}</div>}
          </section>
          <section className="card" aria-labelledby="pairs">
            <h2 id="pairs">This round</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {round.map((p) => {
                  const gone = (id: string | null) => id !== null && absent.has(id);
                  if (p.b === null) return <tr key={p.room}><td style={cell}><strong>Breather</strong></td><td style={cell}>{name(p.a)}{gone(p.a) ? ' (left)' : ''}</td></tr>;
                  chat++;
                  return <tr key={p.room}><td style={cell}><strong>Chat {chat}</strong></td><td style={cell}>{name(p.a)}{gone(p.a) ? ' (left)' : ''} ↔ {name(p.b)}{gone(p.b) ? ' (left)' : ''}</td></tr>;
                })}
              </tbody>
            </table>
          </section>
          <section className="card" aria-labelledby="log"><h2 id="log">Activity</h2><LogList state={state} /></section>
        </div>
        <aside className="side card dark" aria-labelledby="ctl" style={{ position: 'sticky', top: 16 }}>
          <h2 id="ctl">Controls</h2>
          {phase === 'paused'
            ? <Button variant="amber" full onClick={() => o.resume()}>Resume</Button>
            : <Button variant="amber" full disabled={phase !== 'running'} onClick={() => o.pause()}>Pause</Button>}
          <Button full disabled={!canControl} onClick={() => o.rotateNow()}>Rotate now</Button>
          {confirmEnd
            ? <div className="stack" style={{ gap: 10 }}><span>End the rotation and close all rooms?</span>
                <div className="row"><Button variant="danger" onClick={() => { o.end(); setConfirmEnd(false); }}>Yes, end it</Button><Button onClick={() => setConfirmEnd(false)}>Keep going</Button></div></div>
            : <Button variant="danger" full onClick={() => setConfirmEnd(true)}>End rotation</Button>}
          <p className="muted small" style={{ margin: 0 }}>Stay in the main room while this runs. Pause stops Zoom's own room timer too.</p>
        </aside>
      </div>
    </>
  );
}
const cell: React.CSSProperties = { padding: '10px 6px', borderBottom: '1px solid var(--line)', textAlign: 'left' };

function LogList({ state }: { state: OrchestratorState }) {
  const lines = state.log.slice(-30);
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines.length]);
  return (
    <ul ref={ref} style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 260, overflow: 'auto', fontSize: 14 }}>
      {lines.map((l, i) => (
        <li key={i} style={{ color: l.level === 'error' ? 'var(--red)' : l.level === 'warn' ? '#9a6200' : 'var(--ink-2)', padding: '2px 0' }}>
          <span className="muted">{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span> {l.text}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ finished */
function FinishedView({ state, onAgain }: { state: OrchestratorState; onAgain: () => void }) {
  const people = Object.keys(state.people).length;
  const problems = useMemo(() => state.log.filter((l) => l.level === 'error').length, [state.log]);
  return (
    <>
      <span className="eyebrow">Finished</span>
      <h1 style={{ marginTop: 10 }}>That's a wrap</h1>
      <p className="lede">{people} people, {state.totalRounds} rounds{problems ? `, ${problems} problem${problems === 1 ? '' : 's'} along the way` : ''}. Everyone should be back in the main room.</p>
      <div className="stack" style={{ marginTop: 28, gap: 24 }}>
        <section className="card"><h2>Rounds played</h2>
          {state.rounds.slice(0, state.phase === 'finished' ? state.totalRounds : 0).map((r, i) => (
            <div key={i} className="divider"><strong>Round {i + 1}</strong>
              <div className="muted small">{r.map((p) => p.b ? `${state.people[p.a]?.screenName} ↔ ${state.people[p.b]?.screenName}` : `${state.people[p.a]?.screenName} (breather)`).join(' · ')}</div></div>
          ))}
        </section>
        <section className="card"><h2>Activity</h2><LogList state={state} /></section>
        <div><Button variant="primary" onClick={onAgain}>Run again</Button></div>
      </div>
    </>
  );
}
