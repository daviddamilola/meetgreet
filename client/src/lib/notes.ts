// Private per-browser notes about people met. Keyed by event code + participant id.
const key = (code: string) => `sm:notes:${code}`;
export function getNotes(code: string): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(key(code)) || '{}'); } catch { return {}; }
}
export function setNote(code: string, participantId: string, text: string) {
  const n = getNotes(code);
  if (text.trim()) n[participantId] = text; else delete n[participantId];
  localStorage.setItem(key(code), JSON.stringify(n));
}
