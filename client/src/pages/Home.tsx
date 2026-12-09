import { useState } from 'react';
import { navigate } from '../App';
import { getSocket } from '../hooks/useSocket';
import { getName, getParticipantId, setHostToken, setName } from '../lib/identity';

export default function Home() {
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(4);
  const [hostName, setHostName] = useState(getName());
  const [code, setCode] = useState('');
  const [joinName, setJoinName] = useState(getName());
  const [err, setErr] = useState<string | null>(null);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    setName(hostName.trim());
    getSocket().emit(
      'event:create',
      { title: title.trim(), roundMinutes: minutes, hostName: hostName.trim(), hostId: getParticipantId() },
      (res) => {
        if (!res.ok) return setErr(res.error);
        if (res.data.hostToken) setHostToken(res.data.code, res.data.hostToken);
        navigate(`/e/${res.data.code}`);
      },
    );
  };
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    setName(joinName.trim());
    navigate(`/e/${code.trim().toUpperCase()}`);
  };

  return (
    <div className="grid2">
      <form className="card" onSubmit={create}>
        <h2>Create event</h2>
        <label>Title<input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hackathon mixer" /></label>
        <label>Minutes per round<input type="number" min={1} max={60} required value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
        <label>Your name<input required value={hostName} onChange={(e) => setHostName(e.target.value)} /></label>
        <button className="btn primary" type="submit">Create event</button>
      </form>
      <form className="card" onSubmit={join}>
        <h2>Join event</h2>
        <label>Code<input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABC123" maxLength={6} style={{ textTransform: 'uppercase' }} /></label>
        <label>Your name<input required value={joinName} onChange={(e) => setJoinName(e.target.value)} /></label>
        <button className="btn primary" type="submit">Join</button>
      </form>
      {err && <p className="error">{err}</p>}
    </div>
  );
}
