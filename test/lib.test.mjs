// Run: npm test   (uses Node's built-in test runner)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isFavourite, parseFavourites, toggleFavourite } from '../src/lib/favourites.js';
import { formatDay, formatTime, formatUpdated, ordinal, winnipegNow } from '../src/lib/format.js';
import { isStale, lastChecked, recentForm, resultFor, scoresPublished, splitGames, splitLeagueGames } from '../src/lib/games.js';
import { chooseLeague, groupLeagues } from '../src/lib/leagues.js';
import { buildPath, buildSchedulePath, parsePath, slugify } from '../src/lib/route.js';
import { chooseTeam, shortTeamName, teamNames } from '../src/lib/teams.js';

const { games, standings } = JSON.parse(readFileSync(new URL('./u15-a2-nbc-data.json', import.meta.url)));
const byId = (id) => games.find((g) => g.id === id);

test('ordinal handles teens and the usual suffixes', () => {
  const got = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal);
  assert.deepEqual(got, ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th']);
});

test('formatTime uses a 12-hour clock', () => {
  assert.equal(formatTime('2026-12-05T19:30'), '7:30pm');
  assert.equal(formatTime('2026-11-29T08:15'), '8:15am');
  assert.equal(formatTime('2026-12-05T00:05'), '12:05am');
  assert.equal(formatTime('2026-12-05T12:00'), '12:00pm');
});

test('formatUpdated shows Winnipeg time', () => {
  // Manitoba is UTC-5 all year.
  assert.equal(formatUpdated('2026-12-06T16:48:30Z'), 'Dec 6 11:48am');
  assert.equal(formatUpdated('2026-07-01T17:05:00Z'), 'Jul 1 12:05pm');
  assert.equal(formatUpdated('2026-12-07T03:30:00Z'), 'Dec 6 10:30pm'); // crosses midnight
});

test('formatDay gives weekday and short date', () => {
  assert.deepEqual(formatDay('2026-12-05T19:30'), { weekday: 'Sat', date: 'Dec 5' });
  assert.deepEqual(formatDay('2026-11-29T08:15'), { weekday: 'Sun', date: 'Nov 29' });
});

test('winnipegNow is UTC-5 all year', () => {
  assert.equal(winnipegNow(new Date('2026-12-06T16:46:00Z')), '2026-12-06T11:46');
  assert.equal(winnipegNow(new Date('2026-07-01T04:10:00Z')), '2026-06-30T23:10');
});

test('resultFor reads a game from either team\'s point of view', () => {
  const win = resultFor(byId(1412), 'Winterhawks White'); // White 11, Bruins 1 at home
  assert.deepEqual(win, { isHome: true, opponent: 'Bruins', us: 11, them: 1, outcome: 'W' });
  const loss = resultFor(byId(1412), 'Bruins');
  assert.deepEqual(loss, { isHome: false, opponent: 'Winterhawks White', us: 1, them: 11, outcome: 'L' });
  assert.equal(resultFor(byId(1408), 'Raiders').outcome, 'T'); // 5-5
  assert.equal(resultFor(byId(1416), 'Winterhawks White').outcome, null); // no score yet
});

test('splitGames separates upcoming, awaiting-score and played games', () => {
  const after = splitGames(games, 'Winterhawks White', '2026-12-06T10:46');
  // Upcoming games come from the schedule page (ids starting "s-"), soonest first.
  assert.deepEqual(after.upcoming.map((g) => g.datetime), ['2026-12-11T21:00', '2026-12-15T19:15', '2026-12-19T14:50', '2026-12-22T18:30']);
  assert.deepEqual(after.awaiting.map((g) => g.id), [1416]);
  assert.equal(after.played.length, 5);
  assert.equal(after.played[0].id, 1412, 'played games are newest first');

  const before = splitGames(games, 'Winterhawks White', '2026-12-05T18:00');
  assert.deepEqual(before.upcoming[0].id, 1416);
  assert.deepEqual(before.awaiting, []);
});

test('recentForm lists the last outcomes oldest first', () => {
  assert.deepEqual(recentForm(games, 'Winterhawks White'), ['W', 'W', 'W', 'W', 'W']);
  assert.deepEqual(recentForm(games, 'Winterhawks Blue'), ['W', 'L', 'W', 'T', 'L']);
  assert.deepEqual(recentForm(games, 'Winterhawks Blue', 2), ['T', 'L']);
});

