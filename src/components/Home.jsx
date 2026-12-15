import { AUTHOR, REPO_URL, SOURCE_URL } from '../lib/constants.js';
import { groupLeagues } from '../lib/leagues.js';
import { readStored } from '../hooks/storage.js';
import { buildPath } from '../lib/route.js';
import NavLink from './NavLink.jsx';
import SocialLinks from './SocialLinks.jsx';

const SCHEDULE_URL = 'https://www.hockeywinnipeg.ca/a-male-team-schedules';
const PINGER_URL = 'https://pinger.wpghockey.ca';

/** A division's address, with the team last viewed there on this device if there is one. */
const leaguePath = (id) => buildPath(id, readStored(`team:${id}`));

/**
 * The home page at / (sites with `home: true`): what the site is, where the data comes from, who made it, and
 * a link to every division. `lastLeague` (remembered on this device) gets a "pick up where you left off" link.
 */
export default function Home({ leagues, lastLeague, navigate }) {
  return (
    <div className="home">
      <div className="home-main">
        <div className="home-block home-divisions">
          <h2>Pick a division</h2>
          <section className="card divisions">
            {lastLeague && (
              <div className="division-group last-viewed">
                <span className="division-age">Last viewed</span>
                <NavLink className="resume" to={leaguePath(lastLeague.id)} navigate={navigate}>
                  {lastLeague.name}
                  {/* A solid triangle drawn in SVG: the ▶ character turns into a coloured emoji on iPhones */}
                  <svg className="resume-arrow" viewBox="0 0 10 12" aria-hidden="true">
                    <path d="M1 1 L9 6 L1 11 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  </svg>
                </NavLink>
              </div>
            )}
            {leagues ? (
              groupLeagues(leagues).map((group) => (
                <div className="division-group" key={group.label}>
                  <span className="division-age">{group.label}</span>
                  <div className="division-links">
                    {group.leagues.map((league) => (
                      <NavLink key={league.id} to={leaguePath(league.id)} navigate={navigate}>
                        {league.name.replace(/^U\d+\s*/i, '')}
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="note">Loading divisions…</p>
            )}
          </section>
        </div>

        <div className="home-block home-what">
          <h2>What this is</h2>
          <section className="card prose">
            <p>
              An unofficial, parent-run view of Hockey Winnipeg’s standings and results. Pick a division and a team to
              see its record, place, last five games and streak, the next game (with the other team’s record), recent
              scores, and the full standings, which you can sort by any column.
            </p>
            <p>
              Every team has its own address, like <code>wpghockey.ca/u15-a2-nbc/winterhawks-white</code>, so you can
              bookmark it or send it to the rest of the team. Your phone also remembers the last division you looked at,
              and the last team in each division, so the links here take you straight back to them.
            </p>
          </section>
        </div>

        <div className="home-block home-data">
          <h2>Where the data comes from</h2>
          <section className="card prose">
            <p>
              Everything comes from the public pages on the <a href={SOURCE_URL}>Hockey Winnipeg website</a>: each
              division’s standings and results page, and the <a href={SCHEDULE_URL}>A male team schedule page</a> for
              upcoming games. Nothing is typed in by hand.
            </p>
            <p>
              Every hour from 7am to 1am the site reads each of those pages once, a few seconds apart so it doesn’t load
              down their server, and saves a copy. That copy is what you see here, so a score or correction posted on
              Hockey Winnipeg shows up within the hour (anything posted overnight shows up just after 7am). If a page
              can’t be read, the last good copy stays up, and a warning appears if the data is more than a day old.
            </p>
            <p>
              Hockey Winnipeg’s site is the official record; check there for game changes. A few divisions don’t post
              scores, and female divisions only show the games listed on their results pages (their schedule page
              can’t be read the same way).
            </p>
          </section>
        </div>

        <div className="home-block home-built">
          <h2>How it was built</h2>
          <section className="card prose">
            <p>
              I built this with Claude, Anthropic’s AI assistant, working in Claude Code. I decided what it should show,
              how it should look and how often it should check for updates; Claude wrote the code and the tests, checked
              them against saved copies of the real Hockey Winnipeg pages, and walked me through setting it up.
            </p>
            <p>
              It’s a small React app hosted on Cloudflare. A Cloudflare Worker reads the Hockey Winnipeg pages on a
              schedule, turns the tables into data and stores it; the pages you see just display that data. It all
              runs on Cloudflare’s free plan.
            </p>
            <p>
              The code is open: <a href={REPO_URL}>see it on GitHub</a>. Spotted something wrong? Open an issue there.
            </p>
          </section>
        </div>
      </div>

      {/* Narrower right-hand column on wide screens. On phones the columns merge and app.css orders the blocks. */}
      <aside className="home-side">
        <div className="home-block home-pinger">
          <h2>New game</h2>
          <a className="card pinger" href={PINGER_URL}>
            {/* A short looping clip of the game, served from the Pinger site */}
            <video className="pinger-shot" width="400" height="300" autoPlay muted loop playsInline aria-hidden="true">
              <source src={`${PINGER_URL}/pinger-ad.webm`} type="video/webm" />
              <source src={`${PINGER_URL}/pinger-ad.mp4`} type="video/mp4" />
            </video>
            <strong className="pinger-title">Pinger</strong>
            <p>
              A 3D hockey shooting game in your browser. Flick the puck at the net, ring it off the posts and crossbar,
              and score.
            </p>
            <span className="resume pinger-play">
              Play Pinger
              <svg className="resume-arrow" viewBox="0 0 10 12" aria-hidden="true">
                <path d="M1 1 L9 6 L1 11 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </span>
          </a>
        </div>

        <div className="home-block home-about">
          <h2>About me</h2>
          <section className="card prose">
            <p>
              Made by {AUTHOR}, a proud Charleswood Winterhawks dad and assistant coach. I needed a better way to see our
              upcoming schedule and how our opponents are playing, so we can help the kids and coaches plan for the game
              ahead. I started out building a schedule viewer for my kid’s team and then realized that we could just show
              all teams in all leagues pretty easily. The feedback I’ve received has been amazing and I’m very glad to
              have built something that everybody can use and enjoy.
            </p>
            <p>
              I hope everyone has a great time this season, no matter where you end up in the standings. If the kids are
              having fun then they are winning already. Goals scored and big saves are always fun too though!!
            </p>
            <SocialLinks />
          </section>
        </div>
      </aside>
    </div>
  );
}
