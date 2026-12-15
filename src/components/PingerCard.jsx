const PINGER_URL = 'https://pinger.wpghockey.ca';

/**
 * Card for Pinger, a hockey shooting game. The whole card is one link to the game. On the home page it sits in
 * the narrow side column; `wide` (bottom of the team pages) puts the clip beside the text on wider screens.
 */
export default function PingerCard({ wide = false }) {
  return (
    <a className={wide ? 'card pinger pinger-wide' : 'card pinger'} href={PINGER_URL}>
      {/* A short looping clip of the game, served from the Pinger site */}
      <video className="pinger-shot" width="400" height="300" autoPlay muted loop playsInline aria-hidden="true">
        <source src={`${PINGER_URL}/pinger-ad.webm`} type="video/webm" />
        <source src={`${PINGER_URL}/pinger-ad.mp4`} type="video/mp4" />
      </video>
      <div className="pinger-text">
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
      </div>
    </a>
  );
}
