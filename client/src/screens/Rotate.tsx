import { useEffect, useRef, useState } from 'react';
import { ROLE_LABEL, pairOf, peerOf, type EventState } from '../../../shared/types';
import { Avatar } from '../ui';
import { getSocket } from '../hooks/useSocket';
import { beep } from '../lib/beep';
import { Countdown } from '../components/TimerRing';
import { D, DarkPage, DarkHeader, Eyebrow, RoleChip, cardStyle, pillStyle, StarIcon, NoteInput, first } from '../components/dark';

interface Props { state: EventState; myId: string; offset: number; endsAt: number | null }

export default function Rotate({ state, myId, offset, endsAt }: Props) {
  const round = state.currentRound;
  const inRotation = !!pairOf(round, myId);
  const nextId = peerOf(round, myId);
  const next = state.participants.find((p) => p.id === nextId);
  const me = state.participants.find((p) => p.id === myId);
  const prevId = state.me.met[state.me.met.length - 1];
  const prev = state.participants.find((p) => p.id === prevId);
  const [star, setStar] = useState(prevId ? state.me.stars.includes(prevId) : false);
  const [noting, setNoting] = useState(false);
  useEffect(() => { setStar(prevId ? state.me.stars.includes(prevId) : false); }, [prevId, state.me.stars]);

  const beeped = useRef(false);
  useEffect(() => { if (!beeped.current) { beeped.current = true; beep(); } }, []);

  const toggleStar = () => {
    if (!prevId) return;
    const on = !star;
    setStar(on);
    getSocket().emit('me:star', { participantId: prevId, on }, () => {});
  };

  const heading = !inRotation ? 'You are not in this rotation' : next ? `Next up: ${next.name}` : 'Next up: a breather';
  return (
    <DarkPage>
      <DarkHeader><span>Round {(round?.index ?? 0) + 1} of {state.totalRounds} is next</span></DarkHeader>
      <main style={{ minHeight: 'calc(100vh - 71px)', boxSizing: 'border-box', padding: '48px clamp(20px, 4vw, 40px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 28 }}>
        <Eyebrow>The ring is turning</Eyebrow>
        {inRotation && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
            <Avatar name={me?.name} size={96} tone="accent" />
            <svg aria-hidden="true" width="64" height="24" viewBox="0 0 64 24" fill="none" stroke={D.muted} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h58M50 4l10 8-10 8" /></svg>
            {next ? <div style={{ background: D.amber, borderRadius: '50%' }}><Avatar name={next.name} size={96} tone="light" /></div> : <Avatar size={96} dashed />}
          </div>
        )}
        <h1 style={{ fontWeight: 600, fontSize: 'clamp(36px, 4.5vw, 60px)' }}>{heading}</h1>
        {next && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <RoleChip>{ROLE_LABEL[next.role]}</RoleChip>
            {next.line && <p style={{ margin: 0, maxWidth: '44ch', fontSize: 17, lineHeight: 1.6, color: D.muted }}>{next.line}</p>}
          </div>
        )}
        <Countdown endsAt={endsAt} offset={offset} label="until you are connected" />
        {prev && (
          <div style={{ ...cardStyle, width: '100%', maxWidth: 520, textAlign: 'left', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontSize: 15, color: D.muted }}>{prev.name} is saved to your list.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" aria-pressed={star} onClick={toggleStar} style={{ ...pillStyle(star), minHeight: 44, fontSize: 15 }}><StarIcon filled={star} />Would team up</button>
              <button type="button" aria-expanded={noting} onClick={() => setNoting((v) => !v)} style={{ ...pillStyle(), minHeight: 44, fontSize: 15 }}>Add a note</button>
            </div>
            {noting && <div style={{ flex: '1 1 100%' }}><NoteInput code={state.code} id={prev.id} label={`Note about ${first(prev.name)}`} placeholder="Only you see this" /></div>}
          </div>
        )}
      </main>
    </DarkPage>
  );
}
