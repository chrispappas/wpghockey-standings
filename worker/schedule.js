// Parses the hockeywinnipeg.ca schedule pages (male and female, first and second half of the season; see
// SOURCES in divisions.js) and merges their games into the results data.
//
// The male pages render every division's schedule (3,000+ rows, ~1 MB) into one table; the "Select Division"
// dropdown and CSV button only filter and export it in the browser. Parsing every row costs ~20 ms of CPU,
// too much for one run on the Workers free plan (10 ms). So the refresh is split in two:
// groupScheduleRows() cuts the page into raw rows per division with plain string searches (~1.5 ms), and
// each division's own refresh later runs parseSchedule() on just its rows (~1 ms).
//
// The female pages have no table in the HTML. They hold the address of a JSON copy of it, which browsers load
// and draw (the table plugin, Ninja Tables, can work either way). groupScheduleJson() turns that into the same
// rows per division. readSchedulePage() handles both kinds, so a page can switch without breaking us.
//
// Like parse.js, anything unexpected throws, and the caller keeps the previous good data.
import { text, norm } from './parse.js';

const REQUIRED = ['division', 'date', 'time', 'arena', 'home', 'visitor'];

const cells = (rowHtml) => [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => text(c[1]));
const p2 = (n) => String(n).padStart(2, '0');

// Dates are "2026/12/13". Times have no AM/PM unless it's morning: "7:30" is 7:30 PM, "9:25AM" is 9:25 AM.
// (Checked against every game that is also on the results page, which has 24-hour times.)
export function scheduleDateTime(date, time) {
  const d = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(date || '');
  const t = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(time || '');
  if (!d || !t) throw new Error(`Unrecognized schedule date/time "${date} ${time}"`);
  const [, y, mo, day] = d.map(Number);
  let h = Number(t[1]);
  const mm = Number(t[2]);
  const pm = (t[3] || 'pm').toLowerCase() === 'pm';
  if (mo < 1 || mo > 12 || day < 1 || day > 31 || h < 1 || h > 12 || mm > 59) {
    throw new Error(`Invalid schedule date/time "${date} ${time}"`);
  }
  if (h === 12) h = pm ? 12 : 0;
  else if (pm) h += 12;
  return `${y}-${p2(mo)}-${p2(day)}T${p2(h)}:${p2(mm)}`;
}

const isHeader = (chunk) => /<th\b/i.test(chunk) && REQUIRED.every((k) => cells(chunk).map(norm).includes(k));

// The text of the n-th <td> in a row's HTML, found without regexes over the whole row.
function nthCell(chunk, n) {
  let at = -1;
  for (let i = 0; i <= n; i++) {
    at = chunk.indexOf('<td', at + 1);
    if (at < 0) return '';
  }
  const start = chunk.indexOf('>', at) + 1;
  return text(chunk.slice(start, chunk.indexOf('</td>', start)));
}

/**
 * Cuts the schedule page into one small HTML snippet per division: { "U15 A2 - NBC": "<tr><th>…", … }.
 * Each snippet is the header row plus that division's rows, ready for parseSchedule().
 */
export function groupScheduleRows(html) {
  const chunks = html.split(/<tr\b/i);
  const header = chunks.find(isHeader);
  if (!header) throw new Error('Schedule table not found on page');
  const divCol = cells(header).map(norm).indexOf('division');
  const groups = {};
  for (const chunk of chunks) {
    if (chunk === header || !chunk.includes('<td')) continue;
    const end = chunk.indexOf('</tr>');
    const division = nthCell(chunk, divCol);
    if (division) (groups[division] ||= ['<tr' + header.slice(0, header.indexOf('</tr>') + 5)]).push('<tr' + (end >= 0 ? chunk.slice(0, end + 5) : chunk));
  }
  if (Object.keys(groups).length < 2) throw new Error('Schedule has fewer than 2 divisions; refusing to use');
  return Object.fromEntries(Object.entries(groups).map(([d, rows]) => [d, rows.join('')]));
}

// The JSON's names for the columns we use, under the headings the HTML tables have.
const JSON_COLUMNS = {
  Division: 'TSDiv',
  Date: 'TSDateOnly',
  Time: 'TSTime',
  Arena: 'TSArena',
  Home: 'TST1',
  Visitor: 'TST2',
  Comment: 'TSComment',
};
const escape = (value) => String(value ?? '').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Like groupScheduleRows(), from the JSON copy of a schedule table: [{ TSDiv, TSDateOnly, … }, …]. */
export function groupScheduleJson(rows) {
  const keys = Object.values(JSON_COLUMNS);
  if (!Array.isArray(rows) || !rows.length || !keys.every((k) => k in rows[0])) {
    throw new Error('Schedule data is empty or has different columns');
  }
  const header = `<tr>${Object.keys(JSON_COLUMNS).map((name) => `<th>${name}</th>`).join('')}</tr>`;
  const groups = {};
  for (const row of rows) {
    const division = String(row.TSDiv ?? '').trim();
    if (division) (groups[division] ||= [header]).push(`<tr>${keys.map((k) => `<td>${escape(row[k])}</td>`).join('')}</tr>`);
  }
  if (Object.keys(groups).length < 2) throw new Error('Schedule has fewer than 2 divisions; refusing to use');
  return Object.fromEntries(Object.entries(groups).map(([d, r]) => [d, r.join('')]));
}

