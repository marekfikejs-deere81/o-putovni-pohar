// Časy obědů po týmech: pro každé obědové okno týmy, které jdou spolu, s jejich posledním zápasem
// před obědem (konec) a dalším zápasem po obědě (začátek). Čas = minuty od půlnoci.

const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** @param m veřejný model (teams, blocks, matches, lunches) */
export function lunchSchedule(m) {
  const blocks = new Map((m.blocks || []).map((b) => [b.id, b]));
  const teams = new Map((m.teams || []).map((t) => [t.id, t]));
  const rinkName = (r) => (r === 'A' ? 'plocha A' : r === 'B' ? 'plocha B' : '');
  const games = (m.matches || [])
    .map((x) => ({ ...x, b: blocks.get(x.blockId) }))
    .filter((x) => x.b);
  const opp = (x, id) => {
    const o = x.home === id ? x.away : x.home;
    return teams.get(o)?.name || '';
  };
  return (m.lunches || []).slice().sort((a, b) => a.from - b.from).map((l) => ({
    from: l.from, to: l.to, time: `${hm(l.from)}–${hm(l.to)}`,
    teams: l.teams.map((id) => {
      const t = teams.get(id);
      const mine = games.filter((x) => x.home === id || x.away === id);
      const before = mine.filter((x) => x.b.to <= l.from).sort((a, b) => b.b.to - a.b.to)[0];
      const after = mine.filter((x) => x.b.from >= l.to).sort((a, b) => a.b.from - b.b.from)[0];
      // po obědě bez pevného zápasu → první utkání o umístění (soupeř podle výsledků)
      const place = !after ? games.filter((x) => x.place && x.b.from >= l.to).sort((a, b) => a.b.from - b.b.from)[0] : null;
      return {
        id, name: t?.name || '—', code: t?.code || '',
        before: before ? { end: hm(before.b.to), endMin: before.b.to, opp: opp(before, id), rink: rinkName(before.rink), gap: l.from - before.b.to } : null,
        after: after ? { start: hm(after.b.from), startMin: after.b.from, opp: opp(after, id), rink: rinkName(after.rink), gap: after.b.from - l.to }
          : place ? { start: hm(place.b.from), startMin: place.b.from, opp: 'utkání o umístění (soupeř podle výsledků)', rink: '', gap: place.b.from - l.to } : null,
      };
    }),
  }));
}
