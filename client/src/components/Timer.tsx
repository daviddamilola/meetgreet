import { useEffect, useRef, useState } from 'react';
import { formatMs } from '../lib/time';
import { beep } from '../lib/beep';

interface Props {
  endsAt: number | null;
  offset: number;
  frozenMs?: number; // when paused
  roundIndex: number | null;
}

export default function Timer({ endsAt, offset, frozenMs, roundIndex }: Props) {
  const [, force] = useState(0);
  useEffect(() => {
    if (frozenMs !== undefined) return;
    const t = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [frozenMs]);

  const lastRound = useRef<number | null>(null);
  useEffect(() => {
    if (roundIndex !== null && lastRound.current !== roundIndex) {
      if (lastRound.current !== null || frozenMs === undefined) beep();
      lastRound.current = roundIndex;
    }
  }, [roundIndex, frozenMs]);

  const remaining = frozenMs !== undefined ? frozenMs : endsAt === null ? 0 : endsAt - (Date.now() + offset);
  const urgent = frozenMs === undefined && remaining <= 10_000;
  return <div className={`timer${urgent ? ' urgent' : ''}${frozenMs !== undefined ? ' frozen' : ''}`}>{formatMs(remaining)}</div>;
}