test('isStale flips after 24 hours', () => {
  const updated = '2026-12-06T00:00:00Z';
  const at = (h) => new Date(updated).getTime() + h * 36e5;
  assert.equal(isStale(updated, at(23)), false);
  assert.equal(isStale(updated, at(25)), true);
  assert.equal(isStale(undefined, at(100)), false);
});

test('lastChecked uses the newer of the division and refresh times, unless the division is stale', () => {
  const [early, late] = ['2026-12-23T02:13:34Z', '2026-12-23T03:00:20Z'];
  const now = Date.parse('2026-12-23T03:30:00Z');
  assert.equal(lastChecked(early, late, now), late);
  assert.equal(lastChecked(late, early, now), late);
  assert.equal(lastChecked(early, undefined, now), early);
  assert.equal(lastChecked(early, '2026-12-24T12:00:00Z', Date.parse('2026-12-24T12:30:00Z')), early);
});

test('teamNames is alphabetical', () => {
  const names = teamNames(standings);
  assert.equal(names.length, 11);
  assert.equal(names[0], 'Bruins');
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
});

test('chooseTeam prefers the address, then the saved team, then the first team', () => {
  const teams = teamNames(standings);
  assert.equal(chooseTeam(teams, { fromPath: 'kings', stored: 'Bruins' }), 'Kings');
  assert.equal(chooseTeam(teams, { fromPath: 'winterhawks-white' }), 'Winterhawks White');
  assert.equal(chooseTeam(teams, { fromPath: 'canucks-dl' }), 'Canucks-DL');
  assert.equal(chooseTeam(teams, { stored: 'Bruins' }), 'Bruins');
  assert.equal(chooseTeam(teams, { fromPath: 'nope', stored: 'raiders' }), 'Raiders');
  assert.equal(chooseTeam(teams, {}), 'Bruins');
  assert.equal(chooseTeam(teams, { fromPath: 'nope', stored: 'Also nope' }), 'Bruins');
});

const leagues = JSON.parse(readFileSync(new URL('../sites/wpghockey/public/leagues.json', import.meta.url))).leagues;

test('addresses carry the division and team', () => {
  assert.equal(slugify('Winterhawks White'), 'winterhawks-white');
  assert.equal(slugify('Ft Garry'), 'ft-garry');
  assert.equal(slugify('Canucks-DL'), 'canucks-dl');
  assert.equal(buildPath('u15-a2-nbc', 'Winterhawks White'), '/u15-a2-nbc/winterhawks-white');
  assert.equal(buildPath('u15-a2-nbc'), '/u15-a2-nbc');
  assert.deepEqual(parsePath('/u15-a2-nbc/winterhawks-white'), { league: 'u15-a2-nbc', team: 'winterhawks-white' });
  assert.deepEqual(parsePath('/U15-A2-NBC/Winterhawks%20White/'), { league: 'u15-a2-nbc', team: 'winterhawks-white' }, 'forgiving');
  assert.deepEqual(parsePath('/u11-a1'), { league: 'u11-a1', team: '' });
  assert.deepEqual(parsePath('/'), { league: '', team: '' });
  assert.deepEqual(parsePath('/%E0%A4%A'), { league: 'e0-a4-a', team: '' }, 'bad escapes don\'t throw');
  // Every team in every seeded division gets a distinct address.
  for (const { id } of leagues) {
    const names = JSON.parse(readFileSync(new URL(`../sites/wpghockey/public/data/${id}.json`, import.meta.url))).standings.map((t) => t.team);
    assert.equal(new Set(names.map(slugify)).size, names.length, `team addresses collide in ${id}`);
  }
});

test('one-division sites leave the division out of addresses', () => {
  const opts = { singleLeague: 'u15-a2-nbc' };
  assert.equal(buildPath('u15-a2-nbc', 'Winterhawks White', opts), '/winterhawks-white');
  assert.equal(buildPath('u15-a2-nbc', '', opts), '/');
  assert.deepEqual(parsePath('/winterhawks-white', opts), { league: 'u15-a2-nbc', team: 'winterhawks-white' });
  assert.deepEqual(parsePath('/', opts), { league: 'u15-a2-nbc', team: '' });
});

