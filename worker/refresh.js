// The refresh jobs, written against a tiny `store` ({ get(key), put(key, value) }, strings only) and a
// `fetchPage(url)` function, so tests and scripts/seed.mjs can run them without Cloudflare.
//
// Stored keys:
//   index                 {"updated", "leagues": [{ id, name, group, url }], "lists_checked": { <list page>: time }}
//                         served as /leagues.json; lists_checked is when each division list was last read OK
//   div:<id>              one division's standings and games                        served as /data/<id>.json
//   schedule:<id>:<page>  that division's raw rows from one schedule page (page ids are in divisions.js), for its
//                         next refresh; `updated` is when they last changed. `splits` has the rows of groups
//                         split off it that aren't in the division lists yet ({ "U15 A2 - Int": rows })
//   checked:<page>        when that schedule page was last read OK
//
// Each job writes only its own keys. KV can hand back a copy up to a minute old, so two jobs that read, changed
// and rewrote the same key seconds apart could undo each other.
//
// The free plan allows 1,000 storage writes a day (the whole account). A division's schedule rows are written
// only when they change. A division's data is written when it changes, or when its saved copy is
// RESAVE_AFTER_HOURS old (so `updated` keeps saying refreshes are working and the stale banner stays away), so a
// cycle usually costs the index, one `checked` per schedule page, and a write for each division with new scores.
//
// Three kinds of job. "directory" re-reads the division lists. "schedule:<page>" reads one schedule page. Each
// division's own job reads its results page and its stored schedule rows. Each job runs as its own Worker
// invocation (a queue message, see worker/index.js), which keeps each one inside the free plan's 10 ms CPU limit.
import { divisionId, parseDivisionList, SCHEDULES, sortLeagues, SOURCES } from './divisions.js';
import { findMoves } from './moves.js';
import { parsePage } from './parse.js';
import { mergeSchedule, parentDivision, parseSchedule, readSchedulePage, resolveSplits, scheduleFromGames } from './schedule.js';

// Every CYCLE_HOURS the cron queues the directory job; when it finishes, it queues one job per schedule page,
// then one per division, JOB_SPACING_SECONDS apart, so hockeywinnipeg.ca sees one page request at a time.
// The cron (wrangler.toml) runs every hour from 7am to 1am Winnipeg time; keep the
// footer, the home page, the README and CLAUDE.md in step with it.
export const CYCLE_HOURS = 1;
export const JOB_SPACING_SECONDS = 10;
const SCHEDULE_STALE_HOURS = 24;
// An unchanged division is saved again once its stored copy is this old. Must stay well under the client's
// STALE_AFTER_HOURS (24) so a quiet division never shows the stale banner.
export const RESAVE_AFTER_HOURS = 6;
// When something still fails after this long, the Worker logs a "stale:" error, which a Cloudflare monitor turns
// into an email (README, "Alerts when refreshes fail"). Under the client's 24 h stale banner, and over the ~11 h
// that a healthy unchanged division can reach by 7am (RESAVE_AFTER_HOURS plus the overnight pause), so one bad
// refresh never sends an email.
export const STALE_ALERT_HOURS = 12;

// Everything in a division's data except the times that move on every refresh.
const content = ({ updated, schedule_updated, ...rest }) => JSON.stringify(rest);

// A cycle starts on the hour and is done a few minutes later (the directory job, then ~33 more jobs
// JOB_SPACING_SECONDS apart, about 6 minutes). Browsers and Cloudflare's cache keep the data until
// this many minutes past the next hour, so they pick up each cycle's results once it is finished.
export const CYCLE_DONE_MINUTE = 10;

/** Seconds from `now` until CYCLE_DONE_MINUTE past the hour (the next one, if that's already passed). */
export function secondsUntilCycleDone(now) {
  const done = new Date(now);
  done.setUTCMinutes(CYCLE_DONE_MINUTE, 0, 0);
  if (done <= now) done.setUTCHours(done.getUTCHours() + 1);
  return Math.ceil((done - now) / 1000);
}

export const DIRECTORY = 'directory';

const isWanted = (id, only) => !only?.length || only.includes(id);
const readJson = async (store, key) => JSON.parse((await store.get(key)) || 'null');

const SCHEDULE_JOB = 'schedule:'; // then the page's id, e.g. "schedule:male-2"

/** Queue messages for the jobs after "directory": schedule pages, then divisions: [{ body: { job }, delaySeconds }]. */
export function cycleMessages(index) {
  const leagues = index?.leagues || [];
  if (!leagues.length) return [];
  const jobs = [...SCHEDULES.map((page) => SCHEDULE_JOB + page.id), ...leagues.map((l) => l.id)];
  return jobs.map((job, i) => ({ body: { job }, delaySeconds: i * JOB_SPACING_SECONDS }));
}

export async function runJob(job, deps) {
  if (job === DIRECTORY) return refreshDirectory(deps);
  if (job.startsWith(SCHEDULE_JOB)) return refreshSchedule(job.slice(SCHEDULE_JOB.length), deps);
  return refreshDivision(job, deps);
}

