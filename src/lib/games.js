import { FORM_GAMES, STALE_AFTER_HOURS } from './constants.js';

const byTimeAsc = (a, b) => a.datetime.localeCompare(b.datetime);
const byTimeDesc = (a, b) => b.datetime.localeCompare(a.datetime);

export function gamesForTeam(games, team) {
  return games.filter((g) => g.home === team || g.visitor === team);
}

/**
 * How a game looks from one team's point of view.
 * outcome is "W", "L" or "T" once the game has a score, otherwise null.
 */
export function resultFor(game, team) {
  const isHome = game.home === team;
  const us = isHome ? game.home_score : game.visitor_score;
  const them = isHome ? game.visitor_score : game.home_score;
  let outcome = null;
  if (game.played) outcome = us > them ? 'W' : us < them ? 'L' : 'T';
  return { isHome, opponent: isHome ? game.visitor : game.home, us, them, outcome };
}

/**
 * Splits a team's games into:
 *  - upcoming: no score yet, start time is still ahead (soonest first)
 *  - awaiting: no score yet, but the start time has passed (score not posted)
 *  - played:   has a score (newest first)
 * `now` is a Winnipeg wall-clock string, e.g. "2026-12-06T10:46".
 */
export function splitGames(games, team, now) {
  const mine = gamesForTeam(games, team);
  const unplayed = mine.filter((g) => !g.played).sort(byTimeAsc);
  return {
    upcoming: unplayed.filter((g) => g.datetime >= now),
    awaiting: unplayed.filter((g) => g.datetime < now),
    played: mine.filter((g) => g.played).sort(byTimeDesc),
  };
}

/** The last few outcomes, oldest first: ["W", "W", "L"]. */
export function recentForm(games, team, count = FORM_GAMES) {
  return gamesForTeam(games, team)
    .filter((g) => g.played)
    .sort(byTimeAsc)
    .slice(-count)
    .map((g) => resultFor(g, team).outcome);
}

/**
 * False for divisions where Hockey Winnipeg posts standings but never game scores (teams have games played,
 * yet no game has a score). Their past games would otherwise all sit under "Waiting on score".
 */
export function scoresPublished({ games, standings }) {
  return games.some((g) => g.played) || !standings.some((s) => s.gp > 0);
}

/** True when the data's "updated" timestamp is older than STALE_AFTER_HOURS. */
export function isStale(updatedIso, nowMs = Date.now(), hours = STALE_AFTER_HOURS) {
  if (!updatedIso) return false;
  return (nowMs - new Date(updatedIso).getTime()) / 36e5 > hours;
}

/**
 * The "Checked" time for the header. A division's own time only moves when its data is saved (changed, or 6 hours
 * old), so this uses the hourly refresh time from the division list when that's newer. A division gone stale keeps
 * its own time, to match the banner.
 */
export function lastChecked(divisionIso, refreshIso, nowMs = Date.now()) {
  if (!divisionIso || !refreshIso || isStale(divisionIso, nowMs)) return divisionIso;
  return new Date(refreshIso) > new Date(divisionIso) ? refreshIso : divisionIso;
}

/**
 * Splits a whole division's games for the league schedule page:
 *  - today:    every game on today's date (by start time)
 *  - upcoming: games after today (soonest first)
 *  - past:     games before today (newest first), with or without a score
 * `now` is a Winnipeg wall-clock string, e.g. "2026-12-06T10:46".
 */
export function splitLeagueGames(games, now) {
  const today = now.slice(0, 10);
  const day = (g) => g.datetime.slice(0, 10);
  return {
    today: games.filter((g) => day(g) === today).sort(byTimeAsc),
    upcoming: games.filter((g) => day(g) > today).sort(byTimeAsc),
    past: games.filter((g) => day(g) < today).sort(byTimeDesc),
  };
}
