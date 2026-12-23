import { SOURCE_URL } from '../lib/constants.js';
import { splitsFor } from '../lib/splits.js';

const list = new Intl.ListFormat('en-CA');

/**
 * Shown when Hockey Winnipeg's schedule has moved some of this division's teams into a new group that has no
 * standings page yet (`splits` in the division's data; see worker/schedule.js). With a `team`, only if that team
 * is in one. Says whether the group's games are on this site and sends visitors to the official one.
 */
export default function SplitNote({ data, team = '' }) {
  return splitsFor(data.splits, team).map(({ shown, names, teams, url }) => (
    <div className="banner" key={names.join()}>
      <strong>Schedule change: </strong>
      {`Hockey Winnipeg’s new schedule lists ${team || list.format(teams)} under ${list.format(names.map((n) => `“${n}”`))}, which `}
      {names.length > 1 ? 'have' : 'has'}
      {' no standings page yet. '}
      {shown
        ? `Those games are included here under ${data.division} for now. `
        : 'Those games aren’t shown here yet. '}
      Please check the <a href={url}>official schedule</a> and the <a href={SOURCE_URL}>Hockey Winnipeg website</a> for
      authoritative information.
    </div>
  ));
}
