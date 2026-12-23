/**
 * The site config's `notice`: one short line in a strip under the header of every page, two at most on a phone.
 * `group` ("Male" or "Female") picks the link for the division on screen; the home page passes `all` for every link.
 * Until the division is known the words show without a link, so nothing shifts. Hidden from `notice.until` on
 * (`today` is a Winnipeg date or time, "2027-01-31…").
 */
export default function NoticeBar({ notice, group, all = false, today }) {
  if (!notice || today >= notice.until) return null;
  return (
    <p className="notice-bar">
      {`${notice.text} `}
      {all ? (
        <span className="notice-links">
          {Object.entries(notice.links).map(([name, url], i) => (
            <span key={name}>
              {i > 0 && ' · '}
              <a href={url}>{name}</a>
            </span>
          ))}
        </span>
      ) : (
        <a href={notice.links[group]}>{notice.linkText}</a>
      )}
    </p>
  );
}
