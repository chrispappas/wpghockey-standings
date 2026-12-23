// The all-divisions site: wpghockey.ca. No club branding.
export default {
  title: 'Winnipeg hockey standings', // shown until a division loads, then the division's name
  appName: 'WPG HKY', // the name under the icon when the site is added to a home screen (also in public/manifest.webmanifest)
  logo: { src: '/logo.svg', alt: '', width: 57, height: 44 }, // header logo (a puck with a maple leaf and "WPG HKY"), from public/; decorative, so no alt text
  // Under the title in the home page's header, and on the link-preview image (`npm run icons` splits it after the colon)
  tagline: 'Every Hockey Winnipeg A division: standings, scores, upcoming games',
  leagues: null, // every division the Worker finds
  defaultLeague: null, // first division in the list
  defaultTeam: null, // first team alphabetically
  ourTeam: null,
  home: true, // home page at / (about the site, every division); divisions at /<id>
  crossLink: null,
  // A short strip under the header of every page (two lines at most on a phone). Gone from `until` on, or set to null.
  notice: {
    text: 'The second-half schedule is out.',
    linkText: 'See it on Hockey Winnipeg', // a division's page links its own group's schedule; the home page lists both
    links: {
      Male: 'https://www.hockeywinnipeg.ca/a-male-hockey-2nd-half-schedule',
      Female: 'https://www.hockeywinnipeg.ca/a-female-hockey-2nd-half-schedule',
    },
    until: '2027-02-01',
  },
  // Link previews on Facebook, X, WhatsApp, Messages etc. (Open Graph tags added to index.html by vite.config.js).
  // The image is made by `npm run icons`; previews need its full address, so `url` is the live site.
  share: {
    url: 'https://wpghockey.ca',
    title: 'Winnipeg hockey standings',
    description: 'Standings, scores and upcoming games for every A division in Hockey Winnipeg, U9 to U18, male and female.',
    image: '/share.png', // 1200×630, in public/
    imageAlt: 'A hockey puck marked "WPG HKY" with a red maple leaf, beside the words "Winnipeg hockey standings" and wpghockey.ca',
  },
};
