// Takes the phone screenshots listed in manifest.webmanifest. Android shows them, with the description, in
// its larger "Install app" panel. Run with: npm run screenshots (after the site's look changes)
//
// Opens the live site (https://wpghockey.ca, so the data is current and there's no stale-data banner) in
// Google Chrome with no window, sized like a phone (412×915 at 2× = 824×1830 pixels). Needs Google Chrome
// installed; set CHROME to its path if it isn't /usr/bin/google-chrome. No extra package: it talks to Chrome
// over its DevTools connection with Node's built-in WebSocket (Node 22 or newer).

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const SITE = 'https://wpghockey.ca';
const OUT = 'sites/wpghockey/public/screenshots';
const WIDTH = 412;
const HEIGHT = 915;
const SCALE = 2;

// file, page, and an optional script to run before the picture (e.g. open a tab)
const SHOTS = [
  { file: 'home.png', path: '/' },
  { file: 'team-games.png', path: '/u15-a2-nbc/winterhawks-white' },
  {
    file: 'team-standings.png',
    path: '/u15-a2-nbc/winterhawks-white',
    script: `[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === 'Standings').click()`,
  },
  { file: 'schedule.png', path: '/u15-a2-nbc/schedule' },
];

const profile = mkdtempSync(join(tmpdir(), 'wpghockey-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], {
  stdio: ['ignore', 'ignore', 'pipe'],
});
const browserUrl = await new Promise((resolve, reject) => {
  let err = '';
  chrome.stderr.on('data', (chunk) => {
    err += chunk;
    const match = /DevTools listening on (ws:\S+)/.exec(err);
    if (match) resolve(match[1]);
  });
  chrome.on('exit', () => reject(new Error(`Chrome stopped:\n${err}`)));
});

// Find the blank page Chrome opened and connect to it
const port = new URL(browserUrl).port;
const [page] = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));

let nextId = 0;
const waiting = new Map();
const events = [];
ws.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id && waiting.has(msg.id)) {
    const { resolve, reject } = waiting.get(msg.id);
    waiting.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method) events.push(msg.method);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true });

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });

  for (const { file, path, script } of SHOTS) {
    events.length = 0;
    await send('Page.navigate', { url: SITE + path });
    while (!events.includes('Page.loadEventFired')) await sleep(100);
    await run('document.fonts.ready');
    await sleep(1500); // let the data load and render
    // Hide the header's Install button: these pictures are shown inside the install panel itself.
    await run(`document.head.insertAdjacentHTML('beforeend', '<style>.install{display:none}</style>')`);
    if (script) {
      await run(script);
      await sleep(500);
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await sharp(Buffer.from(data, 'base64')).png({ compressionLevel: 9, palette: true }).toFile(`${OUT}/${file}`);
    console.log(`${OUT}/${file} (${WIDTH * SCALE}×${HEIGHT * SCALE})`);
  }
} finally {
  ws.close();
  chrome.kill();
  await new Promise((resolve) => chrome.on('exit', resolve));
  rmSync(profile, { recursive: true, force: true });
}
