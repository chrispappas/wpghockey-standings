# Winnipeg hockey standings (wpghockey.ca)

Simple, phone-friendly views of Hockey Winnipeg standings and game results at **https://wpghockey.ca**: every A
division (U9 to U18, male and female), with a division picker. Its home page (`/`) explains the site, where the
data comes from and how it was built, and links to every division.

The old addresses forward here with Cloudflare Redirect Rules (see [Old addresses and other subdomains](#old-addresses-and-other-subdomains)). There used
to be a separate Winterhawks site (winterhawks.wpghockey.ca, U15 A2 NBC only); it was retired in Dec 2026 and
now forwards to `wpghockey.ca/u15-a2-nbc/winterhawks-white`.

Built with React + Vite, hosted on Cloudflare. Unofficial and parent-run.

## What's on the site

- **Team summary:** record, place ("4th place of 11 teams"), points, GP, GF, GA, last 5 results and streak.
- **Games tab:**
  - **Upcoming:** the next game, with the rest behind "Show N more". Each game shows the opponent's record,
    streak and GF/GA; GF/GA is hidden on very narrow phones.
  - **Waiting on score:** games that have started but have no score posted yet.
  - **Results:** win/loss/tie badges with scores.
- **Standings tab:** the full table in Hockey Winnipeg's order, plus a calculated points percentage (P%).
  - Tap a column heading to sort by it; tap # to go back to the published order.
  - OTL appears only once some team has an overtime loss.
  - Tap a team to see its games.
- On phones "Winterhawks" is shortened to "WH".
- Every team has its own address to bookmark or share, like `wpghockey.ca/u15-a2-nbc/winterhawks-white`. Back and Forward step through what you picked.
- **Favourite teams** (for families with kids on more than one team): tap the maple leaf ("Add fav") on the
  team summary to keep a quick link to that team. Favourites appear as red links with a leaf above the pickers,
  and at the top of the home page, in the order you added them; the team on screen is bold. Tap the
  leaf again ("Fav") to remove it. With no favourites yet, team pages show a one-line hint instead.
- **Picks up where you left off:** the phone remembers the last division you viewed, and the last team in each
  division, however you got there. The home page offers "Back to <division>", and its division
  links (and an address with just the division, like `wpghockey.ca/u15-a2-nbc`) open the last team you viewed
  there.
- Favourites and last-viewed teams are kept only on that phone or browser (nothing is sent anywhere), so they
  don't follow you to another device (or from an old address to the new one).
- Divisions where Hockey Winnipeg posts standings but no scores say so instead of listing unscored games.

## Project layout

```
index.html                 Page shell (title, icons). Vite builds the app into it and adds the link-preview tags.
sites/                     Site settings (just wpghockey now; the setup allows more than one):
  wpghockey/config.js        title, logo, divisions shown, default team, footer link, home page on/off, link preview
  wpghockey/public/          logo, icons, link-preview image, manifest, seed data (copied into the build)
  wpghockey/logo-inkscape.svg  the logo's Inkscape source (editable perspective effects); not served
src/                       The app:
  main.jsx                 Starts React and loads the two stylesheets.
  App.jsx                  Header + loading/error states + footer.
  styles/
    theme.css              ALL colours and sizes (change the look here).
    app.css                Layout and component styles (uses the names from theme.css).
  components/              Small pieces of the page, one job each:
    Dashboard.jsx            picks the team, holds the Games/Standings tab
    Header.jsx  Footer.jsx  StaleBanner.jsx
    Home.jsx                 the home page at / (edit its text here)
    SocialLinks.jsx          the contact links on the home page
    FavouriteLinks.jsx       favourite-team links above the pickers (or the hint when there are none)
    LeafIcon.jsx             the maple leaf that marks favourites
    NavLink.jsx              link that switches pages without reloading
    LeaguePicker.jsx  TeamPicker.jsx  TeamSummary.jsx  Tabs.jsx
    GamesView.jsx  GameList.jsx  GameRow.jsx
    StandingsTable.jsx
    TeamName.jsx             team name with optional logo and phone short name
  hooks/
    useJson.js             Loads /leagues.json and the chosen division's /data/<id>.json.
    useRoute.js            Reads and changes the address, including Back/Forward.
    storage.js             Remembers the last division and team on this device.
    useFavourites.js       The favourite teams list, saved on this device.
  lib/                     Plain functions with tests (no React):
    constants.js           Short names, UTC-5 offset, stale-data limit, data addresses.
    leagues.js             Which division to show, grouping by age for the picker.
    route.js               Addresses (/u15-a2-nbc/winterhawks-white) <-> division and team.
    format.js              Dates and times.
    games.js               Splits games into upcoming / waiting / results; win/loss from a team's view.
    standings.js           Column sorting, P%, record text ("5-0-0").
    teams.js               Team list, short names, which team to show first.
    favourites.js          Adding, removing and reading favourite teams.
  assets/ice.svg           The ice background tile (made by scripts/make-ice.mjs).
scripts/seed.mjs           Rebuilds the seed data from the live site (npm run seed).
scripts/make-ice.mjs       Redraws the ice background, src/assets/ice.svg (node scripts/make-ice.mjs).
scripts/make-knurling.mjs  Draws the diamond knurling on the puck's edge in both logo files (node scripts/make-knurling.mjs, then npm run icons).
scripts/make-icons.mjs     Rebuilds the tab and home-screen icons and the link-preview image (share.png) from logo.svg (npm run icons).
scripts/make-screenshots.mjs  Retakes the phone screenshots shown in Android's install panel from the live site, using Google Chrome (npm run screenshots).
worker/                    The Cloudflare Worker:
  index.js                 Starts a refresh every hour (7am to 1am), runs queued jobs, serves the data.
  refresh.js               The refresh jobs (the division lists, each schedule page, each division).
  divisions.js             Reads Hockey Winnipeg's lists of divisions.
  moves.js                 Finds teams the new schedule moved to another division.
  parse.js                 Reads a division's standings/results page into JSON.
  schedule.js              Reads the schedule pages and adds upcoming games.
test/                      Tests for the helpers, parsers, merge, refresh jobs and site configs.
wrangler.toml              Cloudflare config (domain, cron, queue, KV).
```

Common edits:

- **Colours, corner roundness, page width:** `src/styles/theme.css`
- **Home page text (about, data source, how it was built):** `src/components/Home.jsx`
- **Site title, logo, divisions, default team, footer link, home page on/off:** `sites/wpghockey/config.js` (if you
  limit the divisions, set `LEAGUES` in `wrangler.toml` to match; the tests check)
- **Link preview (the card shown when the site is shared on Facebook, X, WhatsApp, Messages):** `share` in
  `sites/wpghockey/config.js`; after changing its text, run `npm run icons` to redraw `share.png`. Every page shares
  the same card (preview robots don't run the app). To check it after deploying, paste `https://wpghockey.ca` into
  Facebook's Sharing Debugger (https://developers.facebook.com/tools/debug/) and press **Scrape Again**; Facebook
  keeps old previews until you do. X has no checker: paste the link into a new post and look before posting.
- **Short names for phones ("WH"), how many upcoming games show, "stale data" warning time:**
  `src/lib/constants.js`

## How the data stays fresh

- Every hour from 7am to 1am Winnipeg time (`0 0-6,12-23 * * *`, in UTC) the Worker's cron starts a refresh; nothing runs overnight. The work is split into small jobs
  that go through a Cloudflare Queue, one at a time, so each stays inside the free plan's CPU limit:
  - first, the two division lists
  - then the four schedule pages (upcoming games): male and female, first and second half of the season. Their
    addresses are in `SOURCES` in `worker/divisions.js`; change them there each season if they move
  - then one job per division, 10 seconds apart, each reading that division's standings/results page
    (`worker/parse.js`). A full refresh takes about 6 minutes.

  Results go into Workers KV and are served as `/leagues.json` and `/data/<division>.json`.
- Since the data only changes during a refresh, browsers and Cloudflare's cache keep those files until **10
  minutes past the next hour**, when that hour's refresh is done (`CYCLE_DONE_MINUTE` in `worker/refresh.js`).
  Visitors then reach the Worker much less often, and most requests that do reach it skip the KV read. A manual
  `/refresh` (below) clears the cached copy in the Cloudflare data centre that handled it (usually the one
  Winnipeg visitors use too); elsewhere, and in browsers that already loaded it, new data appears at 10 past the
  next hour.
- Browsers keep the app's built files (`/assets/`) for a year; their names change whenever their contents do. The
  build writes this rule (`cacheHeaders` in `vite.config.js`). Everything else is re-checked on each visit.
- If a division's page changes shape or can't be fetched, the parser throws and that division's **previous good
  data is kept**. If only a schedule page fails, scores still update and the previous upcoming games are kept.
  The site shows a warning banner if the data is more than 24 hours old.
- When a new schedule splits a division ("U15 A2 - Int") before there's a standings page for the new group, its
  games show under the old division, with a "Schedule change" note, until Hockey Winnipeg lists it. If team names
  clash between groups, only the note shows. The schedule job's log line names such groups (`Scheduled but not in the division lists`).
- `sites/wpghockey/public/leagues.json` and `data/` are seed data (Dec 6, 2026), used until the refreshes run.

## Run it on your computer

You need Node 20.19+ (or 22.12+).

```bash
npm install
npm run dev                # the site with live reload (seed data)
npm test                   # all the tests
npm run build              # builds the site into dist/wpghockey/
```

## Deploy

Code lives at https://github.com/chrispappas/wpghockey-standings.

**Pushing to `main` deploys the site.** GitHub Actions (`.github/workflows/deploy.yml`) runs the tests and
build on every pull request and on `main`, and when `main` passes it runs `npm run deploy`. Watch runs in the repo's Actions tab. It needs two repository
secrets (Settings > Secrets and variables > Actions):

- `CLOUDFLARE_ACCOUNT_ID`: shown by `npx wrangler whoami`.
- `CLOUDFLARE_API_TOKEN`: create at https://dash.cloudflare.com/profile/api-tokens with the
  **Edit Cloudflare Workers** template (limit it to your account and zone).

### Previews of pull requests

Every pull request (from this repo, not forks) also gets a preview of the site, so you can try a change on
your phone before merging. A comment on the PR links it, and it updates on every push:
`https://pr-<number>-wpghockey-standings.nexventures.workers.dev`

Previews show the live data but never refresh it (no cron, no queue, no `/refresh`), and search engines are
told not to index them. They're deleted when the PR is merged or closed. The settings are the `[previews]`
block at the bottom of `wrangler.toml`. To make one by hand from your computer:
`npm run build && npx wrangler preview --name my-test` (delete it with
`npx wrangler preview delete --name my-test`).

To deploy by hand from your computer instead:

```bash
npx wrangler login              # once per computer
npm run deploy
```

### One-time setup

The Worker needs a queue (already created). Run once:

```bash
npx wrangler queues create wpghockey-standings-jobs
```

The address wpghockey.ca is created on deploy; wpghockey.ca must be a site in the Cloudflare account first.

To try the Worker locally first (serves the built site and the data through the Worker, using local storage):

```bash
npm run build
npx wrangler dev
```

### Starting over on a new Cloudflare account

```bash
npx wrangler login
npx wrangler kv namespace create wpghockey-standings
```

Copy the `id` that last command prints into `wrangler.toml` (`[[kv_namespaces]]` and `[[previews.kv_namespaces]]`),
change or remove the `routes` custom domain, create the queue (above), then `npm run deploy`.

## Check the refresh

Set a key once (pick any long random string, e.g. from `openssl rand -hex 24`):

```bash
npx wrangler secret put REFRESH_KEY
```

Then open `https://wpghockey.ca/refresh?key=<that string>&league=u15-a2-nbc`. You should see
`{"ok":true,"job":"u15-a2-nbc","teams":11,"games":55,"unplayed":21,...}` (counts change through the season).
`league=directory` checks the division lists instead, `league=schedule:male-2` (or `male-1`, `female-1`,
`female-2`) a schedule page, and `league=all` starts a full refresh
in the background (the same as the hourly one). Any division id works, e.g. `league=u11-a1`. If you see `ok:false`, the error says
what the parser didn't like (for example, a table it couldn't find or a bot-block response).
When it works, the reply lists `cache_cleared`: those files were dropped from the nearby Cloudflare cache, so the
new data shows right away for you and nearby visitors (a browser that already had the page keeps its copy until 10
past the next hour; reload with Shift held to skip that).
To watch scheduled runs: `npx wrangler tail`. Without `REFRESH_KEY` set, `/refresh` does not exist.

The parsers are tested against saved copies of the real pages (`test/live-page.html` and
`test/schedule-page.html`). If a site changes and refreshes start failing (`/refresh` shows the error, and a
schedule problem shows up in `warnings`), save a new copy and update the tests.

## Alerts when refreshes fail

Two Cloudflare **monitors** watch the Worker's logs and email you. They live in the Cloudflare account, not in this
repo: dashboard > Observability > Alerts > Monitors.

| Monitor | Emails when | Usual cause |
|---|---|---|
| wpghockey: data is stale | the Worker logged a `stale:` error in the last 7 hours | one or more pages have failed for over 12 hours |
| wpghockey: refreshes stopped | there was no `refresh ok` in the last 7 hours | the cron or queue stopped, or the Worker is crashing |

Each repeats once a day until it's fixed. Single failures are normal (Hockey Winnipeg's server has bad moments) and
don't send anything: the Worker only logs `stale:` once the saved copy is 12 hours old (`STALE_ALERT_HOURS` in
`worker/refresh.js`), which leaves about 12 hours before visitors see the out-of-date banner. After a fix, the
"stale" monitor can take up to 7 hours to clear.