test('chooseTeam and chooseLeague fall back to the site default before the first entry', () => {
  const teams = teamNames(standings);
  assert.equal(chooseTeam(teams, { fallback: 'Winterhawks White' }), 'Winterhawks White');
  assert.equal(chooseTeam(teams, { stored: 'Kings', fallback: 'Winterhawks White' }), 'Kings');
  assert.equal(chooseLeague(leagues, { fallback: 'u15-a2-nbc' }), 'u15-a2-nbc');
  assert.equal(chooseLeague(leagues, { stored: 'u11-a1', fallback: 'u15-a2-nbc' }), 'u11-a1');
});

test('chooseLeague prefers the address, then saved, then the first division', () => {
  assert.equal(chooseLeague(leagues, { fromPath: 'u11-a3', stored: 'u18-a1' }), 'u11-a3');
  assert.equal(chooseLeague(leagues, { stored: 'u18-a1' }), 'u18-a1');
  assert.equal(chooseLeague(leagues, {}), 'u9-a1');
  assert.equal(chooseLeague(leagues, { fromPath: 'gone', stored: 'also-gone' }), 'u9-a1');
});

test('groupLeagues groups by age, youngest first', () => {
  const groups = groupLeagues(leagues);
  assert.deepEqual(groups.map((g) => g.label), ['U9', 'U11', 'U13', 'U15', 'U18']);
  assert.equal(groups.reduce((n, g) => n + g.leagues.length, 0), leagues.length);
  const u15 = groups.find((g) => g.label === 'U15').leagues.map((l) => l.name);
  assert.deepEqual(u15, ['U15 A1', 'U15 A1 - NBC', 'U15 A2', 'U15 A2 - NBC', 'U15 Female A1', 'U15 Female A2']);
});

test('scoresPublished is false only when games were played but none has a score', () => {
  assert.equal(scoresPublished({ games, standings }), true);
  const unscored = games.map((g) => ({ ...g, played: false }));
  assert.equal(scoresPublished({ games: unscored, standings }), false);
  const preseason = standings.map((s) => ({ ...s, gp: 0 }));
  assert.equal(scoresPublished({ games: unscored, standings: preseason }), true, 'nothing played yet');
});

test('shortTeamName applies the narrow-screen rules', () => {
  assert.equal(shortTeamName('Winterhawks White'), 'WH White');
  assert.equal(shortTeamName('Winterhawks Blue'), 'WH Blue');
  assert.equal(shortTeamName('Kings'), 'Kings');
  assert.equal(shortTeamName('Canucks-DL', [{ from: 'Canucks', to: 'CNK' }]), 'CNK-DL');
});

test('sortStandings keeps the published rank and breaks ties by it', async () => {
  const { sortStandings, nextSort, DEFAULT_SORT } = await import('../src/lib/standings.js');
  const def = sortStandings(standings);
  assert.deepEqual(def.map((s) => s.team), standings.map((s) => s.team), 'default is the site order');
  assert.deepEqual(def.map((s) => s.rank), standings.map((_, i) => i + 1));

  const byGf = sortStandings(standings, { key: 'gf', dir: 'desc' });
  assert.equal(byGf[0].team, 'Winterhawks Blue'); // 44 GF
  assert.equal(byGf[0].rank, 5, 'rank stays the published place');
  // WJHA and Winterhawks White both have 31 GF: WJHA is placed higher on the site, so it comes first.
  assert.deepEqual(byGf.filter((s) => s.gf === 31).map((s) => s.team), ['WJHA', 'Winterhawks White']);

  const byTeam = sortStandings(standings, { key: 'team', dir: 'asc' });
  assert.deepEqual(byTeam.map((s) => s.team), [...standings.map((s) => s.team)].sort((a, b) => a.localeCompare(b)));

  assert.deepEqual(nextSort(DEFAULT_SORT, 'pts'), { key: 'pts', dir: 'desc' });
  assert.deepEqual(nextSort({ key: 'pts', dir: 'desc' }, 'pts'), { key: 'pts', dir: 'asc' });
  assert.deepEqual(nextSort({ key: 'pts', dir: 'asc' }, 'team'), { key: 'team', dir: 'asc' });
});

