import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventState } from '../../../shared/types';
import { getSocket } from './useSocket';
import { getHostToken, getParticipantId } from '../lib/identity';

export function useEventState(code: string, name: string | null) {
  const [state, setState] = useState<EventState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(getSocket().connected);
  const [offset, setOffset] = useState(0); // serverNow - Date.now()
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;

  const apply = useCallback((s: EventState) => {
    setState(s);
    setOffset(s.serverNow - Date.now());
    setEndsAt(s.currentRound?.endsAt ?? null);
  }, []);

  useEffect(() => {
    if (!name) return;
    const socket = getSocket();
    const join = () => {
      socket.emit(
        'event:join',
        { code, name: nameRef.current!, participantId: getParticipantId(), hostToken: getHostToken(code) },
        (res) => {
          if (res.ok) { setError(null); apply(res.data); }
          else setError(res.error);
        },
      );
    };
    const onConnect = () => { setConnected(true); join(); };
    const onDisconnect = () => setConnected(false);
    const onTick = (p: { serverNow: number; endsAt: number }) => {
      setOffset(p.serverNow - Date.now());
      setEndsAt(p.endsAt);
    };
    const onError = (p: { message: string }) => setError(p.message);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('event:state', apply);
    socket.on('event:tick', onTick);
    socket.on('event:error', onError);
    setConnected(socket.connected);
    if (socket.connected) join();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('event:state', apply);
      socket.off('event:tick', onTick);
      socket.off('event:error', onError);
      socket.emit('event:leave');
    };
  }, [code, name, apply]);

  return { state, error, connected, offset, endsAt };
}
