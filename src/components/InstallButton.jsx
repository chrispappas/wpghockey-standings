import { useEffect, useRef, useState } from 'react';
import { useInstall } from '../hooks/useInstall.js';

/** Download icon: a thick arrow pointing down onto a line. */
function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M9 3h6v8h4l-7 7-7-7h4z" fill="currentColor" />
      <rect x="4" y="19.5" width="16" height="2.5" rx="1" fill="currentColor" />
    </svg>
  );
}

/** Safari's Share icon (a box with an arrow out of the top), as it appears in the toolbar. */
function ShareIcon() {
  return (
    <svg className="install-share-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        d="M12 3v12M8 7l4-4 4 4M8 10H6v11h12V10h-2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Small square button in the header to install the site as an app. On Chrome and Edge it opens the browser's
 * install dialog; on iPhones and iPads it opens a popover with the Add to Home Screen steps. Hidden once
 * installed, and in browsers that can't install it.
 */
export default function InstallButton() {
  const { mode, install } = useInstall();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  // Close the popover on a tap outside it or on Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!mode) return null;

  return (
    <div className="install" ref={wrapRef}>
      <button
        type="button"
        className="install-button"
        aria-label="Install the app"
        title="Install the app"
        aria-expanded={mode === 'ios' ? open : undefined}
        onClick={() => (mode === 'prompt' ? install() : setOpen((v) => !v))}
      >
        <span className="install-box">
          <DownloadIcon />
        </span>
        <span className="install-label" aria-hidden="true">
          Install
        </span>
      </button>
      {open && (
        <div className="install-popover" role="dialog" aria-label="Add to Home Screen">
          <b>Add WPG HKY to your Home Screen</b>
          <ol>
            <li>
              Tap <ShareIcon /> <b>Share</b> in Safari’s toolbar.
            </li>
            <li>
              Scroll down and tap <b>Add to Home Screen</b>.
            </li>
            <li>
              Tap <b>Add</b>.
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
