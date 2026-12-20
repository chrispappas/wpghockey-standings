import { useCallback, useEffect, useState } from 'react';

// Installing the site as an app. Chrome and Edge (Android, computers) fire `beforeinstallprompt` when the site
// can be installed; we keep that event so a button can open the browser's own install dialog later. iPhones and
// iPads have no such event, so there the button explains Share > Add to Home Screen instead.

let savedPrompt = null; // the browser's install event, kept until used
const listeners = new Set();

// Listen from the moment this file loads: the event can fire before React has drawn anything.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own button instead of the browser's mini bar
    savedPrompt = e;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    savedPrompt = null;
    listeners.forEach((fn) => fn());
  });
}

/** True when running as the installed app (opened from the home screen), not in a browser tab. */
function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

/** iPhone or iPad (iPads report themselves as Macs, but with a touch screen). */
function isIos() {
  const ua = window.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1);
}

/**
 * { mode, install }: mode is "prompt" (Chrome/Edge can install: call install()), "ios" (show how to add it),
 * or null (already installed, or this browser can't install it: show nothing).
 */
export function useInstall() {
  const [, rerender] = useState(0);

  useEffect(() => {
    const update = () => rerender((n) => n + 1);
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);

  const install = useCallback(async () => {
    if (!savedPrompt) return;
    savedPrompt.prompt();
    await savedPrompt.userChoice;
    savedPrompt = null; // each event can only be used once
    listeners.forEach((fn) => fn());
  }, []);

  let mode = null;
  if (!isInstalled()) {
    if (savedPrompt) mode = 'prompt';
    else if (isIos()) mode = 'ios';
  }
  return { mode, install };
}
