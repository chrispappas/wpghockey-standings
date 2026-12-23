// Tests for worker/refresh.js (the refresh jobs) and the division list, with an in-memory store and saved
// copies of the real pages instead of the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { divisionId, parseDivisionList, sortLeagues } from '../worker/divisions.js';
import { parsePage } from '../worker/parse.js';
import { parseSchedule, resolveSplits, scheduleDataUrls } from '../worker/schedule.js';
import { splitsFor } from '../src/lib/splits.js';
import {
  DIRECTORY,
  JOB_SPACING_SECONDS,
  cycleMessages,
  findStale,
  refreshDirectory,
  refreshDivision,
  refreshSchedule,
  runJob,
  secondsUntilCycleDone,
} from '../worker/refresh.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SITE = 'https://www.hockeywinnipeg.ca/';
const PAGES = {
  [`${SITE}direct-entry-standings-2`]: read('./pages/male-list.html'),
  [`${SITE}female-standings-list`]: read('./pages/female-list.html'),
  [`${SITE}a-male-team-schedules`]: read('./schedule-page.html'),
  [`${SITE}a-male-hockey-2nd-half-schedule`]: read('./pages/schedule-male-2.html'),
  [`${SITE}a-female-hockey-2nd-half-schedule`]: read('./pages/schedule-female-2.html'),
  [scheduleDataUrls(read('./pages/schedule-female-2.html'), SITE)[0]]: read('./pages/schedule-female-2.json'),
  [`${SITE}a2-u15-nbc`]: read('./live-page.html'),
  [`${SITE}a1-atom-east-standings`]: read('./pages/u11-a1.html'),
  [`${SITE}a2-atom-east-standings`]: read('./pages/u11-a2.html'),
  [`${SITE}a1-novice-female-standings`]: read('./pages/u9-female-a1.html'),
};

function setup(pages = PAGES) {
  const memory = new Map();
  const store = { get: async (k) => memory.get(k) ?? null, put: async (k, v) => void memory.set(k, v) };
  const fetchPage = async (url) => {
    if (!(url in pages)) throw new Error(`${url} returned HTTP 404`);
    return pages[url];
  };
  return { memory, deps: { store, fetchPage, now: new Date('2026-12-06T19:00:00Z') } };
}
const get = (memory, key) => JSON.parse(memory.get(key));

test('division ids and lists', () => {
  assert.equal(divisionId('U15 A2 - NBC'), 'u15-a2-nbc');
  assert.equal(divisionId('U11 Female A1'), 'u11-female-a1');
  const male = parseDivisionList(PAGES[`${SITE}direct-entry-standings-2`], 'Male');
  const female = parseDivisionList(PAGES[`${SITE}female-standings-list`], 'Female');
  assert.equal(male.length, 18);
  assert.equal(female.length, 11);
  assert.deepEqual(male.find((l) => l.id === 'u15-a2-nbc'), { id: 'u15-a2-nbc', name: 'U15 A2 - NBC', group: 'Male', url: `${SITE}a2-u15-nbc` });
  const sorted = sortLeagues([...female, ...male]).map((l) => l.name);
  assert.deepEqual(sorted.slice(0, 5), ['U9 A1', 'U9 Female A1', 'U9 Female A2', 'U9 Female A3', 'U11 A1']);
  assert.throws(() => parseDivisionList('<html></html>', 'Male'), /division list not found/);
});

test('results page variants all parse', () => {
  const teamCols = parsePage(PAGES[`${SITE}a1-atom-east-standings`]); // GameTeam1 / GameTeam2
  assert.equal(teamCols.division, 'U11 A1');
  assert.equal(teamCols.games.length, 57);
  assert.deepEqual(teamCols.warnings, []);
  const mislabelled = parsePage(PAGES[`${SITE}a2-atom-east-standings`]); // no "GameDateTime" heading
  assert.equal(mislabelled.games.length, 56);
  assert.ok(mislabelled.games.some((g) => g.datetime === '2026-12-05T14:15' && g.home === 'Canucks-AW'));
  const standingsOnly = parsePage(PAGES[`${SITE}a1-novice-female-standings`]);
  assert.equal(standingsOnly.has_results, false);
  assert.equal(standingsOnly.standings.length, 9);
});

