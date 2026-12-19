import { useMemo, useState } from 'react';
import { UPCOMING_SHOWN } from '../lib/constants.js';
import { splitGames } from '../lib/games.js';
import GameList from './GameList.jsx';

function Section({ title, children }) {
  return (
    <>
      <h2>{title}</h2>
      {children}
    </>
  );
}

/**
 * One team's games: upcoming, games still waiting on a score, then results. Divisions whose scores are never
 * posted (`scoresPublished` false) skip the last two and say so instead.
 */
export default function GamesView({ games, standings, team, now, scoresPublished = true, teamLink }) {
  const { upcoming, awaiting, played } = splitGames(games, team, now);
  // Each opponent's published place, shown after its name: "@ Kings (3rd)".
  const places = useMemo(() => new Map(standings.map((s, i) => [s.team, i + 1])), [standings]);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const hiddenCount = upcoming.length - UPCOMING_SHOWN;
  const shownUpcoming = showAllUpcoming ? upcoming : upcoming.slice(0, UPCOMING_SHOWN);

  return (
    <>
      <Section title="Upcoming">
        {upcoming.length ? (
          <>
            <GameList games={shownUpcoming} team={team} standings={standings} teamLink={teamLink} places={places} />
            {hiddenCount > 0 && (
              <button
                type="button"
                className="text-button"
                aria-expanded={showAllUpcoming}
                onClick={() => setShowAllUpcoming((v) => !v)}
              >
                {showAllUpcoming ? 'Show fewer' : `Show ${hiddenCount} more`}
              </button>
            )}
          </>
        ) : (
          <p className="note">No upcoming games posted yet.</p>
        )}
      </Section>

      {!scoresPublished ? (
        <Section title="Results">
          <p className="note">Hockey Winnipeg doesn’t post game scores for this division, only the standings.</p>
        </Section>
      ) : (
        <>
          {awaiting.length > 0 && (
            <Section title="Waiting on score">
              <GameList games={awaiting} team={team} awaitingScore teamLink={teamLink} places={places} />
            </Section>
          )}

          <Section title="Results">
            {played.length ? <GameList games={played} team={team} teamLink={teamLink} places={places} /> : <p className="note">No results yet.</p>}
          </Section>
        </>
      )}
    </>
  );
}
