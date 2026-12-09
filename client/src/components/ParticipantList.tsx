import type { Participant } from '../../../shared/types';

interface Props {
  participants: Participant[];
  myId: string;
  onKick?: (id: string) => void;
}

export default function ParticipantList({ participants, myId, onKick }: Props) {
  return (
    <ul className="participants">
      {participants.map((p) => (
        <li key={p.id}>
          <span className={`dot ${p.connected ? 'on' : 'off'}`} title={p.connected ? 'connected' : 'offline'} />
          <span className="pname">{p.name}{p.id === myId ? ' (you)' : ''}</span>
          {onKick && p.id !== myId && (
            <button className="btn small danger" onClick={() => onKick(p.id)}>Kick</button>
          )}
        </li>
      ))}
    </ul>
  );
}
