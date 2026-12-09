export function formatMs(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
export function fmtMinutes(min: number): string {
  const r = Math.round(min); const h = Math.floor(r / 60); const x = r % 60;
  return h ? `${h} h ${x} min` : `${x} min`;
}
export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
