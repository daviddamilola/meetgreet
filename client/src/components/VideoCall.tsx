import { useEffect, useRef } from 'react';
import { useCall, type CallStatus } from '../hooks/useCall';
import { initials } from '../ui';
import { D } from './dark';

interface Props {
  room: string;
  peerId: string;
  peerName: string;
  peerRole: string;
  myRole: string;
  myId: string;
  localStream: MediaStream | null;
  mediaReady: boolean;
  camOn: boolean;
  onStatus?: (s: CallStatus) => void;
}

function useSrc(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return ref;
}

const tile: React.CSSProperties = { position: 'relative', flex: '1 1 320px', minWidth: 0, minHeight: 300, borderRadius: 16, background: D.card, border: `1px solid ${D.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' };
function Chip({ name, role }: { name: string; role: string }) {
  return (
    <div style={{ position: 'absolute', left: 16, bottom: 14, textShadow: '0 1px 3px rgba(0,0,0,.6)' }}>
      <strong style={{ display: 'block', fontWeight: 600 }}>{name}</strong>
      <span style={{ display: 'block', fontSize: 14, color: D.muted }}>{role}</span>
    </div>
  );
}
const Initials = ({ name }: { name: string }) => (
  <span aria-hidden="true" style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 96, letterSpacing: '-0.03em', color: '#5c6191' }}>{initials(name)}</span>
);
const fill: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 0, background: 'transparent' };

export default function VideoCall(p: Props) {
  const { remoteStream, status } = useCall(p.room, p.peerId, p.myId, p.localStream, p.mediaReady);
  const remoteRef = useSrc(remoteStream);
  const localRef = useSrc(p.localStream);
  const onStatus = useRef(p.onStatus);
  onStatus.current = p.onStatus;
  useEffect(() => { onStatus.current?.(status); }, [status]);
  const showLocal = !!p.localStream && p.camOn;
  return (
    <div style={{ flex: '1 1 auto', display: 'flex', flexWrap: 'wrap', gap: 16 }}>
      <div style={tile}>
        <Initials name={p.peerName} />
        <video ref={remoteRef} autoPlay playsInline style={{ ...fill, display: remoteStream ? 'block' : 'none' }} />
        {!remoteStream && (
          <span style={{ position: 'absolute', top: 14, left: 16, fontSize: 14, color: D.muted }}>
            {status === 'failed' ? 'Could not connect. Try "Something is wrong".' : `Connecting to ${p.peerName}...`}
          </span>
        )}
        <Chip name={p.peerName} role={p.peerRole} />
      </div>
      <div style={tile}>
        <Initials name="You" />
        <video ref={localRef} autoPlay playsInline muted style={{ ...fill, transform: 'scaleX(-1)', display: showLocal ? 'block' : 'none' }} />
        <Chip name="You" role={p.myRole} />
      </div>
    </div>
  );
}
