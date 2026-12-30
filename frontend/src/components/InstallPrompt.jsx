import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Share, SquarePlus, EllipsisVertical, Ellipsis, Menu, Download } from 'lucide-react';

// "Install ViMusic" bottom sheet for phone visitors.
//
// Every Android browser (Chrome, Brave, Edge, Samsung Internet, Opera,
// Firefox...) gets the same sheet with an Install button. Browsers built on
// Chrome fire `beforeinstallprompt` once the manifest
// (public/manifest.webmanifest) checks out, and keeping that event lets the
// button open the browser's own install dialog. They hold that event back on a
// first visit until the person has tapped the page and stayed about 30
// seconds, which is why Chrome (visited often) had the button and a browser
// opened for the first time did not. Until the event arrives, the Install
// button shows that browser's own menu steps instead; when it arrives, the
// button becomes one tap, and a sheet closed with × comes back once to offer
// it. Firefox never sends the event, so it always gets its menu steps.
//
// iPhone browsers have no such event, so there the sheet shows the Share →
// Add to Home Screen steps. In-app browsers (Instagram, Facebook, the Google
// app) can only ever make shortcuts, so they are told to open the page in the
// real browser first.
//
// Never shown on desktop, inside the installed app, once installed, or for
// 14 days after "Not now" / "Got it". × and tapping outside only close it for
// this visit.

const SHOW_AFTER_MS = 4000;
// v3: snoozes from earlier versions (which had no Install button outside
// Chrome) are not carried over.
const DISMISSED_KEY = 'vimusic.installPrompt.v3.dismissedAt';
const INSTALLED_KEY = 'vimusic.installPrompt.installedAt';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

// The event can fire before React has mounted anything, so it is caught at
// module load and handed to the component when it subscribes.
let deferredPrompt = null;
const subscribers = new Set();
const notify = () => subscribers.forEach((fn) => fn());

const markInstalled = () => {
  try {
    localStorage.setItem(INSTALLED_KEY, String(Date.now()));
  } catch {
    // Private mode with storage off: the sheet just may show again.
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stops the browser's own "Add to Home screen" mini bar; this sheet replaces it.
    event.preventDefault();
    deferredPrompt = event;
    // Browsers only offer this when the app is not on the phone, so an older
    // "installed" note (since uninstalled) no longer applies.
    try {
      localStorage.removeItem(INSTALLED_KEY);
    } catch {
      // Storage off: nothing stored to clear.
    }
    notify();
  });
  // Fires for installs from the menu as well as from the Install button.
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    markInstalled();
    notify();
  });
}

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
// iPadOS reports itself as a Mac; the touch points give it away.
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isMobile = isIOS || isAndroid || navigator.userAgentData?.mobile === true;
// In-app browsers can't install anything; their "Add to Home screen" makes a
// shortcut at best. Instagram, Facebook, LINE, the Google app (GSA), and any
// other Android app showing the page in a WebView ("; wv)").
const isInAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Line\/|GSA\//i.test(ua) || (isAndroid && /; wv\)/.test(ua));
const realBrowser = isIOS ? 'Safari' : 'Chrome';

const B = ({ children }) => <span className="font-medium text-white">{children}</span>;

// Menu steps in each Android browser's own words. Brave and Opera pass for
// Chrome in the user agent and use Chrome's menu wording, so they share it.
const androidMenu = (() => {
  if (/EdgA\//.test(ua)) {
    return {
      icon: <Ellipsis size={16} />,
      steps: [<span key="a">Tap <B>Add to phone</B></span>, <span key="b">Then tap <B>Install</B></span>],
    };
  }
  if (/SamsungBrowser\//.test(ua)) {
    return {
      icon: <Menu size={16} />,
      steps: [<span key="a">Tap <B>Add page to</B>, then <B>Home screen</B></span>],
    };
  }
  if (/Firefox/i.test(ua)) {
    return {
      icon: <EllipsisVertical size={16} />,
      steps: [
        <span key="a">Tap <B>Add app to Home screen</B> or <B>Install</B></span>,
        <span key="b">Then tap <B>Add</B></span>,
      ],
    };
  }
  return {
    icon: <EllipsisVertical size={16} />,
    steps: [
      <span key="a">Tap <B>Install app</B> or <B>Add to Home screen</B></span>,
      <span key="b">If asked, choose <B>Install</B>, not Create shortcut</span>,
    ],
  };
})();

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.matchMedia('(display-mode: minimal-ui)').matches ||
  navigator.standalone === true;

const readTime = (key) => {
  try {
    return Number(localStorage.getItem(key) || 0);
  } catch {
    return 0;
  }
};

const recentlyDismissed = () => Date.now() - readTime(DISMISSED_KEY) < SNOOZE_MS;

const snooze = () => {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {
    // Storage off: nothing to remember it in.
  }
};

const Step = ({ n, children }) => (
  <li className="flex items-center gap-3 text-sm text-gray-200">
    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-700 text-xs font-semibold text-gray-300 flex items-center justify-center">
      {n}
    </span>
    <span className="flex flex-wrap items-center gap-1.5">{children}</span>
  </li>
);

const Chip = ({ children }) => (
  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-gray-700 text-cyan-300">
    {children}
  </span>
);

