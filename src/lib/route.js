/** The league schedule page lives at /<division>/schedule (/schedule on a one-division site). */
export const SCHEDULE_SLUG = 'schedule';

// The address is the selection: /<division id>/<team slug>, e.g. /u15-a2-nbc/winterhawks-white.
// A site with one division (`singleLeague`) leaves the division out: /winterhawks-white.
// The league schedule is /<division>/schedule, or /<division>/schedule/<team> to show one team's games.

/** "Winterhawks White" -> "winterhawks-white" (the same rule the Worker uses for division ids). */
export function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * "/u15-a2-nbc/winterhawks-white" -> { league: "u15-a2-nbc", team: "winterhawks-white" } (missing parts are '').
 * A schedule address adds `schedule: true`: "/u15-a2-nbc/schedule/kings" -> { league, team: "kings", schedule: true }.
 */
export function parsePath(pathname, { singleLeague = '' } = {}) {
  const parts = pathname.split('/').filter(Boolean).map((part) => slugify(safeDecode(part)));
  const league = singleLeague || parts.shift() || '';
  if (parts[0] === SCHEDULE_SLUG) return { league, team: parts[1] || '', schedule: true };
  return { league, team: parts[0] || '' };
}

/** ("u15-a2-nbc", "Kings") -> "/u15-a2-nbc/schedule/kings"; no team -> "/u15-a2-nbc/schedule". */
export function buildSchedulePath(league, team = '', { singleLeague = '' } = {}) {
  return '/' + [singleLeague ? '' : league, SCHEDULE_SLUG, team && slugify(team)].filter(Boolean).join('/');
}

function safeDecode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** ("u15-a2-nbc", "Winterhawks White") -> "/u15-a2-nbc/winterhawks-white" ("/winterhawks-white" with `singleLeague`). */
export function buildPath(league, team = '', { singleLeague = '' } = {}) {
  return '/' + [singleLeague ? '' : league, team && slugify(team)].filter(Boolean).join('/');
}


