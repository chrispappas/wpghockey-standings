import { CYCLE_HOURS, DIRECTORY, cycleMessages, findStale, runJob, secondsUntilCycleDone } from './refresh.js';

const DEFAULT_LEAGUE = 'u15-a2-nbc'; // what the old /data.json address serves

async function fetchPage(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': `wpghockey-standings (parent-run mirror; reads each page at most once every ${CYCLE_HOURS === 1 ? 'hour' : `${CYCLE_HOURS} hours`}, daytime only)`,
      Accept: 'text/html, application/json',
    },
  });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  return res.text();
}

// Before the first refresh has stored something, fall back to the seed files bundled in dist/.
const SEED = { index: '/leagues.json' };
const seedPath = (key) => SEED[key] || (key.startsWith('div:') ? `/data/${key.slice(4)}.json` : null);

function kvStore(env) {
  return {
    async get(key) {
      const stored = await env.DATA.get(key);
      if (stored !== null || !seedPath(key)) return stored;
      const res = await env.ASSETS.fetch(new Request(`https://assets.local${seedPath(key)}`));
      // A missing file comes back as the app's index.html (single-page-application mode), so check it's JSON.
      return res.ok && res.headers.get('content-type')?.includes('json') ? res.text() : null;
    },
    put: (key, value) => env.DATA.put(key, value),
  };
}

// The data only changes during each hourly refresh, so browsers and Cloudflare's cache (caches.default, per
// data centre) may keep it until that refresh is done (secondsUntilCycleDone). A cache hit costs no KV read
// and answers in a few milliseconds. The ETag lets a browser that checks again get a bodiless 304.
// caches.default does nothing on the workers.dev address; it works on wpghockey.ca.
const cacheControl = () => `public, max-age=${secondsUntilCycleDone(new Date())}`;

async function etagFor(body) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `"${hex.slice(0, 16)}"`;
}

/** Serves `key` from the store as JSON, through Cloudflare's cache. */
async function serveJson(request, ctx, store, key) {
  const url = new URL(request.url);
  const cacheKey = new Request(url.origin + url.pathname); // the query string doesn't change the data
  const cache = caches.default;

  // match() answers If-None-Match by itself (a 304 when the browser already has this version).
  let res = await cache.match(new Request(cacheKey, { headers: request.headers }));
  if (!res) {
    const body = await store.get(key);
    if (!body) return new Response('Not found', { status: 404 });
    res = new Response(body, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': cacheControl(),
        etag: await etagFor(body),
      },
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    if (request.headers.get('if-none-match') === res.headers.get('etag')) {
      res = new Response(null, { status: 304, headers: res.headers });
    }
  }
  // A cached copy still carries the max-age from when it was stored: give the browser the time left now.
  res = new Response(res.body, res);
  res.headers.set('cache-control', cacheControl());
  return res;
}

/**
 * After a manual refresh, forgets the cached copies of what that job changed, so the new data shows at once.
 * This only clears this data centre's cache (where the /refresh request landed, usually the same one local
 * visitors use); other data centres and browsers that already have the file keep it until :10 past the hour.
 */
async function forgetCached(origin, job) {
  if (job.startsWith('schedule:')) return []; // shows once the division's own job runs
  const paths = job === DIRECTORY ? ['/leagues.json'] : [`/data/${job}.json`, ...(job === DEFAULT_LEAGUE ? ['/data.json'] : [])];
  await Promise.all(paths.map((path) => caches.default.delete(new Request(origin + path))));
  return paths;
}

// LEAGUES (a wrangler.toml var, e.g. "u15-a2-nbc") limits a site to some divisions; unset means all.
const onlyLeagues = (env) => (env.LEAGUES ? env.LEAGUES.split(',').map((s) => s.trim()).filter(Boolean) : null);

/** Runs one job, never throwing. After the directory job, queues the rest of the cycle. */
async function run(job, env, { queueRest = true } = {}) {
  const store = kvStore(env);
  let result;
  try {
    result = { ok: true, ...(await runJob(job, { store, fetchPage, only: onlyLeagues(env) })) };
  } catch (e) {
    result = { ok: false, job, error: e.message };
  }
  if (job === DIRECTORY && queueRest) {
    // Even if the directory job failed, the last good division list is still worth refreshing.
    const messages = cycleMessages(JSON.parse((await store.get('index')) || 'null'));
    for (let i = 0; i < messages.length; i += 100) await env.JOBS.sendBatch(messages.slice(i, i + 100)); // 100 per batch max
    result.queued = messages.length;
  }
  return result;
}

// Two Cloudflare monitors email the user based on the words "refresh ok" and "stale:" in these logs (README,
// "Alerts when refreshes fail"): change the monitors too if you change them.
const log = (r) => (r.ok ? console.log('refresh ok', JSON.stringify(r)) : console.error(`refresh ${r.job} failed:`, r.error));

/** Logs a "stale:" error for anything this job looks after that has been failing for hours. */
async function logStale(result, env) {
  // A division or schedule page that was just read can't be stale. The directory job can work while a list fails.
  if (result.ok && result.job !== DIRECTORY) return;
  try {
    for (const problem of await findStale(result.job, { store: kvStore(env) })) console.error(`stale: ${problem}`);
  } catch (e) {
    console.error(`stale: could not check ${result.job}: ${e.message}`);
  }
}

export default {
  // Cron trigger (see wrangler.toml): every hour from 7am to 1am Winnipeg time, start a refresh cycle.
  async scheduled(_event, env) {
    await env.JOBS.send({ job: DIRECTORY });
  },

  // Queue consumer: one message (one job) per invocation, so each job gets its own CPU budget.
  // Failures are logged, not retried: the next cycle tries again.
  async queue(batch, env) {
    for (const message of batch.messages) {
      const result = await run(message.body.job, env);
      log(result);
      await logStale(result, env);
      message.ack();
    }
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const store = kvStore(env);

    if (url.pathname === '/leagues.json') {
      return serveJson(request, ctx, store, 'index');
    }

    const data = /^\/data\/([a-z0-9-]+)\.json$/.exec(url.pathname);
    if (data || url.pathname === '/data.json') {
      return serveJson(request, ctx, store, `div:${data ? data[1] : DEFAULT_LEAGUE}`);
    }

    // Manual refresh: /refresh?key=<REFRESH_KEY secret>&league=<id | directory | schedule:<page> | all>. Disabled
    // unless the secret is set. All but "all" run that one job now and shows the result; "all" starts a full
    // cycle through the queue, the same as the cron (results in `wrangler tail`). A single job that works
    // clears this data centre's cached copy of what it changed (forgetCached).
    if (url.pathname === '/refresh') {
      if (!env.REFRESH_KEY || url.searchParams.get('key') !== env.REFRESH_KEY) {
        return new Response('Not found', { status: 404 });
      }
      const league = url.searchParams.get('league') || DIRECTORY;
      if (league === 'all') {
        await env.JOBS.send({ job: DIRECTORY });
        return Response.json({ ok: true, queued: DIRECTORY });
      }
      const result = await run(league, env, { queueRest: false });
      if (result.ok) result.cache_cleared = await forgetCached(url.origin, league);
      return Response.json(result, { status: result.ok ? 200 : 502 });
    }

    return env.ASSETS.fetch(request);
  },
};
