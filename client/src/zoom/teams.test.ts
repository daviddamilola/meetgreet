import { describe, it, expect } from 'vitest';
import { parseTeams, matchNames, teamOfFactory } from './teams';

const SAMPLE = `Team 1
* Paul Nti
* Daniel Mustapha
* Onyedikachi Ugwu
* Chigozirim Njoku
* Onyekachi Irechukwu

Team 2
* Prince Okunade
* Daniel Adesanya
* Oluwatosin Adeyemi
* Iyanuoluwa Oladimeji
* John Ohiomokhare

Team 3
* Benjamin Areola
* Michael Pirisola
* Domenic Annobil
* Eniola Olaleye

Team 4
* Tunde Shaba
* Dannah Chrisidisi
* Bolu Olamousi
* Adagbon Obosameye
* Oreoluwa Igbekele

Team 5
* David Adesanya
* Godswill Chrisidisi
* Adefolake Olanrewaju
* Emmanuel Olujobi
* Alice Asongafeh
`;

describe('parseTeams', () => {
  it('parses the sample into 5 teams', () => {
    const t = parseTeams(SAMPLE);
    expect(t.map((x) => x.members.length)).toEqual([5, 5, 4, 5, 5]);
    expect(t[0].name).toBe('Team 1');
    expect(t[0].members[0]).toBe('Paul Nti');
  });
  it('accepts other bullets and one-line form', () => {
    const t = parseTeams('Alpha\n- a b\n• c d\n1. e f\n\nBeta: x y, z w');
    expect(t).toEqual([{ name: 'Alpha', members: ['a b', 'c d', 'e f'] }, { name: 'Beta', members: ['x y', 'z w'] }]);
  });
});

describe('matchNames', () => {
  const people = (names: string[]) => names.map((n, i) => ({ participantUUID: `u${i}`, screenName: n }));
  it.each(['paul nti', 'Paul  Nti', 'Nti Paul', 'Paul Nti (he/him)'])('matches %s', (n) => {
    expect(matchNames(['Paul Nti'], people([n, 'Someone Else'])).get('Paul Nti')).toBe('u0');
  });
  it('unmatched is null', () => {
    expect(matchNames(['Paul Nti'], people(['Zed Quux'])).get('Paul Nti')).toBeNull();
  });
  it('teamOfFactory maps matched people', () => {
    const teams = parseTeams(SAMPLE);
    const ps = people(['Paul Nti', 'Prince Okunade']);
    const m = matchNames(teams.flatMap((t) => t.members), ps);
    const f = teamOfFactory(teams, m);
    expect(f('u0')).toBe('Team 1'); expect(f('u1')).toBe('Team 2'); expect(f('x')).toBeUndefined();
  });
});
