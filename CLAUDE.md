# Winnipeg hockey standings (wpghockey.ca)

Unofficial, mobile-first mirror of Hockey Winnipeg's standings and game results, plus upcoming games from
https://www.hockeywinnipeg.ca/a-male-team-schedules, at **https://wpghockey.ca**: every A division (29: 18 male,
11 female), no club branding. Worker `wpghockey-standings`, config `wrangler.toml`. React 19 + Vite, served by a
Cloudflare Worker that scrapes the source into Workers KV.

**One site only** (user, Dec 8, 2026). The separate Winterhawks site (winterhawks.wpghockey.ca, Worker
`winterhawks-u15-a2-nbc`, U15 A2 NBC only) was retired. The old addresses forward with **Cloudflare Redirect
Rules the user set up by hand in the dashboard, not Worker code** (user: "use redirect/page rules in cloudflare
rather than app logic"): wpghockey.chrispappas.dev -> wpghockey.ca keeping the path (301); winterhawks.chrispappas.dev
(301) and winterhawks.wpghockey.ca (302) -> `/u15-a2-nbc/winterhawks-white`; any other `*.wpghockey.ca`
(wildcard DNS record) -> `wpghockey.ca/` (301; user, Dec 8, 2026: bots hit names like app.wpghockey.ca). Steps are
in the README ("Old addresses and other subdomains"). Don't add host checks to the Worker, and don't put those names back in `wrangler.toml`.

The site-config setup is kept so a second site could come back: `sites/wpghockey/config.js` (title, logo,
divisions, defaults, `ourTeam`, `crossLink`, `home`), imported in the app as `@site`, and `sites/wpghockey/public/`
(logo, icons, manifest, seed data). The site is the Vite mode (`vite --mode wpghockey`, listed in `sites/index.js`);
builds go to `dist/wpghockey/`. `LEAGUES` in `wrangler.toml` can limit the Worker's divisions (unset = all). The
app still supports one-division sites (no picker, `/<team>` addresses) and `ourTeam`/`crossLink`, though
wpghockey uses none of them. Put any differences in site configs, not in `if (site === …)` code.

`README.md` has the file tree, commands, deploy and refresh-check steps.

## The user

A parent of a Winterhawks White player, not a full-time developer. **Use Canadian spelling and terminology**
everywhere (favourite, colour, centre), in site text, code, comments and PRs (user, Dec 7, 2026). Give step-by-step instructions, keep tooling
light, and favour maintainable code. The user deploys from their own Cloudflare account; pushes to `main` deploy the site
(`npm run deploy`).

## Decisions (keep them)

- **Light mode only**, permanently (`color-scheme: light`, no dark styles).
- **Navy header** with a red stripe under it. The header logo is a black puck at an angle with a red
  Canadian-flag maple leaf and white "WPG HKY" lying flat on its top face (`sites/wpghockey/public/logo.svg`; the
  user drew it in Inkscape, Dec 8, 2026; source with its perspective effects in `sites/wpghockey/logo-inkscape.svg`,
  outside `public/` so it isn't served). The puck's edge has diamond knurling like a real puck (user, Dec 9,
  2026): the `id="knurling"` group in both files, drawn by `node scripts/make-knurling.mjs` (100 grooves each
  way; settings at the top of the script), which replaces that group in place. Its icons are made by `npm run icons` (`scripts/make-icons.mjs`;
  user, Dec 9, 2026): the manifest's "any" icons are the puck on transparent; its "maskable" icons are the puck
  on navy filling the square (Android crops them to a circle, so no white circle around a shrunk icon); the
  Apple touch icon and tab icon are the puck on navy. The 32px tab icon leaves out the leaf and lays the logo's
  "WPG HKY" over the puck, 94% of the icon's width with a black outline (user, Dec 9, 2026; picked from four
  tries: smaller letters inside the puck were too soft, full-width ones hid the puck). The installed app is named "WPG HKY" (manifest
  `name`/`short_name`, and the config's `appName` for iPhones' `apple-mobile-web-app-title`). Its manifest `description` equals the config's `share.description`, and four phone screenshots
  (`public/screenshots/`, retaken from the live site by `npm run screenshots`, `scripts/make-screenshots.mjs`) make
  Android show the larger install panel with that description. The site config's `logo` gives `src`, `alt`, `width`, `height`. The user rejected hand-drawn
  hockey nets, a rink, a Winnipeg outline and a Perimeter Highway map as logos; don't offer them again.
  Brand colours: red `#DF262A`, navy `#295882`, black `#201E1F`, white.
- **Ice background** (user, Dec 7, 2026): a faint skated-ice tile (`src/assets/ice.svg`, made by
  `scripts/make-ice.mjs`; cloudy patches plus skate marks in every direction), fixed behind the page, strength
  `--ice-opacity` in `theme.css`. A faded rink drawing behind it was tried and rejected.
- **Font: Roboto** from Google Fonts (linked in `index.html`, `--font` in `theme.css`; user, Dec 8, 2026). One
  font for everything. Special Gothic (with Special Gothic Condensed One for standings numbers) was tried and
  rejected.
- **CSS in separate files.** `src/styles/theme.css` holds every colour and size as a variable; `app.css` only
  uses those. `--radius-control` (12px) for picker and tab bar, `--radius` (14px) for cards, lists, table.
- **Refresh every hour from 7am to 1am Winnipeg time** (`0 0-6,12-23 * * *` UTC, 19 runs a day; user, Dec 8,
  2026; it was every 3 hours), nothing overnight; the Worker sends an honest User-Agent. The cron must never run
  more often than hourly (user, Dec 2026); ask before changing it. **KV free plan: 1,000 writes/day for the
  whole account.** A cycle writes `index`, plus `div:<id>` only for divisions whose
  data changed (times aside) or whose saved copy is `RESAVE_AFTER_HOURS` (6) old, so `updated` keeps the 24 h stale
  banner away (user, Dec 19, 2026; ~19 + ~120 + changes a day, was ~570);
  `schedule:<id>:<page>` is written only when its rows change, and `checked:<page>` (4 a cycle, ~76/day) is the
  last good read of each schedule page (that's what the 24 h schedule warning uses). Jobs never rewrite each other's keys: KV reads can be a minute old. Don't add per-cycle writes without
  redoing this sum. Doing all ~31 pages in one invocation would exceed the Workers free-plan 10 ms CPU limit, so the
  work goes through a **Cloudflare Queue** (`JOBS` binding; free plan allows 10,000 operations/day, we use ~1,900):
  the cron queues the "directory" job (both division lists); when it finishes it queues one job per schedule page
  (`schedule:male-1` etc.), then one per division, 10 s apart (`cycleMessages`). The consumer takes one message per invocation, one at a
  time, no retries. The schedule also appears in `CYCLE_HOURS`, the footer and home page text, the User-Agent, the
  README and the `/__scheduled` example below: keep them in step.
- **The header says "Checked", not "Updated"** (user, Dec 22, 2026): the last hourly refresh (`updated` in
  `/leagues.json`), because an unchanged division's own `updated` can be 6 h old. `lastChecked` in `games.js` shows
  the division's own time if that's newer, or if it's stale (to match the banner). If one results page fails, its
  "Checked" time still moves until then.
- **Data is cached until each refresh is done** (Dec 8, 2026). `/leagues.json` and `/data/*.json` get
  `max-age` = seconds until :10 past the next hour (`secondsUntilCycleDone`, `CYCLE_DONE_MINUTE` in
  `worker/refresh.js`; a cycle takes ~6 min) and an ETag. The Worker checks `caches.default` before KV (no KV read
  on a hit; it does nothing on workers.dev) and resets `max-age` on every response so a cached copy never outlives
  :10. The client fetches without `cache: 'no-cache'` so the browser cache counts. Paths in `run_worker_first`
  always run the Worker (Cloudflare's CDN cache sits behind it), so only the browser cache cuts invocations. A
  successful single-job `/refresh` deletes that job's files from `caches.default` (`forgetCached`), which only
  reaches the data centre that served the request; a global purge would need an API token secret (not set up).
- **Built files are cached for a year** (user, Dec 26, 2026): `cacheHeaders` in `vite.config.js` writes a `_headers`
  file marking each built `/assets/` file `immutable` (safe: the name has a hash of the contents). Don't shorten it to
  `/assets/*`: missing files get index.html, so a browser caught mid-deploy would keep that page as its script for a year.
- **Keep last good data.** The parser throws on anything unexpected; the Worker writes KV only after a
  successful parse. KV keys: `index` (division list, served as `/leagues.json`), `div:<id>` (served as
  `/data/<id>.json`; `/data.json` still serves `u15-a2-nbc` for old clients), `schedule:<id>:<page>` (that division's raw
  rows from one schedule page). Before the first refresh the Worker falls back to the seed files (`sites/wpghockey/public/`). The client shows a stale banner after 24 h (`STALE_AFTER_HOURS`) instead of the Worker
  serving errors.
- **Alerts when refreshes fail** (user, Dec 22, 2026; wanted Cloudflare's own alerting, not a GitHub Actions check):
  two Cloudflare Monitors (beta; set up in the account, settings in the README) query the Worker's logs and email the
  user: any `stale:` error, or no `refresh ok`, in 7 hours. Keep those log words, `[observability.logs]` and the
  monitors in step, and the 7 h window over the overnight pause. `findStale` logs `stale:` only when a page hasn't
  been read OK for `STALE_ALERT_HOURS` (12), since brief failures are common (9 in the week before) and recover by
  themselves. It adds no KV writes (`index.lists_checked` goes in the existing write).
- **Trust the site's standings order** instead of re-sorting (it is consistent with points, then fewest goals
  against, not goal difference).
- **Manitoba is permanently UTC-5, no daylight saving** (user, Dec 2026). Use the fixed `UTC_OFFSET_HOURS` in
  `src/lib/constants.js`, not `Intl`/`America/Winnipeg`: older tz data still has a UTC-6 winter. Functions
  in `src/lib/` take `now` as an argument so they stay testable.
- **Home page at `/`** (`home: true` in the config; user, Dec 7, 2026): a taller header with a bigger logo and title and the config's `tagline` under the title ("Every Hockey Winnipeg A division: standings, scores, upcoming games", also on `share.png`; user, Dec 10, 2026; `Header` `large`, `--header-large-*` in `theme.css`). `src/components/Home.jsx`
  describes the site, the data source, the user and how it was built with Claude, and links every division
  (grouped by age). It starts straight at "Pick a division"; the division panel's top row, "Last viewed", is a
  button to the remembered division (its label column sizes itself, separate from the U9/U11 column; user, Dec 10, 2026); the intro blurb card above it was removed Dec 10, 2026 (user). The "New Address" strip above the
  header and the home page section about it were removed Dec 10, 2026 (user). At 900px and wider it has two columns (user, Dec 15, 2026; `--home-width`, `--home-side-width` in `theme.css`): the division panel, "What this is", "Where the data comes from" and "How it was built" on the left; a narrower right column with a card linking the user's game Pinger (https://pingerhockey.app; the old pinger.wpghockey.ca redirects there) and then "About me". Narrower screens get one column in this order (user, Dec 15, 2026): divisions, Pinger, "What this is", "Where the data comes from", "About me", "How it was built" (`order` in `app.css`). The same Pinger card (`PingerCard.jsx`) sits at the bottom of every team page above the footer, clip beside the text above 480px (user, Dec 15, 2026). The header title and a footer "About this site" link go home. The "About
  me" text is the user's own words (Dec 7, 2026): don't reword it.
- **The address is the selection** (`src/lib/route.js`, `useRoute`): `/<division id>/<team slug>`
  (`/u15-a2-nbc/winterhawks-white`); a one-division site would use just `/<team slug>` (no division picker). Division ids and team slugs use the same rule ("U15 A2 -
  NBC" -> `u15-a2-nbc`). Division (a site with a home page shows it at `/` instead): address, then `localStorage` `league`, then the site's `defaultLeague`,
  then the first in the list. Team (remembered per division, `team:<id>`): address, saved, the site's
  `defaultTeam`, then the first alphabetically. Matching is by slug, so case and punctuation don't matter. Whatever division and team end up on screen are saved
  (`league`, `team:<id>`), however they were reached, so `/<division>` alone opens the last team viewed there and
  the home page's division links include it (user, Dec 7, 2026).
  Picking adds a history entry (Back works); the app then corrects the address to the canonical form without
  one. Old `#team=` links are not supported (user). The Worker's assets use
  `not_found_handling = "single-page-application"` so any such path serves index.html. Pickers sit side by
  side, stacked at 480px and below.
- **Favourite teams** (user, Dec 7, 2026, for parents with kids on several teams): the maple leaf button ("Add fav",
  "Fav" once added) on the team summary card adds the division + team to `localStorage` `favourites` (`src/lib/favourites.js`, `useFavourites`).
  Favourites show as plain red text links with a maple leaf (no button styling; user) above the pickers (and at the top
  of the home page), in the order added; the one on screen is bold, not hidden. No division name on a
  one-division site. With none saved, team pages show a one-line hint pointing to the leaf button instead. The leaf replaced a star (user, Dec 7, 2026); it is the Canadian flag's, in `LeafIcon.jsx`.
- **Site-wide notice** (user, Dec 22, 2026): `notice` in the site config is a light blue strip under the header of
  every page (`NoticeBar.jsx`), two lines at most on a phone. It says the second-half schedule is out and links
  Hockey Winnipeg's male or female schedule page to match the division (both on the home page, together on
  their own line; user). It hides itself
  from `until` (Feb 1, 2027) on.
- **Install button** (user, Dec 20, 2026): a small square download icon with "INSTALL" under it, at the right
  of the header (`InstallButton.jsx`, `useInstall.js`). Chrome/Edge: shown only after `beforeinstallprompt`,
  opens the browser's install dialog. iPhone/iPad: a popover with the Share > Add to Home Screen steps. Hidden
  when running installed or in browsers that can't install. No service worker yet; add one if Android never
  offers install.
- **Share button** (user, Dec 8, 2026) beside the leaf on the team summary card (`ShareButton.jsx`): the browser's
  own share sheet (`navigator.share`, page title + address) for WhatsApp, Messages, Copy etc.; where that's missing
  (Firefox on a computer, Chrome on Linux) it copies the link and shows "Copied". No third-party package (user).
  Button labels never wrap, so the row's height doesn't jump between "Add fav" and "Fav" (user). "4th place" and
  "of 11 teams" each stay on one line; at 360px and below the place text moves under the record (user).
- **Link previews** (user, Dec 9, 2026): one site-wide card for Facebook, X, WhatsApp etc. `share` in the site
  config (url, title, description, image, imageAlt) becomes Open Graph tags plus `twitter:card` in `vite.config.js`
  (`shareTags`); `share.png` (1200×630: navy, puck, site name, red stripe, white band with the address on the left and "All U9 to U18 A Teams" on the right) is drawn by
  `npm run icons`. No `og:url`, so a shared team link keeps its own address. Per-team previews would need the
  Worker to rewrite the page head for page paths (offered as "level 2", not done).
- Divisions where teams have GP but no game has a score (U9 A1, U18 A2 - NBC, U9 female) don't publish scores:
  `scoresPublished()` hides "Waiting on score"/results and shows a note instead.
- A game with no score whose start time has passed shows under "Waiting on score", not "Upcoming".
- Team names go through `TeamName.jsx`, which swaps in short names (`SHORT_NAME_RULES`,
  "Winterhawks" -> "WH") at 480px and below via CSS. The team picker always shows full names.
- **League schedule page** (user, Dec 19, 2026) at `/<division>/schedule[/<team>]` (`SCHEDULE_SLUG`,
  `buildSchedulePath`, so no team may be slugged "schedule"; `LeagueSchedule.jsx`): division picker plus a team
  picker that filters games and always starts at "All Teams" (never stored; user), today's games on top, then Upcoming / Past tabs
  (20 at a time, `LEAGUE_GAMES_SHOWN`). Rows are `GameRow` without a `team`: "Visitor @ Home", score visitor–home.
  Every team name in game rows (schedule and team Games tab) is followed by its standings place in small grey
  text, "(4th)" (`places`; user, Dec 19, 2026).
  Team pages have a navy "League Schedule" button to the right of the Games / Standings tabs (`.tabs-row`).
- **Loading skeletons** (user, Dec 19, 2026; `Skeletons.jsx`): while a division loads, the team and schedule
  pages show pulsing placeholders shaped like their content so nothing shifts. The summary card skeleton reuses
  the real card's classes (labels kept, bars for values, no share/fav); game rows use `--skeleton-game-height`.
- Only the next upcoming game shows; the rest sit behind "Show N more" (`UPCOMING_SHOWN`).
- Upcoming games show the opponent's record (W-L-T, `formatRecord`) and streak on the right, plus GF/GA on a
  second line, which is hidden at 360px and below because it pushes opponent names onto two lines.
- Standings columns sort by tapping the heading (`src/lib/standings.js`). First tap shows the best teams first
  (most W/PTS/GF, fewest L/GA); ties keep the site's order; "#" is always the published place, and tapping it
  restores the site's order. The arrow sits under the label so it never widens a column.
- P% (points percentage) is calculated, not scraped: PTS / (2 × GP), shown hockey-style (".833").
- Footer says "Unofficial, parent-run site" and links to the source page; a second line credits `AUTHOR` "with Claude" and
  links `REPO_URL` (both in `constants.js`).
- Template-literal text in JSX (`{`${a} · ${b}`}`) in `GameRow`, `TeamSummary` and `Footer` is deliberate: it
  kept the React port pixel-identical to the earlier single-file version.

## Source page facts

### Division lists (`worker/divisions.js`)

- Male list: https://www.hockeywinnipeg.ca/direct-entry-standings-2 (the same "Standing List" table is on every
  male division page). Female list: https://www.hockeywinnipeg.ca/female-standings-list. Columns DDiv, League,
  Schedule Published Date, Link. Page slugs are old names ("a1-atom-east-standings" = U11 A1), so always use
  the list.

### Results pages (`worker/parse.js`)

The pages are WordPress; the tables are in the raw HTML (no JavaScript loading). Cloudflare Workers can fetch
them. The "captcha" text in the HTML is the theme's privacy settings, not a challenge.

- `worker/parse.js` finds tables **by header names**, not position. Standings use Team, GP, Wins, Loss, Ties,
  OTL, Points, GF, GA, Streak (the table has many more columns). The standings Division column gives the name.
- Game Results comes in two shapes: Home / **two columns both named "Score"** / Visitor, or
  GameTeam1 / Score1 / GameTeam2 / Score2 (GameTeam1 is home; checked against the schedule). The "Missing
  Scores" table (Home / Score1 / Visitor / Score2) matches neither. The "Standing List" table is ignored.
- `Time` has no AM/PM ("7:30"), so dates come from `GameDateTime` (`d/m/yyyy H:mm`, 24-hour). U11 A2's headings
  are mislabelled (no GameDateTime), so the parser falls back to the first column that looks like one.
  `datetime` is Winnipeg wall-clock time with no zone suffix.
- Some divisions have **no results table** (U9 female, U18 A2 - NBC): `has_results: false`, no games. The
  refresh refuses that if the division had played games before (a broken page shouldn't wipe results).
- Blank scores mean unplayed or unscored; `played` = both scores numeric.
- Points = 2 per win + 1 per tie (verified against every team). OTL has always been 0, so how overtime and
  shootout results are scored is unknown. The standings table shows OTL only once a team has a non-zero value.
- The results table also has a per-game OTL column, blank for every game so far (format unknown). The parser keeps
  any non-empty value as `otl` on that game; nothing displays it yet.

### Schedule pages (`worker/schedule.js`)

- Four pages (`SOURCES` in `worker/divisions.js`; since Dec 2026): male and female, first half (Oct 30 to Dec 23,
  `a-male-team-schedules`, `a-female-team-schedules`) and second half (Jan 2 to Feb 22,
  `a-male-hockey-2nd-half-schedule`, `a-female-hockey-2nd-half-schedule`). No game is on both halves. All are kept:
  divisions with no results table get their past games from the first half too.
- The female pages have no table in the HTML, only the address of a JSON copy (Ninja Tables admin-ajax, with a
  nonce in it), so that job makes two requests. Columns TSDiv, TSDateOnly, TSTime, TSArena, TST1 (home), TST2
  (visitor). Checked against all 406 female results games: home/visitor agree on every one, time and arena on 405.
- The second half splits and moves teams before the standings do. "U15 A2 - Int" (6 teams from U15 A2, probably
  "Interlake"; they play only each other) and "U11 Female A1 - A" / "- B" have no standings page as of Dec 22,
  2026. Until they're in the division lists, such a group's rows are kept with the division it came from
  (`splits`, `resolveSplits`), and its games show there only if every team is in that division's standings and no
  team name is in two groups (Polar Bears Blue and Red are in both A and B, as different teams, so those stay
  hidden). `SplitNote.jsx` puts a "Schedule change" note on the affected teams' pages and the league schedule,
  pointing to Hockey Winnipeg for authoritative information (user, Dec 22, 2026). All of this stops by itself once
  the group is listed. Not done: forwarding saved links and favourites (`/u15-a2/gimli`) if the teams then leave
  U15 A2.
- Teams moved between existing divisions (user, Dec 22, 2026: note it in both the old and new one):
  `worker/moves.js` compares each division's standings with the newest schedule page, and `MoveNote.jsx` shows a
  "Team change" note on every page of both divisions until the standings catch up. As of Dec 22: Stonewall (U13 A2
  to A3), Seals (U15 A1 - NBC to A2 - NBC), Regents (U18 A2 to A1), Springfield (U11 Female A3 to A2), and Polar
  Bears Blue and Red (U11 Female A2 to A1 - A or B). No note if it's unclear where a team went.
- Male: Ninja Tables pages (~1 MB each) that render **every division's** schedule into one table in the raw HTML. The
  "Select Division" dropdown and CSV button only filter/export in the browser; there's nothing to call.
- Parsing all ~3,400 rows costs ~20 ms of CPU, over the free-plan limit. The schedule job only cuts the page
  into raw rows per division with string searches (`groupScheduleRows`, ~1.5 ms) and stores them as
  `schedule:<id>:<page>`; each division's job parses its own rows (~1 ms).
- Match the exact division name: `U15 A2` and `U15 A2 - NBC` are different divisions (each has a
  "Winterhawks White").
- A few placeholder rows have date "1899/12/30" and no time; skipped.
- Each game is listed twice (once per team); deduplicated on time + home + visitor.
- Rows with an empty Visitor and Arena "Unavail Start"/"Unavail End" are team availability blocks, not games.
- `Time` has no AM/PM unless morning: "7:30" = 7:30 PM, "9:25AM" = 9:25 AM, "12:50" = 12:50 PM. Verified
  against all 36 games that are also on the results page.
- Comment column occasionally says things like "Rink Change"; kept as `comment` on schedule-only games, not shown.

### Merging

- The results page is the source of truth for any game it lists (matched on date + home + visitor; the schedule
  agreed on time and arena for all 36). Schedule games it lacks are added unplayed, with ids starting `s-` and
  `game_no: null`.
- If a schedule page fails, its last stored `schedule:<id>:<page>` rows stay and keep being used (a warning appears
  once they're over 24 h old); standings and scores still update. If a results page fails, nothing is written
  for that division.

## Tests

`npm test` covers the `src/lib/` helpers, the parsers, the merge and the refresh jobs (with an in-memory store),
using saved copies of the real pages (Dec 6, 2026): `test/live-page.html` (U15 A2 NBC results page, scripts and
styles stripped), `test/schedule-page.html` (schedule table only, our division plus a few look-alike rows) and
`test/pages/` (tables only: the two division lists and the page variants). If a site changes shape, save a fresh
copy, then fix the parser and its test together.

`test/u15-a2-nbc-data.json` is the test reference: its numeric-id games equal the parsed `live-page.html`, its
`s-` games are the merged schedule, and the lib tests assert on its contents. `test/sites.test.mjs` checks the
site config against its seed data and `wrangler.toml`.

`sites/wpghockey/public/leagues.json` and `data/*.json` are the seed (served until the first KV refresh,
and by `npm run dev`). `npm run seed` rebuilds it from the live site (~37 fetches,
1 s apart); `npm run seed -- <dir>` caches pages in `<dir>`. The lib tests read the wpghockey seed.

To exercise the Worker locally: `npm run build`, then the `worker` entry (port 8787) in `.claude/launch.json`
(`npx wrangler dev --local --test-scheduled --var REFRESH_KEY:testkey`);
hit `/refresh?key=testkey&league=<id|directory|schedule:male-2>` (runs that job now) or `league=all` /
`/__scheduled?cron=0+12+*+*+*` (queues a full cycle; watch the dev server log).

## Open items

- React version deployed Dec 6, 2026 (replaced the single-file version; existing KV data carried over).
- Retiring the Winterhawks site (Dec 8, 2026): the user deletes the `winterhawks-u15-a2-nbc` Worker (and
  optionally its queue and KV namespace `bdccb2d4…`), adds proxied placeholder DNS records and the Redirect
  Rules (README, "Old addresses and other subdomains"). Its logo files were removed with `sites/winterhawks/` (in git history).
- GitHub: https://github.com/chrispappas/wpghockey-standings (public). Pushes to `main` test and deploy via
  `.github/workflows/deploy.yml`; pull requests test, then get a Cloudflare **Preview** of the site
  (`wrangler preview --name pr-<n>`, open beta, Wrangler 4.135+), linked in a bot comment and deleted on close
  (set up Dec 7, 2026). Previews don't inherit bindings/vars: `wrangler.toml`'s `[previews]` block repeats
  `DATA` (the production KV, read only) and would need any `LEAGUES`. No cron, queue consumer or `REFRESH_KEY` in previews, so
  they never write KV; keep it that way. Account workers.dev subdomain: `nexventures`.

## Backlog (none started)

- Season rollover guard: a new season shrinks the games list, and any valid parse replaces the data.
- Overtime/shootout handling if non-zero OTL appears.
- Extras: "next game" highlight, show schedule `comment` (e.g. "Rink Change") as a tag, playoffs view; optional ESLint/Prettier, TypeScript,
  component tests.
