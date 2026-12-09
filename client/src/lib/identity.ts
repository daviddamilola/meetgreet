export function getParticipantId(): string {
  let id = localStorage.getItem('sm:pid');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('sm:pid', id);
  }
  return id;
}
export const getName = () => localStorage.getItem('sm:name') || '';
export const setName = (n: string) => localStorage.setItem('sm:name', n);
export const getHostToken = (code: string) => localStorage.getItem(`sm:host:${code}`) || undefined;
export const setHostToken = (code: string, t: string) => localStorage.setItem(`sm:host:${code}`, t);
