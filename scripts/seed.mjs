// Rebuilds each site's seed data (sites/<site>/public/leagues.json and data/<id>.json) by running the
// Worker's refresh jobs here in Node against the live site. The seed is what a site serves until its Worker's
// first refresh, and what `npm run dev` shows. Every division is fetched once; each site gets the divisions
// its config lists.
//
//   npm run seed                 fetch every page (about 37, one per second)
//   npm run seed -- <folder>     also keep each downloaded page in <folder> and reuse it next time
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITES } from '../sites/index.js';
import { SCHEDULES } from '../worker/divisions.js';
import { DIRECTORY, refreshDirectory, refreshDivision, refreshSchedule } from '../worker/refresh.js';

const cache = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(url) {
  const cached = cache && join(cache, `${url.split('/').filter(Boolean).pop()}.html`);
  if (cached && existsSync(cached)) return readFileSync(cached, 'utf8');
  await sleep(1000); // be polite
  const res = await fetch(url, { headers: { 'User-Agent': 'wpghockey-standings seed script (parent-run mirror)' } });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  const html = await res.text();
  if (cached) writeFileSync(cached, html);
  return html;
}

const memory = new Map();
const store = { get: async (key) => memory.get(key) ?? null, put: async (key, value) => void memory.set(key, value) };
if (cache) mkdirSync(cache, { recursive: true });

const deps = { store, fetchPage };
console.log(DIRECTORY, JSON.stringify(await refreshDirectory(deps)));
for (const { id } of SCHEDULES) console.log(JSON.stringify(await refreshSchedule(id, deps)));
const index = JSON.parse(memory.get('index'));
let failed = 0;
for (const { id } of index.leagues) {
  try {
    const r = await refreshDivision(id, deps);
    console.log(id, `${r.teams} teams, ${r.games} games (${r.unplayed} unplayed)`, r.warnings.length ? r.warnings : '');
  } catch (e) {
    failed++;
    console.error(id, 'FAILED:', e.message);
  }
}

const pretty = (value) => JSON.stringify(JSON.parse(value), null, 1) + '\n';
for (const name of SITES) {
  const site = (await import(`../sites/${name}/config.js`)).default;
  const root = new URL(`../sites/${name}/public/`, import.meta.url).pathname;
  const leagues = index.leagues.filter((l) => !site.leagues || site.leagues.includes(l.id));
  rmSync(join(root, 'data'), { recursive: true, force: true });
  mkdirSync(join(root, 'data'));
  writeFileSync(join(root, 'leagues.json'), pretty(JSON.stringify({ ...index, leagues })));
  for (const { id } of leagues) {
    if (memory.has(`div:${id}`)) writeFileSync(join(root, 'data', `${id}.json`), pretty(memory.get(`div:${id}`)));
  }
  console.log(`${name}: ${leagues.length} divisions`);
}
if (failed) process.exitCode = 1;
