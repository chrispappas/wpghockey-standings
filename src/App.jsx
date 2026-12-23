import site from '@site';
import { useCallback, useEffect } from 'react';
import Dashboard from './components/Dashboard.jsx';
import FavouriteLinks from './components/FavouriteLinks.jsx';
import Footer from './components/Footer.jsx';
import Header from './components/Header.jsx';
import Home from './components/Home.jsx';
import NoticeBar from './components/NoticeBar.jsx';
import PingerCard from './components/PingerCard.jsx';
import LeaguePicker from './components/LeaguePicker.jsx';
import LeagueSchedule, { RankNote, ScheduleIntro } from './components/LeagueSchedule.jsx';
import { ScheduleSkeleton, TeamSkeleton } from './components/Skeletons.jsx';
import TeamPicker from './components/TeamPicker.jsx';
import { useFavourites } from './hooks/useFavourites.js';
import { useJson } from './hooks/useJson.js';
import { useRoute } from './hooks/useRoute.js';
import { readStored, store } from './hooks/storage.js';
import { LEAGUES_URL, leagueDataUrl } from './lib/constants.js';
import { formatUpdated, winnipegNow } from './lib/format.js';
import { lastChecked } from './lib/games.js';
import { chooseLeague } from './lib/leagues.js';
import { buildPath, buildSchedulePath } from './lib/route.js';

// A site with one division has no division picker, a fixed title and addresses without the division (/kings).
const singleLeague = site.leagues?.length === 1 ? site.leagues[0] : '';
const routeOptions = { singleLeague };
const schedulePathOf = (id) => buildSchedulePath(id, '', routeOptions);
const homePath = site.home ? '/' : null; // sites with a home page show it at /, instead of a division

function subtitleFor({ status, data }, refreshed) {
  if (status === 'loading') return 'Loading…';
  if (status === 'error') return 'Couldn’t load the latest data. Try again in a minute.';
  if (!data.updated) return data.division;
  // Non-breaking spaces keep "Dec 6 10:48am" together when the line wraps on a phone.
  return `Checked ${formatUpdated(lastChecked(data.updated, refreshed)).replaceAll(' ', '\u00a0')} from hockeywinnipeg.ca`;
}

export default function App() {
  const index = useJson(LEAGUES_URL);
  const leagues = index.data?.leagues.filter((l) => !site.leagues || site.leagues.includes(l.id));
  const [route, navigate] = useRoute(routeOptions);
  const onHome = Boolean(homePath) && !route.league;
  const onSchedule = Boolean(route.schedule);
  const leagueId =
    !onHome &&
    leagues?.length &&
    chooseLeague(leagues, { fromPath: route.league, stored: readStored('league'), fallback: site.defaultLeague });
  const league = leagues?.find((l) => l.id === leagueId);
  const division = useJson(league ? leagueDataUrl(league.id) : null);

  // Picking a division goes to /<division>, where Dashboard fills in the team, or stays on the schedule page.
  const selectLeague = useCallback(
    (id) => {
      store('league', id);
      navigate(onSchedule ? buildSchedulePath(id, '', routeOptions) : buildPath(id));
    },
    [navigate, onSchedule],
  );

  const schedulePathFor = useCallback((team) => buildSchedulePath(leagueId, team, routeOptions), [leagueId]);
  const pathFor = useCallback((team) => buildPath(leagueId, team, routeOptions), [leagueId]);
  const [favourites, toggleFavourite] = useFavourites();
  const favouriteLinks = (
    <FavouriteLinks
      favourites={favourites}
      leagues={leagues}
      current={{ league: onHome ? '' : leagueId, team: route.team }}
      pathFor={(id, team) => buildPath(id, team, routeOptions)}
      navigate={navigate}
      showLeague={!singleLeague}
      showHint={!onHome && !onSchedule}
    />
  );
  const title = singleLeague || onHome ? site.title : league?.name || site.title;

  // Once a division has loaded, Dashboard puts the team in the tab title instead.
  useEffect(() => {
    if (division.status !== 'ready') document.title = title;
  }, [title, division.status]);

  const leaguePicker = leagues && !singleLeague && (
    <LeaguePicker leagues={leagues} value={leagueId} onChange={selectLeague} />
  );


  // While loading: the division picker (a disabled placeholder until the list arrives) and an empty team picker.
  const loadingPickers = (
    <div className={singleLeague ? 'pickers single' : 'pickers'}>
      {!singleLeague &&
        (leaguePicker || (
          <select disabled aria-label="Choose a division">
            <option>Loading…</option>
          </select>
        ))}
      <TeamPicker teams={[]} />
    </div>
  );

  if (onHome) {
    const lastLeague = leagues?.find((l) => l.id === readStored('league'));
    return (
      <>
        <Header
          title={title}
          tagline={site.tagline}
          subtitle={subtitleFor(index)}
          homePath={homePath}
          navigate={navigate}
          large
        />
        <NoticeBar notice={site.notice} all today={winnipegNow()} />
        <div className="wrap wrap-home">
          {favouriteLinks}
          <Home leagues={leagues} lastLeague={lastLeague} navigate={navigate} />
          <Footer homePath={homePath} navigate={navigate} />
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title={title}
        subtitle={subtitleFor(index.status === 'error' ? index : division, index.data?.updated)}
        homePath={homePath}
        navigate={navigate}
      />
      <NoticeBar notice={site.notice} group={league?.group} today={winnipegNow()} />
      <div className="wrap">
        {favouriteLinks}
        {division.status === 'ready' && onSchedule ? (
          <LeagueSchedule key={leagueId} league={league} title={title} data={division.data}
            teamFromPath={route.team}
            leaguePicker={leaguePicker}
            pathFor={pathFor}
            schedulePathFor={schedulePathFor}
            schedulePathOf={schedulePathOf}
            navigate={navigate}
          />
        ) : division.status === 'ready' ? (
          <Dashboard
            key={leagueId}
            league={league}
            title={title}
            data={division.data}
            teamFromPath={route.team}
            pathFor={pathFor}
            navigate={navigate}
            leaguePicker={leaguePicker}
            schedulePath={schedulePathFor('')}
            schedulePathOf={schedulePathOf}
            favourites={favourites}
            onToggleFavourite={toggleFavourite}
          />
        ) : division.status === 'error' || index.status === 'error' ? (
          leaguePicker && <div className="pickers single">{leaguePicker}</div>
        ) : onSchedule ? (
          <ScheduleSkeleton intro={<ScheduleIntro />} pickers={loadingPickers} rankNote={<RankNote />} />
        ) : (
          <TeamSkeleton pickers={loadingPickers} />
        )}
        <h2>New game</h2>
        <PingerCard wide />
        <Footer sourceUrl={league?.url} homePath={homePath} navigate={navigate} />
      </div>
    </>
  );
}
