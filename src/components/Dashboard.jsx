import site from '@site';
import { useEffect, useMemo, useState } from 'react';
import { readStored, store } from '../hooks/storage.js';
import { winnipegNow } from '../lib/format.js';
import { isFavourite } from '../lib/favourites.js';
import { isStale, recentForm, scoresPublished } from '../lib/games.js';
import { chooseTeam, teamNames } from '../lib/teams.js';
import GamesView from './GamesView.jsx';
import MoveNote from './MoveNote.jsx';
import NavLink from './NavLink.jsx';
import SplitNote from './SplitNote.jsx';
import StaleBanner from './StaleBanner.jsx';
import StandingsTable from './StandingsTable.jsx';
import Tabs from './Tabs.jsx';
import TeamPicker from './TeamPicker.jsx';
import TeamSummary from './TeamSummary.jsx';

/**
 * Everything below the header, once a division's data has loaded. `leaguePicker` (if any) sits beside the
 * team picker. The team comes from the address, else the one remembered for this division, else the site's
 * default, else the first. `pathFor(team)` is that team's address. `favourites` are the favourite teams; the
 * summary card's leaf button calls `onToggleFavourite(leagueId, team)`. `schedulePath` is the division's
 * schedule page, linked by the "League Schedule" button beside the tabs.
 */
export default function Dashboard({
  league,
  title,
  data,
  teamFromPath,
  pathFor,
  navigate,
  leaguePicker,
  schedulePath,
  schedulePathOf,
  favourites,
  onToggleFavourite,
}) {
  const teams = useMemo(() => teamNames(data.standings), [data.standings]);
  const storageKey = `team:${league.id}`;
  const team = chooseTeam(teams, { fromPath: teamFromPath, stored: readStored(storageKey), fallback: site.defaultTeam });
  const [tab, setTab] = useState('games');

  // Keep the address showing exactly what's on screen (/u15-a2-nbc/winterhawks-white), so it can be bookmarked,
  // and remember this division and team, however they were reached (picker, link or typed address).
  useEffect(() => {
    navigate(pathFor(team), { replace: true });
    document.title = `${team} · ${title}`;
    store('league', league.id);
    store(storageKey, team);
  }, [navigate, pathFor, team, title, league.id, storageKey]);

  function selectTeam(name) {
    navigate(pathFor(name));
  }

  const rankIndex = data.standings.findIndex((s) => s.team === team);

  // Tapping a team in the standings jumps to that team's games.
  function handleStandingsSelect(name) {
    selectTeam(name);
    setTab('games');
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <div className={leaguePicker ? 'pickers' : 'pickers single'}>
        {leaguePicker}
        <TeamPicker teams={teams} value={team} onChange={selectTeam} />
      </div>
      {isStale(data.updated) && <StaleBanner />}
      <SplitNote data={data} team={team} />
      <MoveNote data={data} scheduleUrl={site.notice?.links[league.group] || league.url} schedulePathOf={schedulePathOf} navigate={navigate} />
      {rankIndex >= 0 && (
        <TeamSummary
          standing={data.standings[rankIndex]}
          rank={rankIndex + 1}
          total={data.standings.length}
          form={recentForm(data.games, team)}
          isFavourite={isFavourite(favourites, { league: league.id, team })}
          onToggleFavourite={() => onToggleFavourite(league.id, team)}
        />
      )}
      <div className="tabs-row">
        <Tabs value={tab} onChange={setTab} />
        <NavLink className="schedule-button" to={schedulePath} navigate={navigate}>
          {/* A pulsing dot on the top right corner to draw the eye to the new page; "New" slides out beside it on hover. */}
          <span className="new-dot" aria-hidden="true" />
          <span className="label-full">League Schedule</span>
          <span className="label-short">League Sched</span>
          <span className="new-label">New</span>
        </NavLink>
      </div>
      {tab === 'games' ? (
        <GamesView
          key={team}
          games={data.games}
          standings={data.standings}
          team={team}
          now={winnipegNow()}
          scoresPublished={scoresPublished(data)}
          teamLink={{ pathFor, navigate }}
        />
      ) : (
        <StandingsTable standings={data.standings} selectedTeam={team} onSelectTeam={handleStandingsSelect} />
      )}
    </>
  );
}
