import { useEffect, useState } from 'react';
import { formatMs } from '../lib/time';

/** Remaining ms, re-rendering 4x a second unless frozen. */
export function useRemaining(endsAt: number | null, offset: number, frozenMs?: number): number {
  const [, force] = useState(0);
  useEffect(() => {
    if (frozenMs !== undefined) return;
    const t = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [frozenMs]);
  if (frozenMs !== undefined) return frozenMs;
  return endsAt === null ? 0 : Math.max(0, endsAt - (Date.now() + offset));
}

interface Props { endsAt: number | null; offset: number; frozenMs?: number; totalMs: number; label: string; size?: number }

export default function TimerRing({ endsAt, offset, frozenMs, totalMs, label, size = 200 }: Props) {
  const remaining = useRemaining(endsAt, offset, frozenMs);
  const C = 553; // circumference at r=88
  const frac = totalMs > 0 ? Math.min(1, Math.max(0, remaining / totalMs)) : 0;
  const urgent = frozenMs === undefined && remaining <= 10_000;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 200 200" style={{ display: 'block', transform: 'rotate(-90deg)' }}>
        <circle cx="100" cy="100" r="88" fill="none" stroke="#2f3355" strokeWidth="10" />
        <circle cx="100" cy="100" r="88" fill="none" stroke={urgent ? '#ff7a7a' : '#f5a524'} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={Math.round(C * (1 - frac))} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span role="timer" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: Math.round(size * 0.3), lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: urgent ? '#ff7a7a' : '#f3f4fa' }}>{formatMs(remaining)}</span>
        <span style={{ fontSize: 14, color: '#a6abc8' }}>{label}</span>
      </div>
    </div>
  );
}

/** Big amber countdown with a caption (Rotate / SitOut). */
export function Countdown({ endsAt, offset, label }: { endsAt: number | null; offset: number; label: string }) {
  const remaining = useRemaining(endsAt, offset);
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
      <span role="timer" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 72, lineHeight: 1, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: '#f5a524' }}>{formatMs(remaining)}</span>
      <span style={{ fontSize: 15, color: '#a6abc8' }}>{label}</span>
    </div>
  );
}
