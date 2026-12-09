import { useState, type ReactNode, type CSSProperties } from 'react';
import { getNotes, setNote } from '../lib/notes';
import { Logo } from '../ui';

export const D = { bg: '#10121f', card: '#1b1e33', line: '#2f3355', ink: '#f3f4fa', muted: '#a6abc8', amber: '#f5a524', inputLine: '#6a6fa0' };

export function DarkPage({ children }: { children: ReactNode }) {
  return <div style={{ minHeight: '100vh', background: D.bg, color: D.ink }}>{children}</div>;
}
export function DarkHeader({ children }: { children?: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '18px clamp(20px, 4vw, 40px)', borderBottom: `1px solid ${D.line}`, color: D.ink }}>
      <Logo />
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 15, color: D.muted }}>{children}</div>
    </header>
  );
}
export const Eyebrow = ({ children }: { children: ReactNode }) => (
  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: D.amber }}>{children}</span>
);
export const RoleChip = ({ children }: { children: ReactNode }) => (
  <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 999, border: `1px solid ${D.line}`, fontSize: 13, fontWeight: 600, color: D.ink }}>{children}</span>
);
export const cardStyle: CSSProperties = { background: D.card, border: `1px solid ${D.line}`, borderRadius: 16, padding: 24, boxSizing: 'border-box' };
export const inputStyle: CSSProperties = { width: '100%', minHeight: 48, padding: '0 14px', border: `1px solid ${D.inputLine}`, borderRadius: 12, background: D.bg, color: D.ink, fontFamily: 'inherit', fontSize: 16, boxSizing: 'border-box' };
export const pillStyle = (on?: boolean): CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, padding: '0 20px', borderRadius: 999,
  border: `1px solid ${on ? D.amber : D.line}`, background: on ? D.amber : D.card, color: on ? '#171a2e' : D.ink, fontSize: 16, fontWeight: 600, boxSizing: 'border-box',
});
export const roundBtnStyle = (off?: boolean): CSSProperties => ({
  width: 52, height: 52, borderRadius: '50%', border: `1px solid ${off ? '#d64545' : D.line}`, background: off ? '#d64545' : D.card, color: D.ink,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
});

const svg = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
export const MicIcon = () => <svg {...svg}><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const MicOffIcon = () => <svg {...svg}><path d="M3 3l18 18" /><path d="M9 9v3a3 3 0 0 0 5 2.2M15 10V6a3 3 0 0 0-5.7-1.3" /><path d="M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3" /></svg>;
export const CameraIcon = () => <svg {...svg}><rect x="3" y="6" width="12" height="12" rx="2" /><path d="M15 10l6-3v10l-6-3" /></svg>;
export const CameraOffIcon = () => <svg {...svg}><path d="M3 3l18 18" /><path d="M9 6h4a2 2 0 0 1 2 2v4M15 14v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2" /><path d="M15 10l6-3v10l-3-1.5" /></svg>;
export const StarIcon = ({ filled }: { filled?: boolean }) => (
  <svg {...svg} width={18} height={18} fill={filled ? 'currentColor' : 'none'}><polygon points="12 3 14.8 8.9 21 9.7 16.5 14.1 17.6 20.5 12 17.4 6.4 20.5 7.5 14.1 3 9.7 9.2 8.9" /></svg>
);
export const first = (name?: string) => (name ?? '').trim().split(/\s+/)[0] || 'them';

/** Private note input, saved to localStorage on every change. */
export function NoteInput({ code, id, label, placeholder = 'Only you see this', style }: { code: string; id: string; label: string; placeholder?: string; style?: CSSProperties }) {
  const [v, setV] = useState(() => getNotes(code)[id] ?? '');
  return (
    <input type="text" aria-label={label} value={v} placeholder={placeholder} style={{ ...inputStyle, ...style }}
      onChange={(e) => { setV(e.target.value); setNote(code, id, e.target.value); }} />
  );
}