test('after the directory job, the schedule pages then every division are queued once, spaced out', () => {
  const index = { leagues: Array.from({ length: 29 }, (_, i) => ({ id: `d${i}` })) };
  const messages = cycleMessages(index);
  const pages = ['schedule:male-1', 'schedule:male-2', 'schedule:female-1', 'schedule:female-2'];
  assert.deepEqual(messages.map((m) => m.body.job), [...pages, ...index.leagues.map((l) => l.id)]);
  assert.deepEqual(messages.slice(0, 3).map((m) => m.delaySeconds), [0, JOB_SPACING_SECONDS, 2 * JOB_SPACING_SECONDS]);
  assert.deepEqual(cycleMessages(null), [], 'nothing to queue before there is an index');
});

test('directory job stores the division list, and can be limited to some divisions', async () => {
  const { memory, deps } = setup();
  assert.deepEqual(await refreshDirectory(deps), { job: DIRECTORY, leagues: 29, warnings: [] });
  assert.equal(get(memory, 'index').leagues.length, 29);

  const only = await refreshDirectory({ ...deps, only: ['u15-a2-nbc', 'u99-z1'] });
  assert.equal(only.leagues, 1);
  assert.match(only.warnings[0], /u99-z1/);
  assert.deepEqual(get(memory, 'index').leagues.map((l) => l.id), ['u15-a2-nbc']);
});

test('directory job keeps the last good list when a page fails', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  const broken = setup({ ...PAGES, [`${SITE}female-standings-list`]: '<html>Maintenance</html>' });
  broken.memory.set('index', memory.get('index'));
  const r = await refreshDirectory(broken.deps);
  assert.equal(r.leagues, 29, 'female divisions kept from the last list');
  assert.equal(r.warnings.length, 1);
  await assert.rejects(refreshDirectory(setup({}).deps), /HTTP 404/, 'no list and nothing to fall back on');
});

test('schedule job only rewrites rows that changed, but records that the page was read', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  assert.deepEqual(await runJob('schedule:male-1', deps), { job: 'schedule:male-1', divisions: 3, changed: 3, warnings: [] });
  const before = memory.get('schedule:u15-a2-nbc:male-1');
  assert.ok(before.includes('Winterhawks White'));

  const later = { ...deps, now: new Date('2026-12-08T19:00:00Z') };
  assert.equal((await refreshSchedule('male-1', later)).changed, 0, 'nothing changed, nothing written');
  assert.equal(memory.get('schedule:u15-a2-nbc:male-1'), before);
  assert.equal(get(memory, 'checked:male-1'), '2026-12-08T19:00:00.000Z');

  // Two days after the rows last changed, but the page was read just now: no stale-schedule warning.
  assert.deepEqual((await refreshDivision('u15-a2-nbc', later)).warnings, []);
  assert.equal(get(memory, 'div:u15-a2-nbc').schedule_updated, '2026-12-08T19:00:00.000Z');

  const limited = setup();
  assert.equal((await refreshSchedule('male-1', { ...limited.deps, only: ['u15-a2-nbc'] })).divisions, 1);
  assert.ok(!limited.memory.has('schedule:u15-a2:male-1'), "other divisions' schedules not stored");
  await assert.rejects(refreshSchedule('male-3', deps), /Unknown schedule page/);
});

test('both halves of the season are used, and one failing keeps its last good rows', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  await refreshSchedule('male-1', deps);
  const second = await refreshSchedule('male-2', deps);
  assert.match(second.warnings[0], /not in the division lists: U15 A2 - Int$/);
  assert.equal((await refreshDivision('u15-a2-nbc', deps)).games, 55 + 72);

  const broken = { ...deps, now: new Date('2026-12-07T20:00:00Z'), fetchPage: async (url) => (url.includes('2nd-half') ? 'oops' : deps.fetchPage(url)) };
  await refreshSchedule('male-1', broken);
  await assert.rejects(refreshSchedule('male-2', broken), /Schedule table not found/);
  const r = await refreshDivision('u15-a2-nbc', broken);
  assert.equal(r.games, 55 + 72);
  // More than a day since that page was last read: the division job says so.
  assert.deepEqual(r.warnings.filter((w) => /last read/.test(w)), [`Schedule ${SITE}a-male-hockey-2nd-half-schedule last read 2026-12-06T19:00:00.000Z`]);

  // Nothing stored for the schedule at all: the upcoming games already on the site stay.
  for (const key of [...memory.keys()]) if (key.startsWith('schedule:')) memory.delete(key);
  assert.equal((await refreshDivision('u15-a2-nbc', deps)).games, 55 + 72);
});