/**
 * Re-reads the division lists. A list that fails keeps its last good copy.
 * `only` (a list of division ids) limits the site to those divisions; empty or missing means all of them.
 */
export async function refreshDirectory({ store, fetchPage, now = new Date(), only = null }) {
  const previous = await readJson(store, 'index');
  const warnings = [];
  const leagues = [];
  const pages = await Promise.allSettled(SOURCES.map((s) => fetchPage(s.list)));

  const listsChecked = { ...previous?.lists_checked };
  for (const [i, source] of SOURCES.entries()) {
    try {
      if (pages[i].status === 'rejected') throw pages[i].reason;
      leagues.push(...parseDivisionList(pages[i].value, source.group).filter((l) => isWanted(l.id, only)));
      listsChecked[source.list] = now.toISOString();
    } catch (e) {
      const kept = (previous?.leagues || []).filter((l) => l.group === source.group);
      if (!kept.length) throw e; // nothing to fall back on
      leagues.push(...kept);
      listsChecked[source.list] ??= previous.updated; // saved before lists_checked existed
      warnings.push(`${source.group} division list not updated: ${e.message}`);
    }
  }

  const unique = [...new Map(leagues.map((l) => [l.id, l])).values()];
  for (const id of only || []) {
    if (!unique.some((l) => l.id === id)) warnings.push(`Division "${id}" is not in Hockey Winnipeg's lists`);
  }
  if (!unique.length) throw new Error('No divisions to refresh; keeping the last good list');
  await store.put('index', JSON.stringify({ updated: now.toISOString(), leagues: sortLeagues(unique), lists_checked: listsChecked }));
  return { job: DIRECTORY, leagues: unique.length, warnings };
}

/**
 * Reads one schedule page and stores each division's rows from it. Throws (keeping the last good rows) if the
 * page can't be read or looks wrong.
 */
export async function refreshSchedule(pageId, { store, fetchPage, now = new Date(), only = null }) {
  const page = SCHEDULES.find((p) => p.id === pageId);
  if (!page) throw new Error(`Unknown schedule page "${pageId}"`);
  const leagues = (await readJson(store, 'index'))?.leagues.filter((l) => l.group === page.group) || [];
  const names = leagues.map((l) => l.name);
  const listed = new Set(leagues.map((l) => l.id));

  // The second half splits some divisions ("U15 A2 - Int") before they have a standings page of their own. Those
  // rows are kept with the division they came from.
  const divisions = {}; // name -> { html, splits }
  const unlisted = [];
  for (const [name, html] of Object.entries(await readSchedulePage(page.url, fetchPage))) {
    const isListed = listed.has(divisionId(name));
    const parent = isListed ? undefined : parentDivision(name, names);
    if (!isWanted(divisionId(parent || name), only)) continue;
    if (!isListed) unlisted.push(name);
    const entry = (divisions[parent || name] ||= {});
    if (parent) (entry.splits ||= {})[name] = html;
    else entry.html = html;
  }

  let changed = 0;
  for (const [name, { html, splits }] of Object.entries(divisions)) {
    const key = `schedule:${divisionId(name)}:${pageId}`;
    const old = await readJson(store, key);
    if (old && JSON.stringify([old.html, old.splits]) === JSON.stringify([html, splits])) continue; // unchanged: save a write
    await store.put(key, JSON.stringify({ updated: now.toISOString(), html, splits }));
    changed++;
  }
  await store.put(`checked:${pageId}`, JSON.stringify(now.toISOString()));

  return {
    job: SCHEDULE_JOB + pageId,
    divisions: Object.keys(divisions).length,
    changed,
    warnings: unlisted.length ? [`Scheduled but not in the division lists: ${unlisted.join(', ')}`] : [],
  };
}

/** One division's stored rows from each schedule page that has any: [{ url, html, splits, checked }]. */
async function storedSchedules(store, league) {
  const pages = await Promise.all(
    SCHEDULES.filter((p) => p.group === league.group).map(async ({ id, url }) => {
      const [rows, checked] = await Promise.all([readJson(store, `schedule:${league.id}:${id}`), readJson(store, `checked:${id}`)]);
      return rows && { url, html: rows.html, splits: rows.splits || {}, checked: checked || rows.updated };
    }),
  );
  return pages.filter(Boolean);
}

/**
 * Refreshes one division. Throws (keeping the last good data) if its page can't be read or looks wrong.
 * Schedule problems only add a warning: standings and scores still update.
 */
