import { useEffect, useRef } from 'react';
import { useCall } from '../hooks/useCall';

interface Props {
  room: string;
  peerId: string;
  peerName: string;
  myId: string;
  localStream: MediaStream | null;
  mediaReady: boolean;
  micOn: boolean;
  camOn: boolean;
  toggleMic: () => void;
  toggleCam: () => void;
}

function useSrc(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return ref;
}

export default function VideoCall(p: Props) {
  const { remoteStream, status } = useCall(p.room, p.peerId, p.myId, p.localStream, p.mediaReady);
  const remoteRef = useSrc(remoteStream);
  const localRef = useSrc(p.localStream);
  return (
    <div className="call">
      <div className="remote-wrap">
        <video ref={remoteRef} autoPlay playsInline className="remote" />
        {!remoteStream && <div className="overlay">Connecting to {p.peerName}...</div>}
        <span className={`status ${status}`}>{status}</span>
        <video ref={localRef} autoPlay playsInline muted className="local" />
      </div>
      <div className="row center">
        <button className={`btn ${p.micOn ? '' : 'danger'}`} onClick={p.toggleMic}>{p.micOn ? 'Mute' : 'Unmute'}</button>
        <button className={`btn ${p.camOn ? '' : 'danger'}`} onClick={p.toggleCam}>{p.camOn ? 'Camera off' : 'Camera on'}</button>
      </div>
    </div>
  );
}
