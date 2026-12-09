import { useEffect, useRef, useState } from 'react';
import { isOfferer, type RtcSignal } from '../../../shared/types';
import { getSocket } from './useSocket';

export type CallStatus = 'idle' | 'connecting' | 'connected' | 'failed';

let icePromise: Promise<RTCIceServer[]> | null = null;
function fetchIce(): Promise<RTCIceServer[]> {
  if (!icePromise) {
    icePromise = fetch('/api/ice')
      .then((r) => r.json())
      .then((j) => (Array.isArray(j) ? j : j.iceServers || []))
      .catch(() => {
        icePromise = null;
        return [{ urls: 'stun:stun.l.google.com:19302' }];
      });
  }
  return icePromise;
}

export function useCall(room: string | null, peerId: string | null, myId: string, localStream: MediaStream | null, mediaReady = true) {
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<CallStatus>('idle');
  // signals received for the current room before the pc exists
  const bufferRef = useRef<{ room: string; data: RtcSignal }[]>([]);
  const handlerRef = useRef<((data: RtcSignal) => void) | null>(null);
  const roomRef = useRef(room);
  roomRef.current = room;

  // Always-on signal listener: buffers until the pc handler is installed
  useEffect(() => {
    const socket = getSocket();
    const onSignal = (p: { room: string; from: string; data: RtcSignal }) => {
      if (p.room !== roomRef.current) {
        // may be for a round we haven't received yet; keep briefly
        bufferRef.current.push({ room: p.room, data: p.data });
        if (bufferRef.current.length > 100) bufferRef.current.shift();
        return;
      }
      if (handlerRef.current) handlerRef.current(p.data);
      else bufferRef.current.push({ room: p.room, data: p.data });
    };
    socket.on('rtc:signal', onSignal);
    return () => { socket.off('rtc:signal', onSignal); };
  }, []);

  useEffect(() => {
    if (!room || !peerId) {
      setStatus('idle');
      setRemoteStream(null);
      return;
    }
    // wait for getUserMedia to settle so the pc is not torn down and rebuilt when the stream arrives
    if (!mediaReady) { setStatus('connecting'); setRemoteStream(null); return; }
    let closed = false;
    const socket = getSocket();
    const offerer = isOfferer(myId, peerId);
    let pc: RTCPeerConnection | null = null;
    let restarted = false;
    const pending: RTCIceCandidateInit[] = [];
    setStatus('connecting');
    setRemoteStream(null);

    const send = (data: RtcSignal) => socket.emit('rtc:signal', { room, to: peerId, data });

    const flushIce = async () => {
      while (pending.length && pc?.remoteDescription) {
        const c = pending.shift()!;
        try { await pc.addIceCandidate(c); } catch { /* ignore */ }
      }
    };

    const makeOffer = async (iceRestart = false) => {
      if (!pc || closed) return;
      try {
        const offer = await pc.createOffer({ iceRestart });
        await pc.setLocalDescription(offer);
        send({ type: 'offer', sdp: pc.localDescription!.toJSON() });
      } catch { /* ignore */ }
    };

    const handle = async (data: RtcSignal) => {
      if (!pc || closed) return;
      try {
        if (data.type === 'offer') {
          if (offerer) return; // we are the offerer; ignore stray offers
          await pc.setRemoteDescription(data.sdp);
          await flushIce();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          send({ type: 'answer', sdp: pc.localDescription!.toJSON() });
        } else if (data.type === 'answer') {
          if (pc.signalingState !== 'have-local-offer') return;
          await pc.setRemoteDescription(data.sdp);
          await flushIce();
        } else if (data.type === 'ice') {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
          else pending.push(data.candidate);
        }
      } catch { /* ignore */ }
    };

    fetchIce().then((iceServers) => {
      if (closed) return;
      pc = new RTCPeerConnection({ iceServers });
      const remote = new MediaStream();
      pc.ontrack = (e) => {
        remote.addTrack(e.track);
        setRemoteStream(new MediaStream(remote.getTracks()));
      };
      pc.onicecandidate = (e) => { if (e.candidate) send({ type: 'ice', candidate: e.candidate.toJSON() }); };
      pc.onconnectionstatechange = () => {
        if (!pc || closed) return;
        const s = pc.connectionState;
        if (s === 'connected') setStatus('connected');
        else if (s === 'failed') {
          if (offerer && !restarted) { restarted = true; setStatus('connecting'); void makeOffer(true); }
          else setStatus('failed');
        } else if (s === 'connecting' || s === 'new') setStatus('connecting');
      };
      localStream?.getTracks().forEach((t) => pc!.addTrack(t, localStream));
      if (!localStream) {
        // still receive peer media even without local devices
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }
      handlerRef.current = (d) => void handle(d);
      // drain buffered signals for this room, drop others
      const buffered = bufferRef.current;
      bufferRef.current = [];
      for (const b of buffered) if (b.room === room) void handle(b.data);
      if (offerer) void makeOffer();
    });

    return () => {
      closed = true;
      handlerRef.current = null;
      if (pc) {
        pc.ontrack = null; pc.onicecandidate = null; pc.onconnectionstatechange = null;
        pc.close();
      }
    };
  }, [room, peerId, myId, localStream, mediaReady]);

  return { remoteStream, status };
}
