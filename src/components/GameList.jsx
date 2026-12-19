import GameRow from './GameRow.jsx';

/**
 * Pass `standings` to show each opponent's record and streak on unplayed games. `now` marks started games without a score as "Not posted". Without a `team` (the league
 * schedule) each row shows both teams instead.
 */
export default function GameList({ games, team, standings, awaitingScore = false, now, teamLink, places }) {
  // With `now`, any unscored game that has started counts as waiting on a score.
  return (
    <ul className="games">
      {games.map((game) => (
        <GameRow
          key={game.id}
          game={game}
          team={team}
          opponentStanding={team && standings?.find((s) => s.team === (game.home === team ? game.visitor : game.home))}
          teamLink={teamLink}
          places={places}
          awaitingScore={awaitingScore || Boolean(now && !game.played && game.datetime < now)}
        />
      ))}
    </ul>
  );
}
