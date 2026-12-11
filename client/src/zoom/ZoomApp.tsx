import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Chips, Logo, RoundDots } from '../ui';
import { fullRounds } from '../../../shared/types';
import { buildGroupSchedule, coverage, roomSizes } from '../../../shared/grouping';
import { fmtMinutes, formatMs } from '../lib/time';
import { createAdapter, type ZoomAdapter, type ZoomParticipant } from './adapter';
import { parseTeams, matchNames, teamOfFactory } from './teams';
import { Orchestrator, type OrchestratorState, type Settings, type Strategy } from './orchestrator';

const adapter: ZoomAdapter = createAdapter();
type Boot = { status: 'loading' } | { status: 'error'; error: string } | { status: 'blocked'; context: string; role: string } | { status: 'ready'; me: { screenName: string; role: string; participantUUID: string; unsupported: string[] }; participants: ZoomParticipant[] };

const PHASE_LABEL: Record<string, string> = {
  idle: 'Ready', opening: 'Opening rooms and moving people', running: 'Chats are running', paused: 'Paused',
  closing: 'Closing rooms', waitingReturn: 'Waiting for everyone to return to the main room…', finished: 'Finished', error: 'Something went wrong',
};

export const BREAKOUT_HELP = [
  'In the Zoom web portal: Settings → In Meeting (Advanced) → turn on "Breakout room", then start a NEW meeting. The host toolbar should show a Breakout Rooms button.',
  'In the Marketplace app: Features → Zoom App SDK must include createBreakoutRooms, configureBreakoutRooms, openBreakoutRooms, closeBreakoutRooms, assignParticipantToBreakoutRoom and getBreakoutRoomList. If you added them after installing, remove the app and "Add app now" again.',
  'Use an up-to-date Zoom desktop client (5.13 or newer) and open the app as the meeting host.',
];
export function BreakoutHelp({ title }: { title: string }) {
  return (
    <section className="card" role="alert" style={{ borderColor: 'var(--amber)' }}>
      <h3>{title}</h3>
      <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, color: 'var(--ink-2)' }}>{BREAKOUT_HELP.map((t) => <li key={t}>{t}</li>)}</ol>
    </section>
  );
}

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
  // While in setup, keep the participant list live: Zoom's participant events plus a 5 s poll as a fallback.
  const refreshParticipants = async () => {
    try { const participants = await adapter.getParticipants(); setBoot((b) => (b.status === 'ready' ? { ...b, participants } : b)); } catch { /* keep the old list */ }
  };
  useEffect(() => {
    if (boot.status !== 'ready' || orch) return;
    const off = adapter.onChange(() => void refreshParticipants());
    const t = setInterval(() => void refreshParticipants(), 5000);
    return () => { off(); clearInterval(t); };
  }, [boot.status, orch]);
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
        {boot.status === 'ready' && !orch && boot.me.unsupported.length > 0 && (
          <div style={{ marginBottom: 24 }}><BreakoutHelp title={`Zoom reports breakout-room controls are not available in this meeting (${boot.me.unsupported.join(', ')}). Check these before starting:`} /></div>
        )}
        {boot.status === 'ready' && !orch && <SetupView participants={boot.participants} selfUUID={boot.me.participantUUID} onStart={start} initial={lastSettings} onRefresh={() => void refreshParticipants()} />}
        {boot.status === 'ready' && orch && orch.state.phase !== 'finished' && <LiveView o={orch.o} state={orch.state} settings={lastSettings!} />}
        {boot.status === 'ready' && orch && orch.state.phase === 'finished' && <FinishedView state={orch.state} teamOf={lastSettings?.teamOf} onAgain={() => void reset()} />}
      </main>
    </>
  );
}