export async function refreshDivision(id, { store, fetchPage, now = new Date() }) {
  const index = await readJson(store, 'index');
  const league = index?.leagues.find((l) => l.id === id);
  if (!league) throw new Error(`Unknown league "${id}"`);

  const data = parsePage(await fetchPage(league.url)); // throws if the page looks wrong
  const previous = await readJson(store, `div:${id}`);
  if (!data.has_results && previous?.games?.some((g) => g.played)) {
    throw new Error('Game results table is missing but there were results before; keeping the last good data');
  }
  if (data.division !== league.name) {
    data.warnings.push(`Page says "${data.division}", division list says "${league.name}"`);
  }

  const stored = await storedSchedules(store, league);
  const teams = data.standings.map((s) => s.team);
  const listed = new Set(index.leagues.map((l) => l.id));
  let schedule = [];
  let splits = [];
  try {
    for (const page of stored) {
      const own = page.html ? parseSchedule(page.html, data.division) : [];
      schedule.push(...own);
      // Once a group is in the division lists it is a division of its own, and no longer belongs here.
      const waiting = Object.fromEntries(Object.entries(page.splits).filter(([name]) => !listed.has(divisionId(name))));
      for (const { name, games, teams: members, shown } of resolveSplits(waiting, own, teams)) {
        if (shown) schedule.push(...games);
        splits.push({ name, teams: members, shown, url: page.url });
      }
    }
  } catch (e) {
    schedule = scheduleFromGames(previous?.games || []);
    splits = previous?.splits || [];
    data.warnings.push(`Schedule not used: ${e.message}`);
  }
  // No rows stored yet (every schedule job so far failed): keep the upcoming games we already had.
  if (!stored.length) schedule = scheduleFromGames(previous?.games || []);
  const moves = await findMoves(league, index.leagues, async (l) => {
    // The newest schedule page only: that's where a move shows first.
    const page = SCHEDULES.findLast((p) => p.group === l.group);
    const isHere = l.id === id;
    const [rows, other] = await Promise.all([
      isHere ? stored.find((s) => s.url === page.url) : readJson(store, `schedule:${l.id}:${page.id}`),
      isHere ? data : readJson(store, `div:${l.id}`),
    ]);
    if (!rows || !other) return null;
    const waiting = Object.entries(rows.splits || {}).filter(([name]) => !listed.has(divisionId(name)));
    return {
      teams: other.standings.map((s) => s.team),
      groups: { ...(rows.html ? { [l.name]: rows.html } : {}), ...Object.fromEntries(waiting) },
      scheduled: isHere ? [...new Set([...schedule.flatMap((g) => [g.home, g.visitor]), ...splits.flatMap((s) => s.teams)])] : [],
    };
  });
  for (const { url, checked } of stored) {
    if ((now - new Date(checked)) / 36e5 > SCHEDULE_STALE_HOURS) data.warnings.push(`Schedule ${url} last read ${checked}`);
  }
  data.games = mergeSchedule(data.games, schedule);

  const known = new Set(teams);
  for (const g of data.games) {
    for (const name of [g.home, g.visitor]) {
      if (!known.has(name)) data.warnings.push(`Team "${name}" is in the games but not in standings`);
    }
  }

  const out = {
    id,
    division: league.name,
    group: league.group,
    has_results: data.has_results,
    standings: data.standings,
    games: data.games,
    ...(splits.length ? { splits } : {}),
    ...(moves.length ? { moves } : {}),
    warnings: [...new Set(data.warnings)],
    updated: now.toISOString(),
    source: league.url,
    ...(stored.length
      ? { schedule_sources: stored.map((p) => p.url), schedule_updated: stored.map((p) => p.checked).sort()[0] }
      : {}),
  };
  // Only reached when the results page parsed, so a bad scrape never overwrites good data.
  const unchanged = previous && content(previous) === content(out);
  const recent = previous && (now - new Date(previous.updated)) / 36e5 < RESAVE_AFTER_HOURS;
  const saved = !(unchanged && recent); // unchanged and saved recently: skip the write
  if (saved) await store.put(`div:${id}`, JSON.stringify(out));
  return {
    job: id,
    saved,
    teams: out.standings.length,
    games: out.games.length,
    unplayed: out.games.filter((g) => !g.played).length,
    warnings: out.warnings,
  };
}

/**
 * After a job has run: what it looks after that hasn't been read OK for STALE_ALERT_HOURS, as sentences.
 * Usually empty, even right after a failure, because most failures clear up by the next refresh.
 */
export async function findStale(job, { store, now = new Date() }) {
  const stale = [];
  const check = (what, time) => {
    const hours = (now - new Date(time ?? NaN)) / 36e5;
    // "not under" rather than "over", so a missing time counts as stale too.
    if (!(hours < STALE_ALERT_HOURS)) stale.push(`${what} last updated ${time ? `${Math.floor(hours)} hours ago` : 'never'}`);
  };
  if (job.startsWith(SCHEDULE_JOB)) {
    check(job, await readJson(store, `checked:${job.slice(SCHEDULE_JOB.length)}`));
    return stale;
  }
  if (job !== DIRECTORY) {
    check(job, (await readJson(store, `div:${job}`))?.updated);
    return stale;
  }
  const index = await readJson(store, 'index');
  check('division list', index?.updated);
  for (const [url, time] of Object.entries(index?.lists_checked || {})) check(url, time);
  return stale;
}
