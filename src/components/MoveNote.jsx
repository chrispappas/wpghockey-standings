import NavLink from './NavLink.jsx';

/**
 * Shown throughout a division that a team has left or joined in Hockey Winnipeg's newest schedule, until the
 * standings catch up (`moves` in the division's data; see worker/moves.js). The other division's name links to
 * its league schedule (`schedulePathOf(id)`), where the team's new or old games are.
 */
export default function MoveNote({ data, scheduleUrl, schedulePathOf, navigate }) {
  if (!data.moves?.length) return null;
  const division = (id, name) =>
    id === data.id ? name : <NavLink to={schedulePathOf(id)} navigate={navigate}>{name}</NavLink>;
  return (
    <div className="banner">
      <strong>{data.moves.length > 1 ? 'Team changes: ' : 'Team change: '}</strong>
      {data.moves.map(({ team, from, to }) => (
        <span key={`${team} ${from.id}`}>
          {`${team} moved from `}
          {division(from.id, from.name)}
          {' to '}
          {division(to.id, to.names.join(' or '))}
          {'. '}
        </span>
      ))}
      The standings don’t show this yet. Please check the <a href={scheduleUrl}>official schedule</a> for
      authoritative information.
    </div>
  );
}