/* ------------------------------------------------------------------ setup */
function SetupView({ participants, selfUUID, onStart, initial, onRefresh }: { participants: ZoomParticipant[]; selfUUID: string; onStart: (s: Settings, selected: ZoomParticipant[]) => void; initial: Settings | null; onRefresh: () => void }) {
  // The host (you) can never be in the rotation: Zoom refuses assignParticipantToBreakoutRoom for the host (error 10047),
  // and the orchestration must run from the main room anyway. Co-hosts are left out by default but may be ticked.
  const isSelf = (p: ZoomParticipant) => p.participantUUID === selfUUID || /^host$/i.test(p.role);
  const isStaff = (p: ZoomParticipant) => isSelf(p) || /host/i.test(p.role);
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(participants.map((p) => [p.participantUUID, !isStaff(p)])));
  useEffect(() => {
    setChecked((c) => {
      const next = { ...c }; let changed = false;
      for (const p of participants) if (!(p.participantUUID in next)) { next[p.participantUUID] = !isStaff(p); changed = true; }
      return changed ? next : c;
    });
  }, [participants]);
  const [minutes, setMinutes] = useState(initial?.minutes ?? 3.5);
  const [minText, setMinText] = useState(String(minutes));
  const setMin = (v: number) => { setMinutes(v); setMinText(String(v)); };
  const [seat, setSeat] = useState(initial?.seatChangeSeconds ?? 10);
  const [strategy, setStrategy] = useState<Strategy>(initial?.strategy ?? 'return');
  const [picked, setPicked] = useState<number | null>(initial?.roomSize ?? null);
  const [budget, setBudget] = useState(20);
  const [teamText, setTeamText] = useState(() => { try { return localStorage.getItem('sm:zoom:teams') ?? ''; } catch { return ''; } });
  const [onlyOthers, setOnlyOthers] = useState(true);
  const teams = useMemo(() => parseTeams(teamText), [teamText]);
  const hasTeams = teams.length > 0;
  const prevHas = useRef(hasTeams);
  useEffect(() => { if (hasTeams && !prevHas.current) setOnlyOthers(true); prevHas.current = hasTeams; }, [hasTeams]);
  useEffect(() => { try { localStorage.setItem('sm:zoom:teams', teamText); } catch { /* ignore */ } }, [teamText]);
  const matches = useMemo(() => matchNames(teams.flatMap((t) => t.members), participants), [teams, participants]);
  const rawTeamOf = useMemo(() => teamOfFactory(teams, matches), [teams, matches]);
  const teamOf = hasTeams && onlyOthers ? rawTeamOf : undefined;
  const allMembers = teams.flatMap((t) => t.members);
  const unmatched = allMembers.filter((m) => !matches.get(m));
  const matched = allMembers.length - unmatched.length;
  const maxSize = teamOf ? Math.max(2, Math.min(6, teams.length)) : 6;
  const roomSize = Math.min(maxSize, picked ?? (teamOf ? maxSize : 2));
  const selected = participants.filter((p) => checked[p.participantUUID] && !isSelf(p));
  const n = selected.length;
  const perRound = minutes + seat / 60;
  const byTime = Math.max(1, Math.floor(budget / perRound));
  // With teams, stop once everyone could have met everyone eligible (more rounds would only repeat).
  const needed = useMemo(() => {
    if (!teamOf || n < 2) return Infinity;
    const cnt = new Map<string, number>(); let solo = 0;
    for (const p of selected) { const t = teamOf(p.participantUUID); if (t === undefined) solo++; else cnt.set(t, (cnt.get(t) ?? 0) + 1); }
    const minTeam = Math.min(...(cnt.size ? [...cnt.values()] : [1]));
    return Math.max(1, Math.ceil((n - (solo ? 1 : minTeam)) / (roomSize - 1)));
  }, [teamOf, n, roomSize, selected]);
  const rounds = roomSize === 2 && !teamOf ? Math.max(1, Math.min(byTime, fullRounds(n))) : Math.max(1, Math.min(byTime, needed));
  const largestTeam = useMemo(() => { if (!teamOf) return 0; const c = new Map<string, number>(); for (const p of selected) { const t = teamOf(p.participantUUID); if (t !== undefined) c.set(t, (c.get(t) ?? 0) + 1); } return Math.max(0, ...c.values()); }, [teamOf, selected]);
  const sizes = roomSizes(n, roomSize, largestTeam);
  const rooms = sizes.length;
  const bigger = sizes.filter((s) => s > roomSize).length; // rooms that take one extra person so nobody is left out
  const smaller = sizes.filter((s) => s < roomSize).length;
  const longest = () => {
    const r = Number.isFinite(needed) ? needed : rounds;
    const m = Math.floor(((budget / r) - seat / 60) * 4) / 4;
    setMin(Math.max(1, Math.min(15, m)));
  };
  const ids = selected.map((p) => p.participantUUID).join(',');
  const cov = useMemo(() => {
    if (n < 2) return null;
    return coverage(ids.split(','), buildGroupSchedule(ids.split(','), roomSize, rounds, 1, teamOf), teamOf);
  }, [ids, roomSize, rounds, n, teamOf]);
  const total = rounds * (minutes + seat / 60);
  return (
    <>
      <span className="eyebrow">Zoom mode</span>
      <h1 style={{ marginTop: 10 }}>Speed Meet for Zoom</h1>
      <p className="lede">Pick who takes part, and Zoom breakout rooms become the chat rooms. People meet in small rooms, and you stay in the main room.</p>
      <div className="split" style={{ marginTop: 32 }}>
        <div className="grow stack" style={{ gap: 24 }}>
          <section className="card" aria-labelledby="who">
            <h2 id="who">Who is in the rotation</h2>
            <div className="row">
              <Button variant="ghost" onClick={() => setChecked(Object.fromEntries(participants.map((p) => [p.participantUUID, !isSelf(p)])))}>Select all</Button>
              <Button variant="ghost" onClick={() => setChecked(Object.fromEntries(participants.map((p) => [p.participantUUID, false])))}>Select none</Button>
              <span className="muted small">{n} of {participants.length} selected</span>
              <Button variant="ghost" onClick={onRefresh} aria-label="Refresh participant list">Refresh</Button>
              <span className="muted small">Updates as people join</span>
            </div>
            <div className="stack" style={{ gap: 4 }}>
              {participants.map((p) => (
                <label key={p.participantUUID} className="check" style={{ alignItems: 'center' }}>
                  <input type="checkbox" style={{ margin: 0 }} checked={!!checked[p.participantUUID] && !isSelf(p)} disabled={isSelf(p)} onChange={(e) => setChecked({ ...checked, [p.participantUUID]: e.target.checked })} />
                  <span><strong>{p.screenName}</strong>{rawTeamOf(p.participantUUID) && <TeamTag name={rawTeamOf(p.participantUUID)!} />}{isSelf(p) ? <span className="muted small"> · you, host: stays in the main room</span> : /host/i.test(p.role) && <span className="muted small"> · co-host</span>}</span>
                </label>
              ))}
              {participants.length === 0 && <span className="muted">Nobody else is in the meeting yet.</span>}
            </div>
          </section>
          <section className="card" aria-labelledby="teams">
            <h2 id="teams">Teams (optional)</h2>
            <div className="field"><label htmlFor="teamlist">Paste the team list</label>
              <textarea id="teamlist" rows={6} value={teamText} onChange={(e) => setTeamText(e.target.value)} placeholder={'Team 1\n* Ada Lovelace\n* Alan Turing\n\nTeam 2\n* Grace Hopper\n* Linus Torvalds'} style={{ width: '100%', font: 'inherit', padding: 10, borderRadius: 12, border: '2px solid var(--line-2)' }} />
              <span className="hint">One team name per line, then one name per line starting with * or -. Or write Team: name, name, name.</span></div>
            {hasTeams && <p style={{ margin: 0 }} data-testid="team-summary">{teams.length} team{teams.length === 1 ? '' : 's'}, {matched} name{matched === 1 ? '' : 's'} matched to people in the meeting, {unmatched.length} not matched{unmatched.length ? ': ' : '.'}
              {unmatched.map((m, i) => <span key={m}>{i ? ', ' : ''}<span style={{ color: '#9a6200', fontWeight: 600 }}>{m}</span></span>)}</p>}
            <label className="check"><input type="checkbox" checked={onlyOthers && hasTeams} disabled={!hasTeams} onChange={(e) => setOnlyOthers(e.target.checked)} />
              <span><strong>Only meet people from other teams</strong></span></label>
          </section>
          <section className="card" aria-labelledby="rooms">
            <h2 id="rooms">Rooms</h2>
            <div className="field"><span className="label">People per room</span><Chips options={[2, 3, 4, 5, 6].filter((v) => v <= maxSize).map((v) => ({ value: v, label: String(v) }))} value={roomSize} onChange={setPicked} />
              {teamOf && <span className="hint">Rooms hold one person per team at {teams.length} per room.</span>}</div>
            <div className="field"><span className="label">Total time (minutes)</span>
              <Chips options={[10, 15, 20, 30, 45].map((v) => ({ value: v, label: String(v) }))} value={budget} onChange={setBudget} />
              <input id="budget" aria-label="Total minutes" type="number" min={1} max={240} value={budget} onChange={(e) => setBudget(Math.max(1, Math.min(240, Math.floor(Number(e.target.value) || 1))))} style={{ maxWidth: 100 }} />
              <span className="hint">Fits <strong data-testid="rounds-fixed">{rounds}</strong> round{rounds === 1 ? '' : 's'} of {minutes} min plus {seat} s to change seats{roomSize === 2 ? ' (at most one full round-robin)' : ''}.</span></div>
          </section>
          <section className="card">
            <h2>Time</h2>
            <div className="field"><span className="label">Minutes per chat</span><Chips options={[2, 2.5, 3, 3.5, 4, 5].map((v) => ({ value: v, label: String(v) }))} value={minutes} onChange={setMin} />
              <input id="minutes" aria-label="Minutes per chat" type="number" min={1} max={15} step={0.25} value={minText} style={{ maxWidth: 100 }}
                onChange={(e) => { setMinText(e.target.value); const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v) && v >= 1 && v <= 15) setMinutes(v); }} />
              <div><Button variant="ghost" onClick={longest}>Use the longest chats that fit</Button></div></div>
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
          <div><span className="muted small">Rounds</span><span className="stat-number">{rounds}</span><span className="muted small">{rooms} room{rooms === 1 ? '' : 's'} of {bigger || smaller ? `${Math.min(...sizes)} to ${Math.max(...sizes)}` : roomSize} running at once</span>
            <span className="muted small" data-testid="round-length" style={{ display: 'block' }}>{rounds} round{rounds === 1 ? '' : 's'} of {formatMs(minutes * 60000)}</span>
            <span className="muted small" data-testid="total-exact" style={{ display: 'block' }}>Exactly {(Math.round(total * 10) / 10).toString()} min in total</span></div>
          {cov && <p style={{ margin: 0 }} data-testid="coverage">{coverageText(n, cov, !!teamOf)}</p>}
          <p style={{ margin: 0 }}>{n < 2 ? 'Select at least two people to start.' : bigger > 0 ? `Nobody sits out: ${bigger} room${bigger === 1 ? ' has' : 's have'} ${roomSize + 1} people instead of ${roomSize}.` : smaller > 0 ? 'Nobody sits out: rooms are as even as possible.' : 'Rooms are all the same size and nobody sits out.'}</p>
          <Button variant="amber" pill full disabled={n < 2} onClick={() => onStart({
            minutes, seatChangeSeconds: seat, strategy, roomSize, rounds, teamOf,
            teamOfName: hasTeams ? (name) => { const m = matchNames(teams.flatMap((t) => t.members), [{ participantUUID: '_', screenName: name }]); const hit = teams.find((t) => t.members.some((x) => m.get(x) === '_')); return hit?.name; } : undefined,
            ignore: participants.filter((p) => isSelf(p) || !checked[p.participantUUID]).map((p) => p.participantUUID),
          }, selected)}>Start rotation</Button>
          <p className="muted small" style={{ margin: 0 }}>People who join after the start are added automatically from the next round. Unticked people are left out.</p>
        </aside>
      </div>
    </>
  );
}