/** The addresses a page loads its tables' JSON from, if any. Only ones on the page's own site are returned. */
export function scheduleDataUrls(html, pageUrl) {
  const found = [...html.matchAll(/"(https?:[^"\s]*ninja_tables_public_action[^"\s]*)"/g)].map((m) => JSON.parse(m[0]));
  return [...new Set(found)].filter((url) => new URL(url).origin === new URL(pageUrl).origin);
}

/** Reads a schedule page, wherever it keeps its table: { "U15 A2 - NBC": "<tr><th>…", … }. */
export async function readSchedulePage(url, fetchPage) {
  const html = await fetchPage(url);
  const dataUrls = scheduleDataUrls(html, url);
  // A table in the HTML wins: the first-half male page has one, plus the address of an unrelated empty table.
  if (!dataUrls.length || /<tr\b/i.test(html)) return groupScheduleRows(html);
  const rows = [];
  // A page can hold more than one table (the first-half female page has a second, empty one).
  for (const dataUrl of dataUrls) rows.push(...JSON.parse(await fetchPage(dataUrl)));
  return groupScheduleJson(rows);
}

/**
 * Returns one division's games, one entry per game, soonest first:
 * [{ home, visitor, arena, datetime, comment }]
 */
export function parseSchedule(html, division) {
  const chunks = html.split(/<tr\b/i);
  const headerChunk = chunks.find(isHeader);
  if (!headerChunk) throw new Error('Schedule table not found on page');
  const h = cells(headerChunk).map(norm);
  const col = Object.fromEntries([...REQUIRED, 'comment'].map((k) => [k, h.indexOf(k)]));

  const games = new Map();
  for (const chunk of chunks) {
    if (!chunk.includes(`>${division}<`)) continue; // cheap pre-filter; exact check below
    const row = cells(chunk);
    if (row[col.division] !== division) continue;
    const home = row[col.home];
    const visitor = row[col.visitor];
    // Rows without both teams are team availability blocks ("Unavail Start" / "Unavail End"), not games.
    if (!home || !visitor || /^unavail/i.test(row[col.arena])) continue;
    // A few placeholder rows have no time and the date "1899/12/30" (a blank date in the site's database).
    if (!row[col.time]) continue;
    const datetime = scheduleDateTime(row[col.date], row[col.time]);
    // Each game is listed once under each team; keep one.
    games.set(`${datetime}|${home}|${visitor}`, {
      home,
      visitor,
      arena: row[col.arena] || '',
      datetime,
      comment: (col.comment >= 0 && row[col.comment]) || '',
    });
  }
  if (!games.size) throw new Error(`No ${division} games found in schedule; refusing to use`);
  return [...games.values()].sort((a, b) => a.datetime.localeCompare(b.datetime));
}

/** The listed division a split-off group came from: "U15 A2 - Int" -> "U15 A2". Undefined if there isn't one. */
export const parentDivision = (name, listedNames) => listedNames.find((listed) => name.startsWith(`${listed} - `));

/**
 * Groups a new schedule splits off a division before they have a standings page. `splits` is { name: rows },
 * `own` the division's own games on the same page, `standingsTeams` its teams. A group's games can go with the
 * division (`shown`) only if every team is in the division's standings and none is also in another group or still
 * in the division's own schedule: the same name twice means two different teams, whose games would get mixed up.
 */
export function resolveSplits(splits, own, standingsTeams) {
  const teamsIn = (games) => [...new Set(games.flatMap((g) => [g.home, g.visitor]))].sort();
  const groups = Object.entries(splits).map(([name, html]) => {
    const games = parseSchedule(html, name);
    return { name, games, teams: teamsIn(games) };
  });
  const everywhere = [...teamsIn(own), ...groups.flatMap((g) => g.teams)];
  const once = (team) => everywhere.indexOf(team) === everywhere.lastIndexOf(team);
  return groups.map((g) => ({ ...g, shown: g.teams.every((t) => standingsTeams.includes(t) && once(t)) }));
}

const sameGame = (a, b) => a.datetime.slice(0, 10) === b.datetime.slice(0, 10) && a.home === b.home && a.visitor === b.visitor;

/**
 * Adds schedule games that aren't on the results page yet (matched by date, home and visitor) as unplayed games.
 * The results page stays the source of truth for any game it lists. Schedule-only games get an id starting
 * with "s-" so they can be recognised later.
 */
export function mergeSchedule(games, schedule) {
  const extra = schedule
    .filter((s) => !games.some((g) => sameGame(g, s)))
    .map((s) => ({
      id: `s-${s.datetime}-${norm(s.home)}-${norm(s.visitor)}`,
      game_no: null,
      home: s.home,
      home_score: null,
      visitor: s.visitor,
      visitor_score: null,
      arena: s.arena,
      datetime: s.datetime,
      played: false,
      ...(s.comment ? { comment: s.comment } : {}),
    }));
  return [...games, ...extra].sort((a, b) => a.datetime.localeCompare(b.datetime));
}

/** Schedule-only games from a previous refresh, in schedule shape, for reuse when the schedule page fails. */
export function scheduleFromGames(games) {
  return games
    .filter((g) => typeof g.id === 'string' && g.id.startsWith('s-'))
    .map(({ home, visitor, arena, datetime, comment = '' }) => ({ home, visitor, arena, datetime, comment }));
}
