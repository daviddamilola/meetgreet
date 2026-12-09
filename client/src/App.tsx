import { useEffect, useState } from 'react';
import Home from './pages/Home';
import Event from './pages/Event';

export function navigate(path: string) {
  history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export default function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  const m = path.match(/^\/e\/([A-Za-z0-9]+)/);
  return (
    <div className="app">
      <header><a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>Speed Meet</a></header>
      <main>{m ? <Event key={m[1].toUpperCase()} code={m[1].toUpperCase()} /> : <Home />}</main>
    </div>
  );
}
