import { FORM_GAMES } from '../lib/constants.js';

// Grey placeholders shaped like each page's content, shown while a division loads, so nothing below jumps
// down when the data arrives. Game rows match the real ones' height (`--skeleton-game-height` in theme.css); the summary card reuses
// the real card's classes.

function GameRows({ count }) {
  return (
    <ul className="games" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li className="game skeleton-game" key={i}>
          <span className="skeleton skeleton-date" />
          <span className="skeleton-lines">
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A pulsing bar standing in for a value, `width` wide, sitting on the text line like the value would. */
function Bar({ width, height }) {
  return <span className="skeleton skeleton-bar" style={{ width, height }} />;
}

/** The team summary card's labels with pulsing bars for the values; no share or favourite buttons. */
function SummarySkeleton() {
  return (
    <section className="card summary" aria-hidden="true">
      <div className="record">
        <span className="record-value">
          <Bar width={84} height={30} />
        </span>
        <span className="rank">
          <Bar width={120} height={14} />
        </span>
      </div>
      <div className="stats">
        {['Pts', 'GP', 'GF', 'GA'].map((label) => (
          <div className="stat" key={label}>
            <b>
              <Bar width={28} height={18} />
            </b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="form">
        <span className="form-label">{`Last ${FORM_GAMES}`}</span>
        {Array.from({ length: FORM_GAMES }, (_, i) => (
          <span key={i} className="chip skeleton" />
        ))}
        <span className="streak">
          <Bar width={64} height={14} />
        </span>
      </div>
    </section>
  );
}

/** Team page: summary card, the tabs row, the next game and a few results. `pickers` go on top. */
export function TeamSkeleton({ pickers }) {
  return (
    <>
      {pickers}
      <SummarySkeleton />
      <div className="skeleton skeleton-tabs" aria-hidden="true" />
      <h2>Upcoming</h2>
      <GameRows count={1} />
      <h2>Results</h2>
      <GameRows count={5} />
    </>
  );
}

/** League schedule: `intro` and `pickers`, today's games, the tabs, `rankNote` and a few games under them. */
export function ScheduleSkeleton({ intro, pickers, rankNote }) {
  return (
    <>
      {intro}
      {pickers}
      <h2>Today</h2>
      <GameRows count={2} />
      <div className="skeleton skeleton-tabs" aria-hidden="true" />
      {rankNote}
      <div className="skeleton-after-tabs">
        <GameRows count={5} />
      </div>
    </>
  );
}
