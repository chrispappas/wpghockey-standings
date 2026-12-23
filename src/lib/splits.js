/**
 * The split-off groups to tell visitors about: `splits` is [{ name, teams, shown, url }] from the division's data.
 * With a `team`, only groups it is in. Groups with the same answer (games shown here or not) share one note:
 * [{ shown, names, teams, url }].
 */
export function splitsFor(splits = [], team = '') {
  const mine = splits.filter((s) => !team || s.teams.includes(team));
  return [true, false]
    .map((shown) => mine.filter((s) => s.shown === shown))
    .filter((group) => group.length)
    .map((group) => ({
      shown: group[0].shown,
      names: group.map((s) => s.name),
      teams: [...new Set(group.flatMap((s) => s.teams))].sort(),
      url: group[0].url,
    }));
}
