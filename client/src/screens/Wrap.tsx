import { useState } from 'react';
import type { EventState, Participant } from '../../../shared/types';
import { ROLE_LABEL } from '../../../shared/types';
import { AppHeader, Avatar, Button } from '../ui';
import { getNotes } from '../lib/notes';
import { getSocket } from '../hooks/useSocket';

function StarIcon({ on }: { on: boolean }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-.9z" />
    </svg>
  );
}

export default function Wrap({ state, code }: { state: EventState; myId: string; code: string }) {
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [stars, setStars] = useState<string[]>(state.me.stars);
  const notes = getNotes(code);
  const byId = new Map(state.participants.map((p) => [p.id, p]));
  const people = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p): p is Participant => !!p);
  const met = people(state.me.met);
  const matches = people(state.me.matches);
  const everyone = state.participants.length - 1;
  const starred = (id: string) => stars.includes(id);
  const shown = onlyStarred ? met.filter((p) => starred(p.id)) : met;

  const toggle = (p: Participant) => {
    const on = !stars.includes(p.id);
    setStars((s) => (on ? [...s, p.id] : s.filter((x) => x !== p.id)));
    getSocket().emit('me:star', { participantId: p.id, on }, (res) => {
      if (!res.ok) setStars((s) => (on ? s.filter((x) => x !== p.id) : [...s, p.id]));
    });
  };

  const download = () => {
    const text = met.map((p) =>
      `${p.name} (${ROLE_LABEL[p.role]})\n${p.line}\nMy note: ${notes[p.id] || '(none)'}\nStarred: ${starred(p.id) ? 'yes' : 'no'}\n`).join('\n');
    const url = URL.createObjectURL(new Blob([`${state.config.title}\n\n${text}`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = `speed-meet-notes-${code}.txt`; a.click();
    URL.revokeObjectURL(url);
  };

  const h1 = met.length >= everyone && everyone > 0 ? `You met all ${met.length} people` : `You met ${met.length} ${met.length === 1 ? 'person' : 'people'}`;

  return (
    <>
      <AppHeader right={<span>{state.config.title}</span>} />
      <main className="page" style={{ maxWidth: 860 }}>
        <span className="eyebrow">That is everyone</span>
        <h1 style={{ marginTop: 14 }}>{h1}</h1>
        <p className="lede">Your notes and stars are private. A match appears only when two people starred each other.</p>

        <section className="card" style={{ marginTop: 32 }}>
          {matches.length > 0 ? (
            <>
              <h2>{matches.length} {matches.length === 1 ? 'person' : 'people'} would team up with you too</h2>
              <div className="stack" style={{ gap: 0 }}>
                {matches.map((p, i) => (
                  <div key={p.id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '14px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
                    <Avatar name={p.name} size={48} tone="accent" />
                    <div style={{ minWidth: 0 }}>
                      <strong>{p.name}</strong> <span className="muted small">{ROLE_LABEL[p.role]}</span>
                      <div style={{ color: 'var(--ink-2)' }}>{p.line}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>No mutual matches yet. Stars are private until both sides star.</p>
          )}
        </section>

        <section className="card" style={{ marginTop: 24 }}>
          <h2>Everyone you met</h2>
          <div className="row">
            <Button variant="primary" onClick={download}>Download my notes</Button>
            <Button aria-pressed={onlyStarred} onClick={() => setOnlyStarred((v) => !v)}
              style={onlyStarred ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Show starred only</Button>
          </div>
          <div className="stack" style={{ gap: 0 }}>
            {shown.map((p, i) => {
              const on = starred(p.id);
              return (
                <div key={p.id} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
                  <Avatar name={p.name} size={44} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{p.name}</strong> <span className="muted small">{ROLE_LABEL[p.role]}</span>
                    <div style={{ color: 'var(--ink-2)' }}>{p.line}</div>
                    <div className="small muted" style={{ marginTop: 4 }}>{notes[p.id] ? `Your note: ${notes[p.id]}` : 'No note'}</div>
                  </div>
                  <button type="button" aria-pressed={on} aria-label={on ? `Remove star from ${p.name}` : `Star ${p.name}`} onClick={() => toggle(p)}
                    style={{ width: 48, height: 48, borderRadius: 12, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      border: `2px solid ${on ? 'var(--amber)' : 'var(--line-2)'}`, background: on ? 'var(--amber)' : 'var(--surface)', color: 'var(--ink)' }}>
                    <StarIcon on={on} />
                  </button>
                </div>
              );
            })}
            {shown.length === 0 && <p className="muted" style={{ margin: 0 }}>{onlyStarred ? 'You have not starred anyone yet.' : 'You did not meet anyone this time.'}</p>}
          </div>
          <div className="small muted">Showing {shown.length} of {met.length}.</div>
        </section>
      </main>
    </>
  );
}