test('first tap on L or GA shows the best teams first', async () => {
  const { nextSort, DEFAULT_SORT } = await import('../src/lib/standings.js');
  assert.deepEqual(nextSort(DEFAULT_SORT, 'ga'), { key: 'ga', dir: 'asc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'l'), { key: 'l', dir: 'asc' });
});

test('points percentage and the OTL column rule', async () => {
  const { pointsPct, formatPct, visibleColumns, sortStandings } = await import('../src/lib/standings.js');
  assert.equal(formatPct(pointsPct({ pts: 10, gp: 6 })), '.833');
  assert.equal(formatPct(pointsPct({ pts: 10, gp: 5 })), '1.000');
  assert.equal(formatPct(pointsPct({ pts: 0, gp: 7 })), '.000');
  assert.equal(formatPct(pointsPct({ pts: 0, gp: 0 })), '–');
  const byPct = sortStandings(standings, { key: 'pct', dir: 'desc' });
  // WJHA (12 pts / 6 GP) and Winterhawks White (10 / 5) are both 1.000; the site places WJHA higher.
  assert.deepEqual(byPct.slice(0, 2).map((s) => s.team), ['WJHA', 'Winterhawks White']);
  assert.ok(!visibleColumns(standings).includes('otl'), 'OTL hidden while every team has 0');
  assert.ok(visibleColumns(standings.map((s, i) => (i === 3 ? { ...s, otl: 1 } : s))).includes('otl'));
});

test('formatRecord: W-L-T, with OTL only when non-zero', async () => {
  const { formatRecord } = await import('../src/lib/standings.js');
  assert.equal(formatRecord({ w: 5, l: 0, t: 0, otl: 0 }), '5-0-0');
  assert.equal(formatRecord({ w: 3, l: 3, t: 1, otl: 2 }), '3-3-1-2');
});

test('parseFavourites ignores missing or broken data', () => {
  assert.deepEqual(parseFavourites(''), []);
  assert.deepEqual(parseFavourites('not json'), []);
  assert.deepEqual(parseFavourites('{"league":"u11-a1"}'), []);
  assert.deepEqual(parseFavourites('[{"league":"u11-a1","team":"Kings","extra":1},{"league":"u11-a1"},null,{"league":"","team":"X"}]'), [
    { league: 'u11-a1', team: 'Kings' },
  ]);
});

test('toggleFavourite adds at the end and removes by slug', () => {
  const kings = { league: 'u11-a1', team: 'Kings' };
  const white = { league: 'u15-a2-nbc', team: 'Winterhawks White' };
  let list = toggleFavourite([], kings);
  list = toggleFavourite(list, white);
  assert.deepEqual(list, [kings, white]);
  assert.ok(isFavourite(list, { league: 'u15-a2-nbc', team: 'winterhawks-white' }));
  assert.ok(!isFavourite(list, { league: 'u15-a2', team: 'Winterhawks White' })); // same name, other division
  assert.deepEqual(toggleFavourite(list, { league: 'u11-a1', team: 'KINGS' }), [white]);
});

test('splitLeagueGames splits a division into today, upcoming and past', () => {
  const g = (id, datetime) => ({ id, datetime, home: 'A', visitor: 'B', played: false });
  const games = [g(1, '2026-12-19T09:00'), g(2, '2026-12-20T18:00'), g(3, '2026-12-19T19:30'), g(4, '2026-12-17T10:00'), g(5, '2026-12-18T10:00')];
  const { today, upcoming, past } = splitLeagueGames(games, '2026-12-19T12:00');
  assert.deepEqual(today.map((x) => x.id), [1, 3]);
  assert.deepEqual(upcoming.map((x) => x.id), [2]);
  assert.deepEqual(past.map((x) => x.id), [5, 4]);
});

test('schedule addresses take an optional team', () => {
  assert.equal(buildSchedulePath('u15-a2-nbc'), '/u15-a2-nbc/schedule');
  assert.equal(buildSchedulePath('u15-a2-nbc', 'Winterhawks White'), '/u15-a2-nbc/schedule/winterhawks-white');
  assert.equal(buildSchedulePath('u15-a2-nbc', 'Kings', { singleLeague: 'u15-a2-nbc' }), '/schedule/kings');
  assert.deepEqual(parsePath('/u15-a2-nbc/schedule'), { league: 'u15-a2-nbc', team: '', schedule: true });
  assert.deepEqual(parsePath('/u15-a2-nbc/Schedule/Kings/'), { league: 'u15-a2-nbc', team: 'kings', schedule: true });
  assert.deepEqual(parsePath('/schedule/kings', { singleLeague: 'u15-a2-nbc' }), { league: 'u15-a2-nbc', team: 'kings', schedule: true });
});