test('female schedule: the page points to a JSON copy of its table', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  const r = await refreshSchedule('female-2', deps);
  assert.equal(r.divisions, 2);
  assert.match(r.warnings[0], /U11 Female A1 - A, U11 Female A1 - B/);
  assert.equal((await refreshDivision('u9-female-a1', deps)).games, 36);
  const [first] = get(memory, 'div:u9-female-a1').games;
  assert.equal(first.datetime, '2027-01-02T10:15');
  assert.ok(first.home && first.visitor && first.arena && !first.played);

  const empty = { ...deps, fetchPage: async (url) => (url.includes('admin-ajax') ? '[]' : deps.fetchPage(url)) };
  await assert.rejects(refreshSchedule('female-2', empty), /empty or has different columns/);
});

test('a split-off group with no standings page is kept with its division until it is listed', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  await refreshSchedule('male-2', deps);
  assert.ok(!memory.has('schedule:u15-a2-int:male-2'));
  assert.deepEqual(Object.keys(get(memory, 'schedule:u15-a2:male-2').splits), ['U15 A2 - Int']);

  // A stand-in U15 A2 results page: the U15 A2 - NBC one, with the six Int teams' names in its standings.
  const int = ['Gimli', 'Lakeside', 'Pequis', 'Stonewall Blue', 'Stonewall Yellow', 'Warren'];
  const nbc = PAGES[`${SITE}a2-u15-nbc`];
  const names = parsePage(nbc).standings.map((s) => s.team);
  const page = int.reduce((html, name, i) => html.replaceAll(`>${names[i]}<`, `>${name}<`), nbc);
  const u15a2 = { ...deps, fetchPage: async () => page };
  const before = parsePage(page).games.length;
  assert.equal((await refreshDivision('u15-a2', u15a2)).games, before + 36);
  const [split] = get(memory, 'div:u15-a2').splits;
  assert.deepEqual(split, { name: 'U15 A2 - Int', teams: int, shown: true, url: `${SITE}a-male-hockey-2nd-half-schedule` });

  // Hockey Winnipeg lists it: its games and the note leave U15 A2, and it gets its own rows.
  const index = get(memory, 'index');
  index.leagues.push({ id: 'u15-a2-int', name: 'U15 A2 - Int', group: 'Male', url: `${SITE}int` });
  memory.set('index', JSON.stringify(index));
  assert.equal((await refreshDivision('u15-a2', u15a2)).games, before);
  assert.equal(get(memory, 'div:u15-a2').splits, undefined);
  assert.deepEqual((await refreshSchedule('male-2', deps)).warnings, []);
  assert.ok(memory.has('schedule:u15-a2-int:male-2'));
});

test('split-off groups that share a team name are not mixed together', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  await refreshSchedule('female-2', deps);
  const { splits } = get(memory, 'schedule:u11-female-a1:female-2');
  const everyone = [...new Set(Object.entries(splits).flatMap(([name, html]) => parseSchedule(html, name).flatMap((g) => [g.home, g.visitor])))];
  const resolved = resolveSplits(splits, [], everyone);
  assert.deepEqual(resolved.map((s) => [s.name, s.shown]), [['U11 Female A1 - A', false], ['U11 Female A1 - B', false]]);
  const alone = { 'U11 Female A1 - A': splits['U11 Female A1 - A'] };
  assert.equal(resolveSplits(alone, [], everyone)[0].shown, true);
  assert.equal(resolveSplits(alone, [], everyone.slice(1))[0].shown, false, 'a team missing from the standings');

  // One note for both groups, only for teams in them.
  const stored = resolved.map(({ name, teams, shown }) => ({ name, teams, shown, url: SITE }));
  assert.deepEqual(splitsFor(stored).map((n) => n.names.length), [2]);
  assert.deepEqual(splitsFor(stored, 'Chill')[0].names, ['U11 Female A1 - B']);
  assert.deepEqual(splitsFor(stored, 'Nobody'), []);
  assert.deepEqual(splitsFor(undefined), []);
});

test('division job merges results with the schedule', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  await refreshSchedule('male-1', deps);
  const r = await refreshDivision('u15-a2-nbc', deps);
  assert.deepEqual(r, { job: 'u15-a2-nbc', saved: true, teams: 11, games: 55, unplayed: 21, warnings: [] });
  const data = get(memory, 'div:u15-a2-nbc');
  const reference = JSON.parse(read('./u15-a2-nbc-data.json'));
  assert.deepEqual(data.games, reference.games);
  assert.deepEqual(data.standings, reference.standings);
  assert.equal(data.has_results, true);
  assert.equal(data.source, `${SITE}a2-u15-nbc`);
  assert.equal(data.updated, '2026-12-06T19:00:00.000Z');
});