**When you get one:** dashboard > Workers & Pages > wpghockey-standings > Observability, and search for `stale:` to
see what isn't updating and `failed` to see why. Or open `/refresh?key=...&league=<division id>` (above).

**To set them up again** (Create a Monitor > Threshold > custom SQL), with your account ID (`npx wrangler whoami`)
in place of `<ACCOUNT_ID>`. Both: evaluation window 7h, execution interval 30m, repeat notification 24h, your email.
Seven hours is just over the overnight pause (1am to 7am), so change it if the cron hours change.

- **Data is stale**, triggers when the result is `> 0`:

  ```sql
  SELECT COUNT(*) AS value FROM logs.workersLogs WHERE accountTag = '<ACCOUNT_ID>' AND scriptName = 'wpghockey-standings' AND timestamp >= NOW() - INTERVAL '7' HOUR AND message LIKE 'stale:%'
  ```

- **Refreshes stopped**, triggers when the result is `< 1`:

  ```sql
  SELECT COUNT(*) AS value FROM logs.workersLogs WHERE accountTag = '<ACCOUNT_ID>' AND scriptName = 'wpghockey-standings' AND timestamp >= NOW() - INTERVAL '7' HOUR AND message LIKE 'refresh ok%'
  ```

## Old addresses and other subdomains

