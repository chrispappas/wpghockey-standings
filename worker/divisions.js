// The list of divisions ("leagues" in the app). Hockey Winnipeg publishes two lists, each a table with
// DDiv / League / Schedule Published Date / Link columns: one for male divisions (also shown on every male
// division page) and one for female divisions. Each group's schedule is on two pages, one per half season.
import { extractTables, norm } from './parse.js';

const SITE = 'https://www.hockeywinnipeg.ca/';

export const SOURCES = [
  {
    group: 'Male',
    list: `${SITE}direct-entry-standings-2`,
    schedules: [
      { id: 'male-1', url: `${SITE}a-male-team-schedules` },
      { id: 'male-2', url: `${SITE}a-male-hockey-2nd-half-schedule` },
    ],
  },
  {
    group: 'Female',
    list: `${SITE}female-standings-list`,
    schedules: [
      { id: 'female-1', url: `${SITE}a-female-team-schedules` },
      { id: 'female-2', url: `${SITE}a-female-hockey-2nd-half-schedule` },
    ],
  },
];

/** Every schedule page: [{ id, url, group }]. */
export const SCHEDULES = SOURCES.flatMap((s) => s.schedules.map((page) => ({ ...page, group: s.group })));

/** "U15 A2 - NBC" -> "u15-a2-nbc". Used in links (#league=u15-a2-nbc), file names and storage keys. */
export function divisionId(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** [{ id, name, group, url }] from a standings-list page. Throws if the list is missing or tiny. */
export function parseDivisionList(html, group) {
  const table = extractTables(html).find((t) => {
    const h = t[0].map(norm);
    return h.includes('ddiv') && h.includes('link');
  });
  if (!table) throw new Error(`${group} division list not found on page`);
  const h = table[0].map(norm);
  const name = h.indexOf('ddiv');
  const link = h.indexOf('link');
  const out = [];
  for (const row of table.slice(1)) {
    const url = row[link];
    if (!row[name] || !url?.startsWith(SITE)) continue;
    out.push({ id: divisionId(row[name]), name: row[name], group, url });
  }
  if (out.length < 2) throw new Error(`Only ${out.length} ${group} divisions listed; refusing to use`);
  return out;
}

const age = (name) => Number(/U(\d+)/i.exec(name)?.[1] ?? 99);
const isFemale = (league) => (league.group === 'Female' ? 1 : 0);

/** Youngest first; within an age, male before female, then by name ("U15 A1" before "U15 A1 - NBC"). */
export function sortLeagues(leagues) {
  return [...leagues].sort(
    (a, b) => age(a.name) - age(b.name) || isFemale(a) - isFemale(b) || a.name.localeCompare(b.name),
  );
}
