import { ROLE_LABEL, peerOf, type EventState } from '../../../shared/types';
import { Avatar } from '../ui';
import { Countdown } from '../components/TimerRing';
import { D, DarkPage, DarkHeader, Eyebrow, cardStyle, NoteInput } from '../components/dark';

interface Props { state: EventState; myId: string; offset: number; endsAt: number | null; code: string }

export default function SitOut({ state, myId, offset, endsAt, code }: Props) {
  const n = state.participants.filter((p) => p.connected).length || state.participants.length;
  const nextId = peerOf(state.nextRound, myId);
  const next = state.participants.find((p) => p.id === nextId);
  const metIds = state.me.met.slice(-4).reverse();
  const people = metIds.map((id) => state.participants.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p);
  return (
    <DarkPage>
      <DarkHeader><span>Round {(state.currentRound?.index ?? 0) + 1} of {state.totalRounds}</span></DarkHeader>
      <main style={{ minHeight: 'calc(100vh - 71px)', boxSizing: 'border-box', maxWidth: 1160, margin: '0 auto', padding: '48px clamp(20px, 4vw, 40px)', display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 380px', minWidth: 0 }}>
          <Eyebrow>Your breather round</Eyebrow>
          <h1 style={{ margin: '14px 0 0', fontWeight: 600, fontSize: 'clamp(36px, 4.5vw, 56px)' }}>Nobody for you this round</h1>
          <p style={{ margin: '18px 0 0', maxWidth: '46ch', fontSize: 17, lineHeight: 1.6, color: D.muted }}>
            {n % 2 === 1 ? `${n} is an odd number, so one person rests each round. This is your only one.` : 'The numbers did not split evenly, so one person rests this round.'}
          </p>
          <div style={{ marginTop: 28 }}>
            <Countdown endsAt={endsAt} offset={offset} label={next ? `until you meet ${next.name}` : 'until the next round'} />
          </div>
        </div>
        <section style={{ ...cardStyle, flex: '1 1 460px', minWidth: 0 }}>
          <h2 style={{ fontSize: 20, letterSpacing: '-0.01em' }}>Catch up on your notes</h2>
          <p style={{ margin: '6px 0 14px', fontSize: 15, color: D.muted }}>
            {state.me.met.length === 0 ? 'Nobody met yet.' : `${state.me.met.length} ${state.me.met.length === 1 ? 'person' : 'people'} met so far. Here ${people.length === 1 ? 'is the last one' : `are the last ${people.length}`}.`}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {people.map((p) => (
              <li key={p.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: `1px solid ${D.line}` }}>
                <Avatar name={p.name} size={40} />
                <span style={{ flex: '1 1 160px', minWidth: 0 }}>
                  <strong style={{ display: 'block', fontWeight: 600 }}>{p.name}</strong>
                  <span style={{ display: 'block', fontSize: 14, color: D.muted }}>{ROLE_LABEL[p.role]}</span>
                </span>
                <div style={{ flex: '2 1 220px', minWidth: 0 }}>
                  <NoteInput code={code} id={p.id} label={`Note about ${p.name}`} placeholder="Add a note" style={{ minHeight: 44, fontSize: 15 }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </DarkPage>
  );
}