These forward to wpghockey.ca with Cloudflare **Redirect Rules**, set up by hand in the dashboard (not in this
repo; the Worker doesn't know about them):

| Old address | Goes to |
|---|---|
| `wpghockey.chrispappas.dev/<anything>` | `wpghockey.ca/<same path>` (query string kept), 301 |
| `winterhawks.chrispappas.dev` (any path) | `wpghockey.ca/u15-a2-nbc/winterhawks-white`, 301 |
| `winterhawks.wpghockey.ca` (any path) | `wpghockey.ca/u15-a2-nbc/winterhawks-white`, 302 |
| any other `<name>.wpghockey.ca` (`app.`, `www.`, …) | `wpghockey.ca/` (the home page), 301 |

winterhawks.wpghockey.ca uses 302 (temporary) so browsers don't remember it for good, in case it ever points
somewhere else. Once nobody uses the chrispappas.dev addresses, delete those rules and DNS records.

Other subdomains go to the home page rather than keeping the path: those requests are mostly bots probing for
things like `/wp-login.php`. Cloudflare's free certificate covers only one level (`app.wpghockey.ca`), so
something like `a.b.wpghockey.ca` still shows a certificate error before it can redirect.

### Setting them up

Each old name needs a DNS record that goes through Cloudflare (orange cloud) for a rule to catch it. While a
Worker owns the name (as a custom domain) Cloudflare manages that record, so free the name first.

1. **Retire the Winterhawks Worker** (frees winterhawks.wpghockey.ca and winterhawks.chrispappas.dev):

   ```bash
   npx wrangler delete --name winterhawks-u15-a2-nbc
   ```

   Then, optionally, delete its queue and storage (in Workers & Pages > KV, the namespace whose id starts
   `bdccb2d4`):

   ```bash
   npx wrangler queues delete winterhawks-u15-a2-nbc-jobs
   ```

2. **Free wpghockey.chrispappas.dev:** dashboard > Workers & Pages > wpghockey-standings > Settings > Domains &
   Routes; if wpghockey.chrispappas.dev is still listed, remove it (`wrangler.toml` no longer lists it).
3. **Add placeholder DNS records** (dashboard > the zone > DNS > Records > Add record): type `AAAA`, content
   `100::`, Proxy status **on** (orange cloud).
   - In the **chrispappas.dev** zone: name `wpghockey`, and again with name `winterhawks`.
   - In the **wpghockey.ca** zone: name `winterhawks`, and again with name `*` (a wildcard: every name without
     a record of its own). Names with their own record, like the bare domain, aren't affected by it. Email records
     (MX and so on), if ever needed, are added as usual.
4. **Add the rules** (dashboard > the zone > Rules > Overview > Create rule > Redirect Rule; the free plan allows
   10 per zone):
   - **chrispappas.dev**, rule "Old wpghockey address": Custom filter expression, *Hostname* *equals*
     `wpghockey.chrispappas.dev`. Then: URL redirect, Type **Dynamic**, expression
     `concat("https://wpghockey.ca", http.request.uri.path)`, status code **301**, tick **Preserve query string**.
   - **chrispappas.dev**, rule "Old Winterhawks address": *Hostname* *equals* `winterhawks.chrispappas.dev`.
     Then: Type **Static**, URL `https://wpghockey.ca/u15-a2-nbc/winterhawks-white`, status code **301**,
     Preserve query string unticked.
   - **wpghockey.ca**, rule "Winterhawks shortcut": *Hostname* *equals* `winterhawks.wpghockey.ca`. Then: Type
     **Static**, URL `https://wpghockey.ca/u15-a2-nbc/winterhawks-white`, status code **302**, Preserve query
     string unticked.
   - **wpghockey.ca**, rule "Other subdomains to wpghockey.ca": Custom filter expression, click **Edit
     expression** and paste
     `(http.host ne "wpghockey.ca" and http.host ne "winterhawks.wpghockey.ca")`. Then: Type **Static**, URL
     `https://wpghockey.ca/`, status code **301**, Preserve query string unticked.
5. **Check** (each should print a `location:` line pointing at wpghockey.ca):

   ```bash
   curl -sI https://wpghockey.chrispappas.dev/u15-a2-nbc/kings | grep -i -E '^(HTTP|location)'
   ```

   ```bash
   curl -sI https://winterhawks.chrispappas.dev/ | grep -i -E '^(HTTP|location)'
   ```

   ```bash
   curl -sI https://winterhawks.wpghockey.ca/kings | grep -i -E '^(HTTP|location)'
   ```

   ```bash
   curl -sI https://app.wpghockey.ca/ | grep -i -E '^(HTTP|location)'
   ```

## Notes

- Standings order is exactly as Hockey Winnipeg publishes it (it looks like points, then fewest goals against).
- A game whose start time has passed but has no score shows under "Waiting on score".
- Times are shown as published (Winnipeg time). Manitoba is treated as UTC-5 all year (no daylight saving),
  using a fixed offset in `src/lib/constants.js` rather than the device's time zone data.
- Light mode only, by design.
