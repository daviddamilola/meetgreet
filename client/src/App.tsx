import { useEffect, useState } from 'react';
import Setup from './pages/Setup';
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
  const m = path.match(/^\/e\/([A-Za-z0-9]+)(\/console)?\/?$/);
  if (m) {
    const code = m[1].toUpperCase();
    return <Event key={code} code={code} view={m[2] ? 'console' : undefined} />;
  }
  return <Setup />;
}