const InstallPrompt = () => {
  const [eligible] = useState(() => isMobile && !isStandalone() && !recentlyDismissed());
  const [delayDone, setDelayDone] = useState(false);
  const [hasNativePrompt, setHasNativePrompt] = useState(() => !!deferredPrompt);
  // Only hides the sheet while the browser has no install dialog to offer: if
  // it does, the app is not on the phone whatever was noted before.
  const [installed, setInstalled] = useState(() => !!readTime(INSTALLED_KEY));
  // null: open. 'visit': × or a tap outside, closed for this visit only.
  // 'done': Not now, Got it, Install, or now running as the app.
  const [closed, setClosed] = useState(null);
  const [showSteps, setShowSteps] = useState(false);
  const sheetRef = useRef(null);

  useEffect(() => {
    if (!eligible) return;
    const timer = setTimeout(() => setDelayDone(true), SHOW_AFTER_MS);
    const update = () => {
      const has = !!deferredPrompt;
      setHasNativePrompt(has);
      // The one-tap install just became possible: a sheet closed with × comes
      // back once to offer it.
      if (has) setClosed((c) => (c === 'visit' ? null : c));
      if (isStandalone()) setClosed('done');
      if (readTime(INSTALLED_KEY)) setInstalled(true);
    };
    subscribers.add(update);
    update();

    // Browsers stop firing the install event once the app is on the phone,
    // which would otherwise look like "show the Install button". The manifest
    // lists itself under related_applications so this can ask.
    let cancelled = false;
    navigator.getInstalledRelatedApps?.()
      .then((apps) => {
        if (!cancelled && apps?.length) setInstalled(true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscribers.delete(update);
    };
  }, [eligible]);

  const mode = hasNativePrompt
    ? 'native'
    : isInAppBrowser
      ? 'inapp'
      : isIOS
        ? 'ios'
        : isAndroid
          ? 'android'
          : null;
  const visible = eligible && delayDone && closed === null && mode !== null && (mode === 'native' || !installed);
  const stepsOpen = mode === 'android' && showSteps;

  const close = useCallback(() => setClosed((c) => c ?? 'visit'), []);

  const dismiss = useCallback(() => {
    snooze();
    setClosed('done');
  }, []);

  const install = useCallback(async () => {
    const prompt = deferredPrompt;
    if (!prompt) {
      // The browser has not handed over its install dialog (yet): walk
      // through its menu instead.
      setShowSteps(true);
      return;
    }
    // A prompt event can only be used once.
    deferredPrompt = null;
    setClosed('done');
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome === 'accepted') markInstalled();
      else snooze();
    } catch (error) {
      console.error('Install prompt failed:', error);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, close]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:p-6">
      <div
        className="absolute inset-0 bg-black/60 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
        onClick={close}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-prompt-title"
        className="relative w-full max-w-md bg-gray-800 border border-gray-700 border-b-0 sm:border-b rounded-t-2xl sm:rounded-2xl shadow-2xl outline-none px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]
          motion-safe:animate-in motion-safe:slide-in-from-bottom motion-safe:duration-300"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-600" aria-hidden="true" />

        <button
          onClick={close}
          aria-label="Close"
          className="absolute top-3 right-3 p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
        >
          <X size={20} />
        </button>

        <div className="flex items-center gap-4">
          <img
            src="/icons/icon-192.png"
            alt=""
            width="56"
            height="56"
            className="w-14 h-14 rounded-2xl shadow-lg shadow-green-500/20"
          />
          <div className="min-w-0">
            <h2 id="install-prompt-title" className="text-lg font-bold text-white">
              Install{' '}
              <span className="bg-gradient-to-r from-green-400 via-cyan-400 to-purple-500 bg-clip-text text-transparent">
                ViMusic
              </span>
            </h2>
            <p className="text-sm text-gray-400">Free, right on your home screen</p>
          </div>
        </div>

        <p className="mt-4 text-sm text-gray-300 leading-relaxed">
          {mode === 'inapp'
            ? `This app's built-in browser can only make a shortcut. Open ViMusic in ${realBrowser} to install it as an app.`
            : 'Opens full screen like an app, without the browser bars, one tap away.'}
        </p>

        {mode === 'ios' && (
          <ol className="mt-4 space-y-3">
            <Step n={1}>
              Tap <Chip><Share size={16} /></Chip> <B>Share</B> in the browser bar
            </Step>
            <Step n={2}>
              Choose <Chip><SquarePlus size={16} /></Chip>
              <B>Add to Home Screen</B>
            </Step>
          </ol>
        )}

        {stepsOpen && (
          <ol className="mt-4 space-y-3" aria-live="polite">
            <Step n={1}>
              Open the browser menu <Chip>{androidMenu.icon}</Chip>
            </Step>
            {androidMenu.steps.map((step, i) => (
              <Step key={i} n={i + 2}>{step}</Step>
            ))}
          </ol>
        )}

        {mode === 'inapp' && (
          <ol className="mt-4 space-y-3">
            <Step n={1}>
              Open this app&apos;s menu <Chip><EllipsisVertical size={16} /></Chip>
            </Step>
            <Step n={2}>
              <span>Choose <B>Open in {realBrowser}</B> or <B>Open in browser</B></span>
            </Step>
            <Step n={3}>Install ViMusic from there</Step>
          </ol>
        )}

        <div className="mt-5 flex gap-3">
          {mode === 'native' || (mode === 'android' && !stepsOpen) ? (
            <>
              <button
                onClick={dismiss}
                className="flex-1 px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors font-medium"
              >
                Not now
              </button>
              <button
                onClick={install}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors font-medium"
              >
                <Download size={18} />
                Install
              </button>
            </>
          ) : (
            <button
              onClick={dismiss}
              className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors font-medium"
            >
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default InstallPrompt;
