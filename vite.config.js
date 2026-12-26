import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SITES } from './sites/index.js';

// The site is the Vite "mode": `vite --mode wpghockey`. There's one site now (sites/index.js), but the setup
// still allows more.
// Each site has sites/<name>/config.js (imported in the app as "@site") and sites/<name>/public/ (logo, icons,
// manifest, seed data), and builds into dist/<name>/.
// Link-preview tags (Open Graph, read by Facebook, WhatsApp, Messages, Slack, Discord; X reads them too, plus its own
// twitter:card) from the site config's `share`. Preview robots don't run JavaScript, so every page shows this same
// card. No og:url: left out, each shared link stays its own address instead of pointing back to the home page.
function shareTags(share) {
  if (!share) return [];
  const image = new URL(share.image, share.url).href; // previews need the full address
  const meta = (attrs) => ({ tag: 'meta', attrs, injectTo: 'head' });
  return [
    meta({ name: 'description', content: share.description }),
    meta({ property: 'og:type', content: 'website' }),
    meta({ property: 'og:site_name', content: share.title }),
    meta({ property: 'og:title', content: share.title }),
    meta({ property: 'og:description', content: share.description }),
    meta({ property: 'og:image', content: image }),
    meta({ property: 'og:image:type', content: 'image/png' }),
    meta({ property: 'og:image:width', content: '1200' }),
    meta({ property: 'og:image:height', content: '630' }),
    meta({ property: 'og:image:alt', content: share.imageAlt }),
    meta({ property: 'og:locale', content: 'en_CA' }),
    meta({ name: 'twitter:card', content: 'summary_large_image' }),
  ];
}

// Writes _headers, which Cloudflare reads (and doesn't serve): browsers may keep the built files for a year, because
// each has a hash of its contents in its name. It lists the exact files instead of /assets/*, because a missing
// file gets index.html, and a browser caught mid-deploy would then keep that page as its script for a year.
const cacheHeaders = {
  name: 'cache-headers',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => name.startsWith('assets/')).sort();
      const source = files.map((name) => `/${name}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('');
      this.emitFile({ type: 'asset', fileName: '_headers', source });
    },
  },
};

export default defineConfig(async ({ mode }) => {
  if (!SITES.includes(mode)) throw new Error(`Choose a site with --mode ${SITES.join(' or --mode ')}`);
  const dir = fileURLToPath(new URL(`./sites/${mode}/`, import.meta.url));
  const site = (await import(pathToFileURL(`${dir}config.js`).href)).default; // absolute: Vite bundles this file

  return {
    plugins: [
      react(),
      cacheHeaders,
      {
        name: 'site-head',
        transformIndexHtml: (html) => ({ html: html.replaceAll('%SITE_TITLE%', site.title).replaceAll('%APP_NAME%', site.appName), tags: shareTags(site.share) }),
      },
    ],
    resolve: { alias: { '@site': `${dir}config.js` } },
    publicDir: `${dir}public`,
    build: { outDir: `dist/${mode}`, emptyOutDir: true },
  };
});
