import type { ReactNode, ButtonHTMLAttributes } from 'react';
import type { Participant } from '../../../shared/types';
import './tokens.css';

/* ---------- Button ---------- */
type Variant = 'primary' | 'amber' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', pill, full, children, style, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; pill?: boolean; full?: boolean }) {
  const base: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, padding: '0 22px',
    borderRadius: pill ? 999 : 12, fontSize: 16, fontWeight: 600, border: '2px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink)',
    width: full ? '100%' : undefined, opacity: rest.disabled ? 0.5 : 1, cursor: rest.disabled ? 'not-allowed' : 'pointer',
  };
  const v: Record<Variant, React.CSSProperties> = {
    primary: { background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' },
    amber: { background: 'var(--amber)', borderColor: 'var(--amber)', color: 'var(--ink)' },
    secondary: {},
    ghost: { background: 'transparent', borderColor: 'transparent', color: 'var(--accent)', padding: '0 10px', minHeight: 44 },
    danger: { background: 'var(--surface)', borderColor: 'var(--red)', color: 'var(--red)' },
  };
  return <button {...rest} style={{ ...base, ...v[variant], ...style }}>{children}</button>;
}

/* ---------- Chips (single-select) ---------- */
export function Chips<T extends string | number | null>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="row" role="group">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={String(o.value)} type="button" aria-pressed={on} onClick={() => onChange(o.value)}
            style={{ minWidth: 72, minHeight: 48, padding: '0 18px', borderRadius: 12, fontSize: 16, fontWeight: 600,
              border: `2px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`, background: on ? 'var(--accent)' : 'var(--surface)', color: on ? '#fff' : 'var(--ink)' }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Avatar ---------- */
export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
}
export function Avatar({ name, size = 44, tone = 'light', outlined, dashed }: { name?: string; size?: number; tone?: 'light' | 'dark' | 'accent'; outlined?: boolean; dashed?: boolean }) {
  const bg = dashed ? 'transparent' : tone === 'dark' ? 'var(--dark)' : tone === 'accent' ? 'var(--accent)' : '#e4e6f5';
  const fg = tone === 'light' ? 'var(--ink)' : '#fff';
  return (
    <span aria-hidden="true" title={name} style={{ width: size, height: size, borderRadius: '50%', background: bg, color: fg, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 700, fontSize: Math.round(size * 0.36), flex: 'none', fontFamily: 'var(--font-display)',
      border: dashed ? '2px dashed var(--line-2)' : outlined ? '3px solid var(--amber)' : '2px solid transparent', boxSizing: 'border-box' }}>
      {dashed ? '' : initials(name ?? '')}
    </span>
  );
}

/* ---------- App header ---------- */
export function Logo() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
      <svg aria-hidden="true" width="30" height="30" viewBox="0 0 512 512" style={{ display: 'block', flex: 'none' }}>
        <rect width="512" height="512" rx="112" fill="var(--accent, #3d3fdb)" /><circle cx="256" cy="256" r="168" fill="none" stroke="#fff" strokeWidth="40" /><circle cx="256" cy="256" r="76" fill="#f5a524" />
        <circle cx="256" cy="88" r="30" fill="#fff" /><circle cx="424" cy="256" r="30" fill="#fff" /><circle cx="256" cy="424" r="30" fill="#fff" /><circle cx="88" cy="256" r="30" fill="#fff" />
      </svg>
      <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}>Speed Meet</span>
    </span>
  );
}
export function AppHeader({ right }: { right?: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '20px var(--pad)', borderBottom: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)' }}>
      <a href="/" style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); history.pushState(null, '', '/'); dispatchEvent(new PopStateEvent('popstate')); }}><Logo /></a>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, fontSize: 15, color: 'var(--ink-3)' }}>{right}</div>
    </header>
  );
}
export function LivePill() {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--ink)' }}><span className="dot red" aria-hidden="true" />Live</span>;
}

/* ---------- Ring seats ---------- */
/**
 * Two concentric rings of seats. `inner`/`outer` are participants (or null for an empty/dashed seat).
 * `highlightId` gets the amber outline. `center` is rendered in the middle.
 */
export function RingSeats({ inner, outer, highlightId, center, size = 420 }: { inner: (Participant | null)[]; outer: (Participant | null)[]; highlightId?: string; center?: ReactNode; size?: number }) {
  const seat = Math.max(28, Math.min(44, Math.round(size / 10)));
  const ring = (list: (Participant | null)[], radius: number, tone: 'light' | 'accent') =>
    list.map((p, i) => {
      const angle = (i / Math.max(1, list.length)) * Math.PI * 2 - Math.PI / 2;
      const x = size / 2 + Math.cos(angle) * radius - seat / 2;
      const y = size / 2 + Math.sin(angle) * radius - seat / 2;
      return (
        <div key={`${radius}-${i}`} style={{ position: 'absolute', left: x, top: y, opacity: p && !p.connected ? 0.45 : 1 }}>
          <Avatar name={p?.name} size={seat} tone={p ? tone : 'light'} dashed={!p} outlined={!!p && p.id === highlightId} />
        </div>
      );
    });
  return (
    <div style={{ position: 'relative', width: size, height: size, maxWidth: '100%', margin: '0 auto' }}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '1px dashed var(--line-2)' }} />
      <div aria-hidden="true" style={{ position: 'absolute', inset: size * 0.19, borderRadius: '50%', border: '1px dashed var(--line-2)' }} />
      {ring(outer, size / 2 - seat / 2 - 2, 'light')}
      {ring(inner, size * 0.31, 'accent')}
      <div style={{ position: 'absolute', inset: size * 0.36, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>{center}</div>
    </div>
  );
}

/* ---------- Progress dots (rounds) ---------- */
export function RoundDots({ total, done, current }: { total: number; done: number; current: number | null }) {
  return (
    <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {Array.from({ length: total }, (_, i) => (
        <div key={i} style={{ width: 14, height: 8, borderRadius: 4, background: i < done ? 'var(--accent)' : i === current ? 'var(--amber)' : 'var(--line)' }} />
      ))}
    </div>
  );
}
