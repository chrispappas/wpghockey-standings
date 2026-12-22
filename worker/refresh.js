// The refresh jobs, written against a tiny `store` ({ get(key), put(key, value) }, strings only) and a
// `fetchPage(url)` function, so tests and scripts/seed.mjs can run them without Cloudflare.
//
// Stored keys:
//   index            {"updated", "leagues": [{ id, name, group, url }], "lists_checked": { <list page>: time },
//                    "schedule_checked": { <schedule page>: time }}
//                    served as /leagues.json; the *_checked times are when each page was last read OK
//   div:<id>         one division's standings and games                   served as /data/<id>.json
//   schedule:<id>    that division's raw schedule rows, for its next refresh; `updated` is when they last changed
//
// The free plan allows 1,000 storage writes a day (the whole account). A division's schedule rows are written
// only when they change. A division's data is written when it changes, or when its saved copy is
// RESAVE_AFTER_HOURS old (so `updated` keeps saying refreshes are working and the stale banner stays away), so a
// cycle usually costs the index plus a write for each division that has new scores.
//
// Two kinds of job. "directory" re-reads the division lists and the schedule page. Each division's own job
// reads its results page and its stored schedule rows. Each job runs as its own Worker invocation (a queue
// message, see worker/index.js), which keeps each one inside the free plan's 10 ms CPU limit.
import { divisionId, parseDivisionList, sortLeagues, SOURCES } from './divisions.js';
import { parsePage } from './parse.js';
import { groupScheduleRows, mergeSchedule, parseSchedule, scheduleFromGames } from './schedule.js';

// Every CYCLE_HOURS the cron queues the directory job; when it finishes, it queues one job per division,
// DIVISION_SPACING_SECONDS apart, so hockeywinnipeg.ca sees one page request at a time.
// The cron (wrangler.toml) runs every hour from 7am to 1am Winnipeg time; keep the
// footer, the home page, the README and CLAUDE.md in step with it.
export const CYCLE_HOURS = 1;
export const DIVISION_SPACING_SECONDS = 10;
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

// A cycle starts on the hour and is done a few minutes later (the directory job, then ~31 division jobs
// DIVISION_SPACING_SECONDS apart, about 5 minutes). Browsers and Cloudflare's cache keep the data until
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

const readJson = async (store, key) => JSON.parse((await store.get(key)) || 'null');

/** Queue messages for every division's job, spaced out: [{ body: { job }, delaySeconds }]. */
export function divisionMessages(index) {
  return (index?.leagues || []).map((l, i) => ({ body: { job: l.id }, delaySeconds: i * DIVISION_SPACING_SECONDS }));
}

export async function runJob(job, deps) {
  return job === DIRECTORY ? refreshDirectory(deps) : refreshDivision(job, deps);
}

/**
 * Re-reads the division lists and the schedule pages. A list or schedule that fails keeps its last good copy.
 * `only` (a list of division ids) limits the site to those divisions; empty or missing means all of them.
 */
export async function refreshDirectory({ store, fetchPage, now = new Date(), only = null }) {
  const wanted = (id) => !only?.length || only.includes(id);
  const previous = await readJson(store, 'index');
  const warnings = [];
  const leagues = [];
  const pages = await Promise.allSettled(
    SOURCES.flatMap((s) => [fetchPage(s.list), s.schedule ? fetchPage(s.schedule) : Promise.resolve(null)]),
  );

  let scheduled = 0;
  let changed = 0;
  const checked = { ...previous?.schedule_checked };
  const listsChecked = { ...previous?.lists_checked };
  for (const [i, source] of SOURCES.entries()) {
    const [list, schedule] = [pages[2 * i], pages[2 * i + 1]];
    try {
      if (list.status === 'rejected') throw list.reason;
      leagues.push(...parseDivisionList(list.value, source.group).filter((l) => wanted(l.id)));
      listsChecked[source.list] = now.toISOString();
    } catch (e) {
      const kept = (previous?.leagues || []).filter((l) => l.group === source.group);
      if (!kept.length) throw e; // nothing to fall back on
      leagues.push(...kept);
      listsChecked[source.list] ??= previous.updated; // saved before lists_checked existed
      warnings.push(`${source.group} division list not updated: ${e.message}`);
    }

    if (!source.schedule) continue;
    try {
      if (schedule.status === 'rejected') throw schedule.reason;
      for (const [division, html] of Object.entries(groupScheduleRows(schedule.value))) {
        if (!wanted(divisionId(division))) continue;
        scheduled++;
        const key = `schedule:${divisionId(division)}`;
        const old = await readJson(store, key);
        if (old?.html === html && old.source === source.schedule) continue; // unchanged: save a write
        await store.put(key, JSON.stringify({ updated: now.toISOString(), source: source.schedule, html }));
        changed++;
      }
      checked[source.schedule] = now.toISOString();
    } catch (e) {
      warnings.push(`${source.group} schedule not updated: ${e.message}`);
    }
  }

  const unique = [...new Map(leagues.map((l) => [l.id, l])).values()];
  for (const id of only || []) {
    if (!unique.some((l) => l.id === id)) warnings.push(`Division "${id}" is not in Hockey Winnipeg's lists`);
  }
  if (!unique.length) throw new Error('No divisions to refresh; keeping the last good list');
  await store.put(
    'index',
    JSON.stringify({
      updated: now.toISOString(),
      leagues: sortLeagues(unique),
      lists_checked: listsChecked,
      schedule_checked: checked,
    }),
  );
  return { job: DIRECTORY, leagues: unique.length, schedules: scheduled, schedulesChanged: changed, warnings };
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

  const stored = await readJson(store, `schedule:${id}`);
  // When the schedule page was last read OK (the rows themselves are only rewritten when they change).
  const scheduleChecked = stored && (index.schedule_checked?.[stored.source] || stored.updated);
  let schedule = [];
  if (stored) {
    try {
      schedule = parseSchedule(stored.html, data.division);
    } catch (e) {
      schedule = scheduleFromGames(previous?.games || []);
      data.warnings.push(`Schedule not used: ${e.message}`);
    }
    if ((now - new Date(scheduleChecked)) / 36e5 > SCHEDULE_STALE_HOURS) {
      data.warnings.push(`Schedule last read ${scheduleChecked}`);
    }
  }
  data.games = mergeSchedule(data.games, schedule);

  const known = new Set(data.standings.map((s) => s.team));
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
    warnings: [...new Set(data.warnings)],
    updated: now.toISOString(),
    source: league.url,
    ...(stored ? { schedule_source: stored.source, schedule_updated: scheduleChecked } : {}),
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
  if (job !== DIRECTORY) {
    check(job, (await readJson(store, `div:${job}`))?.updated);
    return stale;
  }
  const index = await readJson(store, 'index');
  check('division list', index?.updated);
  for (const [url, time] of Object.entries({ ...index?.lists_checked, ...index?.schedule_checked })) check(url, time);
  return stale;
}
