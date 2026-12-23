import { formatDay, formatTime, ordinal } from '../lib/format.js';
import { resultFor } from '../lib/games.js';
import { formatRecord } from '../lib/standings.js';
import NavLink from './NavLink.jsx';
import TeamName from './TeamName.jsx';

/**
 * One game, shown from `team`'s point of view: date and start time, opponent and arena, then the result,
 * or (for upcoming games given `opponentStanding`) the opponent's record, streak, GF and GA.
 * With `teamLink` ({ pathFor, navigate }) team names link to their team pages.
 * `places` (team name -> standings place) adds each team's place after its name, e.g. "Kings (3rd)".
 * Without a `team` (the league schedule) it shows "Visitor @ Home" and the score as visitor–home.
 */
export default function GameRow({ game, team, opponentStanding, awaitingScore, teamLink, places }) {
  // `prefix` ("@", "vs"), name and place move to the next line together; the non-breaking spaces keep the prefix
  // and the place with the name even when a very long name has to wrap.
  const teamName = (name, prefix = '') => (
    <span className="game-team">
      {prefix && `${prefix}\u00a0`}
      {teamLink ? (
        <NavLink className="team-link" to={teamLink.pathFor(name)} navigate={teamLink.navigate}>
          <TeamName name={name} />
        </NavLink>
      ) : (
        <TeamName name={name} />
      )}
      {places?.has(name) && <span className="team-place">{`\u00a0(${ordinal(places.get(name))})`}</span>}
    </span>
  );
  const { weekday, date } = formatDay(game.datetime);
  const { isHome, opponent, us, them, outcome } = resultFor(game, team);

  return (
    <li className="game">
      <div className="game-date">
        <b>{weekday}</b>
        <span>{date}</span>
        <time className="game-time" dateTime={game.datetime}>{formatTime(game.datetime)}</time>
      </div>

      <div>
        <div className="opponent">
          {team ? (
            teamName(opponent, isHome ? 'vs' : '@')
          ) : (
            <>
              {teamName(game.visitor)}{' '}
              {teamName(game.home, '@')}
            </>
          )}
        </div>
        <div className="where">{game.arena}</div>
      </div>

      <div className="game-result">
        {game.played && !team ? (
          <span className="score">{`${game.visitor_score}–${game.home_score}`}</span>
        ) : game.played ? (
          <>
            <span className={`badge ${outcome}`}>{outcome}</span>
            <span className="score">{`${us}–${them}`}</span>
          </>
        ) : awaitingScore ? (
          <span className="pending">Not posted</span>
        ) : (
          opponentStanding && (
            <span className="opp-record" title={`${opponent}: record (W-L-T), streak, goals for and against`}>
              <span>
                <b>{formatRecord(opponentStanding)}</b>
                {opponentStanding.streak && <span className="opp-streak">{opponentStanding.streak}</span>}
              </span>
              <span className="opp-goals">{`${opponentStanding.gf} GF · ${opponentStanding.ga} GA`}</span>
            </span>
          )
        )}
      </div>
    </li>
  );
}
