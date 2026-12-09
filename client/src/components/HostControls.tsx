import { useEffect, useState } from 'react';
import type { Ack, EventState } from '../../../shared/types';
import { getSocket } from '../hooks/useSocket';

export default function HostControls({ state }: { state: EventState }) {
  const [minutes, setMinutes] = useState(state.roundMinutes);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setMinutes(state.roundMinutes), [state.roundMinutes]);
  const socket = getSocket();
  const cb = (res: Ack<EventState>) => setErr(res.ok ? null : res.error);

  const n = state.participants.length;
  const rounds = n % 2 === 0 ? n - 1 : n;
  const canStart = n >= 2;
  const total = rounds * state.roundMinutes;

  return (
    <div className="card host">
      <h3>Host controls</h3>
      <div className="row">
        <label>
          Minutes per round
          <input
            type="number" min={1} max={60} value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            onBlur={() => minutes >= 1 && minutes !== state.roundMinutes &&
              socket.emit('host:setMinutes', { roundMinutes: minutes }, cb)}
          />
        </label>
      </div>
      {state.phase === 'lobby' && (
        <>
          <p className="muted">
            {canStart
              ? `${n} people will take ${rounds} rounds, about ${total} minutes.`
              : 'Need at least 2 participants to start.'}
          </p>
          <button className="btn primary" disabled={!canStart} onClick={() => socket.emit('host:start', cb)}>Start</button>
        </>
      )}
      {(state.phase === 'running' || state.phase === 'paused') && (
        <div className="row">
          <button className="btn" onClick={() => socket.emit('host:next', cb)}>Next round</button>
          {state.phase === 'running'
            ? <button className="btn" onClick={() => socket.emit('host:pause', cb)}>Pause</button>
            : <button className="btn primary" onClick={() => socket.emit('host:resume', cb)}>Resume</button>}
        </div>
      )}
      {state.phase === 'finished' && <p className="muted">Event finished.</p>}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
