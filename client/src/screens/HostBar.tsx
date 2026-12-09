import type { EventState } from '../../../shared/types';
import { getSocket } from '../hooks/useSocket';

function nav(path: string) { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }

const pill: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 16px', borderRadius: 999,
  border: '1px solid var(--ink)', background: 'var(--ink)', color: '#fff', fontSize: 15, fontWeight: 600, textDecoration: 'none',
};

export default function HostBar({ state }: { state: EventState; offset: number }) {
  const s = getSocket();
  const byId = new Map(state.participants.map((p) => [p.id, p]));
  const pairs = (state.currentRound?.pairs ?? []).filter((p) => p.b);
  const running = state.phase === 'running' || state.phase === 'paused';
  const connected = pairs.filter((p) => byId.get(p.a)?.callStatus === 'connected' && byId.get(p.b!)?.callStatus === 'connected').length;
  const needs = state.participants.filter((p) => !p.connected || (running && p.callStatus === 'failed')).length;
  const paused = state.phase === 'paused';
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px 20px', padding: '12px var(--pad)', background: 'var(--amber)', color: 'var(--ink)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px' }}>
        <strong style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Host controls</strong>
        <span style={{ fontSize: 15 }}>{connected} of {pairs.length} chats connected</span>
        {needs > 0 && <span style={{ fontSize: 15, fontWeight: 600 }}>{needs} needs you</span>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" style={pill} onClick={() => s.emit(paused ? 'host:resume' : 'host:pause', () => {})}>{paused ? 'Resume everyone' : 'Pause everyone'}</button>
        <button type="button" style={pill} onClick={() => s.emit('host:extend', { seconds: 30 }, () => {})}>Add 30 seconds</button>
        <button type="button" style={pill} onClick={() => s.emit('host:next', () => {})}>Rotate now</button>
        <a href={`/e/${state.code}/console`} style={{ ...pill, background: 'transparent', color: 'var(--ink)' }}
          onClick={(e) => { e.preventDefault(); nav(`/e/${state.code}/console`); }}>Open full console</a>
      </div>
    </div>
  );
}
