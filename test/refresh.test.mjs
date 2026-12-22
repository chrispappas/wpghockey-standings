// Tests for worker/refresh.js (the refresh jobs) and the division list, with an in-memory store and saved
// copies of the real pages instead of the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { divisionId, parseDivisionList, sortLeagues } from '../worker/divisions.js';
import { parsePage } from '../worker/parse.js';
import {
  DIRECTORY,
  DIVISION_SPACING_SECONDS,
  divisionMessages,
  findStale,
  refreshDirectory,
  refreshDivision,
  secondsUntilCycleDone,
} from '../worker/refresh.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SITE = 'https://www.hockeywinnipeg.ca/';
const PAGES = {
  [`${SITE}direct-entry-standings-2`]: read('./pages/male-list.html'),
  [`${SITE}female-standings-list`]: read('./pages/female-list.html'),
  [`${SITE}a-male-team-schedules`]: read('./schedule-page.html'),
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

test('after the directory job, every division is queued once, spaced out', () => {
  const index = { leagues: Array.from({ length: 29 }, (_, i) => ({ id: `d${i}` })) };
  const messages = divisionMessages(index);
  assert.deepEqual(messages.map((m) => m.body.job), index.leagues.map((l) => l.id));
  assert.deepEqual(messages.slice(0, 3).map((m) => m.delaySeconds), [0, DIVISION_SPACING_SECONDS, 2 * DIVISION_SPACING_SECONDS]);
  assert.deepEqual(divisionMessages(null), [], 'nothing to queue before there is an index');
});

test('directory job stores the division list and each division\'s schedule rows', async () => {
  const { memory, deps } = setup();
  const r = await refreshDirectory(deps);
  assert.deepEqual(r, { job: DIRECTORY, leagues: 29, schedules: 3, schedulesChanged: 3, warnings: [] });
  assert.equal(get(memory, 'index').leagues.length, 29);
  assert.ok(get(memory, 'schedule:u15-a2-nbc').html.includes('Winterhawks White'));
});

test('directory job only rewrites schedule rows that changed, but records that the page was read', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  const before = memory.get('schedule:u15-a2-nbc');
  const later = { ...deps, now: new Date('2026-12-08T19:00:00Z') };
  const r = await refreshDirectory(later);
  assert.equal(r.schedules, 3);
  assert.equal(r.schedulesChanged, 0, 'nothing changed, nothing written');
  assert.equal(memory.get('schedule:u15-a2-nbc'), before);
  assert.deepEqual(get(memory, 'index').schedule_checked, { [`${SITE}a-male-team-schedules`]: '2026-12-08T19:00:00.000Z' });

  // Two days after the rows last changed, but the page was read just now: no stale-schedule warning.
  const div = await refreshDivision('u15-a2-nbc', later);
  assert.deepEqual(div.warnings, []);
  assert.equal(get(memory, 'div:u15-a2-nbc').schedule_updated, '2026-12-08T19:00:00.000Z');
});

test('directory job can be limited to some divisions', async () => {
  const { memory, deps } = setup();
  const r = await refreshDirectory({ ...deps, only: ['u15-a2-nbc'] });
  assert.deepEqual(r, { job: DIRECTORY, leagues: 1, schedules: 1, schedulesChanged: 1, warnings: [] });
  assert.deepEqual(get(memory, 'index').leagues.map((l) => l.id), ['u15-a2-nbc']);
  assert.ok(!memory.has('schedule:u15-a2'), 'other divisions\' schedules not stored');
  const missing = await refreshDirectory({ ...deps, only: ['u15-a2-nbc', 'u99-z1'] });
  assert.match(missing.warnings[0], /u99-z1/);
});

