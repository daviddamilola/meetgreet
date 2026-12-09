export interface Team { name: string; members: string[] }
export interface Person { participantUUID: string; screenName: string }

const BULLET = /^\s*(?:[*•\-]|\d+\.)\s*(.*)$/;

/** Parse a pasted team list: "Team 1" followed by bullet lines, or "Team: a, b, c" on one line. */
export function parseTeams(text: string): Team[] {
  const teams: Team[] = [];
  let cur: Team | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const b = BULLET.exec(line);
    if (b) {
      const m = b[1].trim();
      if (cur && m) cur.members.push(m);
      continue;
    }
    const colon = line.indexOf(':');
    if (colon > 0 && line.slice(colon + 1).trim()) {
      const members = line.slice(colon + 1).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      teams.push({ name: line.slice(0, colon).trim(), members });
      cur = null;
    } else {
      cur = { name: line.replace(/:\s*$/, '').trim(), members: [] };
      teams.push(cur);
    }
  }
  return teams.filter((t) => t.members.length > 0);
}

export function normName(s: string): string {
  return s.replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Match each member name to a participant: exact first, then prefix / first+last token (any order). Unmatched -> null. */
export function matchNames(members: string[], participants: Person[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const claimed = new Set<string>();
  const norm = participants.map((p) => ({ id: p.participantUUID, n: normName(p.screenName) }));
  for (const m of members) {
    const n = normName(m);
    const hit = norm.find((p) => p.n === n && !claimed.has(p.id));
    if (hit && n) { out.set(m, hit.id); claimed.add(hit.id); } else out.set(m, null);
  }
  const ends = (n: string) => { const t = n.split(' '); return [t[0], t[t.length - 1]]; };
  for (const m of members) {
    if (out.get(m)) continue;
    const n = normName(m);
    if (!n) continue;
    const [f, l] = ends(n);
    const hit = norm.find((p) => {
      if (claimed.has(p.id) || !p.n) return false;
      const short = n.length <= p.n.length ? n : p.n;
      const long = short === n ? p.n : n;
      if (short.length >= 3 && long.startsWith(short)) return true;
      const [pf, pl] = ends(p.n);
      return f !== l && pf !== pl && ((f === pf && l === pl) || (f === pl && l === pf));
    });
    if (hit) { out.set(m, hit.id); claimed.add(hit.id); }
  }
  return out;
}

export function teamOfFactory(teams: Team[], matches: Map<string, string | null>): (participantUUID: string) => string | undefined {
  const by = new Map<string, string>();
  for (const t of teams) for (const m of t.members) { const id = matches.get(m); if (id && !by.has(id)) by.set(id, t.name); }
  return (id) => by.get(id);
}
