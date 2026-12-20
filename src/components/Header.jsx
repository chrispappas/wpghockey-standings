import site from '@site';
import InstallButton from './InstallButton.jsx';
import NavLink from './NavLink.jsx';

/**
 * Site logo (if the site has one), `title`, an optional `tagline` and the "Updated …" line. With `homePath`, the
 * logo and title link home. `large` (the home page) makes the header taller with a bigger logo and title. An
 * install button sits on the right where the browser can install the site as an app.
 */
export default function Header({ title, tagline, subtitle, homePath, navigate, large = false }) {
  const logo = site.logo && (
    <img className="logo" src={site.logo.src} width={site.logo.width} height={site.logo.height} alt={site.logo.alt} decoding="async" />
  );
  return (
    <header className={large ? 'top top-large' : 'top'}>
      <div className="top-inner">
        {logo && homePath ? (
          // The title beside it is the same link, so screen readers and the keyboard skip this one.
          <NavLink className="logo-link" to={homePath} navigate={navigate} tabIndex={-1} aria-hidden="true">
            {logo}
          </NavLink>
        ) : (
          logo
        )}
        <div>
          <h1>
            {homePath ? (
              <NavLink className="home-link" to={homePath} navigate={navigate}>
                {title}
              </NavLink>
            ) : (
              title
            )}
          </h1>
          {tagline && (
            // Each part after a ": " is its own piece, so a line wraps after the colon before it wraps
            // inside a part (no "games" left on its own line)
            <p className="tagline">
              {tagline.split(/(?<=:) /).map((part) => (
                <span key={part}>{part} </span>
              ))}
            </p>
          )}
          <p className="subtitle">{subtitle}</p>
        </div>
        <InstallButton />
      </div>
    </header>
  );
}
