import type { Profile, Role } from '../../../shared/types';

export function getParticipantId(): string {
  let id = localStorage.getItem('sm:pid');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('sm:pid', id); }
  return id;
}
export function getProfile(): Profile | null {
  try { const p = JSON.parse(localStorage.getItem('sm:profile') || 'null'); return p && p.name ? p : null; } catch { return null; }
}
export function setProfile(p: Profile) { localStorage.setItem('sm:profile', JSON.stringify(p)); }
export const getHostToken = (code: string) => localStorage.getItem(`sm:host:${code}`) || undefined;
export const setHostToken = (code: string, t: string) => localStorage.setItem(`sm:host:${code}`, t);
export const ROLES: Role[] = ['idea', 'builder', 'designer'];