function TeamTag({ name }: { name: string }) {
  return <span className="small" data-testid="team-tag" style={{ marginLeft: 6, padding: '1px 8px', borderRadius: 999, background: 'var(--line)', color: 'var(--ink-2)', fontWeight: 600, whiteSpace: 'nowrap' }}>{name}</span>;
}

function coverageText(n: number, cov: { fraction: number; repeats: number; total: number; teammateClashes: number }, teams = false) {
  const pct = Math.round(cov.fraction * 100);
  const others = teams ? Math.round((2 * cov.total) / Math.max(1, n)) : n - 1;
  return <>Each person meets about {Math.round(cov.fraction * others)} of the {others} {teams ? 'people on other teams' : 'others'} ({pct}%){cov.repeats > 0 ? `, ${cov.repeats} repeat meeting${cov.repeats === 1 ? '' : 's'}` : ''}.
    {cov.teammateClashes > 0 && <> <span style={{ color: 'var(--red)', fontWeight: 600 }}>{cov.teammateClashes} teammate clash{cov.teammateClashes === 1 ? '' : 'es'}</span></>}</>;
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
  const label = (id: string) => `${name(id)}${absent.has(id) ? ' (left)' : ''}`;
  const tagged = (g: string[]) => g.map((id, i) => <span key={id} data-testid="member" data-team={settings.teamOf?.(id) ?? ''}>{i ? ', ' : ''}{label(id)}{settings.teamOf?.(id) && <TeamTag name={settings.teamOf(id)!} />}</span>);
  const mainNow = state.mainRoom[state.roundIndex] ?? [];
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
            {state.error && /\[1006[67]\]/.test(state.error) && <BreakoutHelp title="Zoom refused the breakout-room call. Fix one of these, then press End rotation and start again:" />}
          </section>
          <section className="card" aria-labelledby="pairs">
            <h2 id="pairs">This round</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {(() => { let k = 0; return round.filter((g) => g.length >= 2).map((g) => { k++; return <tr key={k}><td style={cell}><strong>Room {k}</strong></td><td style={cell} data-testid="room-row">{tagged(g)}</td></tr>; }); })()}
                <tr><td style={cell}><strong>Main room</strong></td><td style={cell}>{mainNow.length ? tagged(mainNow) : 'nobody'}</td></tr>
              </tbody>
            </table>
            {state.late.length > 0 && <p className="muted small" style={{ margin: '12px 0 0' }} data-testid="late-joiners">Joined late: {state.late.map((id, i) => <span key={id}>{i ? ', ' : ''}{label(id)}{settings.teamOf?.(id) ?? settings.teamOfName?.(name(id)) ? <TeamTag name={(settings.teamOf?.(id) ?? settings.teamOfName?.(name(id)))!} /> : null} <button type="button" className="linkish" onClick={() => o.exclude(id)} title="Keep this person in the main room from the next round">leave out</button></span>)}</p>}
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
function FinishedView({ state, onAgain, teamOf }: { state: OrchestratorState; onAgain: () => void; teamOf?: (id: string) => string | undefined }) {
  const people = Object.keys(state.people).length;
  const cov = useMemo(() => (people > 1 ? coverage(Object.keys(state.people), state.rounds, teamOf) : null), [state.people, state.rounds, people, teamOf]);
  const problems = useMemo(() => state.log.filter((l) => l.level === 'error').length, [state.log]);
  return (
    <>
      <span className="eyebrow">Finished</span>
      <h1 style={{ marginTop: 10 }}>That's a wrap</h1>
      <p className="lede">{people} people, {state.totalRounds} rounds{problems ? `, ${problems} problem${problems === 1 ? '' : 's'} along the way` : ''}. Everyone should be back in the main room.</p>
      <div className="stack" style={{ marginTop: 28, gap: 24 }}>
        <section className="card"><h2>Rounds played</h2>
          {cov && <p className="muted" style={{ margin: 0 }}>{state.rounds.length} round{state.rounds.length === 1 ? '' : 's'} played. {coverageText(people, cov, !!teamOf)}</p>}
          {state.rounds.map((r, i) => (
            <div key={i} className="divider"><strong>Round {i + 1}</strong>
              <div className="muted small">{[...r.filter((g) => g.length >= 2).map((g, k) => `Room ${k + 1}: ${g.map((id) => state.people[id]?.screenName).join(', ')}`), ...(state.mainRoom[i]?.length ? [`Main room: ${state.mainRoom[i].map((id) => state.people[id]?.screenName).join(', ')}`] : [])].join(' · ')}</div></div>
          ))}
        </section>
        <section className="card"><h2>Activity</h2><LogList state={state} /></section>
        <div><Button variant="primary" onClick={onAgain}>Run again</Button></div>
      </div>
    </>
  );
}
