import { useEffect, useState } from 'react';
import type { EventState, Participant } from '../../../shared/types';
import { ROLE_LABEL } from '../../../shared/types';
import { AppHeader, Button, Chips, LivePill, RingSeats, RoundDots } from '../ui';
import { formatMs, fmtClock } from '../lib/time';
import { getSocket } from '../hooks/useSocket';

function nav(path: string) { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }

export default function HostConsole({ state, myId, offset, endsAt }: { state: EventState; myId: string; offset: number; endsAt: number | null }) {
  const [, force] = useState(0);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { const t = setInterval(() => force((n) => n + 1), 500); return () => clearInterval(t); }, []);

  const s = getSocket();
  const { config, phase, participants, currentRound: round, code } = state;
  const lobby = phase === 'lobby';
  const paused = phase === 'paused';
  const running = phase === 'running' || paused;
  const byId = new Map(participants.map((p) => [p.id, p]));
  const get = (id: string | null) => (id ? byId.get(id) ?? null : null);
  const act = (fn: (cb: (r: { ok: boolean; error?: string }) => void) => void) => fn((r) => setErr(r.ok ? '' : r.error ?? 'Something went wrong'));

  const now = Date.now() + offset;
  const msLeft = paused ? state.pausedRemainingMs ?? 0 : endsAt != null ? endsAt - now : round ? round.endsAt - now : 0;
  const roundNo = round ? round.index + 1 : 0;

  const h1 = lobby ? 'Waiting in the lobby'
    : phase === 'rotating' ? `Round ${roundNo} starts in ${Math.max(0, Math.ceil(msLeft / 1000))}s`
    : phase === 'running' ? `Round ${roundNo} is running`
    : phase === 'paused' ? `Round ${roundNo} is paused`
    : 'That is everyone';

  // ring seats
  let inner: (Participant | null)[] = [];
  let outer: (Participant | null)[] = [];
  if (lobby || !round) {
    const total = Math.max(config.expected, participants.length);
    for (let i = 0; i < total; i++) (i % 2 === 0 ? inner : outer).push(participants[i] ?? null);
  } else {
    inner = round.pairs.map((p) => get(p.a));
    outer = round.pairs.map((p) => get(p.b));
  }

  const pairs = round?.pairs ?? [];
  const connectedChats = pairs.filter((p) => p.b && get(p.a)?.callStatus === 'connected' && get(p.b)?.callStatus === 'connected').length;
  const reconnecting = running ? participants.filter((p) => p.connected && (p.callStatus === 'failed' || p.callStatus === 'connecting')).length : 0;
  const breathers = round ? round.pairs.filter((p) => p.b === null).map((p) => get(p.a)?.name).filter(Boolean) : [];
  const needsYou = participants.filter((p) => !p.connected || (running && p.callStatus === 'failed'));

  const scheduled = participants.filter((p) => p.connected && (config.hostInRotation || p.id !== state.hostId)).length;
  const canStart = scheduled >= 2;

  const total = state.totalRounds;
  const done = lobby ? 0 : phase === 'finished' ? total : Math.min(total, (round?.index ?? 0) + (phase === 'rotating' ? 0 : 0));
  const remaining = Math.max(0, total - done);
  const endClock = fmtClock(Date.now() + remaining * (config.roundMinutes * 60_000 + 15_000));

  const copy = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/e/${code}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };

  const center = lobby || !round ? (
    <>
      <span className="stat-number">{participants.filter((p) => p.connected).length}</span>
      <span className="small muted">{participants.filter((p) => p.connected).length} of {config.expected} are here</span>
    </>
  ) : (
    <>
      <span className="small muted">Round {roundNo} of {total}</span>
      <span className="timer" style={{ fontSize: 'clamp(32px, 6vw, 56px)' }}>{formatMs(msLeft)}</span>
      <span className="small muted">{phase === 'rotating' ? 'until the chat starts' : 'left in this chat'}</span>
    </>
  );

  return (
    <>
      <AppHeader right={<>
        {!lobby && <LivePill />}
        <span>{config.title}</span>
        <Button pill onClick={copy} style={{ minHeight: 44, fontSize: 15, borderWidth: 1, borderColor: 'var(--line)' }}>{copied ? 'Link copied' : 'Copy invite link'}</Button>
      </>} />
      <main className="page wide" style={{ maxWidth: 1160 }}>
        <span className="eyebrow">Host console</span>
        <h1 style={{ marginTop: 14 }}>{h1}</h1>
        {config.hostInRotation && !lobby && phase !== 'finished' && (
          <p style={{ margin: '12px 0 0' }}>
            <a href={`/e/${code}`} onClick={(e) => { e.preventDefault(); nav(`/e/${code}`); }}>Back to my chat</a>
          </p>
        )}
        {state.notice && <div className="notice" style={{ marginTop: 16 }}>{state.notice.text}</div>}

        <div className="split" style={{ marginTop: 32 }}>
          <section className="card grow" style={{ flexBasis: 560 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
              <h2>The rings</h2>
              <div className="row small" style={{ gap: 16, color: 'var(--ink-2)' }}>
                <span><span className="dot" style={{ background: 'var(--accent)' }} aria-hidden="true" />Inner ring, moves</span>
                <span><span className="dot amber" aria-hidden="true" />Outer ring, stays</span>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <RingSeats inner={inner} outer={outer} center={center} size={500} />
            </div>
            <div className="row divider" style={{ gap: '8px 24px', fontSize: 15, color: 'var(--ink-2)' }}>
              {!lobby && round && <span><strong>{connectedChats} {connectedChats === 1 ? 'chat' : 'chats'}</strong> connected</span>}
              {reconnecting > 0 && <span><strong>{reconnecting}</strong> reconnecting</span>}
              {breathers.map((n) => <span key={n}><strong>{n}</strong> is on a breather this round</span>)}
              {lobby && <span><strong>{scheduled}</strong> ready for the rotation</span>}
            </div>
            {!lobby && total > 0 && (
              <div>
                <div className="row small muted" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <span>{done} {done === 1 ? 'round' : 'rounds'} done</span>
                  {phase !== 'finished' && <span>Ends about {endClock}</span>}
                </div>
                <RoundDots total={total} done={done} current={phase === 'finished' ? null : round?.index ?? null} />
              </div>
            )}
          </section>

          <aside className="side stack">
            <section className="card dark" aria-labelledby="ctl">
              <h2 id="ctl">Controls</h2>
              {err && <div className="status-banner" role="alert">{err}</div>}
              {lobby ? (
                <>
                  <div>
                    <Button variant="amber" full disabled={!canStart} onClick={() => act((cb) => s.emit('host:start', cb))}>Start the rotation</Button>
                    {!canStart && <p className="small muted" style={{ margin: '8px 0 0' }}>You need at least 2 people connected to start.</p>}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>Minutes per chat</div>
                    <Chips options={[2, 3, 4, 5].map((m) => ({ value: m, label: `${m} min` }))} value={config.roundMinutes}
                      onChange={(m) => act((cb) => s.emit('host:setConfig', { roundMinutes: m }, cb))} />
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={config.prompts} onChange={(e) => act((cb) => s.emit('host:setConfig', { prompts: e.target.checked }, cb))} />
                    <span><strong>Show a conversation opener each round</strong></span>
                  </label>
                </>
              ) : phase !== 'finished' && (
                <div className="row">
                  <Button variant="amber" onClick={() => act((cb) => s.emit(paused ? 'host:resume' : 'host:pause', cb))}>{paused ? 'Resume everyone' : 'Pause everyone'}</Button>
                  <Button onClick={() => act((cb) => s.emit('host:extend', { seconds: 30 }, cb))}>Add 30 seconds</Button>
                  <Button onClick={() => act((cb) => s.emit('host:next', cb))}>Rotate now</Button>
                </div>
              )}
              <form className="field" onSubmit={(e) => { e.preventDefault(); const t = msg.trim(); if (!t) return; act((cb) => s.emit('host:broadcast', { text: t }, cb)); setMsg(''); }}>
                <label htmlFor="bc">Message all rooms</label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input id="bc" type="text" value={msg} maxLength={200} onChange={(e) => setMsg(e.target.value)} placeholder="Two minutes to wrap up" />
                  <Button type="submit" variant="primary" disabled={!msg.trim()}>Send</Button>
                </div>
              </form>
            </section>

            <section className="card" aria-labelledby="needs">
              <h2 id="needs">Needs you</h2>
              {needsYou.length === 0 ? <p className="muted" style={{ margin: 0 }}>All chats are running.</p> : needsYou.map((p) => (
                <div key={p.id} className="stack" style={{ gap: 8 }}>
                  <div><strong>{p.name}</strong><div className="small muted">{p.connected ? 'Their video call failed.' : 'Disconnected.'}</div></div>
                  <Button variant="danger" onClick={() => act((cb) => s.emit('host:kick', { participantId: p.id }, cb))}>Remove from rotation</Button>
                </div>
              ))}
            </section>
          </aside>
        </div>

        <section className="card" style={{ marginTop: 24 }}>
          <h2>People</h2>
          <div className="stack" style={{ gap: 0 }}>
            {participants.map((p, i) => (
              <div key={p.id} className="row" style={{ padding: '10px 0', borderTop: i ? '1px solid var(--line)' : undefined, justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <div style={{ minWidth: 0 }}>
                  <span className={`dot${p.connected ? '' : ' off'}`} aria-hidden="true" />
                  <strong>{p.name}{p.id === myId ? ' (you)' : ''}</strong> <span className="muted small">{ROLE_LABEL[p.role]}{p.isHost ? ', organiser' : ''}</span>
                  <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>{p.connected ? 'Connected' : 'Disconnected'}</span>
                </div>
                {p.id !== state.hostId && (
                  <Button variant="danger" style={{ minHeight: 40, padding: '0 14px', fontSize: 14 }} onClick={() => act((cb) => s.emit('host:kick', { participantId: p.id }, cb))}>Remove</Button>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
