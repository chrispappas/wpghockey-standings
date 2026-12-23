import site from '@site';
import { useEffect, useMemo, useState } from 'react';
import { store } from '../hooks/storage.js';
import { LEAGUE_GAMES_SHOWN } from '../lib/constants.js';
import { winnipegNow } from '../lib/format.js';
import { gamesForTeam, isStale, scoresPublished, splitLeagueGames } from '../lib/games.js';
import { slugify } from '../lib/route.js';
import { teamNames } from '../lib/teams.js';
import GameList from './GameList.jsx';
import MoveNote from './MoveNote.jsx';
import SplitNote from './SplitNote.jsx';
import StaleBanner from './StaleBanner.jsx';
import Tabs from './Tabs.jsx';
import TeamPicker from './TeamPicker.jsx';

const TABS = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past' },
];

/** A long list shows LEAGUE_GAMES_SHOWN games, then a "Show more" button for the next lot. */
function LongGameList({ games, empty, now, teamLink, places }) {
  const [shown, setShown] = useState(LEAGUE_GAMES_SHOWN);
  if (!games.length) return <p className="note">{empty}</p>;
  const hidden = games.length - shown;
  return (
    <>
      <GameList games={games.slice(0, shown)} now={now} teamLink={teamLink} places={places} />
      {hidden > 0 && (
        <button type="button" className="text-button" onClick={() => setShown((n) => n + LEAGUE_GAMES_SHOWN)}>
          {`Show ${Math.min(hidden, LEAGUE_GAMES_SHOWN)} more`}
        </button>
      )}
    </>
  );
}

/** The page's "League Schedule" heading and the line under it ("tap" on touch screens, "click" with a mouse). */
export function ScheduleIntro() {
  return (
    <>
      <h1 className="page-title">League Schedule</h1>
      <p className="schedule-intro">
      Every game in the division, today’s first. Pick a team to see only theirs, or{' '}
      <span className="say-tap">tap</span>
      <span className="say-click">click</span> a team name to open its page.
      </p>
    </>
  );
}

/** Under the tabs: what the "(1st)" after each team name means. */
export function RankNote() {
  return <p className="note rank-note">(1st) is each team’s current place in the standings as of the last update.</p>;
}

/**
 * Every game in one division: today's games on top, then tabs for upcoming and past games. Rows look like the
 * team page's, but show both teams ("Visitor @ Home"). Team names link to `pathFor(team)` and show their place in the standings.
 * The team picker filters to one team's games (`teamFromPath`, a slug; `schedulePathFor(team)` is the address).
 * It starts at "All Teams" and, unlike the team pages, never remembers a team.
 */
export default function LeagueSchedule({
  league,
  title,
  data,
  teamFromPath,
  leaguePicker,
  pathFor,
  schedulePathFor,
  schedulePathOf,
  navigate,
}) {
  const teamLink = { pathFor, navigate };
  const [tab, setTab] = useState('upcoming');
  const teams = useMemo(() => teamNames(data.standings), [data.standings]);
  // Each team's published place, shown after its name: "Kings (3rd)".
  const places = useMemo(() => new Map(data.standings.map((s, i) => [s.team, i + 1])), [data.standings]);
  const team = teams.find((name) => slugify(name) === teamFromPath) || '';
  const now = winnipegNow();
  const { today, upcoming, past } = splitLeagueGames(team ? gamesForTeam(data.games, team) : data.games, now);
  const scoresOn = scoresPublished(data);
  const notPostedFrom = scoresOn ? now : undefined;

  // Keep the address canonical (an unknown team falls back to All Teams) and remember the division.
  useEffect(() => {
    navigate(schedulePathFor(team), { replace: true });
    document.title = `${team ? `${team} schedule` : 'Schedule'} · ${title}`;
    store('league', league.id);
  }, [navigate, schedulePathFor, team, title, league.id]);

  return (
    <>
      <ScheduleIntro />
      <div className={leaguePicker ? 'pickers' : 'pickers single'}>
        {leaguePicker}
        <TeamPicker
          teams={teams}
          value={team}
          onChange={(name) => navigate(schedulePathFor(name))}
          allLabel="All Teams"
        />
      </div>
      {isStale(data.updated) && <StaleBanner />}
      <SplitNote data={data} team={team} />
      <MoveNote data={data} scheduleUrl={site.notice?.links[league.group] || league.url} schedulePathOf={schedulePathOf} navigate={navigate} />
      <h2>Today</h2>
      {today.length ? (
        <GameList games={today} now={notPostedFrom} teamLink={teamLink} places={places} />
      ) : (
        <p className="note">{team ? `No ${team} game today.` : `No ${league.name} games today.`}</p>
      )}
      <Tabs value={tab} onChange={setTab} tabs={TABS} />
      <RankNote />
      {tab === 'upcoming' ? (
        <LongGameList key="upcoming" games={upcoming} empty="No upcoming games posted yet." teamLink={teamLink} places={places} />
      ) : (
        <>
          {!scoresOn && (
            <p className="note">Hockey Winnipeg doesn’t post game scores for this division, only the standings.</p>
          )}
          <LongGameList key="past" games={past} empty="No games played yet." now={notPostedFrom} teamLink={teamLink} places={places} />
        </>
      )}
    </>
  );
}