test('division job only saves when something changed, or when the saved copy is old', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  await refreshSchedule('male-1', deps);
  await refreshDivision('u15-a2-nbc', deps);
  const first = memory.get('div:u15-a2-nbc');

  const hourLater = { ...deps, now: new Date('2026-12-06T20:00:00Z') };
  await refreshSchedule('male-1', hourLater); // moves schedule_updated on, which alone isn't a change
  assert.equal((await refreshDivision('u15-a2-nbc', hourLater)).saved, false);
  assert.equal(memory.get('div:u15-a2-nbc'), first);

  const changed = setup({ ...PAGES, [`${SITE}a2-u15-nbc`]: PAGES[`${SITE}a2-u15-nbc`].replace('Winterhawks White', 'Winterhawks Whyte') });
  for (const [k, v] of memory) changed.memory.set(k, v);
  changed.memory.set('div:u15-a2-nbc', first);
  assert.equal((await refreshDivision('u15-a2-nbc', { ...changed.deps, now: hourLater.now })).saved, true);

  const later = { ...deps, now: new Date('2026-12-07T01:00:00Z') }; // RESAVE_AFTER_HOURS after the first save
  assert.equal((await refreshDivision('u15-a2-nbc', later)).saved, true);
  assert.equal(get(memory, 'div:u15-a2-nbc').updated, '2026-12-07T01:00:00.000Z');
});

test('division job: standings-only pages are believed only the first time', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  const r = await refreshDivision('u9-female-a1', deps);
  assert.equal(r.games, 0);
  assert.equal(get(memory, 'div:u9-female-a1').has_results, false);

  await refreshDivision('u11-a1', deps);
  const good = memory.get('div:u11-a1');
  const broken = setup({ ...PAGES, [`${SITE}a1-atom-east-standings`]: PAGES[`${SITE}a1-novice-female-standings`].replace(/U9 Female A1/g, 'U11 A1') });
  for (const k of ['index', 'div:u11-a1']) broken.memory.set(k, memory.get(k));
  await assert.rejects(refreshDivision('u11-a1', broken.deps), /results table is missing/);
  assert.equal(broken.memory.get('div:u11-a1'), good, 'last good data kept');
  await assert.rejects(refreshDivision('nope', deps), /Unknown league/);
});

test('data is cached until 10 minutes past the next hour', () => {
  const at = (iso) => secondsUntilCycleDone(new Date(iso));
  assert.equal(at('2026-12-08T14:00:00Z'), 10 * 60); // a cycle is just starting: wait for it to finish
  assert.equal(at('2026-12-08T14:09:30Z'), 30);
  assert.equal(at('2026-12-08T14:10:00Z'), 60 * 60); // this cycle is done: keep until the next one is
  assert.equal(at('2026-12-08T14:45:00Z'), 25 * 60);
  assert.equal(at('2026-12-08T23:30:00Z'), 40 * 60); // across midnight UTC
});

test('stale data is reported only after 12 hours without a good read', async () => {
  const { memory, deps } = setup();
  const at = (time) => ({ ...deps, now: new Date(time) });
  await refreshDirectory(deps); // 19:00Z
  await refreshSchedule('male-1', deps);
  await refreshDivision('u15-a2-nbc', deps);
  for (const job of [DIRECTORY, 'schedule:male-1', 'u15-a2-nbc']) {
    assert.deepEqual(await findStale(job, at('2026-12-07T06:59:00Z')), [], `${job}: a short failure is not reported`);
  }
  assert.deepEqual(await findStale('u15-a2-nbc', at('2026-12-07T08:00:00Z')), ['u15-a2-nbc last updated 13 hours ago']);
  assert.equal((await findStale(DIRECTORY, at('2026-12-07T08:00:00Z'))).length, 3, 'the index and both lists');
  assert.deepEqual(await findStale('schedule:male-1', at('2026-12-07T08:00:00Z')), ['schedule:male-1 last updated 13 hours ago']);
  assert.deepEqual(await findStale('u11-a1', deps), ['u11-a1 last updated never']);

  // The directory job works, but one list keeps failing: only that one is reported.
  const { [`${SITE}female-standings-list`]: _list, ...rest } = PAGES;
  const broken = setup(rest);
  const { lists_checked: _checked, ...oldIndex } = get(memory, 'index'); // as saved before lists_checked existed
  broken.memory.set('index', JSON.stringify(oldIndex));
  const later = { ...broken.deps, now: new Date('2026-12-07T08:00:00Z') };
  await refreshDirectory(later);
  assert.deepEqual(await findStale(DIRECTORY, later), [`${SITE}female-standings-list last updated 13 hours ago`]);
});