test('directory job keeps the last good list and schedule when a page fails', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
  const before = memory.get('schedule:u15-a2-nbc');
  const broken = setup({ ...PAGES, [`${SITE}female-standings-list`]: '<html>Maintenance</html>', [`${SITE}a-male-team-schedules`]: 'oops' });
  broken.memory.set('index', memory.get('index'));
  broken.memory.set('schedule:u15-a2-nbc', before);
  const r = await refreshDirectory(broken.deps);
  assert.equal(r.leagues, 29, 'female divisions kept from the last list');
  assert.equal(r.warnings.length, 2);
  assert.equal(broken.memory.get('schedule:u15-a2-nbc'), before);
  const checked = get(broken.memory, 'index').schedule_checked;
  assert.deepEqual(checked, get(memory, 'index').schedule_checked, 'failed read leaves the last good read time');

  // A day and more later, still failing: the division job warns that the schedule is old.
  const dayLater = { ...broken.deps, now: new Date('2026-12-07T20:00:00Z') };
  await refreshDirectory(dayLater);
  broken.memory.set('div:u15-a2-nbc', null);
  const div = await refreshDivision('u15-a2-nbc', { ...dayLater, fetchPage: deps.fetchPage });
  assert.ok(div.warnings.some((w) => /Schedule last read 2026-12-06T19:00/.test(w)));
  await assert.rejects(refreshDirectory(setup({}).deps), /HTTP 404/, 'no list and nothing to fall back on');
});

test('division job merges results with the schedule', async () => {
  const { memory, deps } = setup();
  await refreshDirectory(deps);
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
  await refreshDivision('u15-a2-nbc', deps);
  const first = memory.get('div:u15-a2-nbc');

  const hourLater = { ...deps, now: new Date('2026-12-06T20:00:00Z') };
  await refreshDirectory(hourLater); // moves schedule_checked on, which alone isn't a change
  assert.equal((await refreshDivision('u15-a2-nbc', hourLater)).saved, false);
  assert.equal(memory.get('div:u15-a2-nbc'), first);

  const changed = setup({ ...PAGES, [`${SITE}a2-u15-nbc`]: PAGES[`${SITE}a2-u15-nbc`].replace('Winterhawks White', 'Winterhawks Whyte') });
  changed.memory.set('index', memory.get('index'));
  changed.memory.set('div:u15-a2-nbc', first);
  assert.equal((await refreshDivision('u15-a2-nbc', { ...changed.deps, now: hourLater.now })).saved, true);

  const later = { ...deps, now: new Date('2026-12-07T01:00:00Z') }; // RESAVE_AFTER_HOURS after the first save
  assert.equal((await refreshDivision('u15-a2-nbc', later)).saved, true);
  assert.equal(get(memory, 'div:u15-a2-nbc').updated, '2026-12-07T01:00:00.000Z');
});

test('division job: female divisions have no schedule; standings-only pages are believed only the first time', async () => {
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
  await refreshDivision('u15-a2-nbc', deps);
  for (const job of [DIRECTORY, 'u15-a2-nbc']) {
    assert.deepEqual(await findStale(job, at('2026-12-07T06:59:00Z')), [], `${job}: a short failure is not reported`);
  }
  assert.deepEqual(await findStale('u15-a2-nbc', at('2026-12-07T08:00:00Z')), ['u15-a2-nbc last updated 13 hours ago']);
  assert.equal((await findStale(DIRECTORY, at('2026-12-07T08:00:00Z'))).length, 4, 'the index, both lists and the schedule');
  assert.deepEqual(await findStale('u11-a1', deps), ['u11-a1 last updated never']);

  // The directory job works, but one list and the schedule page keep failing: only those two are reported.
  const { [`${SITE}female-standings-list`]: _list, [`${SITE}a-male-team-schedules`]: _schedule, ...rest } = PAGES;
  const broken = setup(rest);
  const { lists_checked: _checked, ...oldIndex } = get(memory, 'index'); // as saved before lists_checked existed
  broken.memory.set('index', JSON.stringify(oldIndex));
  const later = { ...broken.deps, now: new Date('2026-12-07T08:00:00Z') };
  await refreshDirectory(later);
  assert.deepEqual(await findStale(DIRECTORY, later), [
    `${SITE}female-standings-list last updated 13 hours ago`,
    `${SITE}a-male-team-schedules last updated 13 hours ago`,
  ]);
});
