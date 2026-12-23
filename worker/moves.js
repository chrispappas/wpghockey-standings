// Finds teams a new schedule has moved to another division before the standings show it. In the newest schedule
// page, the old division still has the team in its standings but no games for it; the new one has games for it but
// not in its standings. Team names repeat across divisions ("Stonewall" is in many), so both sides have to match,
// within the same age and group, and in only one other division.

const age = (league) => /U\d+/i.exec(league.name)?.[0];
const cell = (team) => `>${team.replace(/&/g, '&amp;')}<`;

/** The names in `groups` ({ name: schedule rows }) that have this team. */
const groupsWith = (groups, team) => Object.keys(groups).filter((name) => groups[name].includes(cell(team)));

/**
 * `league`'s moves: [{ team, from: { id, name }, to: { id, names } }], out of it or into it. `names` is usually the
 * new division's name, but can be the split-off groups the team might be in. `loadLeague(league)` returns
 * { teams, groups, scheduled }: its standings' team names, its rows on the newest schedule page (its own and any
 * split-off groups') and, for `league` itself, every team in its games; or null if it has no rows there. Other divisions are only loaded if this one has a team out of place.
 */
export async function findMoves(league, leagues, loadLeague) {
  const loaded = new Map();
  const load = (l) => {
    if (!loaded.has(l.id)) loaded.set(l.id, loadLeague(l));
    return loaded.get(l.id);
  };
  const isOut = ({ teams, groups }, team) => teams.includes(team) && !groupsWith(groups, team).length;
  // More groups with the name than the standings account for: at least one of them is a team from elsewhere.
  const isIn = ({ teams, groups }, team) => groupsWith(groups, team).length > (teams.includes(team) ? 1 : 0);

  const here = await load(league);
  if (!here) return [];
  const siblings = leagues.filter((l) => l.id !== league.id && l.group === league.group && age(l) === age(league));
  const only = async (test, team) => {
    const found = [];
    for (const l of siblings) {
      const other = await load(l);
      if (other && test(other, team)) found.push({ l, names: groupsWith(other.groups, team) });
    }
    return found.length === 1 ? found[0] : null;
  };

  const moves = [];
  for (const team of here.teams.filter((t) => isOut(here, t))) {
    const to = await only(isIn, team);
    if (to) moves.push({ team, from: { id: league.id, name: league.name }, to: { id: to.l.id, names: to.names } });
  }
  for (const team of here.scheduled.filter((t) => isIn(here, t))) {
    const from = await only(isOut, team);
    if (from) moves.push({ team, from: { id: from.l.id, name: from.l.name }, to: { id: league.id, names: groupsWith(here.groups, team) } });
  }
  return moves.sort((a, b) => a.team.localeCompare(b.team));
}
